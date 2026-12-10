import { useEffect, useState } from "react";
import Modal from "../../Modal";
import { AuthAlert } from "../../auth/AuthFormFields";
import { destinationsService } from "../../../services/destinationsService";

const BENEFICIARY_CATEGORIES = [
  "Family",
  "Personal",
  "Rent",
  "Utilities",
  "Education",
  "Bills",
  "Other",
];

/**
 * Add / Edit Recipient/Beneficiary modal backed by live bank account resolution.
 */
export default function BeneficiaryModal({
  isOpen,
  banks = [],
  initialBeneficiary,
  onClose,
  onSave,
  onSaveAndCreateRule,
}) {
  const isEditing = Boolean(initialBeneficiary);

  const [bankName, setBankName] = useState(
    initialBeneficiary?.bankName ?? "",
  );
  const [accountNumber, setAccountNumber] = useState(
    initialBeneficiary?.accountNumber ?? "",
  );
  const [category, setCategory] = useState(
    initialBeneficiary?.category ?? "Family",
  );
  const [narration, setNarration] = useState(
    initialBeneficiary?.narration ?? "",
  );
  const [resolving, setResolving] = useState(false);
  const [resolvedName, setResolvedName] = useState(
    initialBeneficiary?.name ?? "",
  );
  const [lookupError, setLookupError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const digits = accountNumber.replace(/\D/g, "");
    if (!bankName || digits.length !== 10) return undefined;

    let cancelled = false;
    destinationsService
      .resolveBankAccount({ bankName, accountNumber: digits })
      .then((res) => {
        if (!cancelled) {
          setResolvedName(res?.accountName || "");
          setLookupError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setResolvedName("");
          setLookupError(
            err?.message || "Account could not be verified for this bank.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bankName, accountNumber]);

  const handleAccountChange = (raw) => {
    const digits = raw.replace(/\D/g, "").slice(0, 10);
    setAccountNumber(digits);
    setLookupError("");
    if (error) setError("");
    if (bankName && digits.length === 10) {
      setResolving(true);
      setResolvedName("");
    } else {
      setResolving(false);
      setResolvedName("");
    }
  };

  const handleBankChange = (nextBank) => {
    setBankName(nextBank);
    setLookupError("");
    if (error) setError("");
    if (nextBank && accountNumber.length === 10) {
      setResolving(true);
      setResolvedName("");
    } else {
      setResolving(false);
      setResolvedName("");
    }
  };

  const handleSubmit = async (triggerRuleFlow) => {
    if (!bankName) {
      setError("Please select a bank name.");
      return;
    }
    if (accountNumber.length !== 10) {
      setError("Account number must be exactly 10 digits.");
      return;
    }
    if (!resolvedName) {
      setError(lookupError || "Please verify a valid 10-digit bank account.");
      return;
    }

    const payload = {
      id: initialBeneficiary?.id,
      name: resolvedName,
      bankName,
      accountNumber,
      category,
      narration: narration.trim(),
    };

    setSubmitting(true);
    setError("");
    try {
      const created = await onSave?.(payload);
      onClose?.();
      if (triggerRuleFlow && onSaveAndCreateRule) {
        onSaveAndCreateRule(created ?? payload);
      }
    } catch (err) {
      setError(err?.message || "Unable to save beneficiary.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={
        isEditing ? "Edit Recipient/Beneficiary" : "Add Recipient/Beneficiary"
      }
      className="max-w-[490px] p-6 sm:p-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(ellipse_at_top,rgba(148,163,184,0.14),transparent_72%)]"
      />

      <h2 className="relative text-center text-lg sm:text-xl font-semibold text-[#101828]">
        {isEditing ? "Edit Recipient/Beneficiary" : "Add Recipient/Beneficiary"}
      </h2>

      <AuthAlert variant="error" message={error} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(false);
        }}
        noValidate
        className="relative mt-6 space-y-4"
      >
        <div>
          <label
            htmlFor="beneficiary-bank"
            className="mb-1.5 block text-xs font-medium text-[#344054]"
          >
            Bank Name <span className="text-[#33A7F5]">*</span>
          </label>
          <select
            id="beneficiary-bank"
            disabled={submitting}
            value={bankName}
            onChange={(e) => handleBankChange(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
          >
            <option value="">Select bank</option>
            {banks.map((bank) => (
              <option key={bank} value={bank}>
                {bank}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="beneficiary-account-number"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Account Number (10 Digits)
            </label>
            <input
              id="beneficiary-account-number"
              type="text"
              inputMode="numeric"
              maxLength={10}
              disabled={submitting}
              value={accountNumber}
              onChange={(e) => handleAccountChange(e.target.value)}
              placeholder="e.g 1234567898"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
            {resolving && (
              <p className="mt-1.5 text-xs text-[#667085]">
                Resolving account name...
              </p>
            )}
            {!resolving && resolvedName && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
                <span>{resolvedName}</span>
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#16A34A] text-[9px] text-white">
                  ✓
                </span>
              </p>
            )}
            {!resolving && lookupError && (
              <p className="mt-1.5 text-xs text-red-600">{lookupError}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="beneficiary-category"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Select Category
            </label>
            <select
              id="beneficiary-category"
              disabled={submitting}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
            >
              {(initialBeneficiary?.category &&
              !BENEFICIARY_CATEGORIES.includes(initialBeneficiary.category)
                ? [initialBeneficiary.category, ...BENEFICIARY_CATEGORIES]
                : BENEFICIARY_CATEGORIES
              ).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="beneficiary-narration"
            className="mb-1.5 block text-xs font-medium text-[#344054]"
          >
            Payment Narration / Reference Note (optional)
          </label>
          <input
            id="beneficiary-narration"
            type="text"
            disabled={submitting}
            value={narration}
            onChange={(e) => setNarration(e.target.value)}
            placeholder="e.g., payment for rent"
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
          />
        </div>

        <div className="-mx-6 sm:-mx-7 border-t border-[#EAECF0] px-6 sm:px-7 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="submit"
              disabled={submitting || resolving}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              disabled={submitting || resolving}
              onClick={() => handleSubmit(true)}
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
            >
              {isEditing ? "Save & Edit Rule" : "Create Rule"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
