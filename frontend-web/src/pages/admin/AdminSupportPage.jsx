import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";
import DataTable, { TableCategoryPill, TableStatusPill } from "../../components/DataTable";
import Modal from "../../components/Modal";
import { AuthAlert } from "../../components/auth/AuthFormFields";
import { usePagination } from "../../hooks/usePagination";
import { adminService } from "../../services/adminService";

const SUPPORT_TABS = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "in_progress", label: "In Progress" },
  { id: "resolved", label: "Resolved" },
  { id: "closed", label: "Closed" },
];

export default function AdminSupportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { setOpenSupportCount, adminRefreshKey = 0, triggerAdminRefresh } =
    useOutletContext() || {};

  const [statusFilter, setStatusFilter] = useState(
    searchParams.get("status") || "all",
  );
  const [search, setSearch] = useState("");

  const [data, setData] = useState(null);
  const {
    page,
    pageSize,
    totalPages,
    setPage,
    setPageSize,
    resetPage,
  } = usePagination({
    initialPageSize: 10,
    totalItems: data?.total ?? 0,
    totalPages: data?.totalPages ?? 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [responseText, setResponseText] = useState("");
  const [modalError, setModalError] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;

    const loadTickets = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.listSupportTickets({
          status: statusFilter,
          search,
          page,
          limit: pageSize,
        });
        if (!active) return;
        setError("");
        setData(res);
        const counts = res?.counts || {};
        setOpenSupportCount?.((counts.open ?? 0) + (counts.in_progress ?? 0));
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load support requests.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadTickets();
    return () => {
      active = false;
    };
  }, [statusFilter, search, page, pageSize, refreshKey, adminRefreshKey, setOpenSupportCount]);

  const deepLinkedTicketId = searchParams.get("ticketId");
  useEffect(() => {
    if (!deepLinkedTicketId) return;
    let active = true;
    adminService
      .getSupportTicket(deepLinkedTicketId)
      .then((res) => {
        if (active && res?.ticket) {
          setSelectedTicket(res.ticket);
          setResponseText(res.ticket.adminResponse || "");
          setModalError("");
        }
      })
      .catch(() => {
        // Ignore stale ticket links gracefully
      });
    return () => {
      active = false;
    };
  }, [deepLinkedTicketId]);

  const openTicketModal = useCallback((ticket) => {
    setSelectedTicket(ticket);
    setResponseText(ticket?.adminResponse || "");
    setModalError("");
  }, []);

  const closeTicketModal = useCallback(() => {
    setSelectedTicket(null);
    setModalError("");
    if (searchParams.has("ticketId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("ticketId");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleUpdateTicket = async (nextStatus) => {
    if (!selectedTicket || busyAction) return;
    const trimmedResponse = responseText.trim();
    if ((nextStatus === "resolved" || nextStatus === "closed") && !trimmedResponse) {
      setModalError("Please enter a resolution note or reply before resolving this ticket.");
      return;
    }

    setBusyAction(true);
    setModalError("");
    try {
      const res = await adminService.updateSupportTicket(selectedTicket.id, {
        ...(nextStatus ? { status: nextStatus } : {}),
        admin_response: trimmedResponse,
      });
      if (res?.ticket) {
        setSelectedTicket(res.ticket);
        setResponseText(res.ticket.adminResponse || "");
      }
      setRefreshKey((k) => k + 1);
      triggerAdminRefresh?.();
    } catch (err) {
      setModalError(err?.message || "Unable to update support ticket.");
    } finally {
      setBusyAction(false);
    }
  };

  const counts = useMemo(
    () =>
      data?.counts ?? {
        all: 0,
        open: 0,
        in_progress: 0,
        resolved: 0,
        closed: 0,
      },
    [data?.counts],
  );
  const items = data?.items ?? [];

  const tabsWithCounts = useMemo(
    () =>
      SUPPORT_TABS.map((tab) => ({
        id: tab.id,
        label:
          counts[tab.id] > 0 ? `${tab.label} (${counts[tab.id]})` : tab.label,
      })),
    [counts],
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-10">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#101828]">
          Support Requests
        </h1>
        <p className="mt-1 text-xs text-[#667085]">
          <Link to="/admin" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>{" "}
          / Support Requests
        </p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D1E9FF] bg-[linear-gradient(180deg,#EFF8FF_0%,#FFFFFF_100%)] p-5">
          <p className="text-xs font-medium text-[#475467]">Open Tickets</p>
          <p className="mt-2.5 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {counts.open}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Awaiting first response</p>
        </div>

        <div className="rounded-2xl border border-[#FEF0C7] bg-[linear-gradient(180deg,#FFFAEB_0%,#FFFFFF_100%)] p-5">
          <p className="text-xs font-medium text-[#475467]">In Progress</p>
          <p className="mt-2.5 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {counts.in_progress}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Under active investigation</p>
        </div>

        <div className="rounded-2xl border border-[#D1FADF] bg-[linear-gradient(180deg,#ECFDF3_0%,#FFFFFF_100%)] p-5">
          <p className="text-xs font-medium text-[#475467]">Resolved</p>
          <p className="mt-2.5 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {counts.resolved}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Completed & replied</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-white p-5">
          <p className="text-xs font-medium text-[#475467]">Total Requests</p>
          <p className="mt-2.5 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {counts.all}
          </p>
          <p className="mt-2 text-xs text-[#667085]">All recorded user tickets</p>
        </div>
      </div>

      {/* Tickets Table */}
      <DataTable
        title="Customer Support Queue"
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          resetPage();
        }}
        searchPlaceholder="Search ticket, user, subject..."
        searchId="admin-support-search"
        tabs={tabsWithCounts}
        activeTab={statusFilter}
        onTabChange={(id) => {
          setStatusFilter(id);
          resetPage();
        }}
        tabsAriaLabel="Filter support requests by status"
        loading={loading}
        error={error}
        rows={items}
        getRowKey={(ticket) => ticket.id}
        tableMinWidth="min-w-[1000px]"
        cellPaddingX="px-5"
        emptyTitle="No support tickets match this filter."
        emptyDescription="Submitted customer support requests will appear here in real time."
        columns={[
          {
            key: "ticketId",
            header: "Ticket ID",
            cellClassName: "font-mono text-xs font-medium text-[#101828] whitespace-nowrap",
            render: (ticket) => ticket.ticketId,
          },
          {
            key: "user",
            header: "Employee",
            headerClassName: "min-w-[200px]",
            render: (ticket) => (
              <div>
                <Link
                  to={`/admin/users/${ticket.userId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="font-medium text-[#101828] hover:text-[#33A7F5] hover:underline"
                >
                  {ticket.userName}
                </Link>
                <p className="text-[11px] text-[#667085]">{ticket.userEmail}</p>
              </div>
            ),
          },
          {
            key: "subject",
            header: "Subject",
            headerClassName: "min-w-[240px]",
            render: (ticket) => (
              <div className="max-w-[300px]">
                <p className="truncate font-medium text-[#101828]">{ticket.subject}</p>
                <p className="truncate text-[11px] text-[#667085]">{ticket.message}</p>
              </div>
            ),
          },
          {
            key: "category",
            header: "Category",
            render: (ticket) => <TableCategoryPill>{ticket.categoryLabel}</TableCategoryPill>,
          },
          {
            key: "status",
            header: "Status",
            render: (ticket) => <TableStatusPill status={ticket.statusLabel} />,
          },
          {
            key: "createdAt",
            header: "Submitted",
            cellClassName: "whitespace-nowrap text-[#667085]",
            render: (ticket) => ticket.createdAt,
          },
          {
            key: "action",
            header: "Action",
            align: "right",
            render: (ticket) => (
              <button
                type="button"
                onClick={() => openTicketModal(ticket)}
                className="min-h-11 md:min-h-8 rounded-lg border border-[#D0D5DD] bg-white px-3 py-1 text-xs font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer whitespace-nowrap"
              >
                {ticket.status === "open" || ticket.status === "in_progress"
                  ? "Review & Reply"
                  : "View Details"}
              </button>
            ),
          },
        ]}
        pagination={{
          page,
          pageSize,
          total: data?.total ?? 0,
          totalPages,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      {/* Ticket Detail & Resolution Modal */}
      {selectedTicket && (
        <Modal
          isOpen={Boolean(selectedTicket)}
          onClose={closeTicketModal}
          ariaLabel={`Support ticket ${selectedTicket.ticketId}`}
          className="max-w-[580px] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAECF0] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#101828]">
                  {selectedTicket.ticketId}
                </span>
                <TableCategoryPill>{selectedTicket.categoryLabel}</TableCategoryPill>
                <TableStatusPill status={selectedTicket.statusLabel} />
              </div>
              <h2 className="mt-2 text-lg font-semibold text-[#101828]">
                {selectedTicket.subject}
              </h2>
              <p className="mt-0.5 text-xs text-[#667085]">
                Submitted {selectedTicket.createdAt}
              </p>
            </div>
            <Link
              to={`/admin/users/${selectedTicket.userId}`}
              className="inline-flex min-h-9 items-center rounded-xl border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] transition hover:bg-gray-50"
            >
              View User Profile &rarr;
            </Link>
          </div>

          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5 text-xs">
              <p className="font-medium text-[#101828]">
                {selectedTicket.userName}{" "}
                <span className="font-normal text-[#667085]">
                  ({selectedTicket.userEmail})
                </span>
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#344054]">
                {selectedTicket.message}
              </p>
            </div>

            {selectedTicket.resolvedByEmail && (
              <p className="text-[11px] text-[#667085]">
                Resolved by <strong className="text-[#101828]">{selectedTicket.resolvedByEmail}</strong>{" "}
                {selectedTicket.resolvedAt ? `on ${selectedTicket.resolvedAt}` : ""}
              </p>
            )}

            <AuthAlert variant="error" message={modalError} />

            <div>
              <label
                htmlFor="admin-support-response"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Admin Response / Resolution Notes
              </label>
              <textarea
                id="admin-support-response"
                rows={4}
                disabled={busyAction}
                value={responseText}
                onChange={(e) => {
                  setResponseText(e.target.value);
                  if (modalError) setModalError("");
                }}
                placeholder="Write a clear response or resolution summary for the user..."
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-base md:text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={closeTicketModal}
                className="min-h-11 md:min-h-9 rounded-xl border border-[#D0D5DD] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Close
              </button>
              {selectedTicket.status !== "in_progress" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleUpdateTicket("in_progress")}
                  className="min-h-11 md:min-h-9 rounded-xl border border-[#33A7F5] bg-[#EFF8FF] px-4 py-2 text-xs sm:text-sm font-medium text-[#0B5A91] transition hover:bg-[#D1E9FF] disabled:opacity-50 cursor-pointer"
                >
                  {busyAction ? "Saving..." : "Mark In Progress"}
                </button>
              )}
              {selectedTicket.status !== "closed" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleUpdateTicket("closed")}
                  className="min-h-11 md:min-h-9 rounded-xl border border-[#D0D5DD] bg-[#F9FAFB] px-4 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-100 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction ? "Saving..." : "Close Ticket"}
                </button>
              )}
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleUpdateTicket(
                    selectedTicket.status === "resolved" ? "resolved" : "resolved",
                  )
                }
                className="min-h-11 md:min-h-9 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-50 cursor-pointer"
              >
                {busyAction
                  ? "Saving..."
                  : selectedTicket.status === "resolved"
                    ? "Update Reply"
                    : "Mark Resolved"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
