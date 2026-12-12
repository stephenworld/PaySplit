import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import SplitExecutionDrawer from "../../components/admin/SplitExecutionDrawer";
import TransactionDetailsDrawer from "../../components/dashboard/transactions/TransactionDetailsDrawer";
import { adminService } from "../../services/adminService";
import { formatNaira } from "../dashboard/dashboardData";

const STATUS_FILTERS = [
  { id: "all", label: "All Status" },
  { id: "Success", label: "Success" },
  { id: "Pending", label: "Pending" },
  { id: "Failed", label: "Failed" },
];

const TYPE_FILTERS = [
  { id: "all", label: "All Types" },
  { id: "salary", label: "Salary" },
  { id: "wallet", label: "Wallet" },
  { id: "beneficiary", label: "Beneficiary" },
];

const TXN_BADGES = {
  Success: "bg-[#ECFDF3] text-[#027A48]",
  Pending: "bg-[#FFFAEB] text-[#B54708]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

const EXEC_BADGES = {
  Completed: "bg-[#ECFDF3] text-[#027A48]",
  "Partially Completed": "bg-[#FFFAEB] text-[#B54708]",
  Pending: "bg-[#EFF8FF] text-[#0B5A91]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

function downloadTransactionCsv(txn) {
  const rows = [
    ["Reference", "Employee", "Destination", "Category", "Type", "Status", "Amount", "Date"],
    [
      txn.reference || "",
      txn.employeeName || "",
      txn.destination || "",
      txn.category || "",
      txn.destinationType || txn.type || "",
      txn.status || "",
      String(txn.amount ?? 0),
      txn.date || "",
    ],
  ];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${txn.reference || "paysplit-receipt"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminTransactionsPage() {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("transactions");
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [retryingId, setRetryingId] = useState(null);

  const [selectedTxn, setSelectedTxn] = useState(null);
  const [selectedExecution, setSelectedExecution] = useState(null);
  const [loadingExecId, setLoadingExecId] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const loadLedger = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminService.listTransactions({
          search,
          status: statusFilter,
          type: typeFilter,
          dateFrom,
          dateTo,
          page,
          limit: 15,
        });
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err?.message || "Could not load platform ledger.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadLedger();
    return () => {
      active = false;
    };
  }, [search, statusFilter, typeFilter, dateFrom, dateTo, page, refreshKey]);

  const handleOpenExecution = async (executionId) => {
    if (!executionId) return;
    setLoadingExecId(executionId);
    setError("");
    try {
      const res = await adminService.getSplitExecution(executionId);
      setSelectedExecution(res?.execution ?? null);
    } catch (err) {
      setError(err?.message || "Could not load split breakdown.");
    } finally {
      setLoadingExecId(null);
    }
  };

  const handleRetryTransaction = async (e, txn) => {
    e.stopPropagation();
    setRetryingId(txn.id);
    setError("");
    setFeedback("");
    try {
      const res = await adminService.retryTransaction(txn.id);
      setFeedback(`Transaction ${res?.transaction?.reference || txn.reference} reconciled to Success.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err?.message || "Could not reconcile transaction.");
    } finally {
      setRetryingId(null);
    }
  };

  const items = data?.items ?? [];
  const executions = data?.executions ?? [];
  const totalPages = data?.totalPages ?? 1;
  const totalCount = data?.total ?? 0;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">Global Ledger</h1>
          <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
            <Link to="/admin" className="text-[#33A7F5] hover:underline">
              Dashboard
            </Link>
            <span className="mx-2 text-[#98A2B3]">/</span>
            <span className="text-[#667085]">Transactions &amp; Split Monitoring</span>
          </nav>
        </div>

        <div className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-1 self-start">
          {[
            { id: "transactions", label: "Transactions" },
            { id: "executions", label: "Split Executions" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "bg-white text-[#101828] shadow-xs"
                  : "text-[#667085] hover:text-[#101828]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs sm:text-sm text-emerald-700">
          {feedback}
        </div>
      )}

      {activeTab === "transactions" ? (
        <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5">
          {/* Search & Filters */}
          <div className="flex flex-col gap-3 pb-4 border-b border-[#EAECF0]">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-[320px]">
                <svg
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search reference, employee, or destination"
                  className="h-11 md:h-9 w-full rounded-lg border border-[#EAECF0] bg-white pl-9 pr-3 text-base md:text-xs text-[#101828] placeholder-[#98A2B3] outline-none focus:border-[#33A7F5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-11 md:h-9 rounded-lg border border-[#EAECF0] bg-white px-2.5 text-base md:text-xs text-[#344054] outline-none focus:border-[#33A7F5]"
                >
                  {STATUS_FILTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by type"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-11 md:h-9 rounded-lg border border-[#EAECF0] bg-white px-2.5 text-base md:text-xs text-[#344054] outline-none focus:border-[#33A7F5]"
                >
                  {TYPE_FILTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  aria-label="Date from"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-11 md:h-9 rounded-lg border border-[#EAECF0] bg-white px-2.5 text-base md:text-xs text-[#344054] outline-none focus:border-[#33A7F5]"
                />

                <input
                  type="date"
                  aria-label="Date to"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-11 md:h-9 rounded-lg border border-[#EAECF0] bg-white px-2.5 text-base md:text-xs text-[#344054] outline-none focus:border-[#33A7F5]"
                />

                {(search || statusFilter !== "all" || typeFilter !== "all" || dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("all");
                      setTypeFilter("all");
                      setDateFrom("");
                      setDateTo("");
                      setPage(1);
                    }}
                    className="col-span-2 sm:col-span-1 h-11 md:h-9 rounded-lg border border-[#EAECF0] px-3 text-xs font-medium text-[#667085] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#667085]">
              Loading platform transactions...
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#667085]">
              No transactions match the selected filters.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="divide-y divide-[#F2F4F7] md:hidden">
                {items.map((txn) => {
                  const badge = TXN_BADGES[txn.status] ?? TXN_BADGES.Success;
                  const canRetry = txn.status === "Failed" || txn.status === "Pending";
                  const signedAmount =
                    txn.direction === "inflow"
                      ? `+${formatNaira(txn.amount, { decimals: 0 })}`
                      : `-${formatNaira(txn.amount, { decimals: 0 })}`;
                  return (
                    <div
                      key={txn.id}
                      onClick={() => setSelectedTxn(txn)}
                      className="py-3.5 space-y-2 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#101828] truncate">
                            {txn.destination}
                          </p>
                          <p className="text-[11px] text-[#667085] truncate">
                            {txn.employeeName || txn.employeeEmail} · {txn.reference}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            txn.direction === "inflow" ? "text-[#12B76A]" : "text-[#33A7F5]"
                          }`}
                        >
                          {signedAmount}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#667085]">{txn.date}</span>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md px-2 py-0.5 font-medium ${badge}`}>
                            {txn.status}
                          </span>
                          {txn.executionId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenExecution(txn.executionId);
                              }}
                              className="text-[#33A7F5] font-medium hover:underline cursor-pointer"
                            >
                              {loadingExecId === txn.executionId ? "Opening..." : "Split View"}
                            </button>
                          )}
                          {canRetry && (
                            <button
                              type="button"
                              disabled={retryingId === txn.id}
                              onClick={(e) => handleRetryTransaction(e, txn)}
                              className="rounded-md bg-[#33A7F5] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E96E8] disabled:opacity-50 cursor-pointer"
                            >
                              {retryingId === txn.id ? "Retrying..." : "Retry"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F9FAFB] text-[11px] font-medium text-[#667085]">
                      <th className="py-3 px-3 rounded-l-lg">Reference</th>
                      <th className="py-3 px-3">Employee</th>
                      <th className="py-3 px-3">Destination</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3 text-right rounded-r-lg">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-xs">
                    {items.map((txn) => {
                      const badge = TXN_BADGES[txn.status] ?? TXN_BADGES.Success;
                      const canRetry = txn.status === "Failed" || txn.status === "Pending";
                      const signedAmount =
                        txn.direction === "inflow"
                          ? `+${formatNaira(txn.amount, { decimals: 0 })}`
                          : `-${formatNaira(txn.amount, { decimals: 0 })}`;
                      return (
                        <tr
                          key={txn.id}
                          onClick={() => setSelectedTxn(txn)}
                          className="hover:bg-[#F9FAFB]/80 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-3 font-medium text-[#101828] whitespace-nowrap">
                            <div>{txn.reference}</div>
                            {txn.isTest && (
                              <span className="inline-block mt-0.5 rounded bg-[#EFF8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#0B5A91]">
                                Test Pay-in
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <Link
                              to={`/admin/users/${txn.userId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                            >
                              {txn.employeeName || "Employee"}
                            </Link>
                            <span className="text-[11px] text-[#667085]">{txn.employeeEmail}</span>
                          </td>
                          <td className="py-3.5 px-3 text-[#344054]">{txn.destination}</td>
                          <td className="py-3.5 px-3">
                            <span className="rounded-md border border-[#EAECF0] bg-[#F9FAFB] px-2 py-0.5 text-[11px] text-[#344054]">
                              {txn.category}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-[#667085] whitespace-nowrap">{txn.date}</td>
                          <td className="py-3.5 px-3">
                            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${badge}`}>
                              {txn.status}
                            </span>
                          </td>
                          <td
                            className={`py-3.5 px-3 text-right font-semibold whitespace-nowrap ${
                              txn.direction === "inflow" ? "text-[#12B76A]" : "text-[#33A7F5]"
                            }`}
                          >
                            {signedAmount}
                          </td>
                          <td
                            className="py-3.5 px-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              {txn.executionId && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenExecution(txn.executionId)}
                                  className="rounded-lg border border-[#EAECF0] px-2.5 py-1 text-[11px] font-medium text-[#344054] hover:border-[#33A7F5] hover:text-[#33A7F5] cursor-pointer"
                                >
                                  {loadingExecId === txn.executionId ? "..." : "Breakdown"}
                                </button>
                              )}
                              {canRetry && (
                                <button
                                  type="button"
                                  disabled={retryingId === txn.id}
                                  onClick={(e) => handleRetryTransaction(e, txn)}
                                  className="rounded-lg bg-[#33A7F5] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E96E8] disabled:opacity-50 cursor-pointer"
                                >
                                  {retryingId === txn.id ? "Retrying..." : "Reconcile"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#EAECF0] pt-4 text-xs text-[#667085]">
                <p>
                  Showing {items.length} of {totalCount} ledger entries
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-9 rounded-lg border border-[#EAECF0] px-3 text-xs font-medium text-[#344054] disabled:opacity-40 hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Prev
                  </button>
                  <span className="px-2 text-xs font-medium text-[#101828]">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-9 rounded-lg border border-[#EAECF0] px-3 text-xs font-medium text-[#344054] disabled:opacity-40 hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
            <div>
              <h2 className="text-sm font-medium text-[#101828]">Recent Split Executions</h2>
              <p className="text-xs text-[#667085]">
                Inspect rule-by-rule allocations and skipped insufficient-balance items.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#667085]">
              Loading split executions...
            </div>
          ) : executions.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#667085]">
              No salary split executions recorded yet.
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#F2F4F7] md:hidden">
                {executions.map((ex) => {
                  const badge = EXEC_BADGES[ex.status] ?? EXEC_BADGES.Completed;
                  return (
                    <div key={ex.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium text-[#101828]">
                            {ex.employeeName || ex.employeeEmail}
                          </p>
                          <p className="text-[11px] text-[#667085]">
                            {ex.payId} · {ex.date}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-[#101828]">
                          {formatNaira(ex.submittedAmount, { decimals: 0 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`rounded-md px-2 py-0.5 font-medium ${badge}`}>
                          {ex.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenExecution(ex.id)}
                          className="rounded-lg bg-[#33A7F5] px-3 py-1.5 text-[11px] font-medium text-white cursor-pointer"
                        >
                          View Breakdown
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F9FAFB] text-[11px] font-medium text-[#667085]">
                      <th className="py-3 px-3 rounded-l-lg">Pay ID</th>
                      <th className="py-3 px-3">Employee</th>
                      <th className="py-3 px-3">Source</th>
                      <th className="py-3 px-3">Submitted</th>
                      <th className="py-3 px-3">Wallets</th>
                      <th className="py-3 px-3">Beneficiaries</th>
                      <th className="py-3 px-3">Retained</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right rounded-r-lg">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-xs">
                    {executions.map((ex) => {
                      const badge = EXEC_BADGES[ex.status] ?? EXEC_BADGES.Completed;
                      return (
                        <tr key={ex.id} className="hover:bg-[#F9FAFB]/80">
                          <td className="py-3.5 px-3 font-medium text-[#101828] whitespace-nowrap">
                            <div>{ex.payId}</div>
                            {ex.isTestPayin && (
                              <span className="inline-block mt-0.5 rounded bg-[#EFF8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#0B5A91]">
                                Admin Test Pay-in
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <Link
                              to={`/admin/users/${ex.userId}`}
                              className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                            >
                              {ex.employeeName || "Employee"}
                            </Link>
                            <span className="text-[11px] text-[#667085]">{ex.employeeEmail}</span>
                          </td>
                          <td className="py-3.5 px-3 text-[#667085]">{ex.sourceLabel}</td>
                          <td className="py-3.5 px-3 font-semibold text-[#101828]">
                            {formatNaira(ex.submittedAmount, { decimals: 0 })}
                          </td>
                          <td className="py-3.5 px-3 text-[#33A7F5] font-medium">
                            {formatNaira(ex.allocatedWalletsTotal, { decimals: 0 })}
                          </td>
                          <td className="py-3.5 px-3 text-[#344054]">
                            {formatNaira(ex.allocatedBeneficiariesTotal, { decimals: 0 })}
                          </td>
                          <td className="py-3.5 px-3 text-[#667085]">
                            {formatNaira(ex.remainingAmount, { decimals: 0 })}
                          </td>
                          <td className="py-3.5 px-3">
                            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${badge}`}>
                              {ex.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleOpenExecution(ex.id)}
                              className="rounded-lg border border-[#EAECF0] px-3 py-1.5 text-[11px] font-medium text-[#344054] hover:border-[#33A7F5] hover:text-[#33A7F5] cursor-pointer"
                            >
                              {loadingExecId === ex.id ? "Loading..." : "Breakdown"}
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
      )}

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={downloadTransactionCsv}
      />

      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />
    </div>
  );
}
