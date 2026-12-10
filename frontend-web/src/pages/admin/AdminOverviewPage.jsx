import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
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

const EXEC_BADGES = {
  Completed: "bg-[#ECFDF3] text-[#027A48]",
  "Partially Completed": "bg-[#FFFAEB] text-[#B54708]",
  Pending: "bg-[#EFF8FF] text-[#0B5A91]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const { setFlaggedCount } = useOutletContext();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [selectedExecution, setSelectedExecution] = useState(null);

  useEffect(() => {
    let active = true;
    const loadOverview = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminService.getOverview();
        if (!active) return;
        setData(res);
        setFlaggedCount?.(res?.kpis?.flaggedItems ?? 0);
      } catch (err) {
        if (active) setError(err?.message || "Could not load admin overview.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOverview();
    return () => {
      active = false;
    };
  }, [setFlaggedCount]);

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
        <section className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-white p-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-medium text-[#101828]">Recent Users</h2>
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search"
                className="min-h-10 md:min-h-0 w-full sm:w-44 rounded-xl border border-[#EAECF0] px-3 py-1.5 text-xs text-[#101828] outline-none focus:border-[#33A7F5]"
              />
            </div>

            {loading ? (
              <div className="mt-4 h-48 animate-pulse rounded-xl bg-gray-100" />
            ) : filteredUsers.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#667085]">
                No registered employees found yet.
              </p>
            ) : (
              <>
                <div className="mt-4 hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                        <th className="rounded-l-lg py-2.5 pl-3">Employee</th>
                        <th className="py-2.5">Joined</th>
                        <th className="py-2.5">Verification</th>
                        <th className="py-2.5">Status</th>
                        <th className="rounded-r-lg py-2.5 pr-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2F4F7] text-xs">
                      {filteredUsers.map((emp) => (
                        <tr key={emp.id} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 pl-3">
                            <p className="font-medium text-[#101828]">{emp.fullName}</p>
                            <p className="text-[11px] text-[#667085]">{emp.email}</p>
                          </td>
                          <td className="py-3 text-[#667085]">{emp.joined}</td>
                          <td className="py-3 text-[#344054]">{emp.verification}</td>
                          <td className="py-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                emp.status === "Active"
                                  ? "bg-[#ECFDF3] text-[#027A48]"
                                  : "bg-[#FEF3F2] text-[#B42318]"
                              }`}
                            >
                              {emp.status}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-right">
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
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="mt-4 space-y-2.5 md:hidden">
                  {filteredUsers.map((emp) => (
                    <button
                      key={emp.id}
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
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          emp.status === "Active"
                            ? "bg-[#ECFDF3] text-[#027A48]"
                            : "bg-[#FEF3F2] text-[#B42318]"
                        }`}
                      >
                        {emp.status}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F2F4F7] pt-3.5 text-xs text-[#667085]">
            <span>Showing {filteredUsers.length} of {kpis.totalUsers} users</span>
            <Link to="/admin/users" className="font-medium text-[#33A7F5] hover:underline">
              View Full List &rsaquo;
            </Link>
          </div>
        </section>

        {/* Recent Salary payment */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-white p-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-medium text-[#101828]">
                Recent Salary payment
              </h2>
              <input
                type="search"
                value={paymentSearch}
                onChange={(e) => setPaymentSearch(e.target.value)}
                placeholder="Search"
                className="min-h-10 md:min-h-0 w-full sm:w-44 rounded-xl border border-[#EAECF0] px-3 py-1.5 text-xs text-[#101828] outline-none focus:border-[#33A7F5]"
              />
            </div>

            {loading ? (
              <div className="mt-4 h-48 animate-pulse rounded-xl bg-gray-100" />
            ) : filteredPayments.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#667085]">
                No salary executions recorded yet. Initiate a pay-in from Manage Users.
              </p>
            ) : (
              <>
                <div className="mt-4 hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                        <th className="rounded-l-lg py-2.5 pl-3">Employee</th>
                        <th className="py-2.5">Pay ID</th>
                        <th className="py-2.5">Status</th>
                        <th className="py-2.5 text-right">Amount</th>
                        <th className="rounded-r-lg py-2.5 pr-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2F4F7] text-xs">
                      {filteredPayments.map((run) => (
                        <tr key={run.id} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 pl-3">
                            <p className="font-medium text-[#101828]">{run.employeeName}</p>
                            <p className="text-[11px] text-[#667085]">{run.employeeEmail}</p>
                          </td>
                          <td className="py-3 font-mono text-[11px] text-[#344054]">
                            {run.payId}
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                EXEC_BADGES[run.status] ?? EXEC_BADGES.Completed
                              }`}
                            >
                              {run.status}
                            </span>
                          </td>
                          <td className="py-3 text-right font-semibold text-[#101828]">
                            {formatNaira(run.submittedAmount, { decimals: 0 })}
                          </td>
                          <td className="py-3 pr-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleInspectExecution(run.id)}
                              aria-label={`Inspect split execution ${run.payId}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-gray-100 cursor-pointer"
                            >
                              &rsaquo;
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="mt-4 space-y-2.5 md:hidden">
                  {filteredPayments.map((run) => (
                    <button
                      key={run.id}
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
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-medium ${
                            EXEC_BADGES[run.status] ?? EXEC_BADGES.Completed
                          }`}
                        >
                          {run.status}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F2F4F7] pt-3.5 text-xs text-[#667085]">
            <span>Showing {filteredPayments.length} executions</span>
            <Link to="/admin/transactions" className="font-medium text-[#33A7F5] hover:underline">
              View Full Ledger &rsaquo;
            </Link>
          </div>
        </section>
      </div>

      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />
    </div>
  );
}
