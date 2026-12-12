import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import Modal from "../../../components/Modal";
import SplitExecutionDrawer from "../../../components/admin/SplitExecutionDrawer";
import { AuthAlert, AuthSubmitButton } from "../../../components/auth/AuthFormFields";
import SplitAllocationSummary from "../../../components/dashboard/split-rules/SplitAllocationSummary";
import SplitRuleDetailDrawer from "../../../components/dashboard/split-rules/SplitRuleDetailDrawer";
import SplitRuleModal from "../../../components/dashboard/split-rules/SplitRuleModal";
import { splitRulesService } from "../../../services/splitRulesService";
import {
  computeRuleMonthlyAmount,
  formatNaira,
} from "../dashboardData";

const RULE_STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "draft", label: "Draft" },
];

const EXEC_STATUS_BADGES = {
  Completed: "bg-[#ECFDF3] text-[#027A48]",
  "Partially Completed": "bg-[#FFFAEB] text-[#B54708]",
  Pending: "bg-[#EFF8FF] text-[#0B5A91]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

export default function SplitRules() {
  const {
    dashboardState,
    refreshDashboard,
    saveSplitRule,
    toggleSplitRuleStatus,
    deleteSplitRule,
  } = useOutletContext();

  const { user, splitRules, salaryIncome, salaryBalance = 0, wallets, beneficiaries } =
    dashboardState;
  const isKycApproved = Boolean(
    user?.kycStatus === "approved" || user?.onboardingCompleted,
  );
  const activeRules = useMemo(
    () => splitRules.filter((r) => r.status === "active"),
    [splitRules],
  );
  const canRunNow = isKycApproved && Number(salaryBalance) > 0 && activeRules.length > 0;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  const [runNowOpen, setRunNowOpen] = useState(false);
  const [runNowBusy, setRunNowBusy] = useState(false);
  const [runNowError, setRunNowError] = useState("");
  const [executions, setExecutions] = useState([]);
  const [loadingExecutions, setLoadingExecutions] = useState(true);
  const [execRefreshKey, setExecRefreshKey] = useState(0);
  const [selectedExecution, setSelectedExecution] = useState(null);
  const [selectedRuleDetail, setSelectedRuleDetail] = useState(null);

  useEffect(() => {
    let active = true;
    const loadExecutions = async () => {
      setLoadingExecutions(true);
      try {
        const res = await splitRulesService.listExecutions(20);
        if (active) setExecutions(res?.executions ?? []);
      } catch {
        if (active) setExecutions([]);
      } finally {
        if (active) setLoadingExecutions(false);
      }
    };
    loadExecutions();
    return () => {
      active = false;
    };
  }, [execRefreshKey]);

  const filteredRules = useMemo(() => {
    const query = search.trim().toLowerCase();
    return splitRules.filter((rule) => {
      const matchesStatus =
        statusFilter === "all" ? true : rule.status === statusFilter;
      const matchesQuery =
        !query ||
        rule.name.toLowerCase().includes(query) ||
        rule.destination.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });
  }, [splitRules, statusFilter, search]);

  const openCreateModal = () => {
    setEditingRule(null);
    setModalOpen(true);
  };

  const openEditModal = (rule) => {
    setEditingRule(rule);
    setModalOpen(true);
  };

  const handleToggleRule = async (ruleId) => {
    setActionError("");
    try {
      await toggleSplitRuleStatus(ruleId);
    } catch (err) {
      setActionError(err?.message || "Unable to update split rule status.");
    }
  };

  const handleDeleteRule = async (ruleId) => {
    setActionError("");
    try {
      await deleteSplitRule(ruleId);
    } catch (err) {
      setActionError(err?.message || "Unable to delete split rule.");
    }
  };

  const handleConfirmRunNow = async () => {
    setRunNowBusy(true);
    setRunNowError("");
    setActionNotice("");
    try {
      const res = await splitRulesService.runNow();
      setRunNowOpen(false);
      setExecRefreshKey((k) => k + 1);
      await refreshDashboard?.();
      if (res?.execution) {
        setSelectedExecution(res.execution);
        setActionNotice(
          `Manual split ${res.execution.payId} completed (${res.execution.status}).`,
        );
      }
    } catch (err) {
      setRunNowError(err?.message || "Unable to execute split rules now.");
    } finally {
      setRunNowBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
            Split Rules
          </h1>
          <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
            <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
              Dashboard
            </Link>
            <span className="mx-2 text-[#98A2B3]">/</span>
            <span className="text-[#667085]">Split Rules</span>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canRunNow}
            title={
              canRunNow
                ? "Run active split rules against your unallocated salary balance"
                : !isKycApproved
                  ? "Complete KYC to enable Run Now"
                  : Number(salaryBalance) <= 0
                    ? "No unallocated salary balance available"
                    : "Activate at least one split rule first"
            }
            onClick={() => {
              setRunNowError("");
              setRunNowOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#33A7F5] bg-white px-4 py-2.5 text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] disabled:border-gray-200 disabled:text-[#98A2B3] disabled:hover:bg-white disabled:cursor-not-allowed cursor-pointer"
          >
            <span>Run Now</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
          >
            <span aria-hidden="true">+</span>
            <span>Add New Rule</span>
          </button>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
        >
          {actionNotice}
        </div>
      )}

      {!isKycApproved && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-3 text-xs sm:text-sm text-[#0B5A91]">
          <span>
            Your rules are saved in <strong>Draft</strong> mode. Complete KYC identity verification to activate and execute salary splits.
          </span>
          <Link
            to="/dashboard/onboarding"
            className="shrink-0 font-semibold text-[#33A7F5] hover:underline"
          >
            Complete KYC &rarr;
          </Link>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      <SplitAllocationSummary
        rules={splitRules}
        monthlySalary={salaryIncome.monthlySalary}
      />

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h2 className="text-sm sm:text-base font-medium text-[#101828]">
            All Salary Rules
          </h2>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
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
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                className="min-h-11 md:min-h-0 w-full sm:w-48 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <div
              role="tablist"
              aria-label="Filter split rules by status"
              className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar"
            >
              {RULE_STATUS_FILTERS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-10 md:min-h-0 flex-1 sm:flex-initial whitespace-nowrap rounded-lg px-3 py-1.5 md:py-1 transition cursor-pointer ${
                    statusFilter === tab.id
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

        <div className="mt-4 hidden md:block overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                <th className="w-10 rounded-l-lg py-2.5 pl-3">
                  <input
                    type="checkbox"
                    aria-label="Select all split rules"
                    className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                  />
                </th>
                <th className="py-2.5">Rule Name</th>
                <th className="py-2.5">Priority</th>
                <th className="py-2.5">Destination</th>
                <th className="py-2.5">Method</th>
                <th className="py-2.5">Date Created</th>
                <th className="py-2.5">Allocated This Month</th>
                <th className="rounded-r-lg py-2.5 pr-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F4F7] text-xs sm:text-sm">
              {filteredRules.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-sm font-semibold text-[#101828]">
                      No split rules yet
                    </p>
                    <p className="mt-1 text-xs text-[#667085]">
                      Create a rule to route incoming salary funds automatically.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRules.map((rule) => {
                  const monthlyAmount = computeRuleMonthlyAmount(
                    rule,
                    salaryIncome.monthlySalary,
                  );
                  const isPaused = rule.status === "paused";
                  const isDraft = rule.status === "draft";
                  const toggleBlocked = !isKycApproved && rule.status !== "active";
                  return (
                    <tr
                      key={rule.id}
                      className={`transition hover:bg-[#F9FAFB]/70 ${
                        isPaused || isDraft ? "opacity-70" : ""
                      }`}
                    >
                      <td className="py-3.5 pl-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${rule.name}`}
                          className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                        />
                      </td>
                      <td className="py-3.5 font-medium text-[#101828]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedRuleDetail(rule)}
                            className="text-left font-medium text-[#101828] hover:text-[#33A7F5] hover:underline cursor-pointer"
                          >
                            {rule.name}
                          </button>
                          {isDraft && (
                            <span className="rounded-full bg-[#EFF8FF] px-2 py-0.5 text-[10px] font-medium text-[#0B5A91]">
                              Draft
                            </span>
                          )}
                          {isPaused && (
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-[#667085]">
                              Paused
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 text-[#344054]">
                        <span className="inline-block rounded-md bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-medium text-[#344054]">
                          #{rule.priority}
                        </span>
                      </td>
                      <td className="py-3.5 text-[#344054]">
                        {rule.destination}
                      </td>
                      <td className="py-3.5 text-[#344054]">
                        {rule.method === "percentage"
                          ? `${rule.value}%`
                          : formatNaira(rule.value, { decimals: 0 })}
                      </td>
                      <td className="py-3.5 text-[#667085]">
                        {rule.dateCreated}
                      </td>
                      <td className="py-3.5 font-semibold text-[#101828]">
                        {formatNaira(monthlyAmount, { decimals: 0 })}
                      </td>
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={toggleBlocked}
                            onClick={() => handleToggleRule(rule.id)}
                            aria-label={
                              isPaused || isDraft
                                ? `Activate ${rule.name}`
                                : `Pause ${rule.name}`
                            }
                            title={
                              toggleBlocked
                                ? "Complete KYC to activate rule"
                                : isPaused || isDraft
                                  ? "Activate rule"
                                  : "Pause rule"
                            }
                            className="rounded-lg p-1.5 text-[#475467] transition hover:bg-gray-100 hover:text-[#101828] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {isPaused || isDraft ? (
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <polygon points="6 4 20 12 6 20 6 4" strokeLinejoin="round" />
                              </svg>
                            ) : (
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <rect x="6" y="4" width="4" height="16" rx="1" />
                                <rect x="14" y="4" width="4" height="16" rx="1" />
                              </svg>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(rule)}
                            aria-label={`Edit ${rule.name}`}
                            title="Edit rule"
                            className="rounded-lg p-1.5 text-[#475467] transition hover:bg-gray-100 hover:text-[#101828] cursor-pointer"
                          >
                            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            aria-label={`Delete ${rule.name}`}
                            title="Delete rule"
                            className="rounded-lg p-1.5 text-[#F04438] transition hover:bg-red-50 cursor-pointer"
                          >
                            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 space-y-3 md:hidden">
          {filteredRules.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-[#101828]">
                No split rules yet
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                Create a rule to route incoming salary funds automatically.
              </p>
            </div>
          ) : (
            filteredRules.map((rule) => {
              const monthlyAmount = computeRuleMonthlyAmount(
                rule,
                salaryIncome.monthlySalary,
              );
              const isPaused = rule.status === "paused";
              const isDraft = rule.status === "draft";
              const toggleBlocked = !isKycApproved && rule.status !== "active";
              return (
                <div
                  key={rule.id}
                  className={`rounded-xl border border-[#EAECF0] p-4 ${
                    isPaused || isDraft ? "opacity-75" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRuleDetail(rule)}
                      className="text-left cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-[#101828] hover:text-[#33A7F5]">
                        {rule.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#667085]">
                        {rule.destination}
                      </p>
                    </button>
                    <span className="text-sm font-semibold text-[#101828]">
                      {formatNaira(monthlyAmount, { decimals: 0 })}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-col gap-2.5 border-t border-[#F2F4F7] pt-3 text-xs text-[#667085]">
                    <div className="flex items-center justify-between">
                      <span>
                        Priority #{rule.priority} &middot;{" "}
                        <strong className="text-[#101828]">
                          {rule.method === "percentage"
                            ? `${rule.value}%`
                            : formatNaira(rule.value, { decimals: 0 })}
                        </strong>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isDraft
                            ? "bg-[#EFF8FF] text-[#0B5A91]"
                            : isPaused
                              ? "bg-gray-100 text-[#667085]"
                              : "bg-[#ECFDF3] text-[#027A48]"
                        }`}
                      >
                        {isDraft ? "Draft" : isPaused ? "Paused" : "Active"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={toggleBlocked}
                        onClick={() => handleToggleRule(rule.id)}
                        className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#33A7F5] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isPaused || isDraft ? "Activate" : "Pause"}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(rule)}
                        className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#344054] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-3 font-medium text-[#F04438] cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <p className="mt-4 text-xs text-[#667085]">
          Showing {filteredRules.length} of {splitRules.length} split rules
        </p>
      </section>

      {/* Split Execution History (FR-20) */}
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#EAECF0]">
          <div>
            <h2 className="text-sm sm:text-base font-medium text-[#101828]">
              Split Execution History
            </h2>
            <p className="mt-0.5 text-xs text-[#667085]">
              Inspect how each salary receipt or manual Run Now distributed funds across your rules.
            </p>
          </div>
          {isKycApproved && (
            <span className="text-xs text-[#667085]">
              Unallocated Salary Balance:{" "}
              <strong className="text-[#101828]">
                {formatNaira(salaryBalance, { decimals: 2 })}
              </strong>
            </span>
          )}
        </div>

        {loadingExecutions ? (
          <div className="py-10 text-center text-xs sm:text-sm text-[#667085]">
            Loading split history...
          </div>
        ) : executions.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#101828]">No split executions yet</p>
            <p className="mt-1 text-xs text-[#667085]">
              Once salary arrives or you trigger Run Now, each rule breakdown appears here.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 md:hidden">
              {executions.map((ex) => {
                const badge = EXEC_STATUS_BADGES[ex.status] ?? EXEC_STATUS_BADGES.Completed;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExecution(ex)}
                    className="w-full rounded-xl border border-[#EAECF0] p-3.5 text-left hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#101828]">
                          {ex.payId}
                        </p>
                        <p className="text-[11px] text-[#667085]">
                          {ex.executionType === "manual"
                            ? "Manual Run Now"
                            : ex.isTestPayin
                              ? "Admin Test Pay-in"
                              : "Automatic Split"}{" "}
                          &middot; {ex.date}
                        </p>
                      </div>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${badge}`}>
                        {ex.status}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between text-xs text-[#344054]">
                      <span>Used: {formatNaira(ex.submittedAmount, { decimals: 0 })}</span>
                      <span className="font-medium text-[#33A7F5]">View Breakdown &rsaquo;</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] text-left">
                <thead>
                  <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                    <th className="py-2.5 pl-3 rounded-l-lg">Execution Ref</th>
                    <th className="py-2.5">Type / Source</th>
                    <th className="py-2.5">Amount Used</th>
                    <th className="py-2.5">Wallets</th>
                    <th className="py-2.5">Beneficiaries</th>
                    <th className="py-2.5">Remainder</th>
                    <th className="py-2.5">Status</th>
                    <th className="py-2.5 pr-3 text-right rounded-r-lg">Breakdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-xs">
                  {executions.map((ex) => {
                    const badge = EXEC_STATUS_BADGES[ex.status] ?? EXEC_STATUS_BADGES.Completed;
                    return (
                      <tr key={ex.id} className="hover:bg-[#F9FAFB]/70">
                        <td className="py-3.5 pl-3 font-medium text-[#101828]">
                          <div>{ex.payId}</div>
                          <div className="text-[11px] font-normal text-[#667085]">{ex.date}</div>
                        </td>
                        <td className="py-3.5 text-[#344054]">
                          {ex.executionType === "manual"
                            ? "Manual Run Now"
                            : ex.isTestPayin
                              ? "Admin Test Pay-in"
                              : ex.sourceLabel || "Automatic Salary"}
                        </td>
                        <td className="py-3.5 font-semibold text-[#101828]">
                          {formatNaira(ex.submittedAmount, { decimals: 0 })}
                        </td>
                        <td className="py-3.5 text-[#33A7F5] font-medium">
                          {formatNaira(ex.allocatedWalletsTotal, { decimals: 0 })}
                        </td>
                        <td className="py-3.5 text-[#344054]">
                          {formatNaira(ex.allocatedBeneficiariesTotal, { decimals: 0 })}
                        </td>
                        <td className="py-3.5 text-[#667085]">
                          {formatNaira(ex.remainingAmount, { decimals: 0 })}
                        </td>
                        <td className="py-3.5">
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${badge}`}>
                            {ex.status}
                          </span>
                        </td>
                        <td className="py-3.5 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedExecution(ex)}
                            className="rounded-lg border border-[#EAECF0] px-2.5 py-1 text-[11px] font-medium text-[#344054] hover:border-[#33A7F5] hover:text-[#33A7F5] cursor-pointer"
                          >
                            View Breakdown
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {runNowOpen && (
        <Modal
          isOpen={runNowOpen}
          onClose={() => !runNowBusy && setRunNowOpen(false)}
          ariaLabel="Review Manual Split Run"
          className="max-w-[490px] p-6 sm:p-7"
        >
          <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
            Confirm Manual Run Now
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#667085]">
            Evaluate your active rules in priority order against your current unallocated salary balance of{" "}
            <strong className="text-[#101828]">
              {formatNaira(salaryBalance, { decimals: 2 })}
            </strong>
            .
          </p>

          <AuthAlert variant="error" message={runNowError} />

          <div className="mt-4 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3">
            {activeRules.map((rule) => {
              const estAmount = computeRuleMonthlyAmount(rule, salaryBalance);
              return (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-[#EAECF0] text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#101828] truncate">
                      #{rule.priority} {rule.name}
                    </p>
                    <p className="text-[11px] text-[#667085] truncate">{rule.destination}</p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#33A7F5]">
                    {formatNaira(estAmount, { decimals: 0 })}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={runNowBusy}
              onClick={() => setRunNowOpen(false)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <AuthSubmitButton
              type="button"
              onClick={handleConfirmRunNow}
              isLoading={runNowBusy}
              loadingText="Executing..."
            >
              Confirm Run Now
            </AuthSubmitButton>
          </div>
        </Modal>
      )}

      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />

      <SplitRuleDetailDrawer
        rule={selectedRuleDetail}
        monthlySalary={salaryIncome.monthlySalary}
        executions={executions}
        kycApproved={isKycApproved}
        onClose={() => setSelectedRuleDetail(null)}
        onEdit={(rule) => openEditModal(rule)}
        onToggle={handleToggleRule}
        onOpenExecution={(ex) => setSelectedExecution(ex)}
      />

      {modalOpen && (
        <SplitRuleModal
          key={editingRule?.id ?? "new"}
          isOpen={modalOpen}
          initialRule={editingRule}
          existingRules={splitRules}
          walletOptions={wallets}
          beneficiaryOptions={beneficiaries}
          monthlySalary={salaryIncome.monthlySalary}
          kycApproved={isKycApproved}
          onSelectExistingRule={(existingRule) => setEditingRule(existingRule)}
          onClose={() => setModalOpen(false)}
          onSave={saveSplitRule}
        />
      )}
    </div>
  );
}
