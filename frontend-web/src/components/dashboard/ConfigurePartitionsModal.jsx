import { useEffect, useState } from "react";
import Modal from "../Modal";
import { AuthAlert } from "../auth/AuthFormFields";
import {
  PARTITION_WIZARD_STEPS,
  WALLET_ACCENT_OPTIONS,
  computeRuleMonthlyAmount,
  formatNaira,
} from "../../pages/dashboard/dashboardData";
import { destinationsService } from "../../services/destinationsService";

const PAYDAY_OPTIONS = ["1st", "5th", "15th", "20th", "25th", "28th", "30th"];
const CATEGORIES = [
  "Emergency",
  "Vacation",
  "Investment",
  "Savings",
  "Food & Drinks",
  "Family Support",
  "Rent & Housing",
];
const PRIORITIES = Array.from({ length: 10 }, (_, idx) => idx + 1);

function StepIcon({ stepId }) {
  if (stepId === "income") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path strokeLinecap="round" d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" />
      </svg>
    );
  }
  if (stepId === "link") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M3 18h18M12 4l9 6H3l9-6z" />
      </svg>
    );
  }
  if (stepId === "wallets") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
        <rect x="4" y="9" width="16" height="12" rx="3" />
        <path strokeLinecap="round" d="M8 9V6a4 4 0 018 0v3" />
      </svg>
    );
  }
  if (stepId === "recipients") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path strokeLinecap="round" d="M9 8h6M9 12h6M9 16h4" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
      <circle cx="12" cy="6" r="2.5" />
      <circle cx="6.5" cy="17.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
      <path strokeLinecap="round" d="M10.5 8l-3 7M13.5 8l3 7M9 17.5h6" />
    </svg>
  );
}

