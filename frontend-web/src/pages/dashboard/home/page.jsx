import { useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import Modal from "../../../components/Modal";
import ConfigurePartitionsModal from "../../../components/dashboard/ConfigurePartitionsModal";
import CreateWalletModal from "../../../components/dashboard/CreateWalletModal";
import {
  CashFlowCard,
  SalaryPartitionCard,
} from "../../../components/dashboard/DashboardCharts";
import DashboardHero from "../../../components/dashboard/DashboardHero";
import TransactionDetailsDrawer from "../../../components/dashboard/transactions/TransactionDetailsDrawer";
import {
  DATE_RANGE_OPTIONS,
  INITIAL_CASH_FLOW_SERIES,
  INITIAL_NOTIFICATIONS,
  computeRuleMonthlyAmount,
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
    searchQuery,
    setSearchQuery,
    addWallet,
    saveBeneficiary,
    saveSplitRule,
    completePartitionSetup,
    toggleDemoPopulatedState,
  } = useOutletContext();

  const [hideBalance, setHideBalance] = useState(false);
  const [dateRange, setDateRange] = useState(DATE_RANGE_OPTIONS[0]);
  const [activityTab, setActivityTab] = useState("all");
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [partitionWizardOpen, setPartitionWizardOpen] = useState(false);
  const [accountDetailsOpen, setAccountDetailsOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [exportNotice, setExportNotice] = useState(false);

  const isActive = dashboardState.partitionsConfigured;

  const splitSummary = useMemo(
    () =>
      computeSplitSummary(
        dashboardState.splitRules,
        dashboardState.salaryIncome.monthlySalary,
      ),
    [dashboardState.splitRules, dashboardState.salaryIncome.monthlySalary],
  );

  const activeWallets = isActive
    ? dashboardState.destinationWallets
    : dashboardState.wallets;

  const totalInWallets = useMemo(
    () =>
      activeWallets.reduce(
        (sum, wallet) => sum + (Number(wallet.balance) || 0),
        0,
      ),
    [activeWallets],
  );

  const partitionTotals = useMemo(() => {
    if (!isActive) {
      return {
        walletsMonthly: totalInWallets,
        beneficiariesMonthly: 0,
        remaining: dashboardState.salaryBalance,
        remainingPercentLabel: "-% Left",
      };
    }

    const walletsMonthly = splitSummary.activeRules
      .filter((r) => r.destinationType === "wallet")
      .reduce(
        (sum, r) =>
          sum +
          computeRuleMonthlyAmount(
            r,
            dashboardState.salaryIncome.monthlySalary,
          ),
        0,
      );
    const beneficiariesMonthly = splitSummary.activeRules
      .filter((r) => r.destinationType === "beneficiary")
      .reduce(
        (sum, r) =>
          sum +
          computeRuleMonthlyAmount(
            r,
            dashboardState.salaryIncome.monthlySalary,
          ),
        0,
      );
    const leftPct = Math.max(0, 100 - splitSummary.allocationPercent);

    return {
      walletsMonthly,
      beneficiariesMonthly,
      remaining: splitSummary.remainder,
      remainingPercentLabel: `${leftPct}% Left`,
    };
  }, [
    isActive,
    totalInWallets,
    dashboardState.salaryBalance,
    dashboardState.salaryIncome.monthlySalary,
    splitSummary,
  ]);

  const rawActivities = isActive
    ? dashboardState.transactions.slice(0, 5)
    : dashboardState.activities;

  const filteredActivities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rawActivities.filter((item) => {
      const normalizedType =
        item.type === "wallets"
          ? "wallet"
          : item.type === "beneficiaries"
            ? "beneficiary"
            : item.type;
      const matchesTab =
        activityTab === "all" ? true : normalizedType === activityTab;
      const matchesQuery =
        !query ||
        item.destination.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesTab && matchesQuery;
    });
  }, [rawActivities, activityTab, searchQuery]);

  const handleExport = () => {
    setExportNotice(true);
    window.setTimeout(() => setExportNotice(false), 3000);
  };

  return (
    <div className="pb-12">
      <DashboardHero
        user={dashboardState.user}
        notifications={INITIAL_NOTIFICATIONS}
        onExport={handleExport}
        onCreateWallet={() => setWalletModalOpen(true)}
      />

      <div className="mx-auto max-w-[1440px] space-y-6 px-4 pt-6 sm:px-6 lg:px-10">
        {exportNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
          >
            Dashboard summary snapshot prepared for export.
          </div>
        )}

        {/* Setup / Onboarding Banner */}
        {(!dashboardState.onboardingCompleted || !isActive) && (
          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white px-5 py-4 sm:flex-row sm:items-center">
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
                  {dashboardState.onboardingCompleted
                    ? "Salary Partition Setup"
                    : "Onboarding"}
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-[#667085]">
                  {dashboardState.onboardingCompleted
                    ? "Configure your income source, payment method, wallets, and split rules in 5 quick steps."
                    : "Verify your account to unlock splitting and get a dedicated account number"}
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

              {!dashboardState.onboardingCompleted && (
                <Link
                  to="/dashboard/onboarding"
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#33A7F5] px-5 py-2.5 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5]"
                >
                  <span>Complete Onboarding</span>
                  <span aria-hidden="true">&rarr;</span>
                </Link>
              )}
            </div>
          </section>
        )}

        {/* Top Summary Metrics Row */}
        <section className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          {/* Salary Account Balance */}
          <div className="lg:col-span-3 space-y-2 px-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-[#475467]">
                {isActive ? "Total Revenue" : "Salary Account Balance"}
              </p>
              <button
                type="button"
                onClick={toggleDemoPopulatedState}
                className="text-[11px] font-medium text-[#667085] hover:text-[#33A7F5] underline underline-offset-2 cursor-pointer"
              >
                {isActive ? "View empty state" : "Preview active state"}
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <p className="text-3xl sm:text-[34px] font-semibold tracking-tight text-[#101828]">
                {hideBalance
                  ? "₦••••••"
                  : formatNaira(
                      isActive
                        ? dashboardState.salaryIncome.monthlySalary
                        : dashboardState.salaryBalance,
                      { decimals: isActive ? 0 : 2 },
                    )}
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
              {isActive ? (
                <>
                  <span className="text-[#667085]">
                    {dashboardState.linkedPaymentMethod?.label ||
                      "Direct deposit via Access Bank PLC"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPartitionWizardOpen(true)}
                    className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    Configure
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[#667085]">
                    {dashboardState.user.maskedAccountNumber}{" "}
                    {dashboardState.user.firstName}{" "}
                    {dashboardState.user.lastName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAccountDetailsOpen(true)}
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
                {formatNaira(isActive ? splitSummary.allocated : dashboardState.splitAllocation, {
                  decimals: isActive ? 0 : 1,
                })}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs text-[#667085]">
                <span>
                  {isActive
                    ? `${splitSummary.activeRules.length} active rules`
                    : "No set rule"}
                </span>
                <span className="font-medium text-[#12B76A]">
                  {isActive ? `↑ ${splitSummary.allocationPercent}%` : "↑ -"}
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
                {formatNaira(totalInWallets, { decimals: isActive ? 0 : 1 })}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-[#667085]">Active wallets</span>
                <span className="font-medium text-[#101828]">
                  {activeWallets.length > 0
                    ? `${activeWallets.length} active`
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
                {isActive
                  ? dashboardState.nextSplitRun || "Nov 25, 2026"
                  : dashboardState.nextSplitRun || "-"}
              </p>
              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-[#667085]">Fund Status:</span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    isActive || dashboardState.onboardingCompleted
                      ? "bg-[#ECFDF3] text-[#027A48]"
                      : "bg-[#FEF3F2] text-[#B42318]"
                  }`}
                >
                  {isActive ? "Ready" : dashboardState.fundStatus}
                </span>
              </div>
            </Link>
          </div>
        </section>

        {/* Middle Row: Cash Flow & Salary Partition */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <CashFlowCard
              totalAmount={
                isActive
                  ? dashboardState.salaryIncome.monthlySalary
                  : totalInWallets
              }
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              series={isActive ? INITIAL_CASH_FLOW_SERIES : []}
            />
          </div>
          <div className="lg:col-span-4">
            <SalaryPartitionCard
              remaining={partitionTotals.remaining}
              walletsTotal={partitionTotals.walletsMonthly}
              beneficiariesTotal={partitionTotals.beneficiariesMonthly}
              remainingPercentLabel={partitionTotals.remainingPercentLabel}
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

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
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
                    className="w-36 sm:w-44 rounded-xl border border-[#EAECF0] bg-white py-1.5 pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div
                  role="tablist"
                  aria-label="Activity filter"
                  className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs"
                >
                  {ACTIVITY_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activityTab === tab.id}
                      onClick={() => setActivityTab(tab.id)}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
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

            <div className="mt-4 overflow-x-auto">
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
                        onClick={() => item.reference && setSelectedTxn(item)}
                        className={`border-b border-[#F2F4F7] text-xs sm:text-sm text-[#344054] last:border-b-0 ${
                          item.reference ? "hover:bg-[#F9FAFB] cursor-pointer" : ""
                        }`}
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

            {activeWallets.length === 0 ? (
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
                  className="mt-4 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  Create Wallet
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
                <ul className="space-y-2.5">
                  {activeWallets.slice(0, 4).map((wallet) => (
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
                  className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2 text-xs font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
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
      {partitionWizardOpen && (
        <ConfigurePartitionsModal
          isOpen={partitionWizardOpen}
          initialSalaryIncome={dashboardState.salaryIncome}
          existingWallets={dashboardState.destinationWallets}
          existingBeneficiaries={dashboardState.beneficiaries}
          existingRules={dashboardState.splitRules}
          onClose={() => setPartitionWizardOpen(false)}
          onCreateWallet={addWallet}
          onSaveBeneficiary={saveBeneficiary}
          onSaveRule={saveSplitRule}
          onComplete={completePartitionSetup}
        />
      )}

      {/* Account Details Modal */}
      <Modal
        isOpen={accountDetailsOpen}
        onClose={() => setAccountDetailsOpen(false)}
        ariaLabel="Salary account details"
        className="max-w-[420px] p-6 sm:p-7"
      >
        <h2 className="text-lg font-semibold text-[#101828]">
          Salary Account Details
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          {dashboardState.onboardingCompleted
            ? "Use these details to route your salary deposits into PaySplit."
            : "Complete KYC verification to activate your dedicated deposit number."}
        </p>

        <dl className="mt-5 space-y-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-xs sm:text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[#667085]">Account Name</dt>
            <dd className="font-medium text-[#101828]">
              {dashboardState.user.firstName} {dashboardState.user.lastName}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#667085]">Account Number</dt>
            <dd className="font-medium text-[#101828]">
              {dashboardState.onboardingCompleted
                ? dashboardState.user.accountNumber
                : dashboardState.user.maskedAccountNumber}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#667085]">Partner Bank</dt>
            <dd className="font-medium text-[#101828]">
              {dashboardState.user.bankName}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex gap-3">
          {!dashboardState.onboardingCompleted && (
            <Link
              to="/dashboard/onboarding"
              onClick={() => setAccountDetailsOpen(false)}
              className="flex-1 rounded-xl bg-[#33A7F5] py-2.5 text-center text-sm font-medium text-white transition hover:bg-[#2696e3]"
            >
              Complete KYC
            </Link>
          )}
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
      />
    </div>
  );
}
