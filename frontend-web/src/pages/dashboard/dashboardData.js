export const DATE_RANGE_OPTIONS = [
  { id: "30d", label: "Last 30 Days" },
  { id: "3m", label: "Last 3 Months" },
  { id: "6m", label: "Last 6 Months" },
  { id: "12m", label: "Last 12 Months" },
];

function getDayOrdinal(day) {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export const PAYDAY_OPTIONS = Array.from({ length: 31 }, (_, idx) =>
  getDayOrdinal(idx + 1),
);

export const KYC_STATUS_META = {
  not_started: {
    label: "Not started",
    tone: "bg-[#F2F4F7] text-[#344054] border-[#EAECF0]",
    nextStep: "Complete identity verification to unlock financial splits.",
  },
  in_progress: {
    label: "In progress",
    tone: "bg-[#EFF8FF] text-[#0B5A91] border-[#D1E9FF]",
    nextStep: "Resume your remaining KYC verification step.",
  },
  pending_review: {
    label: "Pending review",
    tone: "bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]",
    nextStep: "Your documents are under compliance review.",
  },
  action_required: {
    label: "Action required",
    tone: "bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]",
    nextStep: "Updated identity information is required to continue.",
  },
  approved: {
    label: "Approved",
    tone: "bg-[#ECFDF3] text-[#027A48] border-[#D1FADF]",
    nextStep: "Full financial features and salary collection account are unlocked.",
  },
  rejected: {
    label: "Rejected",
    tone: "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]",
    nextStep: "Re-submit valid identity documents or contact support.",
  },
  reverification_required: {
    label: "Re-verification required",
    tone: "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]",
    nextStep: "Complete identity re-verification to restore financial execution.",
  },
};

export const ONBOARDING_STEPS = [
  { id: "profile", label: "Profile Basics" },
  { id: "identity", label: "Identity Verification" },
  { id: "liveness", label: "Biometrics Liveness" },
];

export const PARTITION_WIZARD_STEPS = [
  { id: "income", title: "Income", subtitle: "Salary Info" },
  { id: "link", title: "Link Account", subtitle: "Payroll Source" },
  { id: "wallets", title: "Wallets", subtitle: "Savings Pocket" },
  { id: "recipients", title: "Recipients", subtitle: "Beneficiary" },
  { id: "rules", title: "Rules", subtitle: "Split Strategy" },
];

export const WALLET_ACCENT_OPTIONS = [
  { id: "green", label: "Green", swatch: "#16A34A" },
  { id: "red", label: "Coral Red", swatch: "#EF4444" },
  { id: "purple", label: "Purple", swatch: "#7C3AED" },
  { id: "blue", label: "Sky Blue", swatch: "#33A7F5" },
];

export function maskAccountNumber(accountNumber) {
  const clean = String(accountNumber || "");
  if (!clean) return "Pending KYC";
  if (clean.length <= 4) return clean;
  return `*****${clean.slice(-4)}`;
}

export function formatNaira(amount, { decimals = 1 } = {}) {
  const numeric = Number(amount) || 0;
  return `₦${numeric.toLocaleString("en-NG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function computeRuleMonthlyAmount(rule, monthlySalary) {
  const salary = Number(monthlySalary) || 0;
  const val = Number(rule.value) || 0;
  if (rule.method === "percentage") {
    return Math.round((salary * val) / 100);
  }
  return val;
}

export function computeSplitSummary(rules, monthlySalary) {
  const salary = Math.max(0, Number(monthlySalary) || 0);
  const activeRules = rules.filter((rule) => rule.status === "active");
  const allocated = activeRules.reduce(
    (sum, rule) => sum + computeRuleMonthlyAmount(rule, salary),
    0,
  );
  const remainder = Math.max(0, salary - allocated);
  const overAllocatedBy = Math.max(0, allocated - salary);
  const allocationPercent =
    salary > 0 ? Math.min(100, Math.round((allocated / salary) * 100)) : 0;

  return {
    salary,
    allocated,
    remainder,
    overAllocatedBy,
    allocationPercent,
    activeRules,
  };
}
