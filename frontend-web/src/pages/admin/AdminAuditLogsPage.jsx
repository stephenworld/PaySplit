import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router";
import DataTable, { TableCategoryPill } from "../../components/DataTable";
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
  const { adminRefreshKey = 0 } = useOutletContext() || {};
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let mounted = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const load = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.listAuditLogs({ page, limit: 20 });
        if (mounted) {
          setError("");
          setData(res);
        }
      } catch (err) {
        if (mounted && !isSilent) {
          setError(err?.message || "Could not load audit trail.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [page, adminRefreshKey]);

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

      <DataTable
        title="Append-Only Activity Log"
        toolbarContent={
          <p className="text-xs text-[#667085]">
            Every state-changing administrative action across users, payouts, destinations, and platform rules.
          </p>
        }
        loading={loading}
        rows={items}
        getRowKey={(log) => log.id}
        emptyTitle="No administrative audit events recorded yet."
        columns={[
          {
            key: "timestamp",
            header: "Timestamp",
            cellClassName: "text-[#667085] whitespace-nowrap",
            render: (log) => log.date,
          },
          {
            key: "actor",
            header: "Admin Actor",
            cellClassName: "font-medium text-[#101828] whitespace-nowrap",
            render: (log) => log.adminEmail,
          },
          {
            key: "action",
            header: "Action",
            cellClassName: "whitespace-nowrap",
            render: (log) => (
              <TableCategoryPill>{formatActionLabel(log.action)}</TableCategoryPill>
            ),
          },
          {
            key: "target",
            header: "Target",
            cellClassName: "whitespace-nowrap",
            render: (log) =>
              log.targetType === "user" && log.targetId ? (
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
              ),
          },
          {
            key: "summary",
            header: "Summary",
            cellClassName: "text-[#344054]",
            render: (log) => log.summary,
          },
        ]}
        renderMobileCard={(log) => (
          <div className="rounded-xl border border-[#EAECF0] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <TableCategoryPill>{formatActionLabel(log.action)}</TableCategoryPill>
              <span className="text-[11px] text-[#667085]">{log.date}</span>
            </div>
            <p className="text-xs text-[#101828]">{log.summary}</p>
            <div className="flex items-center justify-between text-[11px] text-[#667085]">
              <span>Actor: {log.adminEmail}</span>
              {log.targetType === "user" && log.targetId ? (
                <Link
                  to={`/admin/users/${log.targetId}`}
                  className="font-medium text-[#33A7F5] hover:underline"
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
        )}
        footerSummary={`Showing ${items.length} of ${total} audit events`}
        pagination={{ page, totalPages, onPageChange: setPage }}
      />
    </div>
  );
}
