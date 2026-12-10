import { useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import SplitAllocationSummary from "../../../components/dashboard/split-rules/SplitAllocationSummary";
import SplitRuleModal from "../../../components/dashboard/split-rules/SplitRuleModal";
import {
  computeRuleMonthlyAmount,
  formatNaira,
} from "../dashboardData";

const RULE_STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
];

export default function SplitRules() {
  const {
    dashboardState,
    saveSplitRule,
    toggleSplitRuleStatus,
    deleteSplitRule,
  } = useOutletContext();

  const { splitRules, salaryIncome, wallets, beneficiaries } = dashboardState;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [actionError, setActionError] = useState("");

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

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
        >
          <span aria-hidden="true">+</span>
          <span>Add New Rule</span>
        </button>
      </div>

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
                  <td colSpan={7} className="py-12 text-center">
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
                  return (
                    <tr
                      key={rule.id}
                      className={`transition hover:bg-[#F9FAFB]/70 ${
                        isPaused ? "opacity-60" : ""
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
                          <span>{rule.name}</span>
                          {isPaused && (
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-[#667085]">
                              Paused
                            </span>
                          )}
                        </div>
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
                            onClick={() => handleToggleRule(rule.id)}
                            aria-label={isPaused ? `Resume ${rule.name}` : `Pause ${rule.name}`}
                            title={isPaused ? "Resume rule" : "Pause rule"}
                            className="rounded-lg p-1.5 text-[#475467] transition hover:bg-gray-100 hover:text-[#101828] cursor-pointer"
                          >
                            {isPaused ? (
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
              return (
                <div
                  key={rule.id}
                  className={`rounded-xl border border-[#EAECF0] p-4 ${
                    isPaused ? "opacity-65" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#101828]">
                        {rule.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#667085]">
                        {rule.destination}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[#101828]">
                      {formatNaira(monthlyAmount, { decimals: 0 })}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-col gap-2.5 border-t border-[#F2F4F7] pt-3 text-xs text-[#667085]">
                    <div className="flex items-center justify-between">
                      <span>
                        Method:{" "}
                        <strong className="text-[#101828]">
                          {rule.method === "percentage"
                            ? `${rule.value}%`
                            : formatNaira(rule.value, { decimals: 0 })}
                        </strong>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isPaused
                            ? "bg-gray-100 text-[#667085]"
                            : "bg-[#ECFDF3] text-[#027A48]"
                        }`}
                      >
                        {isPaused ? "Paused" : "Active"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleRule(rule.id)}
                        className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#33A7F5] cursor-pointer"
                      >
                        {isPaused ? "Resume" : "Pause"}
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
          Showing {filteredRules.length} of {splitRules.length} activity entries
        </p>
      </section>

      {modalOpen && (
        <SplitRuleModal
          key={editingRule?.id ?? "new"}
          isOpen={modalOpen}
          initialRule={editingRule}
          existingRules={splitRules}
          walletOptions={wallets}
          beneficiaryOptions={beneficiaries}
          monthlySalary={salaryIncome.monthlySalary}
          onClose={() => setModalOpen(false)}
          onSave={saveSplitRule}
        />
      )}
    </div>
  );
}
