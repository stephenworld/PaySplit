export const DEFAULT_USER = {
  firstName: "Stephen",
  lastName: "Adewale",
  email: "buildwithstephen@gmail.com",
  dialCode: "+234",
  phone: "903 0094 270",
  tier: "Tier 2",
  accountId: "USER0842196",
  memberSince: "January 2024",
  maskedAccountNumber: "*****2345",
  accountNumber: "1029384756",
  bankName: "Providus Bank / PaySplit",
  avatarInitials: "SA",
  avatarUrl: "",
  passwordLastUpdated: "24.04.2024",
};

export const INITIAL_SALARY_INCOME = {
  employer: "Talent Nation",
  currency: "NGN",
  monthlySalary: 1500000,
  expectedPayday: "28th",
};

export const INITIAL_NOTIFICATION_PREFS = {
  push: [
    {
      id: "push-salary-inflow",
      label: "Salary deposit & inflow confirmations",
      enabled: true,
    },
    {
      id: "push-split-executed",
      label: "Automated split execution summaries",
      enabled: true,
    },
    {
      id: "push-failed-transfer",
      label: "Failed payout & retry alerts",
      enabled: true,
    },
    {
      id: "push-weekly-digest",
      label: "Weekly vault & savings milestone reminders",
      enabled: false,
    },
  ],
  sms: [
    {
      id: "sms-salary-inflow",
      label: "Instant SMS when monthly salary lands",
      enabled: true,
    },
    {
      id: "sms-security-otp",
      label: "Login & high-value transfer security alerts",
      enabled: true,
    },
    {
      id: "sms-failed-transfer",
      label: "Urgent SMS notice on failed bank payouts",
      enabled: false,
    },
    {
      id: "sms-monthly-summary",
      label: "End-of-month split balance summary",
      enabled: false,
    },
  ],
  email: [
    {
      id: "email-monthly-statement",
      label: "Monthly PDF & CSV statement delivery",
      enabled: true,
    },
    {
      id: "email-rule-updates",
      label: "Split rule creation & modification receipts",
      enabled: true,
    },
    {
      id: "email-security-alerts",
      label: "Password & KYC verification status emails",
      enabled: true,
    },
    {
      id: "email-product-updates",
      label: "Product announcements & feature guides",
      enabled: false,
    },
  ],
};

export const PROFILE_WALLET_PREVIEW = [
  {
    id: "wallet-dec-trip",
    name: "Dec Trip Fund",
    category: "Vacation",
    balance: 220000,
    tone: "emerald",
  },
  {
    id: "wallet-emergency",
    name: "Emergency Buffer",
    category: "Emergency",
    balance: 220000,
    tone: "coral",
  },
  {
    id: "wallet-wealth",
    name: "Wealth Pocket",
    category: "Investment",
    balance: 220000,
    tone: "violet",
  },
];

export const AVAILABLE_BENEFICIARIES = [
  { id: "ben-funke", label: "Mrs. Funke Adebayo (GTBank)" },
  { id: "ben-folashade", label: "Mrs. Folashade Adebayo (Zenith Bank)" },
  { id: "ben-glory", label: "Glory Adebayo (Access Bank)" },
  { id: "ben-ikedc", label: "Ikeja Electric Distribution (IKEDC)" },
];

export const AVAILABLE_WALLETS = [
  { id: "wal-rent", label: "Rent & Housing", balance: 0 },
  { id: "wal-emergency", label: "Emergency Buffer", balance: 220000 },
  { id: "wal-tax", label: "Tax & Compliance Reserve", balance: 0 },
  { id: "wal-trip", label: "Dec Trip Fund", balance: 220000 },
  { id: "wal-wealth", label: "Wealth Pocket", balance: 220000 },
];

export const NIGERIAN_BANKS = [
  "Access Bank",
  "Zenith Bank PLC",
  "GTBank",
  "Providus Bank",
  "United Bank for Africa (UBA)",
  "First Bank of Nigeria",
];

export const WALLET_ACCENT_OPTIONS = [
  { id: "green", label: "Green", swatch: "#16A34A" },
  { id: "red", label: "Coral Red", swatch: "#EF4444" },
  { id: "purple", label: "Purple", swatch: "#7C3AED" },
  { id: "blue", label: "Sky Blue", swatch: "#33A7F5" },
];

