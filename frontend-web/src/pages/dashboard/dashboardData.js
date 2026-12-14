export const DATE_RANGE_OPTIONS = [
  { id: "7d", shortLabel: "7D", label: "Last 7 Days" },
  { id: "30d", shortLabel: "30D", label: "Last 30 Days" },
  { id: "3m", shortLabel: "3M", label: "Last 3 Months" },
  { id: "6m", shortLabel: "6M", label: "Last 6 Months" },
  { id: "12m", shortLabel: "1Y", label: "Last 12 Months" },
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

export const WALLET_ACCENT_STYLES = {
  green: {
    card: "border-[#D1FADF] bg-[linear-gradient(180deg,#ECFDF3_0%,#FFFFFF_100%)]",
    icon: "bg-[#16A34A] text-white",
  },
  red: {
    card: "border-[#FEE4E2] bg-[linear-gradient(180deg,#FFF1EE_0%,#FFFFFF_100%)]",
    icon: "bg-[#EF4444] text-white",
  },
  purple: {
    card: "border-[#E9D7FE] bg-[linear-gradient(180deg,#F5F0FF_0%,#FFFFFF_100%)]",
    icon: "bg-[#7C3AED] text-white",
  },
  blue: {
    card: "border-[#D1E9FF] bg-[linear-gradient(180deg,#EFF8FF_0%,#FFFFFF_100%)]",
    icon: "bg-[#33A7F5] text-white",
  },
};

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

export function formatCompactNairaTick(value) {
  const numeric = Number(value) || 0;
  if (numeric === 0) return "₦0";
  const sign = numeric < 0 ? "-" : "";
  const abs = Math.abs(numeric);
  if (abs >= 1_000_000) {
    return `${sign}₦${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000) {
    return `${sign}₦${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${sign}₦${Math.round(abs)}`;
}

export function buildRoundedTopRectPath(x, y, width, height, radius = 12) {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  return [
    `M ${x} ${y + height}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `Q ${x + width} ${y} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height}`,
    "Z",
  ].join(" ");
}

export function buildRoundedBottomRectPath(x, y, width, height, radius = 12) {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  return [
    `M ${x} ${y}`,
    `L ${x + width} ${y}`,
    `L ${x + width} ${y + height - r}`,
    `Q ${x + width} ${y + height} ${x + width - r} ${y + height}`,
    `L ${x + r} ${y + height}`,
    `Q ${x} ${y + height} ${x} ${y + height - r}`,
    "Z",
  ].join(" ");
}

export function computeCashFlowAxisScale(series = [], showWallets = true, showBeneficiaries = true) {
  const rawMax = series.reduce((max, pt) => {
    const w = showWallets ? Number(pt.wallets) || 0 : 0;
    const b = showBeneficiaries ? Number(pt.beneficiaries) || 0 : 0;
    return Math.max(max, w, b);
  }, 0);

  if (rawMax <= 0) {
    return {
      maxVal: 65,
      ticks: ["₦65", "₦45", "₦25", "₦0", "-₦25", "-₦45", "-₦65"],
    };
  }

  const rawStep = rawMax / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const niceFactor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  const step = niceFactor * magnitude;
  const maxVal = step * 3;

  return {
    maxVal,
    ticks: [
      formatCompactNairaTick(step * 3),
      formatCompactNairaTick(step * 2),
      formatCompactNairaTick(step),
      "₦0",
      formatCompactNairaTick(-step),
      formatCompactNairaTick(-step * 2),
      formatCompactNairaTick(-step * 3),
    ],
  };
}

export function normalizeWalletName(name) {
  return String(name ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

export function findDuplicateWallet(
  wallets = [],
  rawName = "",
  excludeWalletId = null,
) {
  const normalized = normalizeWalletName(rawName).toLowerCase();
  if (!normalized) return null;
  return (
    (wallets || []).find(
      (wallet) =>
        wallet &&
        (excludeWalletId === null ||
          excludeWalletId === undefined ||
          String(wallet.id) !== String(excludeWalletId)) &&
        normalizeWalletName(wallet.name).toLowerCase() === normalized,
    ) || null
  );
}
