import { useState } from "react";
import Modal from "../../Modal";
import { AuthAlert, AuthSubmitButton } from "../../auth/AuthFormFields";
import {
  AVAILABLE_BENEFICIARIES,
  AVAILABLE_WALLETS,
  computeRuleMonthlyAmount,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";

const PRIORITIES = Array.from({ length: 10 }, (_, idx) => idx + 1);

/**
 * Reusable modal for creating or editing a split rule with live allocation constraint validation.
 */
export default function SplitRuleModal({
  isOpen,
  initialRule,
  existingRules = [],
  walletOptions,
  beneficiaryOptions,
  monthlySalary = 0,
  onClose,
  onSave,
}) {
  const isEditing = Boolean(initialRule?.id);
  const resolvedWallets =
    walletOptions?.length > 0
      ? walletOptions.map((w) => ({
          id: w.id,
          label: w.name ?? w.label,
          balance: w.balance ?? 0,
        }))
      : AVAILABLE_WALLETS;
  const resolvedBeneficiaries =
    beneficiaryOptions?.length > 0
      ? beneficiaryOptions.map((b) => ({
          id: b.id,
          label: b.bankName ? `${b.name} (${b.bankName})` : b.label,
        }))
      : AVAILABLE_BENEFICIARIES;

  const [name, setName] = useState(initialRule?.name ?? "");
  const [priority, setPriority] = useState(initialRule?.priority ?? 10);
  const [destinationType, setDestinationType] = useState(
    initialRule?.destinationType ?? "wallet",
  );
  const [destination, setDestination] = useState(
    initialRule?.destination ??
      `${resolvedWallets[0].label} (wallet)`,
  );
  const [method, setMethod] = useState(initialRule?.method ?? "fixed");
  const [value, setValue] = useState(
    initialRule?.value !== undefined ? String(initialRule.value) : "",
  );
  const [error, setError] = useState("");

  const otherAllocated = existingRules
    .filter((r) => r.status === "active" && r.id !== initialRule?.id)
    .reduce((sum, r) => sum + computeRuleMonthlyAmount(r, monthlySalary), 0);

  const remainingBudget = Math.max(0, monthlySalary - otherAllocated);
  const remainingPercent =
    monthlySalary > 0
      ? Math.max(0, Math.round((remainingBudget / monthlySalary) * 100))
      : 0;

  const handleDestinationTypeChange = (nextType) => {
    setDestinationType(nextType);
    if (nextType === "wallet") {
      setDestination(`${resolvedWallets[0].label} (wallet)`);
    } else {
      setDestination(resolvedBeneficiaries[0].label);
    }
    if (error) setError("");
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Rule name is required.");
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

    onSave?.({
      id: initialRule?.id,
      name: name.trim(),
      priority: Number(priority),
      destinationType,
      destination,
      method,
      value: numericValue,
    });
    onClose?.();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isEditing ? "Edit Split Rule" : "Create Split Rule"}
      className="max-w-[490px] p-6 sm:p-7"
    >
      {/* Subtle Top Header Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(ellipse_at_top,rgba(148,163,184,0.14),transparent_72%)]"
      />

      <div className="relative text-center">
        <h2 className="text-xl font-semibold text-[#101828]">
          {isEditing ? "Edit Split Rule" : "Create Split Rule"}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          Configure automatic distribution of incoming funds according to your
          baseline
        </p>
      </div>

      <AuthAlert variant="error" message={error} />

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        {/* Rule Name + Priority */}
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
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g Payment for gbese"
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

        {/* Destination Type */}
        <div>
          <p className="mb-1.5 text-xs font-medium text-[#344054]">
            Destination Type <span className="text-[#33A7F5]">*</span>
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleDestinationTypeChange("wallet")}
              aria-pressed={destinationType === "wallet"}
              className={`flex items-start justify-between rounded-xl border p-3 text-left transition cursor-pointer ${
                destinationType === "wallet"
                  ? "border-[#101828] ring-1 ring-[#101828]"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#101828]">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <rect x="3" y="6" width="18" height="13" rx="2" />
                    <path d="M16 12h2" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#101828]">
                    Move to Wallet
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667085] line-clamp-1">
                    Internal budget, savings acc...
                  </p>
                </div>
              </div>
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  destinationType === "wallet"
                    ? "border-[#101828]"
                    : "border-gray-200"
                }`}
              >
                {destinationType === "wallet" && (
                  <span className="h-2 w-2 rounded-full bg-[#101828]" />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleDestinationTypeChange("beneficiary")}
              aria-pressed={destinationType === "beneficiary"}
              className={`flex items-start justify-between rounded-xl border p-3 text-left transition cursor-pointer ${
                destinationType === "beneficiary"
                  ? "border-[#101828] ring-1 ring-[#101828]"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#344054]">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
                  </svg>
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#101828]">
                    Send to Beneficiary
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667085]">
                    External bank payout
                  </p>
                </div>
              </div>
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  destinationType === "beneficiary"
                    ? "border-[#101828]"
                    : "border-gray-200"
                }`}
              >
                {destinationType === "beneficiary" && (
                  <span className="h-2 w-2 rounded-full bg-[#101828]" />
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Select Wallet / Beneficiary */}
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
          <select
            id="split-rule-destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
          >
            {destinationType === "wallet"
              ? resolvedWallets.map((wallet) => {
                  const optionValue = `${wallet.label} (wallet)`;
                  return (
                    <option key={wallet.id} value={optionValue}>
                      {wallet.label} (current bal:{" "}
                      {formatNaira(wallet.balance, { decimals: 2 })})
                    </option>
                  );
                })
              : resolvedBeneficiaries.map((ben) => (
                  <option key={ben.id} value={ben.label}>
                    {ben.label}
                  </option>
                ))}
          </select>
        </div>

        {/* Allocation Method & Value */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="split-rule-value"
              className="text-xs font-medium text-[#344054]"
            >
              Allocation Method &amp; Value{" "}
              <span className="text-[#33A7F5]">*</span>
            </label>
            <span className="text-[11px] text-[#667085]">
              Available: {formatNaira(remainingBudget, { decimals: 0 })} (
              {remainingPercent}%)
            </span>
          </div>

          <div className="mb-2.5 inline-flex rounded-xl bg-[#F2F4F7] p-1">
            {[
              { id: "fixed", label: "Fix Amount (₦)" },
              { id: "percentage", label: "Percentage (%)" },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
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
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError("");
            }}
            placeholder={method === "fixed" ? "e.g ₦30,000" : "e.g 15%"}
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
          />
        </div>

        <AuthSubmitButton className="mt-2">
          {isEditing ? "Save Split Rule" : "Activate Split Rule"}
        </AuthSubmitButton>
      </form>
    </Modal>
  );
}
