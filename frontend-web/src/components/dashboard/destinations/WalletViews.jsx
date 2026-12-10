import { useMemo, useState } from "react";
import { formatNaira } from "../../../pages/dashboard/dashboardData";

const ACCENT_STYLES = {
  green: {
    card: "border-[#D1FADF] bg-[linear-gradient(180deg,#ECFDF3_0%,#FFFFFF_100%)]",
    icon: "bg-[#16A34A] text-white",
  },
  red: {
    card: "border-[#FEE4E2] bg-[linear-gradient(180deg,#FFF1EE_0%,#FFFFFF_100%)]",
    icon: "bg-[#EF4444] text-white",
  },
  purple: {
    card: "border-[#E9D7FE] bg-[linear-gradient(180deg,#F5F0FF_0%,#FFFFFF_100%)]",
    icon: "bg-[#7C3AED] text-white",
  },
  blue: {
    card: "border-[#D1E9FF] bg-[linear-gradient(180deg,#EFF8FF_0%,#FFFFFF_100%)]",
    icon: "bg-[#33A7F5] text-white",
  },
};

const ACTIVITY_PAGE_SIZE = 5;

function WalletIcon({ accent }) {
  if (accent === "green") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
      </svg>
    );
  }
  if (accent === "red") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 12h2.5l1.5-3 2 6 1.5-3H17" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="6" width="18" height="13" rx="3" />
      <path strokeLinecap="round" d="M16 12h2" />
    </svg>
  );
}

function HatchedTargetProgress({ targetAmount, percent }) {
  const clamped = Math.min(100, Math.max(0, percent || 0));
  const thumbLeft = Math.min(95, Math.max(5, clamped));

  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#475467]">
          Target:{" "}
          {targetAmount > 0
            ? formatNaira(targetAmount, { decimals: 0 })
            : "No Target"}
        </span>
        <span className="font-semibold text-[#101828]">{clamped}%</span>
      </div>

      <div className="relative mt-2.5 h-4 w-full rounded-full bg-[#ECEFF3]">
        <div
          className="h-full rounded-l-full transition-all duration-300"
          style={{
            width: `${clamped}%`,
            backgroundColor: "#101828",
            backgroundImage:
              "repeating-linear-gradient(-45deg, rgba(255,255,255,0.12) 0 4px, transparent 4px 8px)",
          }}
        />
        <span
          aria-hidden="true"
          style={{ left: `calc(${thumbLeft}% - 12px)` }}
          className="absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full border border-gray-300 bg-[radial-gradient(circle_at_35%_35%,#FFFFFF,#CBD5E1)] shadow-sm transition-all duration-300"
        />
      </div>
    </div>
  );
}

