import { useState } from "react";
import Modal from "../../Modal";
import { AuthAlert } from "../../auth/AuthFormFields";
import { useBankAccountLookup } from "../../../hooks/useBankAccountLookup";
import BankAccountVerifier from "../BankAccountVerifier";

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

  const bankLookup = useBankAccountLookup({
    banks,
    initialBankCode: initialBeneficiary?.bankCode ?? "",
    initialBankName: initialBeneficiary?.bankName ?? "",
    initialAccountNumber: initialBeneficiary?.accountNumber ?? "",
    initialResolvedName: initialBeneficiary?.name ?? "",
  });

  const [category, setCategory] = useState(
    initialBeneficiary?.category ?? "Family",
  );
  const [narration, setNarration] = useState(
    initialBeneficiary?.narration ?? "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (triggerRuleFlow) => {
    if (!bankLookup.bankName) {
      setError("Please select a bank name.");
      return;
    }
    if (bankLookup.accountNumber.length !== 10) {
      setError("Account number must be exactly 10 digits.");
      return;
    }
    if (!bankLookup.isVerified) {
      setError(
        bankLookup.lookupError || "Please verify a valid 10-digit bank account.",
      );
      return;
    }

    const payload = {
      id: initialBeneficiary?.id,
      name: bankLookup.resolvedName,
      bankCode: bankLookup.bankCode,
      bankName: bankLookup.bankName,
      accountNumber: bankLookup.accountNumber,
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
        <BankAccountVerifier
          banks={bankLookup.bankOptions}
          bankCode={bankLookup.bankCode}
          bankName={bankLookup.bankName}
          accountNumber={bankLookup.accountNumber}
          resolvedName={bankLookup.resolvedName}
          resolving={bankLookup.resolving}
          lookupError={bankLookup.lookupError}
          disabled={submitting}
          idPrefix="beneficiary"
          onSelectBank={(bank) => {
            bankLookup.selectBank(bank);
            if (error) setError("");
          }}
          onAccountNumberChange={(raw) => {
            bankLookup.changeAccountNumber(raw);
            if (error) setError("");
          }}
        />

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
              disabled={submitting || bankLookup.resolving || !bankLookup.isVerified}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              disabled={submitting || bankLookup.resolving || !bankLookup.isVerified}
              onClick={() => handleSubmit(true)}
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isEditing ? "Save & Edit Rule" : "Create Rule"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
