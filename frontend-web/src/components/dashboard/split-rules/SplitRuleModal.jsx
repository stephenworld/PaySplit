import { useState } from "react";
import { Link } from "react-router";
import Modal from "../../Modal";
import { AuthAlert, AuthSubmitButton } from "../../auth/AuthFormFields";
import {
  computeRuleMonthlyAmount,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";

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
  onClose,
  onSave,
}) {
  const isEditing = Boolean(initialRule?.id);

  const [name, setName] = useState(initialRule?.name ?? "");
  const [priority, setPriority] = useState(initialRule?.priority ?? 10);
  const [destinationType, setDestinationType] = useState(
    initialRule?.destinationType ?? "wallet",
  );
  const [selectedWalletId, setSelectedWalletId] = useState(() => {
    if (initialRule?.walletId) return String(initialRule.walletId);
    return walletOptions[0]?.id ? String(walletOptions[0].id) : "";
  });
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(() => {
    if (initialRule?.beneficiaryId) return String(initialRule.beneficiaryId);
    return beneficiaryOptions[0]?.id ? String(beneficiaryOptions[0].id) : "";
  });
  const [method, setMethod] = useState(initialRule?.method ?? "fixed");
  const [value, setValue] = useState(
    initialRule?.value !== undefined && initialRule?.value !== ""
      ? String(initialRule.value)
      : "",
  );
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

  const handleSubmit = async (event) => {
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

    const numericValue = Number(value);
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
      });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Unable to save split rule.");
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
          {isEditing ? "Edit Split Rule" : "Create Split Rule"}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          Configure automatic distribution of incoming funds
        </p>
      </div>

      <AuthAlert variant="error" message={error} />

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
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
                ? walletOptions.map((wallet) => (
                    <option key={wallet.id} value={String(wallet.id)}>
                      {wallet.name} (current bal:{" "}
                      {formatNaira(wallet.balance, { decimals: 2 })})
                    </option>
                  ))
                : beneficiaryOptions.map((ben) => (
                    <option key={ben.id} value={String(ben.id)}>
                      {ben.name} ({ben.bankName})
                    </option>
                  ))}
            </select>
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
            placeholder={method === "fixed" ? "e.g ₦30,000" : "e.g 15%"}
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
          />
        </div>

        <AuthSubmitButton
          isLoading={submitting}
          loadingText="Saving rule..."
          disabled={!hasTargets}
          className="mt-2"
        >
          {isEditing ? "Save Split Rule" : "Activate Split Rule"}
        </AuthSubmitButton>
      </form>
    </Modal>
  );
}
