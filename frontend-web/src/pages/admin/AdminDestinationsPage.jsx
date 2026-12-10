import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminService } from "../../services/adminService";
import { formatNaira } from "../dashboard/dashboardData";

export default function AdminDestinationsPage() {
  const [kind, setKind] = useState("beneficiaries");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [togglingId, setTogglingId] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const loadDestinations = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminService.listDestinations({
          kind,
          search,
          page,
          limit: 15,
        });
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err?.message || "Could not load destinations.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDestinations();
    return () => {
      active = false;
    };
  }, [kind, search, page, refreshKey]);

  const handleToggleBeneficiary = async (beneficiary) => {
    const nextStatus = beneficiary.status === "paused" ? "active" : "paused";
    setTogglingId(beneficiary.id);
    setError("");
    setFeedback("");
    try {
      await adminService.updateBeneficiaryStatus(beneficiary.id, nextStatus);
      setFeedback(`${beneficiary.name} is now ${nextStatus}.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err?.message || "Could not update beneficiary status.");
    } finally {
      setTogglingId(null);
    }
  };

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;
  const totalCount = data?.total ?? 0;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">Destinations Oversight</h1>
          <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
            <Link to="/admin" className="text-[#33A7F5] hover:underline">
              Dashboard
            </Link>
            <span className="mx-2 text-[#98A2B3]">/</span>
            <span className="text-[#667085]">Beneficiaries &amp; Wallets</span>
          </nav>
        </div>

        <div className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-1 self-start">
          {[
            { id: "beneficiaries", label: "Beneficiaries" },
            { id: "wallets", label: "Wallets" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setKind(tab.id);
                setPage(1);
                setFeedback("");
              }}
              className={`min-h-[38px] rounded-lg px-4 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                kind === tab.id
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

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 pb-4 border-b border-[#EAECF0] sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-medium text-[#101828]">
            {kind === "beneficiaries" ? "All Registered Beneficiaries" : "All Employee Wallets"}
          </h2>
          <div className="relative w-full sm:w-[280px]">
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
              placeholder={
                kind === "beneficiaries"
                  ? "Search name, bank, or owner email"
                  : "Search wallet name, category, or email"
              }
              className="h-11 md:h-9 w-full rounded-lg border border-[#EAECF0] bg-white pl-9 pr-3 text-base md:text-xs text-[#101828] placeholder-[#98A2B3] outline-none focus:border-[#33A7F5]"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-[#667085]">
            Loading {kind}...
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#667085]">
            No {kind} found.
          </div>
        ) : kind === "beneficiaries" ? (
          <>
            {/* Beneficiaries Mobile */}
            <div className="divide-y divide-[#F2F4F7] md:hidden">
              {items.map((b) => {
                const isPaused = b.status === "paused";
                return (
                  <div key={b.id} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[#101828]">{b.name}</p>
                        <p className="text-xs text-[#667085]">
                          {b.bankName} · {b.maskedAccountNumber || b.accountNumber}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          isPaused
                            ? "bg-[#FEF3F2] text-[#B42318]"
                            : "bg-[#ECFDF3] text-[#027A48]"
                        }`}
                      >
                        {isPaused ? "Paused" : "Active"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Link
                        to={`/admin/users/${b.userId}`}
                        className="text-[#33A7F5] hover:underline truncate"
                      >
                        {b.ownerName || b.ownerEmail}
                      </Link>
                      <button
                        type="button"
                        disabled={togglingId === b.id}
                        onClick={() => handleToggleBeneficiary(b)}
                        className={`h-9 rounded-lg px-3 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                          isPaused
                            ? "bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6]"
                            : "bg-[#FFF1F3] text-[#C01048] border border-[#FECDD6]"
                        }`}
                      >
                        {togglingId === b.id
                          ? "Updating..."
                          : isPaused
                            ? "Resume"
                            : "Pause"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Beneficiaries Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[11px] font-medium text-[#667085]">
                    <th className="py-3 px-3 rounded-l-lg">Recipient</th>
                    <th className="py-3 px-3">Bank &amp; Account</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Employee Owner</th>
                    <th className="py-3 px-3">Total Disbursed</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right rounded-r-lg">Oversight Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-xs">
                  {items.map((b) => {
                    const isPaused = b.status === "paused";
                    return (
                      <tr key={b.id} className="hover:bg-[#F9FAFB]/80">
                        <td className="py-3.5 px-3 font-medium text-[#101828]">{b.name}</td>
                        <td className="py-3.5 px-3 text-[#344054]">
                          <div>{b.bankName}</div>
                          <div className="text-[11px] text-[#667085]">
                            {b.maskedAccountNumber || b.accountNumber}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="rounded-md border border-[#EAECF0] bg-[#F9FAFB] px-2 py-0.5 text-[11px] text-[#344054]">
                            {b.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-3">
                          <Link
                            to={`/admin/users/${b.userId}`}
                            className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                          >
                            {b.ownerName || "Employee"}
                          </Link>
                          <span className="text-[11px] text-[#667085]">{b.ownerEmail}</span>
                        </td>
                        <td className="py-3.5 px-3 font-medium text-[#101828]">
                          {formatNaira(b.totalSent || 0, { decimals: 0 })}
                        </td>
                        <td className="py-3.5 px-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              isPaused
                                ? "bg-[#FEF3F2] text-[#B42318]"
                                : "bg-[#ECFDF3] text-[#027A48]"
                            }`}
                          >
                            {isPaused ? "Paused" : "Active"}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={togglingId === b.id}
                            onClick={() => handleToggleBeneficiary(b)}
                            className={`rounded-lg px-3 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                              isPaused
                                ? "bg-[#ECFDF3] text-[#027A48] hover:bg-[#D1FADF]"
                                : "bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2]"
                            }`}
                          >
                            {togglingId === b.id
                              ? "Updating..."
                              : isPaused
                                ? "Resume Payouts"
                                : "Pause Payouts"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            {/* Wallets Mobile */}
            <div className="divide-y divide-[#F2F4F7] md:hidden">
              {items.map((w) => (
                <div key={w.id} className="py-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-[#101828]">{w.name}</p>
                      <p className="text-xs text-[#667085]">{w.category}</p>
                    </div>
                    <p className="text-sm font-semibold text-[#101828]">
                      {formatNaira(w.balance, { decimals: 0 })}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <Link to={`/admin/users/${w.userId}`} className="text-[#33A7F5] hover:underline">
                      {w.ownerName || w.ownerEmail}
                    </Link>
                    <span>Target: {formatNaira(w.target, { decimals: 0 })}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Wallets Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[11px] font-medium text-[#667085]">
                    <th className="py-3 px-3 rounded-l-lg">Wallet Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Employee Owner</th>
                    <th className="py-3 px-3">Current Balance</th>
                    <th className="py-3 px-3">Target Goal</th>
                    <th className="py-3 px-3 rounded-r-lg">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-xs">
                  {items.map((w) => (
                    <tr key={w.id} className="hover:bg-[#F9FAFB]/80">
                      <td className="py-3.5 px-3 font-medium text-[#101828]">{w.name}</td>
                      <td className="py-3.5 px-3">
                        <span className="rounded-md border border-[#EAECF0] bg-[#F9FAFB] px-2 py-0.5 text-[11px] text-[#344054]">
                          {w.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <Link
                          to={`/admin/users/${w.userId}`}
                          className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                        >
                          {w.ownerName || "Employee"}
                        </Link>
                        <span className="text-[11px] text-[#667085]">{w.ownerEmail}</span>
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-[#101828]">
                        {formatNaira(w.balance, { decimals: 0 })}
                      </td>
                      <td className="py-3.5 px-3 text-[#667085]">
                        {formatNaira(w.target, { decimals: 0 })}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="rounded-md bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-medium text-[#027A48]">
                          Active
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {!loading && items.length > 0 && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#EAECF0] pt-4 text-xs text-[#667085]">
            <p>
              Showing {items.length} of {totalCount} {kind}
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
        )}
      </section>
    </div>
  );
}