export const INITIAL_DESTINATION_WALLETS = [
  {
    id: "dest-wal-trip",
    name: "Dec Trip Fund",
    category: "Vacation",
    balance: 220000,
    totalAllocated: 2610000,
    totalMovedBack: 1000000,
    targetAmount: 1500000,
    progressPercent: 30,
    accent: "green",
    createdAt: "Dec 23 2026",
    linkedRulePercent: 20,
    lastModified: "Nov, 21 2025",
  },
  {
    id: "dest-wal-emergency",
    name: "Emergency Buffer",
    category: "Emergency",
    balance: 220000,
    totalAllocated: 1850000,
    totalMovedBack: 320000,
    targetAmount: 1500000,
    progressPercent: 75,
    accent: "red",
    createdAt: "Dec 23 2026",
    linkedRulePercent: 15,
    lastModified: "Nov, 21 2025",
  },
  {
    id: "dest-wal-wealth",
    name: "Wealth Pocket",
    category: "Investment",
    balance: 220000,
    totalAllocated: 1940000,
    totalMovedBack: 0,
    targetAmount: 1500000,
    progressPercent: 90,
    accent: "purple",
    createdAt: "Dec 23 2026",
    linkedRulePercent: 15,
    lastModified: "Nov, 21 2025",
  },
];

export const INITIAL_BENEFICIARIES = [
  {
    id: "dest-ben-1",
    name: "Funke Adebayo",
    bankName: "Zenith Bank PLC",
    accountNumber: "1029384857",
    category: "Food & Drinks",
    nextSplit: "Nov 25th",
    status: "active",
    totalAllocated: 2610000,
    linkedRulePercent: 20,
    lastModified: "Nov, 21 2025",
    narration: "Monthly household & food allowance transfer.",
  },
  {
    id: "dest-ben-2",
    name: "Glory Adebayo",
    bankName: "Access Bank",
    accountNumber: "0049281742",
    category: "Family Support",
    nextSplit: "Nov 25th",
    status: "active",
    totalAllocated: 1440000,
    linkedRulePercent: 12,
    lastModified: "Nov, 21 2025",
    narration: "Monthly family support and upkeep transfer.",
  },
  {
    id: "dest-ben-3",
    name: "Folashade Adebayo",
    bankName: "GTBank",
    accountNumber: "0192837465",
    category: "Food & Drinks",
    nextSplit: "Nov 25th",
    status: "active",
    totalAllocated: 960000,
    linkedRulePercent: 10,
    lastModified: "Nov, 14 2025",
    narration: "Monthly stipend transfer.",
  },
  {
    id: "dest-ben-4",
    name: "Ikeja Electric (IKEDC)",
    bankName: "Providus Bank",
    accountNumber: "4482019384",
    category: "Utilities",
    nextSplit: "Nov 25th",
    status: "paused",
    totalAllocated: 550000,
    linkedRulePercent: 8,
    lastModified: "Oct, 28 2025",
    narration: "Prepaid meter electricity allocation.",
  },
];

const MOCK_RESOLVED_NAMES = [
  "Ali Dabbs",
  "Funke Adebayo",
  "Chinedu Okafor",
  "Amina Yusuf",
  "Tunde Bakare",
];

export function resolveBankAccountName(bankName, accountNumber) {
  const digits = String(accountNumber || "").replace(/\D/g, "");
  if (!bankName || digits.length !== 10) return null;
  if (digits === "1234567898") return "Ali Dabbs";
  const index = Number(digits.slice(-2)) % MOCK_RESOLVED_NAMES.length;
  return MOCK_RESOLVED_NAMES[index];
}

export function maskAccountNumber(accountNumber) {
  const clean = String(accountNumber || "");
  if (clean.length <= 4) return clean;
  return `*****${clean.slice(-4)}`;
}

export const SPLIT_RULE_COLORS = [
  "#33A7F5",
  "#2DD4BF",
  "#1E293B",
  "#0C4A6E",
  "#1D4ED8",
  "#38BDF8",
];

export const INITIAL_SPLIT_RULES = [
  {
    id: "rule-emergency",
    name: "Emergency Fund",
    destination: "Emergency Fund (wallet)",
    destinationType: "wallet",
    priority: 1,
    method: "percentage",
    value: 15,
    dateCreated: "Nov 21, 2025 | 12:00PM",
    status: "active",
    color: "#33A7F5",
  },
  {
    id: "rule-rent",
    name: "Annual Rent Vault",
    destination: "Annual Rent Vault (wallet)",
    destinationType: "wallet",
    priority: 2,
    method: "percentage",
    value: 15,
    dateCreated: "Nov 21, 2025 | 12:00PM",
    status: "active",
    color: "#2DD4BF",
  },
  {
    id: "rule-mother",
    name: "Mother's Monthly Allowance",
    destination: "Mrs. Funke Adebayo (GTBank)",
    destinationType: "beneficiary",
    priority: 3,
    method: "fixed",
    value: 120000,
    dateCreated: "Nov 21, 2025 | 12:00PM",
    status: "active",
    color: "#1E293B",
  },
  {
    id: "rule-wealth",
    name: "Wealth Index Pocket",
    destination: "Wealth Index Pocket (wallet)",
    destinationType: "wallet",
    priority: 4,
    method: "percentage",
    value: 15,
    dateCreated: "Nov 21, 2025 | 12:00PM",
    status: "active",
    color: "#0C4A6E",
  },
  {
    id: "rule-ikedc",
    name: "Ikeja Electric Distribution (IKEDC)",
    destination: "Ikeja Electric Distribution (IKEDC)",
    destinationType: "beneficiary",
    priority: 5,
    method: "fixed",
    value: 110000,
    dateCreated: "Nov 21, 2025 | 12:00PM",
    status: "active",
    color: "#1D4ED8",
  },
];

