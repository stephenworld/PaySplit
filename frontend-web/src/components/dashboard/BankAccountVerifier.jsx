import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeBankOptions } from "../../hooks/useBankAccountLookup";

/**
 * Reusable searchable Bank selector + 10-digit Account Number verifier UI
 * with explicit Verifying, Verified, and Invalid/Unresolved feedback states.
 */
export default function BankAccountVerifier({
  banks = [],
  bankCode = "",
  bankName = "",
  accountNumber = "",
  resolvedName = "",
  resolving = false,
  lookupError = "",
  onSelectBank,
  onAccountNumberChange,
  disabled = false,
  idPrefix = "bank-verifier",
  bankLabel = "Bank Name",
  accountLabel = "Account Number (10 Digits)",
  accountPlaceholder = "e.g 0123456789",
  layout = "stacked",
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const bankOptions = useMemo(() => normalizeBankOptions(banks), [banks]);
  const filteredBanks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return bankOptions;
    return bankOptions.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        (b.code && b.code.toLowerCase().includes(q)),
    );
  }, [bankOptions, searchTerm]);

  useEffect(() => {
    if (!dropdownOpen) return undefined;

    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  const handleChooseBank = (bank) => {
    setDropdownOpen(false);
    setSearchTerm("");
    onSelectBank?.(bank);
  };

  return (
    <div
      className={
        layout === "row"
          ? "grid grid-cols-1 gap-3.5 sm:grid-cols-2"
          : "space-y-3.5"
      }
    >
      {/* Searchable Bank Dropdown */}
      <div ref={containerRef} className="relative">
        <label
          htmlFor={`${idPrefix}-bank-btn`}
          className="mb-1.5 block text-xs font-medium text-[#344054]"
        >
          {bankLabel} <span className="text-[#33A7F5]">*</span>
        </label>

        <button
          id={`${idPrefix}-bank-btn`}
          type="button"
          disabled={disabled}
          onClick={() => {
            setDropdownOpen((prev) => !prev);
            setSearchTerm("");
          }}
          aria-expanded={dropdownOpen}
          aria-haspopup="listbox"
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-left text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 disabled:cursor-not-allowed disabled:bg-gray-50 cursor-pointer"
        >
          <span className={bankName ? "truncate text-[#101828]" : "text-gray-400"}>
            {bankName || "Select bank"}
          </span>
          <svg
            className={`h-4 w-4 shrink-0 text-[#667085] transition-transform ${
              dropdownOpen ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {dropdownOpen && (
          <div className="absolute left-0 right-0 z-40 mt-1.5 rounded-xl border border-[#EAECF0] bg-white shadow-xl">
            <div className="border-b border-[#EAECF0] p-2">
              <input
                ref={searchInputRef}
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search Nigerian banks..."
                className="w-full rounded-lg border border-gray-200 bg-[#F9FAFB] px-3 py-1.5 text-xs sm:text-sm text-[#101828] placeholder:text-gray-400 outline-none focus:border-[#33A7F5] focus:bg-white"
              />
            </div>

            <ul
              role="listbox"
              aria-label={bankLabel}
              className="max-h-52 overflow-y-auto py-1 text-xs sm:text-sm"
            >
              {filteredBanks.length === 0 ? (
                <li className="px-3.5 py-3 text-center text-xs text-[#667085]">
                  {bankOptions.length === 0
                    ? "Loading supported banks..."
                    : "No matching banks found."}
                </li>
              ) : (
                filteredBanks.map((bank) => {
                  const selected =
                    (bankCode && bank.code === bankCode) ||
                    bank.name.toLowerCase() === bankName.toLowerCase();
                  return (
                    <li key={`${bank.code}-${bank.name}`}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => handleChooseBank(bank)}
                        className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition cursor-pointer ${
                          selected
                            ? "bg-[#EFF8FF] font-medium text-[#0B5A91]"
                            : "text-[#101828] hover:bg-[#F9FAFB]"
                        }`}
                      >
                        <span className="truncate">{bank.name}</span>
                        {selected && (
                          <span className="text-[#33A7F5]" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        )}
      </div>

      {/* 10-Digit Account Input + Verification States */}
      <div>
        <label
          htmlFor={`${idPrefix}-account`}
          className="mb-1.5 block text-xs font-medium text-[#344054]"
        >
          {accountLabel} <span className="text-[#33A7F5]">*</span>
        </label>
        <input
          id={`${idPrefix}-account`}
          type="text"
          inputMode="numeric"
          maxLength={10}
          disabled={disabled}
          value={accountNumber}
          onChange={(e) => onAccountNumberChange?.(e.target.value)}
          placeholder={accountPlaceholder}
          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:ring-2 disabled:bg-gray-50 ${
            lookupError
              ? "border-red-300 focus:border-red-500 focus:ring-red-500/20"
              : resolvedName
                ? "border-[#16A34A]/60 focus:border-[#16A34A] focus:ring-[#16A34A]/15"
                : "border-gray-200 focus:border-[#33A7F5] focus:ring-[#33A7F5]/20"
          }`}
        />

        {resolving && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[#667085]">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[#33A7F5] border-t-transparent" />
            <span>Verifying account details...</span>
          </p>
        )}

        {!resolving && resolvedName && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#D1FADF] bg-[#ECFDF3] px-3 py-2 text-xs">
            <span className="font-medium text-[#027A48]">
              Verified: <strong>{resolvedName}</strong>
            </span>
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-[10px] text-white">
              ✓
            </span>
          </div>
        )}

        {!resolving && lookupError && (
          <p role="alert" className="mt-1.5 text-xs text-red-600">
            {lookupError}
          </p>
        )}
      </div>
    </div>
  );
}