function formatCardNumber(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * 5-step guided wizard modal for configuring salary income, linking a payment
 * method, creating a wallet, adding a beneficiary, and activating a split rule.
 */
export default function ConfigurePartitionsModal({
  isOpen,
  banks = [],
  initialSalaryIncome,
  existingWallets = [],
  existingBeneficiaries = [],
  existingRules = [],
  onClose,
  onCreateWallet,
  onSaveBeneficiary,
  onSaveRule,
  onComplete,
}) {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Step 1: Income
  const [employer, setEmployer] = useState(
    initialSalaryIncome?.employer ?? "",
  );
  const [monthlySalary, setMonthlySalary] = useState(
    initialSalaryIncome?.monthlySalary > 0
      ? String(initialSalaryIncome.monthlySalary)
      : "",
  );
  const [expectedPayday, setExpectedPayday] = useState(
    initialSalaryIncome?.expectedPayday ?? "28th",
  );

  // Step 2: Payment Method
  const [paymentType, setPaymentType] = useState("card");
  const [cardNumber, setCardNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [cvv, setCvv] = useState("");
  const [cardPin, setCardPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");

  // Step 3: Wallet
  const [walletName, setWalletName] = useState("");
  const [walletCategory, setWalletCategory] = useState("Emergency");
  const [walletTarget, setWalletTarget] = useState("");
  const [noTarget, setNoTarget] = useState(false);
  const [walletAccent, setWalletAccent] = useState("green");
  const [createdWallet, setCreatedWallet] = useState(null);

  // Step 4: Beneficiary
  const [benBank, setBenBank] = useState("");
  const [benAccount, setBenAccount] = useState("");
  const [benCategory, setBenCategory] = useState("Emergency");
  const [benNarration, setBenNarration] = useState("");
  const [benResolvedName, setBenResolvedName] = useState("");
  const [benResolving, setBenResolving] = useState(false);
  const [benLookupError, setBenLookupError] = useState("");
  const [createdBeneficiary, setCreatedBeneficiary] = useState(null);

  // Step 5: Split Rule
  const [ruleName, setRuleName] = useState("");
  const [rulePriority, setRulePriority] = useState(10);
  const [ruleDestType, setRuleDestType] = useState("wallet");
  const [selectedWalletId, setSelectedWalletId] = useState(
    existingWallets[0]?.id ? String(existingWallets[0].id) : "",
  );
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState(
    existingBeneficiaries[0]?.id ? String(existingBeneficiaries[0].id) : "",
  );
  const [ruleMethod, setRuleMethod] = useState("fixed");
  const [ruleValue, setRuleValue] = useState("");

  useEffect(() => {
    const digits = benAccount.replace(/\D/g, "");
    if (!benBank || digits.length !== 10) return undefined;

    let cancelled = false;
    destinationsService
      .resolveBankAccount({ bankName: benBank, accountNumber: digits })
      .then((res) => {
        if (!cancelled) {
          setBenResolvedName(res?.accountName || "");
          setBenLookupError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBenResolvedName("");
          setBenLookupError(
            err?.message || "Account could not be verified for this bank.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setBenResolving(false);
      });

    return () => {
      cancelled = true;
    };
  }, [benBank, benAccount]);

  const activeAccent =
    WALLET_ACCENT_OPTIONS.find((item) => item.id === walletAccent) ??
    WALLET_ACCENT_OPTIONS[0];

  const walletChoices = createdWallet
    ? [createdWallet, ...existingWallets.filter((w) => w.id !== createdWallet.id)]
    : existingWallets;
  const beneficiaryChoices = createdBeneficiary
    ? [
        createdBeneficiary,
        ...existingBeneficiaries.filter((b) => b.id !== createdBeneficiary.id),
      ]
    : existingBeneficiaries;

  const goStep = (nextStep) => {
    setError("");
    setStep(nextStep);
  };

  const handleStep1Next = (e) => {
    e.preventDefault();
    const parsed = Number(String(monthlySalary).replace(/[^\d.]/g, ""));
    if (!employer.trim()) {
      setError("Please enter your employer name.");
      return;
    }
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError("Monthly salary amount must be greater than zero.");
      return;
    }
    goStep(1);
  };

  const handleStep2Submit = (e) => {
    e.preventDefault();
    if (paymentType === "card") {
      const digits = cardNumber.replace(/\D/g, "");
      if (digits.length < 16) {
        setError("Please enter a valid 16-digit debit card number.");
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(expiryDate.trim())) {
        setError("Enter expiry date in MM/YY format.");
        return;
      }
      if (cvv.replace(/\D/g, "").length < 3) {
        setError("Enter a valid 3-digit CVV.");
        return;
      }
      if (cardPin.replace(/\D/g, "").length < 4) {
        setError("Enter your 4-digit card PIN.");
        return;
      }
    } else {
      if (!bankName) {
        setError("Please select your bank.");
        return;
      }
      if (bankAccountNumber.replace(/\D/g, "").length !== 10) {
        setError("Please enter a valid 10-digit account number.");
        return;
      }
    }
    goStep(2);
  };

  const handleStep3Submit = async (e) => {
    e.preventDefault();
    if (!walletName.trim()) {
      setError("Wallet name is required.");
      return;
    }
    const targetNum = Number(String(walletTarget).replace(/[^\d.]/g, ""));
    if (!noTarget && (Number.isNaN(targetNum) || targetNum <= 0)) {
      setError("Enter a budget target amount or select No Targeted Amount.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const created = await onCreateWallet?.({
        name: walletName.trim(),
        category: walletCategory,
        targetAmount: noTarget ? 0 : targetNum,
        noTarget,
        accent: walletAccent,
      });
      if (created) {
        setCreatedWallet(created);
        setRuleDestType("wallet");
        setSelectedWalletId(String(created.id));
      }
      goStep(3);
    } catch (err) {
      setError(err?.message || "Could not create wallet.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStep4Submit = async (e) => {
    e.preventDefault();
    if (!benBank) {
      setError("Please select a bank name.");
      return;
    }
    if (benAccount.length !== 10) {
      setError("Account number must be exactly 10 digits.");
      return;
    }
    if (!benResolvedName) {
      setError(benLookupError || "Please verify a valid 10-digit bank account.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const savedBen = await onSaveBeneficiary?.({
        name: benResolvedName,
        bankName: benBank,
        accountNumber: benAccount,
        category: benCategory,
        narration: benNarration.trim(),
      });
      if (savedBen) {
        setCreatedBeneficiary(savedBen);
        setSelectedBeneficiaryId(String(savedBen.id));
      }
      goStep(4);
    } catch (err) {
      setError(err?.message || "Could not save beneficiary.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStep5Submit = async (e) => {
    e.preventDefault();
    const salaryNum = Number(String(monthlySalary).replace(/[^\d.]/g, "")) || 0;

    setSubmitting(true);
    setError("");
    try {
      const hasRuleInput = ruleName.trim() || ruleValue;
      if (hasRuleInput) {
        if (!ruleName.trim()) {
          setError("Rule name is required.");
          setSubmitting(false);
          return;
        }
        if (ruleDestType === "wallet" && !selectedWalletId) {
          setError("Select a wallet for this rule or create one in Step 3.");
          setSubmitting(false);
          return;
        }
        if (ruleDestType === "beneficiary" && !selectedBeneficiaryId) {
          setError("Select a beneficiary for this rule or add one in Step 4.");
          setSubmitting(false);
          return;
        }

        const numericVal = Number(ruleValue);
        if (Number.isNaN(numericVal) || numericVal <= 0) {
          setError("Enter an allocation amount or percentage greater than zero.");
          setSubmitting(false);
          return;
        }
        if (ruleMethod === "percentage" && numericVal > 100) {
          setError("Percentage allocation cannot exceed 100%.");
          setSubmitting(false);
          return;
        }

        if (salaryNum > 0) {
          const activeAllocated = existingRules
            .filter((r) => r.status === "active")
            .reduce((sum, r) => sum + computeRuleMonthlyAmount(r, salaryNum), 0);
          const projected =
            ruleMethod === "percentage"
              ? Math.round((salaryNum * numericVal) / 100)
              : numericVal;

          if (projected > Math.max(0, salaryNum - activeAllocated)) {
            setError(
              `Exceeds unallocated salary balance (${formatNaira(Math.max(0, salaryNum - activeAllocated), { decimals: 0 })} available).`,
            );
            setSubmitting(false);
            return;
          }
        }

        await onSaveRule?.({
          name: ruleName.trim(),
          priority: Number(rulePriority),
          destinationType: ruleDestType,
          walletId: ruleDestType === "wallet" ? Number(selectedWalletId) : null,
          beneficiaryId:
            ruleDestType === "beneficiary"
              ? Number(selectedBeneficiaryId)
              : null,
          method: ruleMethod,
          value: numericVal,
        });
      }

      if (salaryNum > 0 && employer.trim()) {
        await onComplete?.({
          salaryUpdates: {
            employer: employer.trim(),
            monthlySalary: salaryNum,
            expectedPayday,
          },
          paymentMethod:
            paymentType === "bank" && bankName
              ? {
                  type: "bank",
                  provider: bankName,
                  last4: bankAccountNumber.slice(-4),
                }
              : cardNumber
                ? {
                    type: "card",
                    provider: "Debit Card",
                    last4: cardNumber.replace(/\D/g, "").slice(-4),
                  }
                : null,
        });
      }
      onClose?.();
    } catch (err) {
      setError(err?.message || "Could not complete partition setup.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Configure your Salary Partitions"
      className="max-w-[540px] p-6 sm:p-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_at_top,rgba(148,163,184,0.14),transparent_72%)]"
      />

      <div className="relative text-center">
        <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
          Configure your Salary Partitions
        </h2>
        <p className="mt-1 text-xs text-[#667085]">
          Complete 5 steps to activate automated payroll distribution.
        </p>
      </div>

      {/* 5-Step Icon Stepper */}
      <ol
        aria-label="Configuration progress"
        className="relative mt-5 grid grid-cols-5 items-start gap-1 text-center"
      >
        {PARTITION_WIZARD_STEPS.map((item, idx) => {
          const isCompleted = idx < step;
          const isActive = idx === step;
          const isHighlighted = isCompleted || isActive;

          return (
            <li key={item.id} className="relative flex flex-col items-center">
              {idx < PARTITION_WIZARD_STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className="absolute left-[calc(50%+18px)] right-[calc(-50%+18px)] top-4.5 flex items-center"
                >
                  <div
                    className={`h-[1.5px] w-full ${
                      idx < step ? "bg-[#33A7F5]" : "bg-[#EAECF0]"
                    }`}
                  />
                  {idx === step && (
                    <span className="absolute right-0 h-2 w-2 rounded-full bg-[#33A7F5]" />
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!isCompleted || submitting}
                onClick={() => isCompleted && goStep(idx)}
                className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  isHighlighted
                    ? "border-[#BAE6FD] bg-[#E0F2FE] text-[#33A7F5]"
                    : "border-[#EAECF0] bg-[#F9FAFB] text-[#98A2B3]"
                } ${isCompleted ? "cursor-pointer hover:bg-[#BAE6FD]/60" : "cursor-default"}`}
              >
                <StepIcon stepId={item.id} />
              </button>

              <span
                className={`mt-1.5 text-[11px] font-medium ${
                  isHighlighted ? "text-[#101828]" : "text-[#667085]"
                }`}
              >
                {item.title}
              </span>
              <span className="hidden sm:block text-[10px] text-[#98A2B3]">
                {item.subtitle}
              </span>
            </li>
          );
        })}
      </ol>

      <AuthAlert variant="error" message={error} />

      {/* STEP 1: SALARY INCOME SOURCE */}
      {step === 0 && (
        <form onSubmit={handleStep1Next} noValidate className="mt-5 space-y-4">
          <h3 className="text-sm font-medium text-[#101828]">
            Salary Income Source
          </h3>

          <div>
            <label
              htmlFor="wizard-employer"
              className="mb-1.5 block text-xs text-[#475467]"
            >
              Employer
            </label>
            <input
              id="wizard-employer"
              type="text"
              value={employer}
              onChange={(e) => {
                setEmployer(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. Acme Technologies"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wizard-salary"
                className="mb-1.5 block text-xs text-[#475467]"
              >
                Monthly Salary Amount
              </label>
              <div className="flex items-center rounded-xl border border-gray-200 px-3.5 focus-within:border-[#33A7F5] focus-within:ring-2 focus-within:ring-[#33A7F5]/20">
                <span className="mr-1 text-sm text-[#667085]">₦</span>
                <input
                  id="wizard-salary"
                  type="number"
                  min="0"
                  placeholder="e.g. 500000"
                  value={monthlySalary}
                  onChange={(e) => {
                    setMonthlySalary(e.target.value);
                    if (error) setError("");
                  }}
                  className="w-full py-2.5 text-sm text-[#101828] outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="wizard-payday"
                className="mb-1.5 block text-xs text-[#475467]"
              >
                Expected Payday Day of Month
              </label>
              <select
                id="wizard-payday"
                value={expectedPayday}
                onChange={(e) => setExpectedPayday(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
              >
                {PAYDAY_OPTIONS.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => goStep(1)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Skip
            </button>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
            >
              Next
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: ADD A PAYMENT METHOD */}
      {step === 1 && (
        <form onSubmit={handleStep2Submit} noValidate className="mt-5 space-y-4">
          <h3 className="text-sm font-medium text-[#101828]">
            Add a payment method
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                id: "card",
                title: "Link a debit card",
                desc: "Verify your card with a one time charge of ₦100. It is added to your remaining balance.",
              },
              {
                id: "bank",
                title: "Link a bank account",
                desc: "Set up a direct debit so you can add money straight from your bank account.",
              },
            ].map((option) => {
              const selected = paymentType === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setPaymentType(option.id);
                    setError("");
                  }}
                  aria-pressed={selected}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    selected
                      ? "border-[#101828] ring-1 ring-[#101828]"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold text-[#101828]">
                      {option.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#667085]">
                      {option.desc}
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

          {paymentType === "card" ? (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="wizard-card-number"
                  className="mb-1.5 block text-xs text-[#475467]"
                >
                  Enter Card number
                </label>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 flex items-center"
                  >
                    <span className="h-4 w-4 rounded-full bg-[#EB001B]/90" />
                    <span className="-ml-1.5 h-4 w-4 rounded-full bg-[#F79E1B]/90" />
                  </span>
                  <input
                    id="wizard-card-number"
                    type="text"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => {
                      setCardNumber(formatCardNumber(e.target.value));
                      if (error) setError("");
                    }}
                    placeholder="e.g 1234 5678 9012 3456"
                    className="w-full rounded-xl border border-gray-200 py-2.5 pl-12 pr-3.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="wizard-card-expiry"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Expiry Date
                  </label>
                  <input
                    id="wizard-card-expiry"
                    type="text"
                    maxLength={5}
                    value={expiryDate}
                    onChange={(e) => {
                      setExpiryDate(e.target.value);
                      if (error) setError("");
                    }}
                    placeholder="e.g 06/27"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wizard-card-cvv"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    CVV
                  </label>
                  <input
                    id="wizard-card-cvv"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={cvv}
                    onChange={(e) => {
                      setCvv(e.target.value.replace(/\D/g, ""));
                      if (error) setError("");
                    }}
                    placeholder="e.g 123"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wizard-card-pin"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Enter card PIN
                  </label>
                  <div className="relative">
                    <input
                      id="wizard-card-pin"
                      type={showPin ? "text" : "password"}
                      inputMode="numeric"
                      maxLength={4}
                      value={cardPin}
                      onChange={(e) => {
                        setCardPin(e.target.value.replace(/\D/g, ""));
                        if (error) setError("");
                      }}
                      placeholder="e.g 1234"
                      className="w-full rounded-xl border border-gray-200 py-2.5 pl-3 pr-8 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? "Hide PIN" : "Show PIN"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        <circle cx="12" cy="12" r="2.5" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="wizard-bank-select"
                  className="mb-1.5 block text-xs text-[#475467]"
                >
                  Select your bank
                </label>
                <select
                  id="wizard-bank-select"
                  value={bankName}
                  onChange={(e) => {
                    setBankName(e.target.value);
                    if (error) setError("");
                  }}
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

              <div>
                <label
                  htmlFor="wizard-bank-account"
                  className="mb-1.5 block text-xs text-[#475467]"
                >
                  What&apos;s your account number
                </label>
                <input
                  id="wizard-bank-account"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={bankAccountNumber}
                  onChange={(e) => {
                    setBankAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10));
                    if (error) setError("");
                  }}
                  placeholder="e.g 0123456789"
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => goStep(2)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Skip
            </button>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
            >
              {paymentType === "card" ? "Link Card" : "Link Bank Account"}
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: CREATE FIRST WALLET */}
      {step === 2 && (
        <form onSubmit={handleStep3Submit} noValidate className="mt-5 space-y-4">
          <h3 className="text-sm font-medium text-[#101828]">
            Create First Wallet
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wizard-wallet-name"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Wallet Name <span className="text-[#33A7F5]">*</span>
              </label>
              <input
                id="wizard-wallet-name"
                type="text"
                disabled={submitting}
                value={walletName}
                onChange={(e) => {
                  setWalletName(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g Children school fees"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <div>
              <label
                htmlFor="wizard-wallet-category"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Select Category
              </label>
              <select
                id="wizard-wallet-category"
                disabled={submitting}
                value={walletCategory}
                onChange={(e) => setWalletCategory(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="wizard-wallet-target"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Budget Target Amount (₦)
              </label>
              <input
                id="wizard-wallet-target"
                type="number"
                min="0"
                disabled={noTarget || submitting}
                value={noTarget ? "" : walletTarget}
                onChange={(e) => {
                  setWalletTarget(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g ₦1,500,000"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 disabled:bg-gray-50"
              />
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#475467] cursor-pointer">
                <input
                  type="checkbox"
                  checked={noTarget}
                  disabled={submitting}
                  onChange={(e) => {
                    setNoTarget(e.target.checked);
                    if (error) setError("");
                  }}
                  className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                />
                <span>No Targeted Amount</span>
              </label>
            </div>

            <div>
              <label
                htmlFor="wizard-wallet-accent"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Accent Color
              </label>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 h-4 w-4 rounded-full"
                  style={{ backgroundColor: activeAccent.swatch }}
                />
                <select
                  id="wizard-wallet-accent"
                  disabled={submitting}
                  value={walletAccent}
                  onChange={(e) => setWalletAccent(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
                >
                  {WALLET_ACCENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => goStep(1)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Go Back
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => goStep(3)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#667085] transition hover:bg-gray-50 cursor-pointer"
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Saving..." : "Next"}
            </button>
          </div>
        </form>
      )}

      {/* STEP 4: CREATE FIRST RECIPIENT/BENEFICIARY */}
      {step === 3 && (
        <form onSubmit={handleStep4Submit} noValidate className="mt-5 space-y-4">
          <h3 className="text-sm font-medium text-[#101828]">
            Create First Recipient/Beneficiary
          </h3>

          <div>
            <label
              htmlFor="wizard-ben-bank"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Bank Name <span className="text-[#33A7F5]">*</span>
            </label>
            <select
              id="wizard-ben-bank"
              disabled={submitting}
              value={benBank}
              onChange={(e) => {
                const next = e.target.value;
                setBenBank(next);
                setBenLookupError("");
                if (error) setError("");
                if (next && benAccount.length === 10) {
                  setBenResolving(true);
                  setBenResolvedName("");
                } else {
                  setBenResolving(false);
                  setBenResolvedName("");
                }
              }}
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

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wizard-ben-account"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Account Number (10 Digits)
              </label>
              <input
                id="wizard-ben-account"
                type="text"
                inputMode="numeric"
                maxLength={10}
                disabled={submitting}
                value={benAccount}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
                  setBenAccount(digits);
                  setBenLookupError("");
                  if (error) setError("");
                  if (benBank && digits.length === 10) {
                    setBenResolving(true);
                    setBenResolvedName("");
                  } else {
                    setBenResolving(false);
                    setBenResolvedName("");
                  }
                }}
                placeholder="e.g 1234567898"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
              {benResolving && (
                <p className="mt-1.5 text-xs text-[#667085]">
                  Resolving account name...
                </p>
              )}
              {!benResolving && benResolvedName && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
                  <span>{benResolvedName}</span>
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#16A34A] text-[9px] text-white">
                    ✓
                  </span>
                </p>
              )}
              {!benResolving && benLookupError && (
                <p className="mt-1.5 text-xs text-red-600">{benLookupError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="wizard-ben-category"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Select Category
              </label>
              <select
                id="wizard-ben-category"
                disabled={submitting}
                value={benCategory}
                onChange={(e) => setBenCategory(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="wizard-ben-narration"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Payment Narration / Reference Note (optional)
            </label>
            <input
              id="wizard-ben-narration"
              type="text"
              disabled={submitting}
              value={benNarration}
              onChange={(e) => setBenNarration(e.target.value)}
              placeholder="e.g., payment for rent"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => goStep(2)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Go Back
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => goStep(4)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#667085] transition hover:bg-gray-50 cursor-pointer"
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={submitting || benResolving}
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Saving..." : "Create Split Rule"}
            </button>
          </div>
        </form>
      )}

      {/* STEP 5: CREATE FIRST SPLIT RULE */}
      {step === 4 && (
        <form onSubmit={handleStep5Submit} noValidate className="mt-5 space-y-4">
          <h3 className="text-sm font-medium text-[#101828]">
            Create First Split Rule
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label
                htmlFor="wizard-rule-name"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Rule Name <span className="text-[#33A7F5]">*</span>
              </label>
              <input
                id="wizard-rule-name"
                type="text"
                disabled={submitting}
                value={ruleName}
                onChange={(e) => {
                  setRuleName(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g Rent & Utilities"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="wizard-rule-priority"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Priority
              </label>
              <select
                id="wizard-rule-priority"
                disabled={submitting}
                value={rulePriority}
                onChange={(e) => setRulePriority(Number(e.target.value))}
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
                  sub: "Internal budget, savings acc...",
                },
                {
                  id: "beneficiary",
                  title: "Send to Beneficiary",
                  sub: "External bank payout",
                },
              ].map((opt) => {
                const selected = ruleDestType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setRuleDestType(opt.id);
                      if (opt.id === "wallet" && walletChoices[0]) {
                        setSelectedWalletId(String(walletChoices[0].id));
                      } else if (opt.id === "beneficiary" && beneficiaryChoices[0]) {
                        setSelectedBeneficiaryId(String(beneficiaryChoices[0].id));
                      }
                    }}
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
                        {opt.sub}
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
              htmlFor="wizard-rule-dest"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              {ruleDestType === "wallet"
                ? "Select Wallet"
                : "Select Beneficiary"}{" "}
              <span className="text-[#33A7F5]">*</span>
            </label>
            <select
              id="wizard-rule-dest"
              disabled={submitting}
              value={
                ruleDestType === "wallet"
                  ? selectedWalletId
                  : selectedBeneficiaryId
              }
              onChange={(e) => {
                if (ruleDestType === "wallet") {
                  setSelectedWalletId(e.target.value);
                } else {
                  setSelectedBeneficiaryId(e.target.value);
                }
              }}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
            >
              {ruleDestType === "wallet" ? (
                walletChoices.length === 0 ? (
                  <option value="">No wallet created yet</option>
                ) : (
                  walletChoices.map((w) => (
                    <option key={w.id} value={String(w.id)}>
                      {w.name} (current bal: {formatNaira(w.balance, { decimals: 2 })})
                    </option>
                  ))
                )
              ) : beneficiaryChoices.length === 0 ? (
                <option value="">No beneficiary added yet</option>
              ) : (
                beneficiaryChoices.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name} ({b.bankName})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#344054]">
              Allocation Method &amp; Value{" "}
              <span className="text-[#33A7F5]">*</span>
            </p>
            <div className="mb-2.5 inline-flex rounded-xl bg-[#F2F4F7] p-1">
              {[
                { id: "fixed", label: "Fix Amount (₦)" },
                { id: "percentage", label: "Percentage (%)" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setRuleMethod(m.id);
                    if (error) setError("");
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs transition cursor-pointer ${
                    ruleMethod === m.id
                      ? "bg-white font-medium text-[#101828] shadow-xs"
                      : "text-[#667085] hover:text-[#101828]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <input
              type="number"
              min="1"
              step="any"
              disabled={submitting}
              value={ruleValue}
              onChange={(e) => {
                setRuleValue(e.target.value);
                if (error) setError("");
              }}
              placeholder={ruleMethod === "fixed" ? "e.g ₦30,000" : "e.g 15%"}
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? "Activating setup..."
              : "Complete Setup & Launch Dashboard"}
          </button>
        </form>
      )}
    </Modal>
  );
}
