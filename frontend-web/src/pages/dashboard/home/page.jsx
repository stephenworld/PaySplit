import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";
import Modal from "../../../components/Modal";
import { AuthAlert, AuthSubmitButton } from "../../../components/auth/AuthFormFields";
import ConfigurePartitionsModal from "../../../components/dashboard/ConfigurePartitionsModal";
import CreateWalletModal from "../../../components/dashboard/CreateWalletModal";
import {
  CashFlowCard,
  SalaryPartitionCard,
} from "../../../components/dashboard/DashboardCharts";
import DashboardHero from "../../../components/dashboard/DashboardHero";
import TransactionDetailsDrawer from "../../../components/dashboard/transactions/TransactionDetailsDrawer";
import { paymentsService } from "../../../services/paymentsService";
import { transactionsService } from "../../../services/transactionsService";
import {
  computeSplitSummary,
  formatNaira,
} from "../dashboardData";

const ACTIVITY_TABS = [
  { id: "all", label: "All Transactions" },
  { id: "wallet", label: "Wallets" },
  { id: "beneficiary", label: "Beneficiaries" },
];

export default function DashboardHome() {
  const {
    dashboardState,
    banks,
    searchQuery,
    setSearchQuery,
    cashFlowPeriod,
    changeCashFlowPeriod,
    refreshDashboard,
    addWallet,
    saveBeneficiary,
    saveSplitRule,
    completePartitionSetup,
    recordSalaryDeposit,
    markNotificationRead,
    markAllNotificationsRead,
  } = useOutletContext();

  const [hideBalance, setHideBalance] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [activityTab, setActivityTab] = useState("all");
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [partitionWizardOpen, setPartitionWizardOpen] = useState(false);
  const effectivePartitionWizardOpen =
    partitionWizardOpen || searchParams.get("setup") === "partitions";

  const closePartitionWizard = () => {
    setPartitionWizardOpen(false);
    if (searchParams.has("setup")) {
      const next = new URLSearchParams(searchParams);
      next.delete("setup");
      setSearchParams(next, { replace: true });
    }
  };
  const [accountDetailsOpen, setAccountDetailsOpen] = useState(false);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositError, setDepositError] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [paystackModalOpen, setPaystackModalOpen] = useState(false);
  const [paystackAmount, setPaystackAmount] = useState("");
  const [paystackError, setPaystackError] = useState("");
  const [paystackBusy, setPaystackBusy] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentFeedbackError, setPaymentFeedbackError] = useState("");
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [dvaBusy, setDvaBusy] = useState(false);
  const [dvaError, setDvaError] = useState("");
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [statusNotice, setStatusNotice] = useState("");
  const [activeMetricSlide, setActiveMetricSlide] = useState(0);
  const metricCarouselRef = useRef(null);
  const verifiedRefInFlight = useRef("");

  const {
    user,
    sharedPaystackAccount = {},
    salaryAwaited = false,
    salaryIncome,
    salaryBalance,
    splitAllocation,
    walletsMonthlyAllocation,
    beneficiariesMonthlyAllocation,
    remainingSalary,
    partitionsConfigured,
    linkedPaymentMethod,
    nextSplitRun,
    fundStatus,
    wallets,
    beneficiaries,
    splitRules,
    recentActivities,
    cashFlowSeries,
    notifications,
  } = dashboardState;

  const isKycApproved = Boolean(
    user?.kycStatus === "approved" || user?.onboardingCompleted,
  );
  const isDedicatedMode = Boolean(sharedPaystackAccount?.dedicatedEnabled);
  const hasPersonalDva = Boolean(user?.accountNumber && (user?.dvaStatus === "active" || isDedicatedMode));
  const receivingAccountNumber = hasPersonalDva
    ? user.accountNumber
    : sharedPaystackAccount?.accountNumber || "";
  const receivingBankName = hasPersonalDva
    ? user.bankName
    : sharedPaystackAccount?.bankName || "";
  const receivingAccountName = hasPersonalDva
    ? user.dvaAccountName || `${user.firstName || ""} ${user.lastName || ""}`.trim()
    : sharedPaystackAccount?.accountName || "";

  const splitSummary = useMemo(
    () => computeSplitSummary(splitRules, salaryIncome.monthlySalary),
    [splitRules, salaryIncome.monthlySalary],
  );

  const totalInWallets = useMemo(
    () =>
      wallets.reduce((sum, wallet) => sum + (Number(wallet.balance) || 0), 0),
    [wallets],
  );

  const remainingPercentLabel =
    salaryIncome.monthlySalary > 0
      ? `${Math.max(0, 100 - splitSummary.allocationPercent)}% Left`
      : "-% Left";

  const filteredActivities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return recentActivities.filter((item) => {
      const matchesTab =
        activityTab === "all" ? true : item.type === activityTab;
      const matchesQuery =
        !query ||
        item.destination.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesTab && matchesQuery;
    });
  }, [recentActivities, activityTab, searchQuery]);

  const showNotice = (message) => {
    setStatusNotice(message);
    window.setTimeout(() => setStatusNotice(""), 5000);
  };

  useEffect(() => {
    const callbackRef =
      searchParams.get("reference") || searchParams.get("trxref") || "";
    if (!callbackRef || verifiedRefInFlight.current === callbackRef) {
      return undefined;
    }

    verifiedRefInFlight.current = callbackRef;
    setVerifyingPayment(true);
    setPaymentFeedbackError("");

    let active = true;
    paymentsService
      .verifyPayment(callbackRef)
      .then(async (res) => {
        if (!active) return;
        await refreshDashboard?.();
        if (res?.status === "success") {
          showNotice(
            `Paystack deposit of ${formatNaira(res.amount, { decimals: 2 })} verified and applied to your balance.`,
          );
        } else {
          setPaymentFeedbackError(
            res?.message ||
              `Paystack payment ${callbackRef} has status "${res?.status || "pending"}".`,
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setPaymentFeedbackError(
          err?.message || "Unable to verify your Paystack payment.",
        );
      })
      .finally(() => {
        if (active) {
          setVerifyingPayment(false);
        }
        const next = new URLSearchParams(searchParams);
        next.delete("reference");
        next.delete("trxref");
        setSearchParams(next, { replace: true });
      });

    return () => {
      active = false;
    };
  }, [searchParams, setSearchParams, refreshDashboard]);

  const openPaystackModal = () => {
    setPaystackAmount(
      salaryIncome.monthlySalary > 0 ? String(salaryIncome.monthlySalary) : "",
    );
    setPaystackError("");
    setPaystackModalOpen(true);
  };

  const handlePaystackCheckoutSubmit = async (e) => {
    e.preventDefault();
    const numeric = Number(paystackAmount);
    if (Number.isNaN(numeric) || numeric <= 0) {
      setPaystackError("Enter a deposit amount greater than zero.");
      return;
    }

    setPaystackBusy(true);
    setPaystackError("");
    try {
      const res = await paymentsService.initializePayment({
        amount: numeric,
        callbackUrl: `${window.location.origin}/dashboard`,
      });
      if (!res?.authorizationUrl) {
        throw new Error("Paystack did not return a checkout URL.");
      }
      window.location.assign(res.authorizationUrl);
    } catch (err) {
      setPaystackError(
        err?.message || "Unable to initialize Paystack checkout.",
      );
      setPaystackBusy(false);
    }
  };

  const handleCopySharedAccount = async () => {
    const targetNumber = receivingAccountNumber;
    if (!targetNumber) return;
    try {
      await navigator.clipboard.writeText(targetNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      setCopiedAccount(false);
    }
  };

  const handleProvisionDva = async () => {
    setDvaBusy(true);
    setDvaError("");
    try {
      const res = await paymentsService.provisionDva();
      await refreshDashboard();
      if (res?.dva?.dvaStatus === "active") {
        showNotice("Dedicated PaySplit receiving account is active.");
      } else if (res?.dva?.dvaStatus === "pending") {
        showNotice("Dedicated receiving account provisioning started. Refresh shortly.");
      }
    } catch (err) {
      setDvaError(err?.message || "Unable to generate dedicated receiving account.");
      await refreshDashboard();
    } finally {
      setDvaBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      await transactionsService.exportCsv({
        filename: "paysplit-dashboard-statement.csv",
      });
      showNotice("Statement exported as CSV.");
    } catch (err) {
      showNotice(err?.message || "Unable to export statement.");
    }
  };

  const handleDepositSubmit = async (e) => {
    e.preventDefault();
    const numeric = Number(depositAmount);
    if (Number.isNaN(numeric) || numeric <= 0) {
      setDepositError("Enter a deposit amount greater than zero.");
      return;
    }

    setDepositBusy(true);
    setDepositError("");
    try {
      await recordSalaryDeposit({
        amount: numeric,
        source: salaryIncome.employer || undefined,
      });
      setDepositAmount("");
      setDepositModalOpen(false);
      showNotice("Salary deposit recorded and active split rules executed.");
    } catch (err) {
      setDepositError(err?.message || "Unable to record deposit.");
    } finally {
      setDepositBusy(false);
    }
  };

  return (
    <div className="pb-12">
      <DashboardHero
        user={user}
        notifications={notifications}
        onMarkNotificationRead={markNotificationRead}
        onMarkAllNotificationsRead={markAllNotificationsRead}
        onExport={handleExport}
        onCreateWallet={() => setWalletModalOpen(true)}
      />

      <div className="mx-auto max-w-[1440px] space-y-6 px-4 pt-6 sm:px-6 lg:px-10">
        {verifyingPayment && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
          >
            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#33A7F5] border-t-transparent" />
            <span>Confirming Paystack payment and running your split rules...</span>
          </div>
        )}

        {paymentFeedbackError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
          >
            {paymentFeedbackError}
          </div>
        )}

        {statusNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
          >
            {statusNotice}
          </div>
        )}

        {/* Setup / Onboarding Banner */}
        {(!user.onboardingCompleted || !partitionsConfigured) && (
          <>
            {/* Compact Mobile Onboarding Card matching mobile mockup */}
            <section className="md:hidden space-y-2.5">
              <Link
                to={!user.onboardingCompleted ? "/dashboard/onboarding" : "#"}
                onClick={(e) => {
                  if (user.onboardingCompleted) {
                    e.preventDefault();
                    setPartitionWizardOpen(true);
                  }
                }}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[#EAECF0] bg-white px-4 py-3.5 transition hover:border-[#33A7F5]/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] text-[#33A7F5]">
                    <svg
                      className="h-5 w-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    >
                      <rect x="5" y="3" width="14" height="18" rx="2" />
                      <circle cx="12" cy="9" r="2" />
                      <path strokeLinecap="round" d="M9 15h6M9 17.5h4" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#101828]">
                      <span className="text-[#33A7F5]">Complete</span>{" "}
                      {user.onboardingCompleted
                        ? "Salary Partition Setup"
                        : user.kycStatus === "pending_review"
                          ? "Verification Pending"
                          : user.kycStatus === "rejected" ||
                              user.kycStatus === "action_required" ||
                              user.kycStatus === "reverification_required"
                            ? "KYC Action Required"
                            : "Onboarding"}
                    </h2>
                    <p className="mt-0.5 text-xs leading-snug text-[#667085]">
                      {user.onboardingCompleted
                        ? "Configure income, payment method, wallets, and rules"
                        : user.kycStatus === "pending_review"
                          ? "Your document is under review. Splitting stays locked until approved."
                          : user.kycStatus === "rejected" ||
                              user.kycStatus === "action_required" ||
                              user.kycStatus === "reverification_required"
                            ? user.kycRejectionReason ||
                              "Verification needs attention. Review feedback and resubmit."
                            : "Verify your account to unlock automated salary splitting"}
                    </p>
                  </div>
                </div>
                <span className="text-lg text-[#33A7F5] shrink-0" aria-hidden="true">
                  &rsaquo;
                </span>
              </Link>

              {!user.onboardingCompleted && !partitionsConfigured && (
                <button
                  type="button"
                  onClick={() => setPartitionWizardOpen(true)}
                  className="flex min-h-11 w-full items-center justify-center rounded-xl border border-[#33A7F5]/45 bg-white px-4 text-xs font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
                >
                  Configure Salary Partitions
                </button>
              )}
            </section>

            {/* Desktop Onboarding Banner */}
            <section className="hidden md:flex flex-col justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white px-5 py-4 sm:flex-row sm:items-center">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] text-[#33A7F5]">
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  >
                    <rect x="5" y="3" width="14" height="18" rx="2" />
                    <circle cx="12" cy="9" r="2" />
                    <path strokeLinecap="round" d="M9 15h6M9 17.5h4" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-[#101828]">
                    <span className="text-[#33A7F5]">Complete</span>{" "}
                    {user.onboardingCompleted
                      ? "Salary Partition Setup"
                      : user.kycStatus === "pending_review"
                        ? "Verification Pending Review"
                        : user.kycStatus === "rejected"
                          ? "KYC Rejected — Resubmit"
                          : user.kycStatus === "action_required" ||
                              user.kycStatus === "reverification_required"
                            ? "KYC Action Required"
                            : "Onboarding"}
                  </h2>
                  <p className="mt-0.5 text-xs sm:text-sm text-[#667085]">
                    {user.onboardingCompleted
                      ? "Configure your income source, payment method, wallets, and split rules in 5 quick steps."
                      : user.kycStatus === "pending_review"
                        ? "Your submitted identity document is under compliance review."
                        : user.kycStatus === "rejected" ||
                            user.kycStatus === "action_required" ||
                            user.kycStatus === "reverification_required"
                          ? user.kycRejectionReason ||
                            "Your identity verification requires updated information."
                          : "Verify your account to unlock automated salary splitting"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPartitionWizardOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#33A7F5]/50 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
                >
                  Configure Partitions
                </button>

                {!user.onboardingCompleted && (
                  <Link
                    to="/dashboard/onboarding"
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#33A7F5] px-5 py-2.5 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5]"
                  >
                    <span>
                      {user.kycStatus === "pending_review"
                        ? "View KYC Status"
                        : user.kycStatus === "rejected" ||
                            user.kycStatus === "action_required" ||
                            user.kycStatus === "reverification_required"
                          ? "Resubmit KYC"
                          : "Complete Onboarding"}
                    </span>
                    <span aria-hidden="true">&rarr;</span>
                  </Link>
                )}
              </div>
            </section>
          </>
        )}

        {/* Mobile Swipeable Metric Cards Carousel (< md) */}
        <section className="md:hidden" aria-label="Account summary metrics">
          <div
            ref={metricCarouselRef}
            onScroll={(e) => {
              const container = e.currentTarget;
              const stepWidth = container.firstElementChild?.clientWidth || 300;
              const idx = Math.round(container.scrollLeft / (stepWidth + 12));
              setActiveMetricSlide(Math.min(3, Math.max(0, idx)));
            }}
            className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 no-scrollbar"
          >
            {/* Card 1: Salary Account Balance */}
            <div className="w-[86vw] max-w-[340px] shrink-0 snap-start rounded-2xl border border-[#EAECF0] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#475467]">
                  Salary Account Balance
                </p>
                <button
                  type="button"
                  onClick={openPaystackModal}
                  className="inline-flex min-h-8 items-center text-xs font-medium text-[#33A7F5] cursor-pointer"
                >
                  + Fund Account
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <p className="text-3xl font-semibold tracking-tight text-[#101828]">
                  {hideBalance
                    ? "₦••••••"
                    : formatNaira(salaryBalance, { decimals: 2 })}
                </p>
                <button
                  type="button"
                  onClick={() => setHideBalance((prev) => !prev)}
                  aria-label={hideBalance ? "Show balance" : "Hide balance"}
                  aria-pressed={hideBalance}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#667085] transition hover:text-[#101828] cursor-pointer"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                    />
                    <circle cx="12" cy="12" r="2.5" />
                  </svg>
                </button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-[#667085]">
                  {hasPersonalDva
                    ? `${receivingBankName} (${receivingAccountNumber})`
                    : isDedicatedMode
                      ? user?.dvaStatus === "pending"
                        ? "Virtual account provisioning..."
                        : user?.dvaStatus === "failed"
                          ? "Virtual account setup failed"
                          : isKycApproved
                            ? "Generate receiving account"
                            : "Complete KYC for virtual account"
                      : linkedPaymentMethod?.label ||
                        (sharedPaystackAccount?.hasDisplayAccount
                          ? `${sharedPaystackAccount.bankName} (${sharedPaystackAccount.accountNumber})`
                          : "Paystack Shared Checkout")}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDvaError("");
                    setAccountDetailsOpen(true);
                  }}
                  className="shrink-0 font-medium text-[#33A7F5] underline underline-offset-2 cursor-pointer"
                >
                  Receiving Account
                </button>
              </div>
            </div>

            {/* Card 2: Split Allocation */}
            <Link
              to="/dashboard/split-rules"
              className="w-[86vw] max-w-[340px] shrink-0 snap-start rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
                <span>Split Allocation</span>
                <span className="text-[#98A2B3]">&rsaquo;</span>
              </div>
              <p className="mt-3 text-2xl font-semibold text-[#101828]">
                {formatNaira(splitAllocation, {
                  decimals: splitAllocation > 0 ? 0 : 1,
                })}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs text-[#667085]">
                <span>
                  {splitSummary.activeRules.length > 0
                    ? `${splitSummary.activeRules.length} active rule${splitSummary.activeRules.length === 1 ? "" : "s"}`
                    : "No set rule"}
                </span>
                <span className="font-medium text-[#12B76A]">
                  {splitSummary.allocationPercent > 0
                    ? `↑ ${splitSummary.allocationPercent}%`
                    : "↑ -"}
                </span>
              </div>
            </Link>

            {/* Card 3: Total in Wallets */}
            <Link
              to="/dashboard/destinations"
              className="w-[86vw] max-w-[340px] shrink-0 snap-start rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
                <span>Total in Wallets</span>
                <span className="text-[#98A2B3]">&rsaquo;</span>
              </div>
              <p className="mt-3 text-2xl font-semibold text-[#101828]">
                {formatNaira(totalInWallets, {
                  decimals: totalInWallets > 0 ? 0 : 1,
                })}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-[#667085]">Active wallets</span>
                <span className="font-medium text-[#101828]">
                  {wallets.length > 0
                    ? `${wallets.length} active`
                    : "No wallet created"}
                </span>
              </div>
            </Link>

            {/* Card 4: Expected Next Split Run */}
            <Link
              to="/dashboard/analytics"
              className="w-[86vw] max-w-[340px] shrink-0 snap-start rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
                <span>Expected Next Split Run</span>
                <span className="text-[#98A2B3]">&rsaquo;</span>
              </div>
              <p className="mt-3 text-2xl font-semibold text-[#101828]">
                {nextSplitRun || "-"}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-[#667085]">
                  {salaryAwaited ? "Salary Status:" : "Fund Status:"}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    salaryAwaited
                      ? "bg-[#FFFAEB] text-[#B54708]"
                      : fundStatus === "Ready"
                        ? "bg-[#ECFDF3] text-[#027A48]"
                        : "bg-[#FEF3F2] text-[#B42318]"
                  }`}
                >
                  {salaryAwaited ? "Awaited" : fundStatus}
                </span>
              </div>
            </Link>
          </div>

          <div className="mt-2.5 flex items-center justify-center gap-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`View summary card ${idx + 1}`}
                onClick={() => {
                  const container = metricCarouselRef.current;
                  const stepWidth =
                    container?.firstElementChild?.clientWidth || 300;
                  container?.scrollTo({
                    left: idx * (stepWidth + 12),
                    behavior: "smooth",
                  });
                }}
                className="flex h-6 items-center px-0.5 cursor-pointer"
              >
                <span
                  className={`h-1 rounded-full transition-all ${
                    activeMetricSlide === idx
                      ? "w-6 bg-[#101828]"
                      : "w-3 bg-[#D0D5DD]"
                  }`}
                />
              </button>
            ))}
          </div>
        </section>

        {/* Desktop Top Summary Metrics Row (md+) */}
        <section className="hidden md:grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          {/* Salary Account Balance */}
          <div className="lg:col-span-3 space-y-2 px-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-[#475467]">
                Salary Account Balance
              </p>
              <button
                type="button"
                onClick={openPaystackModal}
                className="text-xs font-medium text-[#33A7F5] hover:underline cursor-pointer"
              >
                + Fund / Test Deposit
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <p className="text-3xl sm:text-[34px] font-semibold tracking-tight text-[#101828]">
                {hideBalance
                  ? "₦••••••"
                  : formatNaira(salaryBalance, { decimals: 2 })}
              </p>
              <button
                type="button"
                onClick={() => setHideBalance((prev) => !prev)}
                aria-label={hideBalance ? "Show balance" : "Hide balance"}
                aria-pressed={hideBalance}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAECF0] bg-white text-[#667085] transition hover:text-[#101828] cursor-pointer"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                  <circle cx="12" cy="12" r="2.5" />
                </svg>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isKycApproved && salaryBalance > 0 && splitSummary.activeRules.length > 0 && (
                <Link
                  to="/dashboard/split-rules"
                  className="inline-flex items-center rounded-lg bg-[#EFF8FF] px-2.5 py-1 font-medium text-[#33A7F5] hover:bg-[#D1E9FF]"
                >
                  Run Split Now &rarr;
                </Link>
              )}
              {hasPersonalDva ? (
                <>
                  <span className="text-[#667085]">
                    {receivingBankName} &bull; {receivingAccountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDvaError("");
                      setAccountDetailsOpen(true);
                    }}
                    className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    View Account Details
                  </button>
                </>
              ) : isDedicatedMode ? (
                <>
                  <span className="text-[#667085]">
                    {user?.dvaStatus === "pending"
                      ? "Dedicated account provisioning..."
                      : user?.dvaStatus === "failed"
                        ? "Dedicated account setup failed"
                        : isKycApproved
                          ? "Ready to generate dedicated NUBAN"
                          : "Complete KYC to unlock virtual account"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDvaError("");
                      setAccountDetailsOpen(true);
                    }}
                    className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    {user?.dvaStatus === "failed"
                      ? "Retry Setup"
                      : isKycApproved
                        ? "Generate Account"
                        : "Account Status"}
                  </button>
                </>
              ) : linkedPaymentMethod?.label ? (
                <>
                  <span className="text-[#667085]">
                    {linkedPaymentMethod.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPartitionWizardOpen(true)}
                    className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    Configure
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDvaError("");
                      setAccountDetailsOpen(true);
                    }}
                    className="font-medium text-[#344054] hover:underline cursor-pointer"
                  >
                    Receiving Account
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[#667085]">
                    {sharedPaystackAccount?.hasDisplayAccount
                      ? `${sharedPaystackAccount.bankName} • ${sharedPaystackAccount.accountNumber}`
                      : "Paystack Shared Checkout"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDvaError("");
                      setAccountDetailsOpen(true);
                    }}
                    className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    View Account Details
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 3 Summary Stat Cards */}
          <div className="lg:col-span-9 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {/* Split Allocation */}
            <Link
              to="/dashboard/split-rules"
              className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 sm:p-5 transition hover:border-[#33A7F5]/40"
            >
              <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
                <span>Split Allocation</span>
                <span className="text-[#98A2B3] transition group-hover:text-[#101828]">
                  &rsaquo;
                </span>
              </div>
              <p className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                {formatNaira(splitAllocation, {
                  decimals: splitAllocation > 0 ? 0 : 1,
                })}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs text-[#667085]">
                <span>
                  {splitSummary.activeRules.length > 0
                    ? `${splitSummary.activeRules.length} active rule${splitSummary.activeRules.length === 1 ? "" : "s"}`
                    : "No set rule"}
                </span>
                <span className="font-medium text-[#12B76A]">
                  {splitSummary.allocationPercent > 0
                    ? `↑ ${splitSummary.allocationPercent}%`
                    : "↑ -"}
                </span>
              </div>
            </Link>

            {/* Total in Wallets */}
            <Link
              to="/dashboard/destinations"
              className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 sm:p-5 transition hover:border-[#33A7F5]/40"
            >
              <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
                <span>Total in Wallets</span>
                <span className="text-[#98A2B3] transition group-hover:text-[#101828]">
                  &rsaquo;
                </span>
              </div>
              <p className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                {formatNaira(totalInWallets, {
                  decimals: totalInWallets > 0 ? 0 : 1,
                })}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-[#667085]">Active wallets</span>
                <span className="font-medium text-[#101828]">
                  {wallets.length > 0
                    ? `${wallets.length} active`
                    : "No wallet created"}
                </span>
              </div>
            </Link>

            {/* Expected Next Split Run */}
            <Link
              to="/dashboard/analytics"
              className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-4 sm:p-5 transition hover:border-[#33A7F5]/40"
            >
              <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
                <span>Expected Next Split Run</span>
                <span className="text-[#98A2B3] transition group-hover:text-[#101828]">
                  &rsaquo;
                </span>
              </div>
              <p className="mt-3 text-xl sm:text-2xl font-semibold text-[#101828]">
                {nextSplitRun || "-"}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-[#667085]">
                  {salaryAwaited ? "Salary Status:" : "Fund Status:"}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    salaryAwaited
                      ? "bg-[#FFFAEB] text-[#B54708]"
                      : fundStatus === "Ready"
                        ? "bg-[#ECFDF3] text-[#027A48]"
                        : "bg-[#FEF3F2] text-[#B42318]"
                  }`}
                >
                  {salaryAwaited ? "Still Awaited" : fundStatus}
                </span>
              </div>
            </Link>
          </div>
        </section>

        {/* Middle Row: Salary Partition first on mobile (< lg), Cash Flow left on desktop (lg+) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="order-2 lg:order-1 lg:col-span-8">
            <CashFlowCard
              totalAmount={
                salaryIncome.monthlySalary > 0
                  ? salaryIncome.monthlySalary
                  : totalInWallets
              }
              dateRange={cashFlowPeriod}
              onDateRangeChange={changeCashFlowPeriod}
              series={cashFlowSeries}
            />
          </div>
          <div className="order-1 lg:order-2 lg:col-span-4">
            <SalaryPartitionCard
              remaining={
                salaryIncome.monthlySalary > 0 ? remainingSalary : salaryBalance
              }
              walletsTotal={walletsMonthlyAllocation}
              beneficiariesTotal={beneficiariesMonthlyAllocation}
              remainingPercentLabel={remainingPercentLabel}
            />
          </div>
        </div>

        {/* Bottom Row: Recent Activity & Wallets */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Recent Activity & Splits */}
          <section className="lg:col-span-8 rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-medium text-[#344054]">
                Recent Activity &amp; Splits
              </h2>

              <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                <div className="relative w-full sm:w-auto">
                  <svg
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#98A2B3]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                  </svg>
                  <input
                    id="dashboard-activity-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search"
                    className="min-h-11 md:min-h-0 w-full sm:w-44 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div
                  role="tablist"
                  aria-label="Activity filter"
                  className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar"
                >
                  {ACTIVITY_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activityTab === tab.id}
                      onClick={() => setActivityTab(tab.id)}
                      className={`min-h-9 md:min-h-0 whitespace-nowrap rounded-lg px-3 md:px-2.5 py-1.5 md:py-1 transition cursor-pointer ${
                        activityTab === tab.id
                          ? "bg-white font-medium text-[#101828] shadow-xs"
                          : "text-[#667085] hover:text-[#101828]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mobile Stacked Activity Cards (< md) */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {filteredActivities.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-semibold text-[#101828]">
                    No activity yet
                  </p>
                  <p className="mt-1 text-xs text-[#667085]">
                    Activities will be displayed here.
                  </p>
                </div>
              ) : (
                filteredActivities.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedTxn(item)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border border-[#EAECF0] p-3.5 text-left transition hover:bg-[#F9FAFB]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#101828]">
                        {item.destination}
                      </p>
                      <p className="mt-0.5 text-xs text-[#667085]">
                        {item.category} &middot; {item.date}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold text-[#101828]">
                        {formatNaira(item.amount, { decimals: 0 })}
                      </p>
                      <span className="mt-0.5 inline-block rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-medium text-[#027A48]">
                        {item.status}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="mt-4 hidden md:block overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="rounded-lg bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                    <th className="w-9 rounded-l-lg py-2.5 pl-3">
                      <input
                        type="checkbox"
                        aria-label="Select all activities"
                        className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                      />
                    </th>
                    <th className="py-2.5">Destination / Rule</th>
                    <th className="py-2.5">Category</th>
                    <th className="py-2.5">Date</th>
                    <th className="py-2.5">Status</th>
                    <th className="rounded-r-lg py-2.5 pr-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center">
                        <p className="text-sm font-semibold text-[#101828]">
                          No activity yet
                        </p>
                        <p className="mt-1 text-xs text-[#667085]">
                          Activities will be displayed here.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredActivities.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedTxn(item)}
                        className="border-b border-[#F2F4F7] text-xs sm:text-sm text-[#344054] last:border-b-0 hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        <td
                          className="py-3 pl-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.destination}`}
                            className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                          />
                        </td>
                        <td className="py-3 font-medium text-[#101828]">
                          {item.destination}
                        </td>
                        <td className="py-3 text-[#667085]">{item.category}</td>
                        <td className="py-3 text-[#667085]">{item.date}</td>
                        <td className="py-3">
                          <span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-medium text-[#027A48]">
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-right font-medium text-[#101828]">
                          {formatNaira(item.amount, { decimals: 0 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Wallets Panel */}
          <section className="lg:col-span-4 flex flex-col rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-medium text-[#344054]">
                Wallets
              </h2>
              <Link
                to="/dashboard/destinations"
                aria-label="View all wallets"
                className="text-sm text-[#98A2B3] transition hover:text-[#101828]"
              >
                &rsaquo;
              </Link>
            </div>

            {wallets.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="text-sm font-semibold text-[#101828]">
                  No wallet yet
                </p>
                <p className="mt-1 max-w-[190px] text-xs leading-relaxed text-[#667085]">
                  You have no wallet to display yet. Create a wallet
                </p>
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(true)}
                  className="mt-4 min-h-11 rounded-xl bg-[#33A7F5] px-5 py-2.5 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  Create Wallet
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
                <ul className="space-y-2.5">
                  {wallets.slice(0, 4).map((wallet) => (
                    <li key={wallet.id}>
                      <Link
                        to="/dashboard/destinations"
                        className="flex items-center justify-between rounded-xl border border-[#EAECF0] px-3.5 py-2.5 transition hover:border-[#33A7F5]/40"
                      >
                        <div>
                          <p className="text-sm font-medium text-[#101828]">
                            {wallet.name}
                          </p>
                          <p className="text-xs text-[#667085]">
                            {wallet.category}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-[#101828]">
                          {formatNaira(wallet.balance, { decimals: 0 })}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => setWalletModalOpen(true)}
                  className="min-h-11 w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
                >
                  + Add another wallet
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Create Wallet Modal */}
      <CreateWalletModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onCreate={addWallet}
      />

      {/* 5-Step Configure Salary Partitions Wizard */}
      {effectivePartitionWizardOpen && (
        <ConfigurePartitionsModal
          isOpen={effectivePartitionWizardOpen}
          banks={banks}
          initialSalaryIncome={salaryIncome}
          existingWallets={wallets}
          existingBeneficiaries={beneficiaries}
          existingRules={splitRules}
          onClose={closePartitionWizard}
          onCreateWallet={addWallet}
          onSaveBeneficiary={saveBeneficiary}
          onSaveRule={saveSplitRule}
          onComplete={completePartitionSetup}
        />
      )}

      {/* Record Salary Deposit Modal */}
      <Modal
        isOpen={depositModalOpen}
        onClose={() => setDepositModalOpen(false)}
        ariaLabel="Record salary deposit"
        className="max-w-[420px] p-6 sm:p-7"
      >
        <h2 className="text-lg font-semibold text-[#101828]">
          Record Salary Deposit
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          Credit your salary account and automatically execute all active split
          rules in priority order.
        </p>

        <AuthAlert variant="error" message={depositError} />

        <form onSubmit={handleDepositSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="record-deposit-amount"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Deposit Amount (₦)
            </label>
            <input
              id="record-deposit-amount"
              type="number"
              min="1"
              disabled={depositBusy}
              value={depositAmount}
              onChange={(e) => {
                setDepositAmount(e.target.value);
                if (depositError) setDepositError("");
              }}
              placeholder="e.g 850000"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              disabled={depositBusy}
              onClick={() => setDepositModalOpen(false)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <AuthSubmitButton isLoading={depositBusy} loadingText="Processing...">
              Deposit &amp; Split
            </AuthSubmitButton>
          </div>
        </form>
      </Modal>

      {/* Fund / Test Salary Deposit via Paystack Checkout Modal */}
      <Modal
        isOpen={paystackModalOpen}
        onClose={() => {
          if (!paystackBusy) setPaystackModalOpen(false);
        }}
        ariaLabel="Fund / Test Salary Deposit"
        className="max-w-[440px] p-6 sm:p-7"
      >
        <h2 className="text-lg font-semibold text-[#101828]">
          Fund / Test Salary Deposit
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          Pay via Paystack&apos;s shared test checkout. Your payment is tagged
          to your PaySplit account and triggers active split rules once confirmed.
        </p>

        {sharedPaystackAccount?.hasDisplayAccount && (
          <div className="mt-4 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF]/70 p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#0B5A91]">
                Shared Paystack Test Account
              </span>
              <button
                type="button"
                onClick={handleCopySharedAccount}
                className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
              >
                {copiedAccount ? "Copied!" : "Copy Number"}
              </button>
            </div>
            <p className="text-[#101828] font-semibold">
              {sharedPaystackAccount.accountNumber} &middot;{" "}
              {sharedPaystackAccount.bankName}
            </p>
            {sharedPaystackAccount.accountName && (
              <p className="text-[#475467]">
                Account Name: {sharedPaystackAccount.accountName}
              </p>
            )}
          </div>
        )}

        <AuthAlert variant="error" message={paystackError} />

        <form onSubmit={handlePaystackCheckoutSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="paystack-deposit-amount"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Deposit Amount (₦)
            </label>
            <input
              id="paystack-deposit-amount"
              type="number"
              min="1"
              disabled={paystackBusy}
              value={paystackAmount}
              onChange={(e) => {
                setPaystackAmount(e.target.value);
                if (paystackError) setPaystackError("");
              }}
              placeholder="e.g 250000"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-3">
            <button
              type="button"
              disabled={paystackBusy}
              onClick={() => setPaystackModalOpen(false)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <AuthSubmitButton isLoading={paystackBusy} loadingText="Redirecting...">
              Pay with Paystack
            </AuthSubmitButton>
          </div>
        </form>

        {isKycApproved && (
          <div className="mt-4 border-t border-[#EAECF0] pt-3 text-center">
            <button
              type="button"
              onClick={() => {
                setPaystackModalOpen(false);
                setDepositAmount(
                  salaryIncome.monthlySalary > 0
                    ? String(salaryIncome.monthlySalary)
                    : "",
                );
                setDepositError("");
                setDepositModalOpen(true);
              }}
              className="text-xs font-medium text-[#667085] hover:text-[#101828] hover:underline cursor-pointer"
            >
              Or record a direct manual salary deposit
            </button>
          </div>
        )}
      </Modal>

      {/* Account Details Modal */}
      <Modal
        isOpen={accountDetailsOpen}
        onClose={() => setAccountDetailsOpen(false)}
        ariaLabel="Salary account details"
        className="max-w-[440px] p-6 sm:p-7"
      >
        <h2 className="text-lg font-semibold text-[#101828]">
          PaySplit Receiving Account
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          {hasPersonalDva
            ? "Share these dedicated bank details with your employer. Transfers automatically trigger your active split rules."
            : isDedicatedMode
              ? "Your dedicated Paystack Virtual Account receives salary deposits directly."
              : sharedPaystackAccount?.hasDisplayAccount
                ? "Use the shared Paystack receiving account or Paystack Checkout to fund your salary balance."
                : "Fund your PaySplit salary balance via Paystack Checkout. Payments are automatically tagged to your account."}
        </p>

        <AuthAlert variant="error" message={dvaError} />

        {hasPersonalDva || (!isDedicatedMode && sharedPaystackAccount?.hasDisplayAccount) ? (
          <dl className="mt-5 space-y-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-xs sm:text-sm">
            {receivingAccountName && (
              <div className="flex justify-between gap-4">
                <dt className="text-[#667085]">Account Name</dt>
                <dd className="font-medium text-[#101828] text-right">
                  {receivingAccountName}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[#667085]">Account Number</dt>
              <dd className="flex items-center gap-2 font-semibold text-[#101828]">
                <span>{receivingAccountNumber}</span>
                <button
                  type="button"
                  onClick={handleCopySharedAccount}
                  className="text-xs font-medium text-[#33A7F5] hover:underline cursor-pointer"
                >
                  {copiedAccount ? "Copied" : "Copy"}
                </button>
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#667085]">Bank Name</dt>
              <dd className="font-medium text-[#101828]">
                {receivingBankName}
              </dd>
            </div>
          </dl>
        ) : isDedicatedMode ? (
          <div className="mt-5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-xs sm:text-sm text-[#475467] space-y-2">
            {!isKycApproved ? (
              <>
                <p className="font-medium text-[#101828]">KYC Verification Required</p>
                <p>
                  Complete identity verification to unlock your dedicated PaySplit salary receiving account.
                </p>
                <Link
                  to="/dashboard/onboarding"
                  onClick={() => setAccountDetailsOpen(false)}
                  className="inline-block font-medium text-[#33A7F5] hover:underline"
                >
                  Continue Onboarding &rarr;
                </Link>
              </>
            ) : user?.dvaStatus === "pending" ? (
              <>
                <p className="font-medium text-[#0B5A91]">Account Provisioning Pending</p>
                <p>
                  Paystack is finalizing your dedicated virtual NUBAN. Refresh shortly to check assignment.
                </p>
              </>
            ) : user?.dvaStatus === "failed" ? (
              <>
                <p className="font-medium text-[#B42318]">Account Assignment Failed</p>
                <p>{user?.dvaFailureReason || "Unable to provision your virtual account."}</p>
              </>
            ) : (
              <>
                <p className="font-medium text-[#101828]">Ready to Generate Account</p>
                <p>
                  Click below to generate your dedicated PaySplit receiving account number via Paystack.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-xs sm:text-sm text-[#475467]">
            <p className="font-medium text-[#101828]">
              Paystack Shared Checkout Active
            </p>
            <p className="mt-1">
              Click <strong>Fund / Test Salary Deposit</strong> below to launch
              Paystack Checkout and credit{" "}
              <span className="font-medium text-[#101828]">{user.email}</span>.
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          {isDedicatedMode && isKycApproved && !hasPersonalDva && (
            <button
              type="button"
              disabled={dvaBusy}
              onClick={handleProvisionDva}
              className="flex-1 rounded-xl bg-[#33A7F5] py-2.5 text-center text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
            >
              {dvaBusy
                ? "Provisioning..."
                : user?.dvaStatus === "failed"
                  ? "Retry Account Setup"
                  : user?.dvaStatus === "pending"
                    ? "Check / Provision"
                    : "Generate Receiving Account"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAccountDetailsOpen(false);
              openPaystackModal();
            }}
            className="flex-1 rounded-xl bg-[#33A7F5] py-2.5 text-center text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
          >
            Fund / Test Deposit
          </button>
          <button
            type="button"
            onClick={() => setAccountDetailsOpen(false)}
            className="flex-1 rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </Modal>

      {/* Transaction Details Drawer */}
      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={async (txn) => {
          try {
            await transactionsService.downloadReceipt(txn);
            showNotice(`Downloaded PDF receipt ${txn.reference}.`);
          } catch (err) {
            showNotice(err?.message || "Unable to download receipt.");
          }
        }}
      />
    </div>
  );
}
