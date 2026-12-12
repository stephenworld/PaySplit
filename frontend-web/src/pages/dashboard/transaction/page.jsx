import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";
import TransactionDetailsDrawer from "../../../components/dashboard/transactions/TransactionDetailsDrawer";
import { transactionsService } from "../../../services/transactionsService";
import { formatNaira } from "../dashboardData";

const TYPE_FILTERS = [
  { id: "all", label: "All" },
  { id: "inflow", label: "Salary" },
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
  const outletCtx = useOutletContext();
  const wallets = outletCtx?.dashboardState?.wallets ?? [];
  const beneficiaries = outletCtx?.dashboardState?.beneficiaries ?? [];

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedTxn, setSelectedTxn] = useState(null);
  const [exportMessage, setExportMessage] = useState("");

  const parsedWalletId = destinationFilter.startsWith("wallet:")
    ? Number(destinationFilter.split(":")[1])
    : undefined;
  const parsedBeneficiaryId = destinationFilter.startsWith("beneficiary:")
    ? Number(destinationFilter.split(":")[1])
    : undefined;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      transactionsService
        .list({
          search,
          type: typeFilter,
          status: statusFilter,
          walletId: parsedWalletId,
          beneficiaryId: parsedBeneficiaryId,
          dateFrom,
          dateTo,
          page: currentPage,
          limit: PAGE_SIZE,
        })
        .then((res) => {
          if (cancelled) return;
          setItems(res?.items ?? []);
          setTotal(res?.total ?? 0);
          setTotalPages(res?.totalPages ?? 1);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err?.message || "Failed to load transactions.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, typeFilter, statusFilter, parsedWalletId, parsedBeneficiaryId, dateFrom, dateTo, currentPage]);

  const handleExportCsv = async () => {
    try {
      await transactionsService.exportCsv({
        search,
        type: typeFilter,
        status: statusFilter,
        walletId: parsedWalletId,
        beneficiaryId: parsedBeneficiaryId,
        dateFrom,
        dateTo,
        filename: "paysplit-transactions.csv",
      });
      setExportMessage("Transaction statement downloaded as CSV.");
      window.setTimeout(() => setExportMessage(""), 3000);
    } catch (err) {
      setError(err?.message || "Unable to export statement CSV.");
    }
  };

  const handleExportPdf = async () => {
    try {
      await transactionsService.exportPdf({
        search,
        type: typeFilter,
        status: statusFilter,
        walletId: parsedWalletId,
        beneficiaryId: parsedBeneficiaryId,
        dateFrom,
        dateTo,
        filename: "paysplit-statement.pdf",
      });
      setExportMessage("Transaction statement downloaded as PDF.");
      window.setTimeout(() => setExportMessage(""), 3000);
    } catch (err) {
      setError(err?.message || "Unable to export statement PDF.");
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-12 sm:px-6 lg:px-10">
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

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
          >
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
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
            <span>Export Statement PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {exportMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
        >
          {exportMessage}
        </div>
      )}

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-medium text-[#101828]">
              Transaction &amp; Splits History
            </h2>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className="md:hidden inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 text-xs font-medium text-[#344054] cursor-pointer"
            >
              <span>Filters</span>
              {(statusFilter !== "all" ||
                typeFilter !== "all" ||
                destinationFilter !== "all" ||
                dateFrom ||
                dateTo ||
                search.trim()) && (
                <span className="h-2 w-2 rounded-full bg-[#33A7F5]" />
              )}
            </button>
          </div>

          <div
            className={`${
              mobileFiltersOpen ? "flex" : "hidden"
            } md:flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5`}
          >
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
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search"
                className="min-h-11 md:min-h-0 w-full sm:w-48 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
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
              className="min-h-11 md:min-h-0 w-full sm:w-auto rounded-xl border border-[#EAECF0] bg-white px-3 md:px-2.5 py-2 md:py-1.5 text-base md:text-xs text-[#344054] outline-none transition focus:border-[#33A7F5] cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="Success">Success</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
            </select>

            <label className="sr-only" htmlFor="txn-destination-filter">
              Filter by destination
            </label>
            <select
              id="txn-destination-filter"
              value={destinationFilter}
              onChange={(e) => {
                setDestinationFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="min-h-11 md:min-h-0 w-full sm:w-auto rounded-xl border border-[#EAECF0] bg-white px-3 md:px-2.5 py-2 md:py-1.5 text-base md:text-xs text-[#344054] outline-none transition focus:border-[#33A7F5] cursor-pointer"
            >
              <option value="all">All Destinations</option>
              {wallets.map((w) => (
                <option key={`w-${w.id}`} value={`wallet:${w.id}`}>
                  Wallet: {w.name}
                </option>
              ))}
              {beneficiaries.map((b) => (
                <option key={`b-${b.id}`} value={`beneficiary:${b.id}`}>
                  Beneficiary: {b.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setCurrentPage(1);
              }}
              className="min-h-11 md:min-h-0 w-full sm:w-auto rounded-xl border border-[#EAECF0] bg-white px-3 md:px-2.5 py-2 md:py-1.5 text-base md:text-xs text-[#344054] outline-none transition focus:border-[#33A7F5]"
            />

            <input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setCurrentPage(1);
              }}
              className="min-h-11 md:min-h-0 w-full sm:w-auto rounded-xl border border-[#EAECF0] bg-white px-3 md:px-2.5 py-2 md:py-1.5 text-base md:text-xs text-[#344054] outline-none transition focus:border-[#33A7F5]"
            />

            <div
              role="tablist"
              aria-label="Filter transactions by destination type"
              className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar"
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
                  className={`min-h-10 md:min-h-0 flex-1 sm:flex-initial whitespace-nowrap rounded-lg px-3 py-1.5 md:py-1 transition cursor-pointer ${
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
              {loading ? (
                Array.from({ length: 4 }, (_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="py-3">
                      <div className="h-8 animate-pulse rounded-lg bg-gray-100" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-sm font-semibold text-[#101828]">
                      No transactions yet
                    </p>
                    <p className="mt-1 text-xs text-[#667085]">
                      Deposits, wallet transfers, and split payouts will appear
                      here.
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((txn) => {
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
          {loading ? (
            <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
          ) : items.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-[#101828]">
                No transactions yet
              </p>
            </div>
          ) : (
            items.map((txn) => {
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
            Showing {items.length} of {total} activity entries
          </p>

          <nav aria-label="Pagination" className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              aria-label="Previous page"
              className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-[#475467] transition hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed cursor-pointer"
            >
              &lsaquo;
            </button>

            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
              (pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  aria-current={pageNum === currentPage ? "page" : undefined}
                  className={`inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-xs font-medium transition cursor-pointer ${
                    pageNum === currentPage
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
              disabled={currentPage >= totalPages}
              onClick={() =>
                setCurrentPage((prev) => Math.min(totalPages, prev + 1))
              }
              aria-label="Next page"
              className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-[#475467] transition hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed cursor-pointer"
            >
              &rsaquo;
            </button>
          </nav>
        </div>
      </section>

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={async (txn) => {
          try {
            await transactionsService.downloadReceipt(txn);
            setExportMessage(`Downloaded PDF receipt for ${txn.reference}.`);
            window.setTimeout(() => setExportMessage(""), 3000);
          } catch (err) {
            setError(err?.message || "Unable to download receipt.");
          }
        }}
      />
    </div>
  );
}
