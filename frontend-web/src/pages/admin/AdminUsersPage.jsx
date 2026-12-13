import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router";
import DataTable, { TableStatusPill } from "../../components/DataTable";
import PaySalaryModal from "../../components/admin/PaySalaryModal";
import SalaryPaidConfirmationModal from "../../components/admin/SalaryPaidConfirmationModal";
import { adminService } from "../../services/adminService";
import { formatNaira } from "../dashboard/dashboardData";

const STATUS_TABS = [
  { id: "all", label: "All" },
  { id: "verified", label: "Verified" },
  { id: "unverified", label: "Unverified" },
  { id: "suspended", label: "Suspended" },
];

export default function AdminUsersPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setFlaggedCount, adminRefreshKey = 0 } = useOutletContext() || {};

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get("status") || "all",
  );
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payModalEmployee, setPayModalEmployee] = useState(null);
  const [payModalRules, setPayModalRules] = useState([]);
  const [openingUserId, setOpeningUserId] = useState(null);
  const [paidConfirmation, setPaidConfirmation] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const loadUsers = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.listUsers({
          search,
          status: statusFilter,
          page,
          limit: 10,
        });
        if (active) {
          setError("");
          setData(res);
        }
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load users.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUsers();
    return () => {
      active = false;
    };
  }, [search, statusFilter, page, refreshKey, adminRefreshKey]);

  const openPaySalaryModal = async (employee) => {
    if (!employee.eligibleForPayin || openingUserId !== null) return;
    setOpeningUserId(employee.id);
    setError("");
    try {
      const detail = await adminService.getUserDetail(employee.id);
      const activeRules = (detail?.splitRules ?? []).filter(
        (r) => r.status === "active",
      );
      setPayModalRules(activeRules);
      setPayModalEmployee(employee);
    } catch (err) {
      setError(err?.message || "Could not load employee split rules.");
    } finally {
      setOpeningUserId(null);
    }
  };

  const handleSalaryPaid = (execution, employee) => {
    setPayModalEmployee(null);
    setRefreshKey((k) => k + 1);
    adminService
      .getOverview()
      .then((overviewRes) => {
        if (typeof overviewRes?.kpis?.flaggedItems === "number") {
          setFlaggedCount?.(overviewRes.kpis.flaggedItems);
        }
      })
      .catch(() => { });
    if (execution) {
      setPaidConfirmation({ execution, employee });
    }
  };

  const kpis = data?.kpis ?? {
    totalUsers: 0,
    verifiedUsers: 0,
    verificationRate: 0,
    pendingVerification: 0,
  };
  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <div>
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">Users</h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/admin" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">Manage Users</span>
        </nav>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700">
          {error}
        </div>
      )}

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs sm:text-sm font-medium text-[#344054]">Total Users</p>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.totalUsers}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Enrolled Employees</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs sm:text-sm font-medium text-[#344054]">Verified Users</p>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.verifiedUsers}
          </p>
          <p className="mt-2 text-xs text-[#667085]">{kpis.verificationRate}% verification rate</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs sm:text-sm font-medium text-[#344054]">Pending Verification</p>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.pendingVerification}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Pending compliance ID review</p>
        </div>
      </div>

      {/* All Employee Table Card */}
      <DataTable
        title="All Employee"
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search"
        searchId="admin-users-search"
        tabs={STATUS_TABS}
        activeTab={statusFilter}
        onTabChange={(id) => {
          setStatusFilter(id);
          setPage(1);
        }}
        tabsAriaLabel="Filter employees by KYC status"
        loading={loading}
        rows={items}
        getRowKey={(emp) => emp.id}
        tableMinWidth="min-w-[1260px]"
        cellPaddingX="px-5"
        emptyTitle="No employees match the selected filters."
        columns={[
          {
            key: "employee",
            header: "Employee",
            headerClassName: "min-w-[230px] whitespace-nowrap",
            cellClassName: "min-w-[230px]",
            render: (emp) => (
              <div className="min-w-0">
                <p className="whitespace-nowrap font-medium text-[#101828]">{emp.fullName}</p>
                <p className="truncate text-[11px] text-[#667085]">{emp.email}</p>
              </div>
            ),
          },
          {
            key: "country",
            header: "Country",
            headerClassName: "min-w-[110px] whitespace-nowrap",
            cellClassName: "min-w-[110px] whitespace-nowrap text-[#344054]",
            render: (emp) => emp.country,
          },
          {
            key: "dateJoined",
            header: "Date Joined",
            headerClassName: "min-w-[165px] whitespace-nowrap",
            cellClassName: "min-w-[165px] whitespace-nowrap text-[#667085]",
            render: (emp) => emp.dateJoined,
          },
          {
            key: "kyc",
            header: "KYC Verification",
            headerClassName: "min-w-[170px] whitespace-nowrap",
            cellClassName: "min-w-[170px]",
            render: (emp) => (
              <div>
                <TableStatusPill
                  status={emp.kycVerified ? "Verified" : "Unverified"}
                  className="whitespace-nowrap"
                />
                <p className="mt-1 whitespace-nowrap text-[11px] text-[#667085]">
                  {emp.kycMethodDetail}
                </p>
              </div>
            ),
          },
          {
            key: "salaryAccount",
            header: "Salary Account",
            headerClassName: "min-w-[210px] whitespace-nowrap",
            cellClassName: "min-w-[210px]",
            render: (emp) => (
              <div>
                <p className="whitespace-nowrap font-medium text-[#344054]">{emp.bankName}</p>
                <p className="whitespace-nowrap text-[11px] text-[#667085]">
                  {emp.salaryAccountMasked}
                </p>
              </div>
            ),
          },
          {
            key: "totalAmountPaid",
            header: "Total Amount paid",
            align: "right",
            headerClassName: "min-w-[160px] whitespace-nowrap",
            cellClassName: "min-w-[160px] whitespace-nowrap tabular-nums font-semibold text-[#101828]",
            render: (emp) => formatNaira(emp.totalAmountPaid, { decimals: 0 }),
          },
          {
            key: "payDate",
            header: "Pay date",
            headerClassName: "min-w-[100px] whitespace-nowrap",
            cellClassName: "min-w-[100px] whitespace-nowrap text-[#344054]",
            render: (emp) => emp.payDate,
          },
          {
            key: "salaryAmount",
            header: "Salary Amount",
            align: "right",
            headerClassName: "min-w-[140px] whitespace-nowrap",
            cellClassName: "min-w-[140px] whitespace-nowrap tabular-nums font-semibold text-[#101828]",
            render: (emp) => formatNaira(emp.salaryAmount, { decimals: 0 }),
          },
          {
            key: "action",
            header: "Action",
            align: "right",
            headerClassName: "min-w-[155px] whitespace-nowrap",
            cellClassName: "min-w-[155px] whitespace-nowrap",
            render: (emp) => (
              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                {emp.eligibleForPayin ? (
                  <button
                    type="button"
                    disabled={openingUserId === emp.id}
                    onClick={() => openPaySalaryModal(emp)}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-[#33A7F5] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
                  >
                    {openingUserId === emp.id ? "Loading..." : "Pay salary"}
                  </button>
                ) : (
                  <span
                    title={emp.eligibilityReason}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-[#667085]"
                  >
                    Ineligible
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/admin/users/${emp.id}`)}
                  aria-label={`Inspect ${emp.fullName}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#475467] hover:bg-gray-100 cursor-pointer"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    <circle cx="12" cy="12" r="2.5" />
                  </svg>
                </button>
              </div>
            ),
          },
        ]}
        renderMobileCard={(emp) => (
          <div className="rounded-xl border border-[#EAECF0] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#101828]">{emp.fullName}</p>
                <p className="truncate text-xs text-[#667085]">{emp.email}</p>
              </div>
              <TableStatusPill
                status={emp.kycVerified ? "Verified" : "Unverified"}
                className="shrink-0"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-[#667085]">
              <span>
                Salary:{" "}
                <strong className="text-[#101828]">
                  {formatNaira(emp.salaryAmount, { decimals: 0 })}
                </strong>
              </span>
              <span>
                Paid:{" "}
                <strong className="text-[#101828]">
                  {formatNaira(emp.totalAmountPaid, { decimals: 0 })}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigate(`/admin/users/${emp.id}`)}
                className="min-h-11 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] text-xs font-medium text-[#344054]"
              >
                Inspect User
              </button>
              <button
                type="button"
                disabled={!emp.eligibleForPayin || openingUserId === emp.id}
                onClick={() => openPaySalaryModal(emp)}
                className="min-h-11 rounded-xl bg-[#33A7F5] text-xs font-medium text-white disabled:bg-gray-200 disabled:text-gray-500"
              >
                {!emp.eligibleForPayin
                  ? "Ineligible"
                  : openingUserId === emp.id
                    ? "Loading..."
                    : "Pay salary"}
              </button>
            </div>
          </div>
        )}
        footerSummary={`Showing ${items.length} of ${data?.total ?? 0} employees`}
        pagination={{ page, totalPages, onPageChange: setPage }}
      />

      {payModalEmployee && (
        <PaySalaryModal
          key={payModalEmployee.id}
          isOpen={Boolean(payModalEmployee)}
          employee={payModalEmployee}
          activeRules={payModalRules}
          onClose={() => setPayModalEmployee(null)}
          onExecuted={handleSalaryPaid}
        />
      )}

      <SalaryPaidConfirmationModal
        isOpen={Boolean(paidConfirmation)}
        paymentResult={paidConfirmation?.execution}
        employee={paidConfirmation?.employee}
        onClose={() => setPaidConfirmation(null)}
        onViewTransaction={(execution) => {
          setPaidConfirmation(null);
          navigate(
            `/admin/transactions?search=${encodeURIComponent(execution.payId || "")}`,
          );
        }}
      />
    </div>
  );
}
