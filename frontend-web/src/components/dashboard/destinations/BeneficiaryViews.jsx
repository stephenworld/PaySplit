import { useMemo, useState } from "react";
import {
  formatNaira,
  maskAccountNumber,
} from "../../../pages/dashboard/dashboardData";

const BENEFICIARY_TABS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
];

function CopyAccountButton({ value }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(value);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label="Copy account number"
      className="inline-flex items-center gap-1 rounded p-1 text-[#344054] hover:bg-gray-100 cursor-pointer"
    >
      {copied ? (
        <span className="text-[11px] font-medium text-[#12B76A]">Copied</span>
      ) : (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
        </svg>
      )}
    </button>
  );
}

/**
 * Beneficiary listing table with search, status tabs, and row actions.
 */
export function BeneficiaryTableSection({
  beneficiaries,
  onAddBeneficiary,
  onViewBeneficiary,
  onEditBeneficiary,
  onToggleStatus,
  onDeleteBeneficiary,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return beneficiaries.filter((item) => {
      const matchesStatus =
        statusFilter === "all" ? true : item.status === statusFilter;
      const matchesQuery =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.bankName.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });
  }, [beneficiaries, statusFilter, search]);

  return (
    <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm sm:text-base font-medium text-[#101828]">
          All Beneficiary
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
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              className="min-h-11 md:min-h-0 w-full sm:w-44 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar">
            {BENEFICIARY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-10 md:min-h-0 flex-1 sm:flex-initial whitespace-nowrap rounded-lg px-3 md:px-2.5 py-1.5 md:py-1 transition cursor-pointer ${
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

      {/* Desktop Table */}
      <div className="mt-4 hidden md:block overflow-x-auto">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
              <th className="w-10 rounded-l-lg py-2.5 pl-3">
                <input
                  type="checkbox"
                  aria-label="Select all beneficiaries"
                  className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                />
              </th>
              <th className="py-2.5">Recipient / Entity</th>
              <th className="py-2.5">Bank Name</th>
              <th className="py-2.5">Account Number</th>
              <th className="py-2.5">Category</th>
              <th className="py-2.5">Next split</th>
              <th className="rounded-r-lg py-2.5 pr-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2F4F7] text-xs sm:text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center">
                  <p className="text-sm font-semibold text-[#101828]">
                    No beneficiaries configured yet
                  </p>
                  <p className="mt-1 text-xs text-[#667085]">
                    Add an external bank recipient to automate salary payouts.
                  </p>
                  <button
                    type="button"
                    onClick={onAddBeneficiary}
                    className="mt-4 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
                  >
                    + Add beneficiary
                  </button>
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const isPaused = item.status === "paused";
                return (
                  <tr
                    key={item.id}
                    className={`transition hover:bg-[#F9FAFB] ${
                      isPaused ? "opacity-60" : ""
                    }`}
                  >
                    <td className="py-3.5 pl-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.name}`}
                        className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                      />
                    </td>
                    <td className="py-3.5 font-medium text-[#101828]">
                      <div className="flex items-center gap-2">
                        <span>{item.name}</span>
                        {isPaused && (
                          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-[#667085]">
                            Paused
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 text-[#344054]">{item.bankName}</td>
                    <td className="py-3.5 text-[#344054]">
                      {maskAccountNumber(item.accountNumber)}
                    </td>
                    <td className="py-3.5">
                      <span className="inline-block rounded-md bg-[#F2F4F7] px-2.5 py-0.5 text-xs font-medium text-[#344054]">
                        {item.category}
                      </span>
                    </td>
                    <td className="py-3.5 font-medium text-[#101828]">
                      {item.nextSplit}
                    </td>
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onViewBeneficiary(item)}
                          aria-label={`View ${item.name}`}
                          title="View beneficiary"
                          className="rounded-lg p-1.5 text-[#475467] transition hover:bg-gray-100 hover:text-[#101828] cursor-pointer"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            <circle cx="12" cy="12" r="2.5" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditBeneficiary(item)}
                          aria-label={`Edit ${item.name}`}
                          title="Edit beneficiary"
                          className="rounded-lg p-1.5 text-[#475467] transition hover:bg-gray-100 hover:text-[#101828] cursor-pointer"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteBeneficiary(item.id)}
                          aria-label={`Delete ${item.name}`}
                          title="Delete beneficiary"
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

      {/* Mobile Cards */}
      <div className="mt-4 space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-[#101828]">
              No beneficiaries configured yet
            </p>
            <p className="mt-1 text-xs text-[#667085]">
              Add an external bank recipient to automate salary payouts.
            </p>
            <button
              type="button"
              onClick={onAddBeneficiary}
              className="mt-4 min-h-11 rounded-xl bg-[#33A7F5] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
            >
              + Add beneficiary
            </button>
          </div>
        ) : (
          filtered.map((item) => {
            const isPaused = item.status === "paused";
            return (
              <div
                key={item.id}
                className={`rounded-xl border border-[#EAECF0] p-4 ${
                  isPaused ? "opacity-70" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-medium text-[#101828]">
                        {item.name}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isPaused
                            ? "bg-gray-100 text-[#667085]"
                            : "bg-[#ECFDF3] text-[#027A48]"
                        }`}
                      >
                        {isPaused ? "Paused" : "Active"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#667085]">
                      {item.bankName} &bull; {maskAccountNumber(item.accountNumber)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-medium text-[#344054]">
                    {item.category}
                  </span>
                </div>
                <div className="mt-3 border-t border-[#F2F4F7] pt-3 text-xs">
                  <p className="text-[#667085]">
                    Next split: <strong className="text-[#101828]">{item.nextSplit}</strong>
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onViewBeneficiary(item)}
                      className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#33A7F5] cursor-pointer"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditBeneficiary(item)}
                      className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#344054] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleStatus(item.id)}
                      className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 font-medium text-[#344054] cursor-pointer"
                    >
                      {isPaused ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBeneficiary(item.id)}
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
        Showing {filtered.length} of {beneficiaries.length} activity entries
      </p>
    </section>
  );
}

/**
 * Beneficiary detail view matching the 2-column summary + Transfer History layout.
 */
export function BeneficiaryDetailView({
  beneficiary,
  linkedRule,
  transactions,
  onBack,
  onToggleStatus,
  onReconfigureRule,
  onExportTransfer,
  onSelectTransaction,
}) {
  const [showAccountNumber, setShowAccountNumber] = useState(false);

  const transferHistory = useMemo(
    () =>
      transactions.filter(
        (txn) =>
          txn.beneficiaryId === beneficiary.id ||
          (txn.type === "beneficiary" &&
            txn.destination.toLowerCase().includes(beneficiary.name.toLowerCase())),
      ),
    [transactions, beneficiary.id, beneficiary.name],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-base sm:text-lg font-medium text-[#101828] transition hover:text-[#33A7F5] cursor-pointer"
        >
          <span aria-hidden="true">&larr;</span>
          <span>{beneficiary.name}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleStatus(beneficiary.id)}
          className={`rounded-xl border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
            beneficiary.status === "paused"
              ? "border-[#D0D5DD] bg-gray-100 text-[#344054]"
              : "border-[#D1FADF] bg-[#ECFDF3] text-[#027A48]"
          }`}
        >
          {beneficiary.status === "paused" ? "Paused (Resume)" : "Active"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Sidebar Cards */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_15%,rgba(51,167,245,0.09),transparent_60%)] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#344054]">
              <span>Total Allocated</span>
              <span className="text-[#98A2B3]">&rsaquo;</span>
            </div>
            <p className="mt-3 text-2xl sm:text-[26px] font-semibold text-[#101828]">
              {formatNaira(beneficiary.totalAllocated, { decimals: 0 })}
            </p>
            <p className="mt-2 text-xs text-[#667085]">
              Cumulative salary split
            </p>
          </div>

          <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
            <h3 className="text-sm font-medium text-[#101828]">Linked Rule</h3>
            <div className="mt-3 rounded-xl border border-[#F2F4F7] bg-[#F9FAFB]/70 p-4">
              <p className="text-xs text-[#667085]">Allocation Method &amp; Value</p>
              <p className="mt-1 text-base font-semibold text-[#101828]">
                {linkedRule
                  ? linkedRule.method === "percentage"
                    ? `${linkedRule.value}%`
                    : formatNaira(linkedRule.value, { decimals: 0 })
                  : "No split rule linked"}
              </p>

              <button
                type="button"
                onClick={() => onReconfigureRule(beneficiary, linkedRule)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#33A7F5]/60 bg-white py-2 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                <span>{linkedRule ? "Reconfigure Rule" : "Create Rule"}</span>
              </button>
            </div>
            <p className="mt-3 text-xs text-[#667085]">
              Last Modified:{" "}
              <strong className="font-medium text-[#344054]">
                {beneficiary.lastModified}
              </strong>
            </p>
          </section>

          <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#667085]">Account Number:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccountNumber((prev) => !prev)}
                  className="text-[11px] font-medium text-[#33A7F5] hover:underline cursor-pointer"
                >
                  {showAccountNumber ? "Hide" : "Show"}
                </button>
                <CopyAccountButton value={beneficiary.accountNumber} />
              </div>
            </div>
            <p className="mt-1 text-2xl font-medium tracking-tight text-[#101828]">
              {showAccountNumber
                ? beneficiary.accountNumber
                : maskAccountNumber(beneficiary.accountNumber)}
            </p>

            <dl className="mt-4 space-y-3 text-xs">
              <div>
                <dt className="text-[11px] text-[#667085]">Account Name:</dt>
                <dd className="mt-0.5 font-medium text-[#101828]">
                  {beneficiary.name}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#667085]">Bank Name:</dt>
                <dd className="mt-0.5 font-medium text-[#101828]">
                  {beneficiary.bankName}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#667085]">Category:</dt>
                <dd className="mt-0.5 font-medium text-[#101828]">
                  {beneficiary.category}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#667085]">Narration:</dt>
                <dd className="mt-0.5 leading-relaxed text-[#344054]">
                  {beneficiary.narration || "Automated PaySplit beneficiary payout."}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Right Transfer History */}
        <section className="lg:col-span-8 rounded-2xl border border-[#EAECF0] bg-white p-5">
          <h2 className="text-sm sm:text-base font-medium text-[#101828]">
            Transfer History
          </h2>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left">
              <thead>
                <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                  <th className="w-9 rounded-l-lg py-2.5 pl-3">
                    <input
                      type="checkbox"
                      aria-label="Select all transfers"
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
              <tbody className="divide-y divide-[#F2F4F7] text-xs">
                {transferHistory.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#667085]">
                      No transfers recorded for this beneficiary yet.
                    </td>
                  </tr>
                ) : (
                  transferHistory.map((txn) => (
                    <tr
                      key={txn.id}
                      onClick={() => onSelectTransaction?.(txn)}
                      className="transition hover:bg-[#F9FAFB] cursor-pointer"
                    >
                      <td
                        className="py-3 pl-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${txn.reference}`}
                          className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
                        />
                      </td>
                      <td className="py-3 font-medium text-[#344054]">
                        {txn.reference}
                      </td>
                      <td className="py-3 text-[#101828]">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FEF3F2] text-[#F04438]">
                            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M17 7H9M17 7v8" />
                            </svg>
                          </span>
                          <span className="truncate max-w-[140px]">
                            {txn.destination}
                          </span>
                        </div>
                      </td>
                      <td className="py-3">
                        <span className="inline-block rounded-md bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-medium text-[#344054]">
                          {txn.category}
                        </span>
                      </td>
                      <td className="py-3 text-[#667085]">{txn.date}</td>
                      <td className="py-3">
                        <span className="inline-block rounded-md bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-medium text-[#027A48]">
                          {txn.status}
                        </span>
                      </td>
                      <td className="py-3 text-right font-semibold text-[#F04438]">
                        -{formatNaira(txn.amount, { decimals: 0 })}
                      </td>
                      <td
                        className="py-3 pr-3 text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportTransfer?.(txn);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Export transfer ${txn.reference}`}
                          className="rounded p-1 text-[#475467] hover:bg-gray-100 cursor-pointer"
                        >
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