function WalletActivityTable({
  title,
  tabs,
  transactions,
  onSelectTransaction,
}) {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState(tabs[0].id);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return transactions.filter((txn) => {
      const matchesTab =
        activeTab === "all"
          ? true
          : activeTab === "in"
            ? txn.direction === "inflow"
            : txn.direction === "outflow";
      const matchesQuery =
        !query ||
        txn.reference.toLowerCase().includes(query) ||
        txn.destination.toLowerCase().includes(query) ||
        txn.category.toLowerCase().includes(query);
      return matchesTab && matchesQuery;
    });
  }, [transactions, activeTab, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice(
    (safePage - 1) * ACTIVITY_PAGE_SIZE,
    safePage * ACTIVITY_PAGE_SIZE,
  );

  return (
    <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm sm:text-base font-medium text-[#101828]">
          {title}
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
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search"
              className="min-h-11 md:min-h-0 w-full sm:w-44 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setPage(1);
                }}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  activeTab === tab.id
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
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
              <th className="w-10 rounded-l-lg py-2.5 pl-3">
                <input
                  type="checkbox"
                  aria-label="Select all wallet activities"
                  className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                />
              </th>
              <th className="py-2.5">Reference</th>
              <th className="py-2.5">Destination</th>
              <th className="py-2.5">Category</th>
              <th className="py-2.5">Date</th>
              <th className="py-2.5">Status</th>
              <th className="py-2.5 text-right">Amount</th>
              <th className="w-8 rounded-r-lg py-2.5 pr-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2F4F7] text-xs sm:text-sm">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-xs text-[#667085]">
                  No wallet activity entries match your filter.
                </td>
              </tr>
            ) : (
              rows.map((txn) => {
                const isInflow = txn.direction === "inflow";
                return (
                  <tr
                    key={txn.id}
                    onClick={() => onSelectTransaction?.(txn)}
                    className="transition hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <td
                      className="py-3.5 pl-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${txn.reference}`}
                        className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                      />
                    </td>
                    <td className="py-3.5 font-medium text-[#344054]">
                      {txn.reference}
                    </td>
                    <td className="py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                            isInflow
                              ? "bg-[#ECFDF3] text-[#12B76A]"
                              : "bg-[#EFF8FF] text-[#33A7F5]"
                          }`}
                        >
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d={
                                isInflow
                                  ? "M17 7L7 17M7 17h8M7 17V9"
                                  : "M7 17L17 7M17 7H9M17 7v8"
                              }
                            />
                          </svg>
                        </span>
                        <span className="text-[#101828]">{txn.destination}</span>
                      </div>
                    </td>
                    <td className="py-3.5">
                      <span className="inline-block rounded-md bg-[#F2F4F7] px-2.5 py-0.5 text-xs font-medium text-[#344054]">
                        {txn.category}
                      </span>
                    </td>
                    <td className="py-3.5 text-[#667085]">{txn.date}</td>
                    <td className="py-3.5">
                      <span className="inline-block rounded-md bg-[#ECFDF3] px-2.5 py-0.5 text-xs font-medium text-[#027A48]">
                        {txn.status}
                      </span>
                    </td>
                    <td
                      className={`py-3.5 text-right font-semibold ${
                        isInflow ? "text-[#12B76A]" : "text-[#33A7F5]"
                      }`}
                    >
                      {isInflow
                        ? formatNaira(txn.amount, { decimals: 0 })
                        : `-${formatNaira(txn.amount, { decimals: 0 })}`}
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

      {/* Mobile Cards */}
      <div className="mt-4 space-y-2.5 md:hidden">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#667085]">
            No wallet activity entries match your filter.
          </p>
        ) : (
          rows.map((txn) => {
            const isInflow = txn.direction === "inflow";
            return (
              <button
                key={txn.id}
                type="button"
                onClick={() => onSelectTransaction?.(txn)}
                className="min-h-[56px] w-full rounded-xl border border-[#EAECF0] p-3.5 text-left transition hover:bg-[#F9FAFB]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-[#101828]">
                    {txn.destination}
                  </span>
                  <span
                    className={`shrink-0 text-sm font-semibold ${
                      isInflow ? "text-[#12B76A]" : "text-[#33A7F5]"
                    }`}
                  >
                    {isInflow
                      ? formatNaira(txn.amount, { decimals: 0 })
                      : `-${formatNaira(txn.amount, { decimals: 0 })}`}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#667085]">
                  <span className="truncate">
                    {txn.reference} &bull; {txn.date}
                  </span>
                  <span className="shrink-0 rounded-md bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-medium text-[#027A48]">
                    {txn.status}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Pagination Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F2F4F7] pt-3.5 text-xs text-[#667085]">
        <p>
          Showing {rows.length} of {filtered.length} activity entries
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-[#475467] hover:bg-gray-100 disabled:text-gray-300 cursor-pointer"
            aria-label="Previous page"
          >
            &lsaquo;
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => setPage(num)}
              className={`inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-xs font-medium cursor-pointer ${
                num === safePage
                  ? "bg-[#101828] text-white"
                  : "text-[#667085] hover:bg-gray-100"
              }`}
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-[#475467] hover:bg-gray-100 disabled:text-gray-300 cursor-pointer"
            aria-label="Next page"
          >
            &rsaquo;
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Wallets tab overview: 3-column accent wallet cards + All Wallet Activity table.
 */
export function WalletOverviewSection({
  wallets,
  transactions,
  onCreateWallet,
  onViewWallet,
  onSelectTransaction,
}) {
  const walletTransactions = useMemo(
    () => transactions.filter((txn) => txn.type === "wallet"),
    [transactions],
  );

  return (
    <div className="space-y-5">
      {wallets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB]/70 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#101828]">
            No wallets configured yet
          </p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-[#667085]">
            Create dedicated savings or target wallets to organize your automated
            salary partitions.
          </p>
          <button
            type="button"
            onClick={onCreateWallet}
            className="mt-4 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
          >
            + Create Wallet
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {wallets.map((wallet) => {
            const theme = ACCENT_STYLES[wallet.accent] ?? ACCENT_STYLES.green;
            return (
              <article
                key={wallet.id}
                className={`rounded-2xl border p-5 transition hover:shadow-sm ${theme.card}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${theme.icon}`}
                    >
                      <WalletIcon accent={wallet.accent} />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-[#101828]">
                        {wallet.name}
                      </h3>
                      <p className="text-xs text-[#667085]">{wallet.category}</p>
                    </div>
                  </div>
                  <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#101828]">
                    {formatNaira(wallet.balance, { decimals: 0 })}
                  </p>
                </div>

                {wallet.targetAmount > 0 ? (
                  <div className="mt-5">
                    <HatchedTargetProgress
                      targetAmount={wallet.targetAmount}
                      percent={wallet.progressPercent}
                    />
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-[#667085]">
                    {wallet.description || "Flexible wallet without a target goal."}
                  </p>
                )}

                <div className="mt-5 flex items-center justify-between border-t border-dashed border-gray-200 pt-3.5 text-xs">
                  <span className="text-[#667085]">
                    Created: <strong className="font-medium text-[#344054]">{wallet.createdAt}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onViewWallet(wallet)}
                    className="inline-flex items-center gap-1 font-medium text-[#101828] hover:text-[#33A7F5] cursor-pointer"
                  >
                    <span>View wallet</span>
                    <span aria-hidden="true">&rarr;</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <WalletActivityTable
        title="All Wallet Activity"
        tabs={[
          { id: "all", label: "All" },
          { id: "in", label: "Money in" },
          { id: "out", label: "Money out" },
        ]}
        transactions={walletTransactions}
        onSelectTransaction={onSelectTransaction}
      />
    </div>
  );
}

/**
 * Wallet detail view with metrics, linked rule, and wallet-specific transaction history.
 */
export function WalletDetailView({
  wallet,
  linkedRule,
  transactions,
  kycApproved = true,
  onBack,
  onEditWallet,
  onMoveFunds,
  onReconfigureRule,
  onSelectTransaction,
}) {
  const walletTxns = useMemo(
    () =>
      transactions.filter(
        (txn) =>
          txn.walletId === wallet.id ||
          txn.destination.toLowerCase().includes(wallet.name.toLowerCase()),
      ),
    [transactions, wallet.id, wallet.name],
  );

  const pendingAmount = useMemo(
    () =>
      walletTxns
        .filter((txn) => ["Pending", "Processing"].includes(txn.status))
        .reduce((sum, txn) => sum + Math.abs(Number(txn.amount) || 0), 0),
    [walletTxns],
  );

  const hasTarget = Number(wallet.targetAmount) > 0;

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-base sm:text-lg font-medium text-[#101828] transition hover:text-[#33A7F5] cursor-pointer"
        >
          <span aria-hidden="true">&larr;</span>
          <span>{wallet.name}</span>
          <span className="rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-xs font-normal text-[#475467]">
            {wallet.category}
          </span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onEditWallet(wallet)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-100 cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span>Edit Wallet</span>
          </button>

          <button
            type="button"
            disabled={!kycApproved}
            title={
              kycApproved
                ? "Move funds between wallet and salary account"
                : "Complete KYC verification to unlock wallet moves"
            }
            onClick={() => onMoveFunds(wallet)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>{kycApproved ? "Move" : "Move (KYC Required)"}</span>
          </button>
        </div>
      </div>

      {wallet.description && (
        <p className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-4 py-2.5 text-xs sm:text-sm text-[#475467]">
          {wallet.description}
        </p>
      )}

      {/* Summary Metric Cards */}
      <div
        className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
          hasTarget ? "xl:grid-cols-4" : "xl:grid-cols-4"
        }`}
      >
        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
            <span>Available Balance</span>
            <span className="text-[#98A2B3]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl font-semibold text-[#101828]">
            {formatNaira(wallet.balance, { decimals: 0 })}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Available in wallet</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
            <span>Total Allocated</span>
            <span className="text-[#98A2B3]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl font-semibold text-[#101828]">
            {formatNaira(wallet.totalAllocated, { decimals: 0 })}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Cumulative salary split</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
            <span>Total Moved back</span>
            <span className="text-[#98A2B3]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl font-semibold text-[#101828]">
            {formatNaira(wallet.totalMovedBack, { decimals: 0 })}
          </p>
          <p className="mt-2 text-xs text-[#667085]">
            Transferred to main salary
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
            <span>Pending / Unavailable</span>
            <span className="text-[#98A2B3]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl font-semibold text-[#101828]">
            {formatNaira(pendingAmount, { decimals: 0 })}
          </p>
          <p className="mt-2 text-xs text-[#667085]">
            {pendingAmount > 0 ? "Awaiting settlement" : "No pending holds"}
          </p>
        </div>
      </div>

      {hasTarget && (
        <div className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
          <p className="text-xs font-medium text-[#344054]">
            Goal Progress Target
          </p>
          <div className="mt-4">
            <HatchedTargetProgress
              targetAmount={wallet.targetAmount}
              percent={wallet.progressPercent}
            />
          </div>
        </div>
      )}

      {/* Linked Rule Card */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-medium text-[#101828]">Linked Rule</h2>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white px-5 py-4">
          <div>
            <p className="text-xs text-[#667085]">Allocation Method/Value</p>
            <p className="mt-1 text-base font-semibold text-[#101828]">
              {linkedRule
                ? linkedRule.method === "percentage"
                  ? `${linkedRule.value}%`
                  : formatNaira(linkedRule.value, { decimals: 0 })
                : "No rule linked"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xs text-[#667085]">
              Last Modified:{" "}
              <strong className="font-medium text-[#344054]">
                {wallet.lastModified}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onReconfigureRule(wallet, linkedRule)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#33A7F5]/60 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>{linkedRule ? "Reconfigure Rule" : "Create Rule"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Wallet Transaction History */}
      <WalletActivityTable
        title="Wallet Transaction History"
        tabs={[
          { id: "all", label: "All" },
          { id: "out", label: "Allocated" },
          { id: "in", label: "Moved" },
        ]}
        transactions={walletTxns}
        onSelectTransaction={onSelectTransaction}
      />
    </div>
  );
}
