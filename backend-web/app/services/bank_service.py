import json
import logging
import sqlite3
import sys
import time
from urllib import error as urllib_error, parse as urllib_parse, request as urllib_request

from fastapi import HTTPException, status

from .. import config
from ..database import DEFAULT_BANKS

logger = logging.getLogger("paysplit.bank")
if not logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    )
    logger.addHandler(_handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False

BANK_CACHE_TTL_SECONDS = 6 * 60 * 60
RESOLVED_CACHE_TTL_SECONDS = 15 * 60
_BANK_CACHE: dict = {"banks": None, "fetched_at": 0.0, "provider_key": ""}
_RESOLVED_ACCOUNT_CACHE: dict[tuple[str, str, str], tuple[float, dict]] = {}


def clear_bank_cache() -> None:
    """Clear in-memory cached bank list and resolved accounts (used by tests)."""
    _BANK_CACHE["banks"] = None
    _BANK_CACHE["fetched_at"] = 0.0
    _BANK_CACHE["provider_key"] = ""
    _RESOLVED_ACCOUNT_CACHE.clear()


def _paystack_get_json(path: str, timeout: int = 10) -> tuple[int, dict]:
    url = f"{config.PAYSTACK_API_URL}{path}"
    req = urllib_request.Request(
        url,
        headers={
            "Authorization": f"Bearer {config.PAYSTACK_SECRET_KEY}",
            "Accept": "application/json",
            "User-Agent": "PaySplit-API/1.0",
        },
        method="GET",
    )
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw)
    except urllib_error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body) if body else {}
        except json.JSONDecodeError:
            parsed = {"message": body}
        return exc.code, parsed
    except (urllib_error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.error("Paystack bank API network failure on %s: %s", path, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach bank verification provider. Please try again.",
        ) from exc


def _load_db_banks(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT code, name FROM banks ORDER BY name ASC").fetchall()
    return [{"code": str(row["code"]), "name": str(row["name"])} for row in rows]


def _with_dev_test_bank(banks: list[dict], secret_key: str) -> list[dict]:
    """Expose Paystack's 001 test bank code in dev when using an sk_test_ key."""
    if config.is_dev_env() and secret_key.startswith("sk_test_"):
        if not any(b["code"] == "001" for b in banks):
            return [{"code": "001", "name": "Paystack Test Bank (001)"}, *banks]
    return banks


def list_supported_banks(conn: sqlite3.Connection) -> list[dict]:
    """Return live provider banks cached in memory and SQLite, with safe dev fallback."""
    secret_key = config.PAYSTACK_SECRET_KEY
    now = time.time()

    if (
        secret_key
        and _BANK_CACHE["banks"] is not None
        and _BANK_CACHE["provider_key"] == secret_key
        and (now - _BANK_CACHE["fetched_at"]) < BANK_CACHE_TTL_SECONDS
    ):
        return _with_dev_test_bank(_BANK_CACHE["banks"], secret_key)

    if not secret_key:
        if not config.is_dev_env():
            logger.error("PAYSTACK_SECRET_KEY is not configured in %s.", config.PAYSPLIT_ENV)
        return _load_db_banks(conn)

    try:
        http_status, payload = _paystack_get_json("/bank?country=nigeria&perPage=200")
        if http_status == 200 and payload.get("status") and isinstance(payload.get("data"), list):
            seen: dict[str, dict] = {}
            for item in payload["data"]:
                if item.get("active") is False:
                    continue
                code = str(item.get("code") or "").strip()
                name = str(item.get("name") or "").strip()
                if code and name and code not in seen:
                    seen[code] = {"code": code, "name": name}

            banks = sorted(seen.values(), key=lambda b: b["name"].lower())
            if banks:
                conn.executemany(
                    "INSERT OR REPLACE INTO banks (code, name) VALUES (?, ?)",
                    [(b["code"], b["name"]) for b in banks],
                )
                _BANK_CACHE["banks"] = banks
                _BANK_CACHE["fetched_at"] = now
                _BANK_CACHE["provider_key"] = secret_key
                return _with_dev_test_bank(banks, secret_key)

        logger.warning(
            "Paystack /bank returned status=%s message=%s",
            http_status,
            payload.get("message"),
        )
    except HTTPException:
        pass

    cached = _load_db_banks(conn)
    if cached:
        return _with_dev_test_bank(cached, secret_key)
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Bank directory is temporarily unavailable.",
    )


def find_bank_match(
    banks: list[dict], *, bank_code: str = "", bank_name: str = ""
) -> dict | None:
    clean_code = (bank_code or "").strip()
    clean_name = (bank_name or "").strip().lower()

    if clean_code:
        for bank in banks:
            if bank["code"] == clean_code:
                return bank

    if clean_name:
        for bank in banks:
            if bank["name"].strip().lower() == clean_name:
                return bank
        for bank in banks:
            if clean_name in bank["name"].strip().lower():
                return bank

    return None


def _resolve_from_dev_directory(
    conn: sqlite3.Connection, matched_bank: dict, digits: str
) -> dict | None:
    """Look up a local seeded/test account in SQLite for offline/dev fallback."""
    candidate_names = [matched_bank["name"]]
    for code, default_name in DEFAULT_BANKS:
        if code == matched_bank["code"] and default_name not in candidate_names:
            candidate_names.append(default_name)

    for candidate in candidate_names:
        match = conn.execute(
            """
            SELECT account_name FROM bank_accounts_directory
            WHERE LOWER(bank_name) = LOWER(?) AND account_number = ?
            """,
            (candidate, digits),
        ).fetchone()
        if match:
            return {
                "bankCode": matched_bank["code"],
                "bankName": matched_bank["name"],
                "accountNumber": digits,
                "accountName": match["account_name"],
            }

        user_match = conn.execute(
            """
            SELECT first_name, last_name FROM users
            WHERE account_number = ? AND LOWER(bank_name) = LOWER(?)
            """,
            (digits, candidate),
        ).fetchone()
        if user_match:
            return {
                "bankCode": matched_bank["code"],
                "bankName": matched_bank["name"],
                "accountNumber": digits,
                "accountName": f"{user_match['first_name']} {user_match['last_name']}".strip(),
            }

    return None


def resolve_bank_account_live(
    conn: sqlite3.Connection,
    *,
    bank_code: str = "",
    bank_name: str = "",
    account_number: str = "",
) -> dict:
    """Resolve and verify a 10-digit NUBAN account using live provider or dev test directory."""
    digits = "".join(ch for ch in (account_number or "") if ch.isdigit())
    if len(digits) != 10 or digits != (account_number or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Account number must be a numeric 10-digit value.",
        )

    banks = list_supported_banks(conn)
    matched_bank = find_bank_match(banks, bank_code=bank_code, bank_name=bank_name)
    if not matched_bank:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please select a valid supported bank.",
        )

    if config.PAYSTACK_SECRET_KEY:
        cache_key = (config.PAYSTACK_SECRET_KEY, matched_bank["code"], digits)
        cached_entry = _RESOLVED_ACCOUNT_CACHE.get(cache_key)
        if cached_entry and (time.time() - cached_entry[0]) < RESOLVED_CACHE_TTL_SECONDS:
            return dict(cached_entry[1])

        query = urllib_parse.urlencode(
            {"account_number": digits, "bank_code": matched_bank["code"]}
        )
        http_status, payload = _paystack_get_json(f"/bank/resolve?{query}")
        data = payload.get("data") if isinstance(payload, dict) else None
        if http_status == 200 and payload.get("status") and isinstance(data, dict):
            resolved_name = str(data.get("account_name") or "").strip()
            if resolved_name:
                result = {
                    "bankCode": matched_bank["code"],
                    "bankName": matched_bank["name"],
                    "accountNumber": digits,
                    "accountName": resolved_name,
                }
                _RESOLVED_ACCOUNT_CACHE[cache_key] = (time.time(), dict(result))
                return result

        provider_msg = str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
        if http_status in (400, 404, 422, 429):
            logger.warning(
                "Paystack /bank/resolve unresolved (status=%s, bank_code=%s, bank_name=%s, account=***%s): %s",
                http_status,
                matched_bank["code"],
                matched_bank["name"],
                digits[-4:],
                provider_msg,
            )
            if config.is_dev_env() and config.PAYSTACK_SECRET_KEY.startswith("sk_test_"):
                dev_resolved = _resolve_from_dev_directory(conn, matched_bank, digits)
                if dev_resolved:
                    return dev_resolved
                if http_status == 429:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=provider_msg
                        or "Paystack test-mode daily bank resolve limit exceeded. Use an sk_live_ key or a seeded dev test account.",
                    )
                hint = (
                    f"{provider_msg} " if provider_msg else ""
                ) + "(Note: Paystack sk_test_ keys only resolve limited test accounts; use an sk_live_ key for real Nigerian NUBAN lookups or a seeded dev test account.)"
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=hint,
                )

            if http_status == 429:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=provider_msg
                    or "Bank verification rate limit reached. Please try again shortly.",
                )

            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=provider_msg or "Account could not be resolved for the selected bank.",
            )
        logger.error(
            "Paystack /bank/resolve failed (status=%s, bank_code=%s): %s",
            http_status,
            matched_bank["code"],
            provider_msg,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Bank verification provider returned an error. Please try again.",
        )

    if not config.is_dev_env():
        logger.error("PAYSTACK_SECRET_KEY is missing in %s.", config.PAYSPLIT_ENV)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Bank verification service is not configured on the server.",
        )

    # Offline development & unit test fallback
    dev_resolved = _resolve_from_dev_directory(conn, matched_bank, digits)
    if dev_resolved:
        return dev_resolved

    logger.info(
        "Offline dev bank lookup miss for bank=%s account=***%s (PAYSTACK_SECRET_KEY is not configured).",
        matched_bank["name"],
        digits[-4:],
    )
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=(
            "Account could not be resolved in offline dev mode (PAYSTACK_SECRET_KEY is not set). "
            "Add PAYSTACK_SECRET_KEY in backend-web/.env for live lookups or use a seeded test account."
        ),
    )