export const INITIAL_TRANSACTIONS = [
  {
    id: "txn-1",
    reference: "PAY-20261025-9901",
    destination: "Dec Trip Fund Wallet",
    recipientLabel: "Dec Trip Fund",
    destinationType: "Wallet",
    type: "wallet",
    direction: "outflow",
    category: "Savings",
    date: "Nov 21, 2025 | 12:00PM",
    timestamp: "Oct 25, 2026 at 09:00 AM",
    status: "Success",
    amount: 150000,
  },
  {
    id: "txn-2",
    reference: "PAY-20261025-9902",
    destination: "Transfer to Funke Adebayo",
    recipientLabel: "Funke Adebayo",
    destinationType: "Beneficiary",
    type: "beneficiary",
    direction: "outflow",
    category: "Food & Drinks",
    date: "Nov 21, 2025 | 12:00PM",
    timestamp: "Oct 25, 2026 at 09:05 AM",
    status: "Success",
    amount: 85000,
  },
  {
    id: "txn-3",
    reference: "PAY-20261025-9903",
    destination: "Transfer to Glory Adebayo",
    recipientLabel: "Glory Adebayo",
    destinationType: "Beneficiary",
    type: "beneficiary",
    direction: "outflow",
    category: "Family Support",
    date: "Nov 21, 2025 | 12:00PM",
    timestamp: "Oct 25, 2026 at 09:10 AM",
    status: "Success",
    amount: 120000,
  },
  {
    id: "txn-4",
    reference: "PAY-20261025-9904",
    destination: "Emergency Buffer Wallet",
    recipientLabel: "Emergency Buffer",
    destinationType: "Wallet",
    type: "wallet",
    direction: "outflow",
    category: "Emergency",
    date: "Nov 21, 2025 | 12:00PM",
    timestamp: "Oct 25, 2026 at 09:15 AM",
    status: "Success",
    amount: 150000,
  },
  {
    id: "txn-5",
    reference: "PAY-20261025-9905",
    destination: "Transfer from Talent Nation",
    recipientLabel: "Talent Nation Payroll",
    destinationType: "Salary Inflow",
    type: "inflow",
    direction: "inflow",
    category: "Salary",
    date: "Nov 21, 2025 | 12:00PM",
    timestamp: "Oct 25, 2026 at 08:45 AM",
    status: "Success",
    amount: 850000,
  },
  {
    id: "txn-6",
    reference: "PAY-20261025-9906",
    destination: "Dec Trip Fund Wallet",
    recipientLabel: "Dec Trip Fund",
    destinationType: "Wallet",
    type: "wallet",
    direction: "outflow",
    category: "Savings",
    date: "Oct 25, 2025 | 12:00PM",
    timestamp: "Oct 25, 2025 at 09:00 AM",
    status: "Success",
    amount: 150000,
  },
  {
    id: "txn-7",
    reference: "PAY-20261025-9907",
    destination: "Transfer to Funke Adebayo",
    recipientLabel: "Funke Adebayo",
    destinationType: "Beneficiary",
    type: "beneficiary",
    direction: "outflow",
    category: "Food & Drinks",
    date: "Oct 25, 2025 | 12:00PM",
    timestamp: "Oct 25, 2025 at 09:05 AM",
    status: "Success",
    amount: 85000,
  },
  {
    id: "txn-8",
    reference: "PAY-20261025-9908",
    destination: "Transfer to Glory Adebayo",
    recipientLabel: "Glory Adebayo",
    destinationType: "Beneficiary",
    type: "beneficiary",
    direction: "outflow",
    category: "Family Support",
    date: "Oct 25, 2025 | 12:00PM",
    timestamp: "Oct 25, 2025 at 09:10 AM",
    status: "Pending",
    amount: 95000,
  },
  {
    id: "txn-9",
    reference: "PAY-20261025-9909",
    destination: "Emergency Buffer Wallet",
    recipientLabel: "Emergency Buffer",
    destinationType: "Wallet",
    type: "wallet",
    direction: "outflow",
    category: "Emergency",
    date: "Oct 25, 2025 | 12:00PM",
    timestamp: "Oct 25, 2025 at 09:15 AM",
    status: "Success",
    amount: 150000,
  },
  {
    id: "txn-10",
    reference: "PAY-20261025-9910",
    destination: "Transfer from Talent Nation",
    recipientLabel: "Talent Nation Payroll",
    destinationType: "Salary Inflow",
    type: "inflow",
    direction: "inflow",
    category: "Salary",
    date: "Oct 25, 2025 | 12:00PM",
    timestamp: "Oct 25, 2025 at 08:45 AM",
    status: "Success",
    amount: 850000,
  },
  {
    id: "txn-11",
    reference: "PAY-20260925-9801",
    destination: "Wealth Pocket Wallet",
    recipientLabel: "Wealth Pocket",
    destinationType: "Wallet",
    type: "wallet",
    direction: "outflow",
    category: "Investment",
    date: "Sep 25, 2025 | 10:30AM",
    timestamp: "Sep 25, 2025 at 10:30 AM",
    status: "Success",
    amount: 127500,
  },
  {
    id: "txn-12",
    reference: "PAY-20260925-9802",
    destination: "Ikeja Electric (IKEDC)",
    recipientLabel: "Ikeja Electric",
    destinationType: "Beneficiary",
    type: "beneficiary",
    direction: "outflow",
    category: "Utilities",
    date: "Sep 25, 2025 | 10:35AM",
    timestamp: "Sep 25, 2025 at 10:35 AM",
    status: "Failed",
    amount: 45000,
  },
];

