import { useEffect, useMemo, useState } from "react";
import { destinationsService } from "../services/destinationsService";

export function normalizeBankOptions(banks = []) {
  return banks
    .map((item) => {
      if (typeof item === "string") {
        return { code: "", name: item };
      }
      if (item && typeof item === "object") {
        return {
          code: String(item.code ?? ""),
          name: String(item.name ?? ""),
        };
      }
      return null;
    })
    .filter((item) => item && item.name);
}

/**
 * Reusable live bank account verification state manager.
 * Clears verified holder name on any bank or account edit and resolves automatically
 * once a supported bank and 10 numeric digits are provided.
 */
export function useBankAccountLookup({
  banks = [],
  initialBankCode = "",
  initialBankName = "",
  initialAccountNumber = "",
  initialResolvedName = "",
} = {}) {
  const bankOptions = useMemo(() => normalizeBankOptions(banks), [banks]);

  const initialMatch = useMemo(() => {
    if (!initialBankCode && !initialBankName) return null;
    return (
      bankOptions.find(
        (b) =>
          (initialBankCode && b.code === initialBankCode) ||
          (initialBankName &&
            b.name.toLowerCase() === initialBankName.trim().toLowerCase()),
      ) ?? null
    );
  }, [bankOptions, initialBankCode, initialBankName]);

  const [bankCode, setBankCode] = useState(
    initialMatch?.code || initialBankCode || "",
  );
  const [bankName, setBankName] = useState(
    initialMatch?.name || initialBankName || "",
  );
  const [accountNumber, setAccountNumber] = useState(
    String(initialAccountNumber || "").replace(/\D/g, "").slice(0, 10),
  );
  const [resolvedName, setResolvedName] = useState(initialResolvedName || "");
  const [resolving, setResolving] = useState(false);
  const [lookupError, setLookupError] = useState("");

  const effectiveBankCode =
    bankCode ||
    bankOptions.find(
      (b) => b.name.toLowerCase() === bankName.trim().toLowerCase(),
    )?.code ||
    "";

  useEffect(() => {
    const digits = accountNumber.replace(/\D/g, "");
    if ((!effectiveBankCode && !bankName) || digits.length !== 10) {
      return undefined;
    }

    let cancelled = false;
    destinationsService
      .resolveBankAccount({
        bankCode: effectiveBankCode,
        bankName,
        accountNumber: digits,
      })
      .then((res) => {
        if (!cancelled) {
          if (res?.bankCode) setBankCode(res.bankCode);
          if (res?.bankName) setBankName(res.bankName);
          setResolvedName(res?.accountName || "");
          setLookupError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setResolvedName("");
          setLookupError(
            err?.message || "Account could not be verified for the selected bank.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveBankCode, bankName, accountNumber]);

  const selectBank = (bank) => {
    const nextCode = typeof bank === "object" ? bank?.code || "" : "";
    const nextName = typeof bank === "object" ? bank?.name || "" : String(bank || "");
    setBankCode(nextCode);
    setBankName(nextName);
    setLookupError("");
    setResolvedName("");
    setResolving(Boolean((nextCode || nextName) && accountNumber.length === 10));
  };

  const changeAccountNumber = (rawValue) => {
    const digits = String(rawValue || "").replace(/\D/g, "").slice(0, 10);
    setAccountNumber(digits);
    setLookupError("");
    setResolvedName("");
    setResolving(Boolean((effectiveBankCode || bankName) && digits.length === 10));
  };

  return {
    bankOptions,
    bankCode: effectiveBankCode,
    bankName,
    accountNumber,
    resolvedName,
    resolving,
    lookupError,
    isVerified: Boolean(resolvedName && !resolving && accountNumber.length === 10),
    selectBank,
    changeAccountNumber,
  };
}
