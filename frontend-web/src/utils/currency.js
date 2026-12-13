/**
 * Formats a raw monetary input string or number with thousand-separator commas
 * while preserving up to two decimal places and active decimal typing (e.g. "100." or "100.5").
 *
 * @param {string | number | null | undefined} raw
 * @returns {string}
 */
export function formatMoneyInput(raw) {
  if (raw === null || raw === undefined) return "";
  const str = String(raw);
  const cleaned = str.replace(/[^\d.]/g, "");
  if (!cleaned) return "";

  const dotIndex = cleaned.indexOf(".");
  if (dotIndex === -1) {
    const intPart = cleaned.replace(/^0+(?=\d)/, "");
    return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  const rawInt = cleaned.slice(0, dotIndex).replace(/^0+(?=\d)/, "");
  const intPart = rawInt || "0";
  const decPart = cleaned.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${formattedInt}.${decPart}`;
}

/**
 * Parses a comma-formatted monetary input string into a clean finite number.
 *
 * @param {string | number | null | undefined} formatted
 * @returns {number}
 */
export function parseMoneyInput(formatted) {
  if (formatted === null || formatted === undefined || formatted === "") {
    return 0;
  }
  if (typeof formatted === "number") {
    return Number.isFinite(formatted) ? formatted : 0;
  }

  const cleaned = String(formatted).replace(/,/g, "").replace(/[^\d.]/g, "");
  if (!cleaned || cleaned === ".") return 0;

  const dotIndex = cleaned.indexOf(".");
  const normalized =
    dotIndex === -1
      ? cleaned
      : `${cleaned.slice(0, dotIndex)}.${cleaned.slice(dotIndex + 1).replace(/\./g, "")}`;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}