export const INITIAL_NOTIFICATIONS = [
  {
    id: "onboarding-reminder",
    message:
      "Welcome to Paysplit your next step is to complete onboarding to unlock automated salary partitions.",
    actionLabel: "View",
    actionPath: "/dashboard/onboarding",
  },
  {
    id: "split-rules-tip",
    message:
      "Set up target pockets and recurring split rules so every payday routes automatically.",
    actionLabel: "View",
    actionPath: "/dashboard/split-rules",
  },
  {
    id: "wallet-tip",
    message:
      "Create dedicated savings or bills wallets to separate fixed expenses from discretionary spend.",
    actionLabel: "View",
    actionPath: "/dashboard/destinations",
  },
];

export const CASH_FLOW_MONTHS = [
  "Jun 25",
  "Jul 25",
  "Aug 25",
  "Sep 25",
  "Oct 25",
  "Nov 25",
  "Dec 25",
  "Jan 25",
  "Feb 25",
];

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

export const INITIAL_CASH_FLOW_SERIES = [
  { month: "Jun 25", wallets: 380000, beneficiaries: 230000 },
  { month: "Jul 25", wallets: 410000, beneficiaries: 210000 },
  { month: "Aug 25", wallets: 340000, beneficiaries: 260000 },
  { month: "Sep 25", wallets: 450000, beneficiaries: 195000 },
  { month: "Oct 25", wallets: 420000, beneficiaries: 225000 },
  { month: "Nov 25", wallets: 495000, beneficiaries: 245000 },
  { month: "Dec 25", wallets: 390000, beneficiaries: 222500 },
  { month: "Jan 25", wallets: 430000, beneficiaries: 205000 },
  { month: "Feb 25", wallets: 460000, beneficiaries: 215000 },
];

export const INITIAL_DASHBOARD_STATE = {
  user: DEFAULT_USER,
  salaryIncome: INITIAL_SALARY_INCOME,
  notificationPrefs: INITIAL_NOTIFICATION_PREFS,
  onboardingCompleted: false,
  partitionsConfigured: false,
  linkedPaymentMethod: {
    type: "bank",
    provider: "Access Bank PLC",
    label: "Direct deposit via Access Bank PLC",
  },
  kycData: {
    country: "Nigeria",
    dialCode: "+234",
    phone: "803 456 7890",
    region: "nigeria",
    method: "bvn",
    idNumber: "",
  },
  salaryBalance: 0,
  splitAllocation: 0,
  nextSplitRun: null,
  fundStatus: "Unavailable",
  wallets: [],
  destinationWallets: INITIAL_DESTINATION_WALLETS,
  beneficiaries: INITIAL_BENEFICIARIES,
  beneficiariesTotal: 0,
  activities: [],
  splitRules: INITIAL_SPLIT_RULES,
  transactions: INITIAL_TRANSACTIONS,
};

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
