import { useEffect, useState } from "react";
import { Link } from "react-router";
import { adminService } from "../../services/adminService";

function formatActionLabel(action = "") {
  return action
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(" ");
}

export default function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminService.listAuditLogs({ page, limit: 20 });
        if (mounted) setData(res);
      } catch (err) {
        if (mounted) setError(err?.message || "Could not load audit trail.");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [page]);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <div>
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">Audit Trail</h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/admin" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">Admin Audit Logs</span>
        </nav>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-1 pb-4 border-b border-[#EAECF0]">
          <h2 className="text-sm font-medium text-[#101828]">Append-Only Activity Log</h2>
          <p className="text-xs text-[#667085]">
            Every state-changing administrative action across users, payouts, destinations, and platform rules.
          </p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-[#667085]">Loading audit logs...</div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#667085]">
            No administrative audit events recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="divide-y divide-[#F2F4F7] md:hidden">
              {items.map((log) => (
                <div key={log.id} className="py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#EFF8FF] px-2 py-0.5 text-[11px] font-medium text-[#0B5A91]">
                      {formatActionLabel(log.action)}
                    </span>
                    <span className="text-[11px] text-[#667085]">{log.date}</span>
                  </div>
                  <p className="text-xs text-[#101828]">{log.summary}</p>
                  <div className="flex items-center justify-between text-[11px] text-[#667085]">
                    <span>Actor: {log.adminEmail}</span>
                    {log.targetType === "user" && log.targetId ? (
                      <Link
                        to={`/admin/users/${log.targetId}`}
                        className="text-[#33A7F5] hover:underline"
                      >
                        User #{log.targetId}
                      </Link>
                    ) : (
                      <span>
                        {log.targetType}
                        {log.targetId ? ` #${log.targetId}` : ""}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[11px] font-medium text-[#667085]">
                    <th className="py-3 px-3 rounded-l-lg">Timestamp</th>
                    <th className="py-3 px-3">Admin Actor</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Target</th>
                    <th className="py-3 px-3 rounded-r-lg">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-xs">
                  {items.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F9FAFB]/80">
                      <td className="py-3.5 px-3 text-[#667085] whitespace-nowrap">{log.date}</td>
                      <td className="py-3.5 px-3 font-medium text-[#101828] whitespace-nowrap">
                        {log.adminEmail}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="rounded-md bg-[#EFF8FF] px-2 py-0.5 text-[11px] font-medium text-[#0B5A91]">
                          {formatActionLabel(log.action)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {log.targetType === "user" && log.targetId ? (
                          <Link
                            to={`/admin/users/${log.targetId}`}
                            className="font-medium text-[#33A7F5] hover:underline"
                          >
                            user #{log.targetId}
                          </Link>
                        ) : (
                          <span className="text-[#344054]">
                            {log.targetType}
                            {log.targetId ? ` #${log.targetId}` : ""}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-[#344054]">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#EAECF0] pt-4 text-xs text-[#667085]">
              <p>
                Showing {items.length} of {total} audit events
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
    </div>
  );
}
