import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import DataTable, { TableStatusPill } from "../../components/DataTable";
import SplitExecutionDrawer from "../../components/admin/SplitExecutionDrawer";
import { useAuth } from "../../context/AuthContext";
import { adminService } from "../../services/adminService";
import { formatNaira } from "../dashboard/dashboardData";

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

function formatToday() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const { setFlaggedCount, adminRefreshKey = 0 } = useOutletContext();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [selectedExecution, setSelectedExecution] = useState(null);
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const loadOverview = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.getOverview();
        if (!active) return;
        setError("");
        setData(res);
        setFlaggedCount?.(res?.kpis?.flaggedItems ?? 0);
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load admin overview.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOverview();
    return () => {
      active = false;
    };
  }, [setFlaggedCount, adminRefreshKey]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = data?.recentUsers ?? [];
    if (!q) return list;
    return list.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    );
  }, [data?.recentUsers, userSearch]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    const list = data?.recentSalaryPayments ?? [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.payId.toLowerCase().includes(q) ||
        (p.employeeName || "").toLowerCase().includes(q) ||
        (p.employeeEmail || "").toLowerCase().includes(q),
    );
  }, [data?.recentSalaryPayments, paymentSearch]);

  const handleInspectExecution = async (executionId) => {
    try {
      const res = await adminService.getSplitExecution(executionId);
      if (res?.execution) setSelectedExecution(res.execution);
    } catch (err) {
      setError(err?.message || "Unable to load split execution breakdown.");
    }
  };

  const kpis = data?.kpis ?? {
    totalUsers: 0,
    verifiedUsers: 0,
    verificationRate: 0,
    pendingVerification: 0,
    totalSalaryPaid: 0,
    totalTestPayins: 0,
    paidEmployeesCount: 0,
    activeSplitRules: 0,
    flaggedItems: 0,
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-10">
      {/* Header matching mockup */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-[#101828]">
            {getTimeGreeting()}, {user?.firstName || "Admin"}!
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#667085]">{formatToday()}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/destinations"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2 text-xs font-medium text-[#344054] hover:bg-gray-50"
          >
            Destinations Oversight
          </Link>
          <Link
            to="/admin/audit-logs"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2 text-xs font-medium text-[#344054] hover:bg-gray-50"
          >
            Audit Trail
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* 4 KPI Summary Cards matching screenshot */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/admin/users"
          className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5 transition hover:border-[#33A7F5]/40"
        >
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
            <span>Total Users</span>
            <span className="text-[#98A2B3] group-hover:text-[#101828]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.totalUsers}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-[#667085]">Enrolled Employees</span>
            <span className="font-medium text-[#33A7F5]">Browse/view all</span>
          </div>
        </Link>

        <Link
          to="/admin/users?status=verified"
          className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5 transition hover:border-[#33A7F5]/40"
        >
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
            <span>Verified Users</span>
            <span className="text-[#98A2B3] group-hover:text-[#101828]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.verifiedUsers}
          </p>
          <p className="mt-2.5 text-xs text-[#667085]">
            {kpis.verificationRate}% verification rate
          </p>
        </Link>

        <Link
          to="/admin/users?status=unverified"
          className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5 transition hover:border-[#33A7F5]/40"
        >
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
            <span>Pending Verification</span>
            <span className="text-[#98A2B3] group-hover:text-[#101828]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : kpis.pendingVerification}
          </p>
          <p className="mt-2.5 text-xs text-[#667085]">
            Pending compliance ID review
          </p>
        </Link>

        <Link
          to="/admin/transactions"
          className="group rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5 transition hover:border-[#33A7F5]/40"
        >
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#344054]">
            <span>Total Salary Paid</span>
            <span className="text-[#98A2B3] group-hover:text-[#101828]">&rsaquo;</span>
          </div>
          <p className="mt-3 text-2xl sm:text-3xl font-semibold text-[#101828]">
            {loading ? "—" : formatNaira(kpis.totalSalaryPaid, { decimals: 0 })}
          </p>
          <p className="mt-2.5 text-xs text-[#667085]">
            live salary to {kpis.paidEmployeesCount} employee{kpis.paidEmployeesCount === 1 ? "" : "s"}
            {kpis.totalTestPayins > 0
              ? ` · ${formatNaira(kpis.totalTestPayins, { decimals: 0 })} test pay-ins`
              : ` · ${kpis.activeSplitRules} active rules`}
          </p>
        </Link>
      </div>

      {/* Main Two-Panel Grid matching mockup */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Recent Users */}
        <DataTable
          title="Recent Users"
          className="flex flex-col"
          searchValue={userSearch}
          onSearchChange={setUserSearch}
          searchPlaceholder="Search"
          searchId="overview-users-search"
          loading={loading}
          rows={filteredUsers}
          getRowKey={(emp) => emp.id}
          emptyTitle="No registered employees found yet."
          columns={[
            {
              key: "employee",
              header: "Employee",
              render: (emp) => (
                <div>
                  <p className="font-medium text-[#101828]">{emp.fullName}</p>
                  <p className="text-[11px] text-[#667085]">{emp.email}</p>
                </div>
              ),
            },
            {
              key: "joined",
              header: "Joined",
              cellClassName: "text-[#667085]",
              render: (emp) => emp.joined,
            },
            {
              key: "verification",
              header: "Verification",
              cellClassName: "text-[#344054]",
              render: (emp) => emp.verification,
            },
            {
              key: "status",
              header: "Status",
              render: (emp) => <TableStatusPill status={emp.status} />,
            },
            {
              key: "action",
              header: "Action",
              align: "right",
              render: (emp) => (
                <button
                  type="button"
                  onClick={() => navigate(`/admin/users/${emp.id}`)}
                  aria-label={`View ${emp.fullName}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-gray-100 cursor-pointer"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    <circle cx="12" cy="12" r="2.5" />
                  </svg>
                </button>
              ),
            },
          ]}
          renderMobileCard={(emp) => (
            <button
              type="button"
              onClick={() => navigate(`/admin/users/${emp.id}`)}
              className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-[#EAECF0] p-3 text-left"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#101828]">{emp.fullName}</p>
                <p className="truncate text-xs text-[#667085]">
                  {emp.email} &middot; {emp.verification}
                </p>
              </div>
              <TableStatusPill status={emp.status} className="shrink-0" />
            </button>
          )}
          footerSummary={`Showing ${filteredUsers.length} of ${kpis.totalUsers} users`}
          footerAction={
            <Link to="/admin/users" className="font-medium text-[#33A7F5] hover:underline">
              View Full List &rsaquo;
            </Link>
          }
        />

        {/* Recent Salary payment */}
        <DataTable
          title="Recent Salary payment"
          className="flex flex-col justify-between"
          searchValue={paymentSearch}
          onSearchChange={setPaymentSearch}
          searchPlaceholder="Search"
          searchId="overview-payments-search"
          loading={loading}
          rows={filteredPayments}
          getRowKey={(run) => run.id}
          emptyTitle="No salary executions recorded yet. Initiate a pay-in from Manage Users."
          columns={[
            {
              key: "employee",
              header: "Employee",
              render: (run) => (
                <div>
                  <p className="font-medium text-[#101828]">{run.employeeName}</p>
                  <p className="text-[11px] text-[#667085]">{run.employeeEmail}</p>
                </div>
              ),
            },
            {
              key: "payId",
              header: "Pay ID",
              cellClassName: "font-mono text-[11px] text-[#344054]",
              render: (run) => run.payId,
            },
            {
              key: "status",
              header: "Status",
              render: (run) => <TableStatusPill status={run.status} />,
            },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              cellClassName: "font-semibold text-[#101828]",
              render: (run) => formatNaira(run.submittedAmount, { decimals: 0 }),
            },
            {
              key: "action",
              header: "Action",
              align: "right",
              render: (run) => (
                <button
                  type="button"
                  onClick={() => handleInspectExecution(run.id)}
                  aria-label={`Inspect split execution ${run.payId}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-gray-100 cursor-pointer"
                >
                  &rsaquo;
                </button>
              ),
            },
          ]}
          renderMobileCard={(run) => (
            <button
              type="button"
              onClick={() => handleInspectExecution(run.id)}
              className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-[#EAECF0] p-3 text-left"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#101828]">
                  {run.employeeName}
                </p>
                <p className="truncate text-xs text-[#667085]">{run.payId}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold text-[#101828]">
                  {formatNaira(run.submittedAmount, { decimals: 0 })}
                </p>
                <TableStatusPill status={run.status} />
              </div>
            </button>
          )}
          footerSummary={`Showing ${filteredPayments.length} executions`}
          footerAction={
            <Link to="/admin/transactions" className="font-medium text-[#33A7F5] hover:underline">
              View Full Ledger &rsaquo;
            </Link>
          }
        />
      </div>

      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />
    </div>
  );
}
