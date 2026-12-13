import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useOutletContext } from "react-router";
import DataTable, { TableCategoryPill, TableStatusPill } from "../../components/DataTable";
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
  const { adminRefreshKey = 0 } = useOutletContext() || {};
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const loadLedger = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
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
        if (active) {
          setError("");
          setData(res);
        }
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load platform ledger.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadLedger();
    return () => {
      active = false;
    };
  }, [search, statusFilter, typeFilter, dateFrom, dateTo, page, refreshKey, adminRefreshKey]);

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

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={async () => {
              setError("");
              setFeedback("");
              try {
                await adminService.exportTransactionsPdf({
                  search,
                  status: statusFilter,
                  type: typeFilter,
                  dateFrom,
                  dateTo,
                });
                setFeedback("Payroll disbursement report downloaded as PDF.");
              } catch (err) {
                setError(err?.message || "Unable to export payroll report PDF.");
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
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
                d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              />
            </svg>
            <span>Export Report PDF</span>
          </button>

          <div className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-1">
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
        <DataTable
          title="Platform Transactions"
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search reference, employee, or destination"
          searchId="admin-transactions-search"
          toolbarContent={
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
          }
          loading={loading}
          rows={items}
          getRowKey={(txn) => txn.id}
          onRowClick={(txn) => setSelectedTxn(txn)}
          emptyTitle="No transactions match the selected filters."
          columns={[
            {
              key: "reference",
              header: "Reference",
              cellClassName: "font-medium text-[#101828] whitespace-nowrap",
              render: (txn) => (
                <div>
                  <div>{txn.reference}</div>
                  {txn.isTest && (
                    <span className="inline-block mt-0.5 rounded bg-[#EFF8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#0B5A91]">
                      Test Pay-in
                    </span>
                  )}
                </div>
              ),
            },
            {
              key: "employee",
              header: "Employee",
              render: (txn) => (
                <div>
                  <Link
                    to={`/admin/users/${txn.userId}`}
                    onClick={(e) => e.stopPropagation()}
                    className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                  >
                    {txn.employeeName || "Employee"}
                  </Link>
                  <span className="text-[11px] text-[#667085]">{txn.employeeEmail}</span>
                </div>
              ),
            },
            {
              key: "destination",
              header: "Destination",
              cellClassName: "text-[#344054]",
              render: (txn) => txn.destination,
            },
            {
              key: "category",
              header: "Category",
              render: (txn) => <TableCategoryPill>{txn.category}</TableCategoryPill>,
            },
            {
              key: "date",
              header: "Date",
              cellClassName: "text-[#667085] whitespace-nowrap",
              render: (txn) => txn.date,
            },
            {
              key: "status",
              header: "Status",
              render: (txn) => <TableStatusPill status={txn.status} />,
            },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              cellClassName: "whitespace-nowrap",
              render: (txn) => {
                const signedAmount =
                  txn.direction === "inflow"
                    ? `+${formatNaira(txn.amount, { decimals: 0 })}`
                    : `-${formatNaira(txn.amount, { decimals: 0 })}`;
                return (
                  <span
                    className={`font-semibold ${
                      txn.direction === "inflow" ? "text-[#12B76A]" : "text-[#33A7F5]"
                    }`}
                  >
                    {signedAmount}
                  </span>
                );
              },
            },
            {
              key: "actions",
              header: "Actions",
              align: "right",
              cellClassName: "whitespace-nowrap",
              render: (txn) => {
                const canRetry = txn.status === "Failed" || txn.status === "Pending";
                return (
                  <div
                    className="inline-flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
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
                );
              },
            },
          ]}
          renderMobileCard={(txn) => {
            const canRetry = txn.status === "Failed" || txn.status === "Pending";
            const signedAmount =
              txn.direction === "inflow"
                ? `+${formatNaira(txn.amount, { decimals: 0 })}`
                : `-${formatNaira(txn.amount, { decimals: 0 })}`;
            return (
              <div
                onClick={() => setSelectedTxn(txn)}
                className="rounded-xl border border-[#EAECF0] p-3.5 space-y-2 cursor-pointer"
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
                    className={`text-xs font-semibold shrink-0 tabular-nums ${
                      txn.direction === "inflow" ? "text-[#12B76A]" : "text-[#33A7F5]"
                    }`}
                  >
                    {signedAmount}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#667085]">{txn.date}</span>
                  <div className="flex items-center gap-2">
                    <TableStatusPill status={txn.status} />
                    {txn.executionId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenExecution(txn.executionId);
                        }}
                        className="min-h-11 px-2 text-[#33A7F5] font-medium hover:underline cursor-pointer"
                      >
                        {loadingExecId === txn.executionId ? "Opening..." : "Split View"}
                      </button>
                    )}
                    {canRetry && (
                      <button
                        type="button"
                        disabled={retryingId === txn.id}
                        onClick={(e) => handleRetryTransaction(e, txn)}
                        className="min-h-11 rounded-md bg-[#33A7F5] px-3 text-[11px] font-medium text-white hover:bg-[#1E96E8] disabled:opacity-50 cursor-pointer"
                      >
                        {retryingId === txn.id ? "Retrying..." : "Retry"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          }}
          footerSummary={`Showing ${items.length} of ${totalCount} ledger entries`}
          pagination={{ page, totalPages, onPageChange: setPage }}
        />
      ) : (
        <DataTable
          title="Recent Split Executions"
          toolbarContent={
            <p className="text-xs text-[#667085]">
              Inspect rule-by-rule allocations and skipped insufficient-balance items.
            </p>
          }
          loading={loading}
          rows={executions}
          getRowKey={(ex) => ex.id}
          emptyTitle="No salary split executions recorded yet."
          columns={[
            {
              key: "payId",
              header: "Pay ID",
              cellClassName: "font-medium text-[#101828] whitespace-nowrap",
              render: (ex) => (
                <div>
                  <div>{ex.payId}</div>
                  {ex.isTestPayin && (
                    <span className="inline-block mt-0.5 rounded bg-[#EFF8FF] px-1.5 py-0.5 text-[10px] font-medium text-[#0B5A91]">
                      Admin Test Pay-in
                    </span>
                  )}
                </div>
              ),
            },
            {
              key: "employee",
              header: "Employee",
              render: (ex) => (
                <div>
                  <Link
                    to={`/admin/users/${ex.userId}`}
                    className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                  >
                    {ex.employeeName || "Employee"}
                  </Link>
                  <span className="text-[11px] text-[#667085]">{ex.employeeEmail}</span>
                </div>
              ),
            },
            {
              key: "source",
              header: "Source",
              cellClassName: "text-[#667085]",
              render: (ex) => ex.sourceLabel,
            },
            {
              key: "submitted",
              header: "Submitted",
              align: "right",
              cellClassName: "font-semibold text-[#101828]",
              render: (ex) => formatNaira(ex.submittedAmount, { decimals: 0 }),
            },
            {
              key: "wallets",
              header: "Wallets",
              align: "right",
              cellClassName: "text-[#33A7F5] font-medium",
              render: (ex) => formatNaira(ex.allocatedWalletsTotal, { decimals: 0 }),
            },
            {
              key: "beneficiaries",
              header: "Beneficiaries",
              align: "right",
              cellClassName: "text-[#344054]",
              render: (ex) => formatNaira(ex.allocatedBeneficiariesTotal, { decimals: 0 }),
            },
            {
              key: "retained",
              header: "Retained",
              align: "right",
              cellClassName: "text-[#667085]",
              render: (ex) => formatNaira(ex.remainingAmount, { decimals: 0 }),
            },
            {
              key: "status",
              header: "Status",
              render: (ex) => <TableStatusPill status={ex.status} />,
            },
            {
              key: "action",
              header: "Action",
              align: "right",
              render: (ex) => (
                <button
                  type="button"
                  onClick={() => handleOpenExecution(ex.id)}
                  className="rounded-lg border border-[#EAECF0] px-3 py-1.5 text-[11px] font-medium text-[#344054] hover:border-[#33A7F5] hover:text-[#33A7F5] cursor-pointer"
                >
                  {loadingExecId === ex.id ? "Loading..." : "Breakdown"}
                </button>
              ),
            },
          ]}
          renderMobileCard={(ex) => (
            <div className="rounded-xl border border-[#EAECF0] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[#101828]">
                    {ex.employeeName || ex.employeeEmail}
                  </p>
                  <p className="truncate text-[11px] text-[#667085]">
                    {ex.payId} · {ex.date}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#101828] tabular-nums">
                  {formatNaira(ex.submittedAmount, { decimals: 0 })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <TableStatusPill status={ex.status} />
                <button
                  type="button"
                  onClick={() => handleOpenExecution(ex.id)}
                  className="min-h-11 rounded-lg bg-[#33A7F5] px-3 text-[11px] font-medium text-white cursor-pointer"
                >
                  {loadingExecId === ex.id ? "Loading..." : "View Breakdown"}
                </button>
              </div>
            </div>
          )}
          footerSummary={`Showing ${executions.length} executions`}
        />
      )}

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={async (txn) => {
          setError("");
          setFeedback("");
          try {
            await adminService.downloadTransactionReceipt(txn);
            setFeedback(`Downloaded PDF receipt for ${txn.reference}.`);
          } catch (err) {
            setError(err?.message || "Unable to download transaction receipt.");
          }
        }}
      />

      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />
    </div>
  );
}
