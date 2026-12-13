import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router";
import DataTable, { TableCategoryPill, TableStatusPill } from "../../components/DataTable";
import { usePagination } from "../../hooks/usePagination";
import { adminService } from "../../services/adminService";
import { formatNaira } from "../dashboard/dashboardData";

export default function AdminDestinationsPage() {
  const [kind, setKind] = useState("beneficiaries");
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
  const [feedback, setFeedback] = useState("");
  const [togglingId, setTogglingId] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const { adminRefreshKey = 0 } = useOutletContext() || {};
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const loadDestinations = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.listDestinations({
          kind,
          search,
          page,
          limit: pageSize,
        });
        if (active) {
          setError("");
          setData(res);
        }
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load destinations.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDestinations();
    return () => {
      active = false;
    };
  }, [kind, search, page, pageSize, refreshKey, adminRefreshKey]);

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
                resetPage();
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

      <DataTable
        title={kind === "beneficiaries" ? "All Registered Beneficiaries" : "All Employee Wallets"}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          resetPage();
        }}
        searchPlaceholder={
          kind === "beneficiaries"
            ? "Search name, bank, or owner email"
            : "Search wallet name, category, or email"
        }
        searchId="admin-destinations-search"
        loading={loading}
        rows={items}
        getRowKey={(row) => row.id}
        tableMinWidth="min-w-[1000px]"
        cellPaddingX="px-5"
        emptyTitle={`No ${kind} found.`}
        columns={
          kind === "beneficiaries"
            ? [
                {
                  key: "name",
                  header: "Recipient",
                  cellClassName: "font-medium text-[#101828]",
                  render: (b) => b.name,
                },
                {
                  key: "bank",
                  header: "Bank & Account",
                  cellClassName: "text-[#344054]",
                  render: (b) => (
                    <div>
                      <div>{b.bankName}</div>
                      <div className="text-[11px] text-[#667085]">
                        {b.maskedAccountNumber || b.accountNumber}
                      </div>
                    </div>
                  ),
                },
                {
                  key: "category",
                  header: "Category",
                  render: (b) => <TableCategoryPill>{b.category}</TableCategoryPill>,
                },
                {
                  key: "owner",
                  header: "Employee Owner",
                  render: (b) => (
                    <div>
                      <Link
                        to={`/admin/users/${b.userId}`}
                        className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                      >
                        {b.ownerName || "Employee"}
                      </Link>
                      <span className="text-[11px] text-[#667085]">{b.ownerEmail}</span>
                    </div>
                  ),
                },
                {
                  key: "totalSent",
                  header: "Total Disbursed",
                  align: "right",
                  cellClassName: "font-medium text-[#101828]",
                  render: (b) => formatNaira(b.totalSent || 0, { decimals: 0 }),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (b) => (
                    <TableStatusPill status={b.status === "paused" ? "Paused" : "Active"} />
                  ),
                },
                {
                  key: "action",
                  header: "Oversight Action",
                  align: "right",
                  render: (b) => {
                    const isPaused = b.status === "paused";
                    return (
                      <button
                        type="button"
                        disabled={togglingId === b.id}
                        onClick={() => handleToggleBeneficiary(b)}
                        className={`min-h-11 md:min-h-8 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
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
                    );
                  },
                },
              ]
            : [
                {
                  key: "name",
                  header: "Wallet Name",
                  cellClassName: "font-medium text-[#101828]",
                  render: (w) => w.name,
                },
                {
                  key: "category",
                  header: "Category",
                  render: (w) => <TableCategoryPill>{w.category}</TableCategoryPill>,
                },
                {
                  key: "owner",
                  header: "Employee Owner",
                  render: (w) => (
                    <div>
                      <Link
                        to={`/admin/users/${w.userId}`}
                        className="font-medium text-[#101828] hover:text-[#33A7F5] block"
                      >
                        {w.ownerName || "Employee"}
                      </Link>
                      <span className="text-[11px] text-[#667085]">{w.ownerEmail}</span>
                    </div>
                  ),
                },
                {
                  key: "balance",
                  header: "Current Balance",
                  align: "right",
                  cellClassName: "font-semibold text-[#101828]",
                  render: (w) => formatNaira(w.balance, { decimals: 0 }),
                },
                {
                  key: "target",
                  header: "Target Goal",
                  align: "right",
                  cellClassName: "text-[#667085]",
                  render: (w) => formatNaira(w.target, { decimals: 0 }),
                },
                {
                  key: "status",
                  header: "Status",
                  render: () => <TableStatusPill status="Active" />,
                },
              ]
        }
        pagination={{
          page,
          pageSize,
          total: totalCount,
          totalPages,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </div>
  );
}
