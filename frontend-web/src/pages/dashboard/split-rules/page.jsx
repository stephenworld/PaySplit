import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router";
import DataTable, {
  TableCategoryPill,
  TableStatusPill,
} from "../../../components/DataTable";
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

export default function SplitRules() {
  const {
    dashboardState,
    realtimeVersion = 0,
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
  const prevRealtimeRef = useRef(realtimeVersion);

  useEffect(() => {
    let active = true;
    const isSilent = prevRealtimeRef.current !== realtimeVersion;
    prevRealtimeRef.current = realtimeVersion;
    const loadExecutions = async () => {
      if (!isSilent) {
        setLoadingExecutions(true);
      }
      try {
        const res = await splitRulesService.listExecutions(20);
        if (active) setExecutions(res?.executions ?? []);
      } catch {
        if (active && !isSilent) setExecutions([]);
      } finally {
        if (active) setLoadingExecutions(false);
      }
    };
    loadExecutions();
    return () => {
      active = false;
    };
  }, [execRefreshKey, realtimeVersion]);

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
      await refreshDashboard?.({ silent: true });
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

      <DataTable
        title="All Salary Rules"
        searchValue={search}
        onSearchChange={setSearch}
        tabs={RULE_STATUS_FILTERS}
        activeTab={statusFilter}
        onTabChange={setStatusFilter}
        tabsAriaLabel="Filter split rules by status"
        tableMinWidth="min-w-[720px]"
        rows={filteredRules}
        rowClassName={(rule) =>
          rule.status === "paused" || rule.status === "draft" ? "opacity-75" : ""
        }
        emptyTitle="No split rules yet"
        emptyDescription="Create a rule to route incoming salary funds automatically."
        columns={[
          {
            key: "name",
            header: "Rule Name",
            cellClassName: "font-medium text-[#101828]",
            render: (rule) => {
              const isPaused = rule.status === "paused";
              const isDraft = rule.status === "draft";
              return (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRuleDetail(rule)}
                    className="text-left font-medium text-[#101828] hover:text-[#33A7F5] hover:underline cursor-pointer"
                  >
                    {rule.name}
                  </button>
                  {isDraft && <TableStatusPill status="Draft" />}
                  {isPaused && <TableStatusPill status="Paused" />}
                </div>
              );
            },
          },
          {
            key: "priority",
            header: "Priority",
            render: (rule) => <TableCategoryPill>#{rule.priority}</TableCategoryPill>,
          },
          {
            key: "destination",
            header: "Destination",
            cellClassName: "text-[#344054]",
          },
          {
            key: "method",
            header: "Method",
            cellClassName: "text-[#344054]",
            render: (rule) =>
              rule.method === "percentage"
                ? `${rule.value}%`
                : formatNaira(rule.value, { decimals: 0 }),
          },
          {
            key: "dateCreated",
            header: "Date Created",
            cellClassName: "text-[#667085] whitespace-nowrap",
          },
          {
            key: "allocated",
            header: "Allocated This Month",
            cellClassName: "font-semibold text-[#101828] tabular-nums whitespace-nowrap",
            render: (rule) =>
              formatNaira(
                computeRuleMonthlyAmount(rule, salaryIncome.monthlySalary),
                { decimals: 0 },
              ),
          },
          {
            key: "actions",
            header: "Action",
            align: "right",
            render: (rule) => {
              const isPaused = rule.status === "paused";
              const isDraft = rule.status === "draft";
              const toggleBlocked = !isKycApproved && rule.status !== "active";
              return (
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
              );
            },
          },
        ]}
        renderMobileCard={(rule) => {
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
                <span className="text-sm font-semibold text-[#101828] tabular-nums">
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
                  <TableStatusPill status={isDraft ? "Draft" : isPaused ? "Paused" : "Active"} />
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
        }}
        footerSummary={`Showing ${filteredRules.length} of ${splitRules.length} split rules`}
      />

      {/* Split Execution History (FR-20) */}
      <DataTable
        title={
          <div>
            <h2 className="text-sm sm:text-base font-medium text-[#101828]">
              Split Execution History
            </h2>
            <p className="mt-0.5 text-xs text-[#667085]">
              Inspect how each salary receipt or manual Run Now distributed funds across your rules.
            </p>
          </div>
        }
        headerActions={
          isKycApproved ? (
            <span className="text-xs text-[#667085]">
              Unallocated Salary Balance:{" "}
              <strong className="text-[#101828]">
                {formatNaira(salaryBalance, { decimals: 2 })}
              </strong>
            </span>
          ) : null
        }
        tableMinWidth="min-w-[740px]"
        loading={loadingExecutions}
        rows={executions}
        onRowClick={(ex) => setSelectedExecution(ex)}
        emptyTitle="No split executions yet"
        emptyDescription="Once salary arrives or you trigger Run Now, each rule breakdown appears here."
        columns={[
          {
            key: "payId",
            header: "Execution Ref",
            cellClassName: "font-medium text-[#101828]",
            render: (ex) => (
              <div>
                <div>{ex.payId}</div>
                <div className="text-[11px] font-normal text-[#667085]">{ex.date}</div>
              </div>
            ),
          },
          {
            key: "sourceLabel",
            header: "Type / Source",
            cellClassName: "text-[#344054]",
            render: (ex) =>
              ex.executionType === "manual"
                ? "Manual Run Now"
                : ex.isTestPayin
                  ? "Admin Test Pay-in"
                  : ex.sourceLabel || "Automatic Salary",
          },
          {
            key: "submittedAmount",
            header: "Amount Used",
            cellClassName: "font-semibold text-[#101828] tabular-nums",
            render: (ex) => formatNaira(ex.submittedAmount, { decimals: 0 }),
          },
          {
            key: "allocatedWalletsTotal",
            header: "Wallets",
            cellClassName: "font-medium text-[#33A7F5] tabular-nums",
            render: (ex) => formatNaira(ex.allocatedWalletsTotal, { decimals: 0 }),
          },
          {
            key: "allocatedBeneficiariesTotal",
            header: "Beneficiaries",
            cellClassName: "text-[#344054] tabular-nums",
            render: (ex) => formatNaira(ex.allocatedBeneficiariesTotal, { decimals: 0 }),
          },
          {
            key: "remainingAmount",
            header: "Remainder",
            cellClassName: "text-[#667085] tabular-nums",
            render: (ex) => formatNaira(ex.remainingAmount, { decimals: 0 }),
          },
          {
            key: "status",
            header: "Status",
            render: (ex) => <TableStatusPill status={ex.status} />,
          },
          {
            key: "actions",
            header: "Breakdown",
            align: "right",
            render: (ex) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedExecution(ex);
                }}
                className="rounded-lg border border-[#EAECF0] px-2.5 py-1 text-[11px] font-medium text-[#344054] hover:border-[#33A7F5] hover:text-[#33A7F5] cursor-pointer"
              >
                View Breakdown
              </button>
            ),
          },
        ]}
        renderMobileCard={(ex) => (
          <button
            key={ex.id}
            type="button"
            onClick={() => setSelectedExecution(ex)}
            className="w-full rounded-xl border border-[#EAECF0] p-3.5 text-left hover:bg-[#F9FAFB] cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#101828]">{ex.payId}</p>
                <p className="text-[11px] text-[#667085]">
                  {ex.executionType === "manual"
                    ? "Manual Run Now"
                    : ex.isTestPayin
                      ? "Admin Test Pay-in"
                      : "Automatic Split"}{" "}
                  &middot; {ex.date}
                </p>
              </div>
              <TableStatusPill status={ex.status} />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs text-[#344054]">
              <span>Used: {formatNaira(ex.submittedAmount, { decimals: 0 })}</span>
              <span className="font-medium text-[#33A7F5]">View Breakdown &rsaquo;</span>
            </div>
          </button>
        )}
      />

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
