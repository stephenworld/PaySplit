import { useState } from "react";
import { Link } from "react-router";
import CurrencyInput from "../../CurrencyInput";
import Modal from "../../Modal";
import { AuthAlert, AuthSubmitButton } from "../../auth/AuthFormFields";
import {
  computeRuleMonthlyAmount,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";
import { formatMoneyInput, parseMoneyInput } from "../../../utils/currency";

const PRIORITIES = Array.from({ length: 10 }, (_, idx) => idx + 1);

/**
 * Reusable modal for creating or editing a split rule against real user wallets & beneficiaries.
 */
export default function SplitRuleModal({
  isOpen,
  initialRule,
  existingRules = [],
  walletOptions = [],
  beneficiaryOptions = [],
  monthlySalary = 0,
  kycApproved = true,
  onSelectExistingRule,
  onClose,
  onSave,
}) {
  const isEditing = Boolean(initialRule?.id);

  const ruleByWalletId = new Map(
    existingRules
      .filter((r) => r.destinationType === "wallet" && r.walletId)
      .map((r) => [String(r.walletId), r]),
  );
  const ruleByBeneficiaryId = new Map(
    existingRules
      .filter((r) => r.destinationType === "beneficiary" && r.beneficiaryId)
      .map((r) => [String(r.beneficiaryId), r]),
  );

  const [name, setName] = useState(initialRule?.name ?? "");
  const [priority, setPriority] = useState(initialRule?.priority ?? 10);
  const [destinationType, setDestinationType] = useState(
    initialRule?.destinationType ?? "wallet",
  );
  const [selectedWalletId, setSelectedWalletId] = useState(() => {
    if (initialRule?.walletId) return String(initialRule.walletId);
    const available = walletOptions.find((w) => !ruleByWalletId.has(String(w.id)));
    return available?.id
      ? String(available.id)
      : walletOptions[0]?.id
        ? String(walletOptions[0].id)
        : "";
  });
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(() => {
    if (initialRule?.beneficiaryId) return String(initialRule.beneficiaryId);
    const available = beneficiaryOptions.find(
      (b) => !ruleByBeneficiaryId.has(String(b.id)),
    );
    return available?.id
      ? String(available.id)
      : beneficiaryOptions[0]?.id
        ? String(beneficiaryOptions[0].id)
        : "";
  });
  const [method, setMethod] = useState(initialRule?.method ?? "fixed");
  const [value, setValue] = useState(() => {
    if (initialRule?.value === undefined || initialRule?.value === "") {
      return "";
    }
    const initialMethod = initialRule?.method ?? "fixed";
    return initialMethod === "fixed"
      ? formatMoneyInput(initialRule.value)
      : String(initialRule.value);
  });
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const otherAllocated = existingRules
    .filter((r) => r.status === "active" && r.id !== initialRule?.id)
    .reduce((sum, r) => sum + computeRuleMonthlyAmount(r, monthlySalary), 0);

  const remainingBudget = Math.max(0, monthlySalary - otherAllocated);
  const remainingPercent =
    monthlySalary > 0
      ? Math.max(0, Math.round((remainingBudget / monthlySalary) * 100))
      : 0;

  const hasTargets =
    destinationType === "wallet"
      ? walletOptions.length > 0
      : beneficiaryOptions.length > 0;

  const conflictingRule =
    destinationType === "wallet"
      ? ruleByWalletId.get(selectedWalletId)
      : ruleByBeneficiaryId.get(selectedBeneficiaryId);
  const duplicateTargetRule =
    conflictingRule && conflictingRule.id !== initialRule?.id
      ? conflictingRule
      : null;

  const selectedTargetLabel =
    destinationType === "wallet"
      ? walletOptions.find((w) => String(w.id) === selectedWalletId)?.name || "Selected Wallet"
      : (() => {
          const ben = beneficiaryOptions.find((b) => String(b.id) === selectedBeneficiaryId);
          return ben ? `${ben.name} (${ben.bankName})` : "Selected Beneficiary";
        })();

  const validateAndContinueToReview = (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Rule name is required.");
      return;
    }

    if (destinationType === "wallet" && !selectedWalletId) {
      setError("Please create or select a wallet first.");
      return;
    }
    if (destinationType === "beneficiary" && !selectedBeneficiaryId) {
      setError("Please add or select a beneficiary first.");
      return;
    }
    if (duplicateTargetRule) {
      setError(
        `Each destination can have only one split rule. Reconfigure "${duplicateTargetRule.name}" instead.`,
      );
      return;
    }

    const numericValue =
      method === "fixed" ? parseMoneyInput(value) : Number(value);
    if (Number.isNaN(numericValue) || numericValue <= 0) {
      setError("Please enter a valid allocation value greater than zero.");
      return;
    }

    if (method === "percentage" && numericValue > 100) {
      setError("Percentage allocation cannot exceed 100%.");
      return;
    }

    const projectedMonthly =
      method === "percentage"
        ? Math.round((monthlySalary * numericValue) / 100)
        : numericValue;

    if (monthlySalary > 0 && projectedMonthly > remainingBudget) {
      setError(
        `This rule exceeds your unallocated salary remainder (${formatNaira(remainingBudget, { decimals: 0 })} / ${remainingPercent}% available).`,
      );
      return;
    }

    setError("");
    setReviewing(true);
  };

  const handleConfirmSave = async () => {
    const numericValue =
      method === "fixed" ? parseMoneyInput(value) : Number(value);
    setSubmitting(true);
    setError("");
    try {
      await onSave?.({
        id: initialRule?.id,
        name: name.trim(),
        priority: Number(priority),
        destinationType,
        walletId: destinationType === "wallet" ? Number(selectedWalletId) : null,
        beneficiaryId:
          destinationType === "beneficiary"
            ? Number(selectedBeneficiaryId)
            : null,
        method,
        value: numericValue,
        status: kycApproved ? "active" : "draft",
      });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Unable to save split rule.");
      setReviewing(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isEditing ? "Edit Split Rule" : "Create Split Rule"}
      className="max-w-[490px] p-6 sm:p-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(ellipse_at_top,rgba(148,163,184,0.14),transparent_72%)]"
      />

      <div className="relative text-center">
        <h2 className="text-xl font-semibold text-[#101828]">
          {reviewing
            ? "Review Split Rule"
            : isEditing
              ? "Edit Split Rule"
              : "Create Split Rule"}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          {reviewing
            ? "Confirm your rule details before saving"
            : "Configure automatic distribution of incoming funds"}
        </p>
      </div>

      <AuthAlert variant="error" message={error} />

      {!kycApproved && (
        <div className="mt-4 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-3.5 py-2.5 text-xs text-[#0B5A91]">
          KYC verification is required before activating split rules. This rule will be saved as a{" "}
          <strong>Draft</strong> until you{" "}
          <Link
            to="/dashboard/onboarding"
            onClick={onClose}
            className="font-semibold underline"
          >
            complete KYC
          </Link>
          .
        </div>
      )}

      {reviewing ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Rule Name</span>
              <span className="font-semibold text-[#101828]">{name.trim()}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Destination ({destinationType})</span>
              <span className="font-medium text-[#101828] text-right">{selectedTargetLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Allocation</span>
              <span className="font-semibold text-[#33A7F5]">
                {method === "percentage"
                  ? `${Number(value)}% of confirmed salary`
                  : formatNaira(parseMoneyInput(value), { decimals: 0 })}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Priority Order</span>
              <span className="font-medium text-[#101828]">Priority #{priority} (1 = Highest)</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Resulting Status</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  kycApproved
                    ? "bg-[#ECFDF3] text-[#027A48]"
                    : "bg-[#EFF8FF] text-[#0B5A91]"
                }`}
              >
                {kycApproved ? "Active" : "Draft (Pending KYC)"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setReviewing(false)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              Back to Edit
            </button>
            <AuthSubmitButton
              type="button"
              onClick={handleConfirmSave}
              isLoading={submitting}
              loadingText="Saving rule..."
            >
              {!kycApproved
                ? "Confirm & Save Draft"
                : isEditing
                  ? "Confirm & Save"
                  : "Confirm & Activate"}
            </AuthSubmitButton>
          </div>
        </div>
      ) : (
      <form onSubmit={validateAndContinueToReview} noValidate className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label
              htmlFor="split-rule-name"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Rule Name <span className="text-[#33A7F5]">*</span>
            </label>
            <input
              id="split-rule-name"
              type="text"
              disabled={submitting}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g Rent & Utilities"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="sm:col-span-5">
            <label
              htmlFor="split-rule-priority"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Priority
            </label>
            <select
              id="split-rule-priority"
              disabled={submitting}
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
            >
              {PRIORITIES.map((num) => (
                <option key={num} value={num}>
                  {num}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-[#344054]">
            Destination Type <span className="text-[#33A7F5]">*</span>
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                id: "wallet",
                title: "Move to Wallet",
                subtitle: "Internal budget, savings acc...",
              },
              {
                id: "beneficiary",
                title: "Send to Beneficiary",
                subtitle: "External bank payout",
              },
            ].map((opt) => {
              const selected = destinationType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setDestinationType(opt.id);
                    if (error) setError("");
                  }}
                  aria-pressed={selected}
                  className={`flex items-start justify-between rounded-xl border p-3 text-left transition cursor-pointer ${
                    selected
                      ? "border-[#101828] ring-1 ring-[#101828]"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold text-[#101828]">
                      {opt.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#667085]">
                      {opt.subtitle}
                    </p>
                  </div>
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      selected ? "border-[#101828]" : "border-gray-200"
                    }`}
                  >
                    {selected && (
                      <span className="h-2 w-2 rounded-full bg-[#101828]" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="split-rule-destination"
            className="mb-1.5 block text-xs font-medium text-[#344054]"
          >
            {destinationType === "wallet"
              ? "Select Wallet"
              : "Select Beneficiary"}{" "}
            <span className="text-[#33A7F5]">*</span>
          </label>

          {!hasTargets ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-[#F9FAFB] p-3 text-xs text-[#667085]">
              No {destinationType === "wallet" ? "wallets" : "beneficiaries"} available yet.{" "}
              <Link
                to="/dashboard/destinations"
                onClick={onClose}
                className="font-medium text-[#33A7F5] hover:underline"
              >
                Create one in Destinations
              </Link>
              .
            </div>
          ) : (
            <select
              id="split-rule-destination"
              disabled={submitting}
              value={
                destinationType === "wallet"
                  ? selectedWalletId
                  : selectedBeneficiaryId
              }
              onChange={(e) => {
                if (destinationType === "wallet") {
                  setSelectedWalletId(e.target.value);
                } else {
                  setSelectedBeneficiaryId(e.target.value);
                }
              }}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
            >
              {destinationType === "wallet"
                ? walletOptions.map((wallet) => {
                    const linked = ruleByWalletId.get(String(wallet.id));
                    const taken = Boolean(linked && linked.id !== initialRule?.id);
                    return (
                      <option key={wallet.id} value={String(wallet.id)}>
                        {wallet.name} (bal:{" "}
                        {formatNaira(wallet.balance, { decimals: 0 })}
                        {taken ? ` · Has rule: ${linked.name}` : ""})
                      </option>
                    );
                  })
                : beneficiaryOptions.map((ben) => {
                    const linked = ruleByBeneficiaryId.get(String(ben.id));
                    const taken = Boolean(linked && linked.id !== initialRule?.id);
                    return (
                      <option key={ben.id} value={String(ben.id)}>
                        {ben.name} ({ben.bankName}
                        {taken ? ` · Has rule: ${linked.name}` : ""})
                      </option>
                    );
                  })}
            </select>
          )}
          {duplicateTargetRule && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span>
                This destination already has a rule (<strong>{duplicateTargetRule.name}</strong>).
              </span>
              {onSelectExistingRule && (
                <button
                  type="button"
                  onClick={() => onSelectExistingRule(duplicateTargetRule)}
                  className="font-semibold text-[#33A7F5] hover:underline cursor-pointer"
                >
                  Reconfigure existing rule &rarr;
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="split-rule-value"
              className="text-xs font-medium text-[#344054]"
            >
              Allocation Method &amp; Value{" "}
              <span className="text-[#33A7F5]">*</span>
            </label>
            {monthlySalary > 0 && (
              <span className="text-[11px] text-[#667085]">
                Available: {formatNaira(remainingBudget, { decimals: 0 })} (
                {remainingPercent}%)
              </span>
            )}
          </div>

          <div className="mb-2.5 inline-flex rounded-xl bg-[#F2F4F7] p-1">
            {[
              { id: "fixed", label: "Fix Amount (₦)" },
              { id: "percentage", label: "Percentage (%)" },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setMethod(option.id);
                  setValue((prev) => {
                    if (!prev) return "";
                    return option.id === "fixed"
                      ? formatMoneyInput(prev)
                      : String(parseMoneyInput(prev) || "");
                  });
                  if (error) setError("");
                }}
                className={`rounded-lg px-3 py-1.5 text-xs transition cursor-pointer ${
                  method === option.id
                    ? "bg-white font-medium text-[#101828] shadow-xs"
                    : "text-[#667085] hover:text-[#101828]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {method === "fixed" ? (
            <CurrencyInput
              id="split-rule-value"
              disabled={submitting}
              value={value}
              onValueChange={(val) => {
                setValue(val);
                if (error) setError("");
              }}
              placeholder="e.g ₦30,000"
            />
          ) : (
            <input
              id="split-rule-value"
              type="number"
              min="1"
              step="any"
              disabled={submitting}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g 15%"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          )}
        </div>

        <AuthSubmitButton
          isLoading={submitting}
          loadingText="Saving rule..."
          disabled={!hasTargets || Boolean(duplicateTargetRule)}
          className="mt-2"
        >
          {!kycApproved
            ? "Review & Save Draft"
            : isEditing
              ? "Review Changes"
              : "Review Rule"}
        </AuthSubmitButton>
      </form>
      )}
    </Modal>
  );
}
