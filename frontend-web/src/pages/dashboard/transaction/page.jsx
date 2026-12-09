import { useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router";
import TransactionDetailsDrawer from "../../../components/dashboard/transactions/TransactionDetailsDrawer";
import { formatNaira } from "../dashboardData";

const TYPE_FILTERS = [
  { id: "all", label: "All" },
  { id: "wallet", label: "Wallet" },
  { id: "beneficiary", label: "Beneficiary" },
];

const STATUS_STYLES = {
  Success: "bg-[#ECFDF3] text-[#027A48]",
  Pending: "bg-[#FFFAEB] text-[#B54708]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

const PAGE_SIZE = 10;

function DirectionIcon({ txn }) {
  if (txn.direction === "inflow") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#12B76A]">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 7L7 17M7 17h8M7 17V9" />
        </svg>
      </span>
    );
  }
  if (txn.type === "wallet") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFF8FF] text-[#33A7F5]">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M17 7H9M17 7v8" />
        </svg>
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FEF3F2] text-[#F04438]">
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M17 7H9M17 7v8" />
      </svg>
    </span>
  );
}

function getAmountPresentation(txn) {
  const formatted = formatNaira(txn.amount, { decimals: 0 });
  if (txn.direction === "inflow") {
    return { text: formatted, className: "text-[#12B76A]" };
  }
  if (txn.type === "wallet") {
    return { text: `-${formatted}`, className: "text-[#33A7F5]" };
  }
  return { text: `-${formatted}`, className: "text-[#F04438]" };
}

