export const DATE_RANGE_OPTIONS = [
  "Dec 01 - Dec 09",
  "Nov 01 - Nov 30",
  "Last 6 Months",
];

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

export const SPLIT_RULE_COLORS = [
  "#33A7F5",
  "#2DD4BF",
  "#1E293B",
  "#0C4A6E",
  "#1D4ED8",
  "#38BDF8",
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