export default function Transactions() {
  const { dashboardState } = useOutletContext();
  const allTransactions = dashboardState.transactions;

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [exportMessage, setExportMessage] = useState("");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allTransactions.filter((txn) => {
      const matchesType = typeFilter === "all" ? true : txn.type === typeFilter;
      const matchesStatus =
        statusFilter === "all" ? true : txn.status === statusFilter;
      const matchesQuery =
        !query ||
        txn.reference.toLowerCase().includes(query) ||
        txn.destination.toLowerCase().includes(query) ||
        txn.category.toLowerCase().includes(query);
      return matchesType && matchesStatus && matchesQuery;
    });
  }, [allTransactions, typeFilter, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const handleExportCsv = (rows = filtered, filename = "paysplit-transactions.csv") => {
    const headers = [
      "Reference",
      "Destination",
      "Type",
      "Category",
      "Date",
      "Status",
      "Amount",
    ];
    const csvRows = [
      headers.join(","),
      ...rows.map((txn) =>
        [
          txn.reference,
          `"${txn.destination.replace(/"/g, '""')}"`,
          txn.destinationType,
          txn.category,
          `"${txn.date}"`,
          txn.status,
          txn.direction === "inflow" ? txn.amount : -txn.amount,
        ].join(","),
      ),
    ];

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setExportMessage(`Exported ${rows.length} transaction record${rows.length === 1 ? "" : "s"}.`);
    window.setTimeout(() => setExportMessage(""), 3000);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
            Transactions
          </h1>
          <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
            <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
              Dashboard
            </Link>
            <span className="mx-2 text-[#98A2B3]">/</span>
            <span className="text-[#667085]">Transactions</span>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => handleExportCsv(filtered)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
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
          <span>Export Statement CSV</span>
        </button>
      </div>

      {exportMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
        >
          {exportMessage}
        </div>
      )}

      {/* Main History Table Card */}
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm sm:text-base font-medium text-[#101828]">
            Transaction &amp; Splits History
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
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search"
                className="w-40 sm:w-48 rounded-xl border border-[#EAECF0] bg-white py-1.5 pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <label className="sr-only" htmlFor="txn-status-filter">
              Filter by status
            </label>
            <select
              id="txn-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="rounded-xl border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs text-[#344054] outline-none transition focus:border-[#33A7F5] cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="Success">Success</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
            </select>

            <div
              role="tablist"
              aria-label="Filter transactions by destination type"
              className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs"
            >
              {TYPE_FILTERS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={typeFilter === tab.id}
                  onClick={() => {
                    setTypeFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`rounded-lg px-3 py-1 transition cursor-pointer ${
                    typeFilter === tab.id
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

        {/* Desktop Table */}
        <div className="mt-4 hidden md:block overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                <th className="w-10 rounded-l-lg py-2.5 pl-3">
                  <input
                    type="checkbox"
                    aria-label="Select all transactions"
                    className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                  />
                </th>
                <th className="py-2.5">Reference</th>
                <th className="py-2.5">Destination</th>
                <th className="py-2.5">Category</th>
                <th className="py-2.5">Date</th>
                <th className="py-2.5">Status</th>
                <th className="py-2.5 text-right">Amount</th>
                <th className="w-10 rounded-r-lg py-2.5 pr-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F4F7] text-xs sm:text-sm">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-sm font-semibold text-[#101828]">
                      No transactions match your filters
                    </p>
                    <p className="mt-1 text-xs text-[#667085]">
                      Try clearing your search or switching transaction filters.
                    </p>
                  </td>
                </tr>
              ) : (
                paginated.map((txn) => {
                  const amountDisplay = getAmountPresentation(txn);
                  const statusClass =
                    STATUS_STYLES[txn.status] ?? STATUS_STYLES.Success;

                  return (
                    <tr
                      key={txn.id}
                      onClick={() => setSelectedTxn(txn)}
                      className="transition hover:bg-[#F9FAFB] cursor-pointer"
                    >
                      <td
                        className="py-3.5 pl-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select transaction ${txn.reference}`}
                          className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                        />
                      </td>
                      <td className="py-3.5 font-medium text-[#344054]">
                        {txn.reference}
                      </td>
                      <td className="py-3.5">
                        <div className="flex items-center gap-2.5">
                          <DirectionIcon txn={txn} />
                          <span className="text-[#101828]">{txn.destination}</span>
                        </div>
                      </td>
                      <td className="py-3.5">
                        <span className="inline-block rounded-md bg-[#F2F4F7] px-2.5 py-1 text-xs font-medium text-[#344054]">
                          {txn.category}
                        </span>
                      </td>
                      <td className="py-3.5 text-[#667085]">{txn.date}</td>
                      <td className="py-3.5">
                        <span
                          className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-medium ${statusClass}`}
                        >
                          {txn.status}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 text-right font-semibold ${amountDisplay.className}`}
                      >
                        {amountDisplay.text}
                      </td>
                      <td className="py-3.5 pr-3 text-right text-[#98A2B3]">
                        &rsaquo;
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="mt-4 space-y-3 md:hidden">
          {paginated.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-[#101828]">
                No transactions match your filters
              </p>
            </div>
          ) : (
            paginated.map((txn) => {
              const amountDisplay = getAmountPresentation(txn);
              const statusClass =
                STATUS_STYLES[txn.status] ?? STATUS_STYLES.Success;

              return (
                <button
                  key={txn.id}
                  type="button"
                  onClick={() => setSelectedTxn(txn)}
                  className="w-full rounded-xl border border-[#EAECF0] p-3.5 text-left transition hover:bg-[#F9FAFB]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <DirectionIcon txn={txn} />
                      <div>
                        <p className="text-sm font-medium text-[#101828]">
                          {txn.destination}
                        </p>
                        <p className="text-[11px] text-[#667085]">
                          {txn.reference}
                        </p>
                      </div>
                    </div>
                    <span className={`text-sm font-semibold ${amountDisplay.className}`}>
                      {amountDisplay.text}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-xs text-[#667085]">
                    <span>{txn.date}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${statusClass}`}
                    >
                      {txn.status}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer & Pagination */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F2F4F7] pt-4 text-xs text-[#667085]">
          <p>
            Showing {paginated.length} of {filtered.length} activity entries
          </p>

          <nav aria-label="Pagination" className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              aria-label="Previous page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#475467] transition hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed cursor-pointer"
            >
              &lsaquo;
            </button>

            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
              (pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  aria-current={pageNum === safePage ? "page" : undefined}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition cursor-pointer ${
                    pageNum === safePage
                      ? "bg-[#101828] text-white"
                      : "text-[#667085] hover:bg-gray-100"
                  }`}
                >
                  {pageNum}
                </button>
              ),
            )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() =>
                setCurrentPage((prev) => Math.min(totalPages, prev + 1))
              }
              aria-label="Next page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#475467] transition hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed cursor-pointer"
            >
              &rsaquo;
            </button>
          </nav>
        </div>
      </section>

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={(txn) => {
          handleExportCsv([txn], `${txn.reference.toLowerCase()}.csv`);
        }}
      />
    </div>
  );
}
