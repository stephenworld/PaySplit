import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router";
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
  const { setFlaggedCount } = useOutletContext() || {};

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

  useEffect(() => {
    let active = true;
    const loadUsers = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminService.listUsers({
          search,
          status: statusFilter,
          page,
          limit: 10,
        });
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err?.message || "Could not load users.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUsers();
    return () => {
      active = false;
    };
  }, [search, statusFilter, page, refreshKey]);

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
      .catch(() => {});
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
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h2 className="text-sm sm:text-base font-medium text-[#101828]">
            All Employee
          </h2>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search"
              className="min-h-11 md:min-h-0 w-full sm:w-48 rounded-xl border border-[#EAECF0] px-3 py-1.5 text-xs text-[#101828] outline-none focus:border-[#33A7F5]"
            />

            <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPage(1);
                  }}
                  className={`min-h-10 md:min-h-0 whitespace-nowrap rounded-lg px-3 py-1.5 md:py-1 transition cursor-pointer ${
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
          <table className="w-full min-w-[920px] text-left">
            <thead>
              <tr className="bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                <th className="rounded-l-lg py-2.5 pl-3">Employee</th>
                <th className="py-2.5">Country</th>
                <th className="py-2.5">Date Joined</th>
                <th className="py-2.5">KYC Verification</th>
                <th className="py-2.5">Salary Account</th>
                <th className="py-2.5">Total Amount paid</th>
                <th className="py-2.5">Pay date</th>
                <th className="py-2.5">Salary Amount</th>
                <th className="rounded-r-lg py-2.5 pr-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F4F7] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#667085]">
                    Loading employees...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#667085]">
                    No employees match the selected filters.
                  </td>
                </tr>
              ) : (
                items.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-3.5 pl-3">
                      <p className="font-medium text-[#101828]">{emp.fullName}</p>
                      <p className="text-[11px] text-[#667085]">{emp.email}</p>
                    </td>
                    <td className="py-3.5 text-[#344054]">{emp.country}</td>
                    <td className="py-3.5 text-[#667085]">{emp.dateJoined}</td>
                    <td className="py-3.5">
                      <p className={`font-medium ${emp.kycVerified ? "text-[#027A48]" : "text-[#B54708]"}`}>
                        {emp.kycVerified ? "Verified" : "Unverified"}
                      </p>
                      <p className="text-[11px] text-[#667085]">{emp.kycMethodDetail}</p>
                    </td>
                    <td className="py-3.5">
                      <p className="font-medium text-[#344054]">{emp.bankName}</p>
                      <p className="text-[11px] text-[#667085]">{emp.salaryAccountMasked}</p>
                    </td>
                    <td className="py-3.5 font-semibold text-[#101828]">
                      {formatNaira(emp.totalAmountPaid, { decimals: 0 })}
                    </td>
                    <td className="py-3.5 text-[#344054]">{emp.payDate}</td>
                    <td className="py-3.5 font-semibold text-[#101828]">
                      {formatNaira(emp.salaryAmount, { decimals: 0 })}
                    </td>
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center justify-end gap-2">
                        {emp.eligibleForPayin ? (
                          <button
                            type="button"
                            disabled={openingUserId === emp.id}
                            onClick={() => openPaySalaryModal(emp)}
                            className="rounded-lg bg-[#33A7F5] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
                          >
                            {openingUserId === emp.id ? "Loading..." : "Pay salary"}
                          </button>
                        ) : (
                          <span
                            title={emp.eligibilityReason}
                            className="rounded-lg bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-[#667085]"
                          >
                            Ineligible
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/users/${emp.id}`)}
                          aria-label={`Inspect ${emp.fullName}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-gray-100 cursor-pointer"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            <circle cx="12" cy="12" r="2.5" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="mt-4 space-y-3 md:hidden">
          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#667085]">
              No employees match the selected filters.
            </p>
          ) : (
            items.map((emp) => (
              <div key={emp.id} className="rounded-xl border border-[#EAECF0] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#101828]">{emp.fullName}</p>
                    <p className="text-xs text-[#667085]">{emp.email}</p>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      emp.kycVerified
                        ? "bg-[#ECFDF3] text-[#027A48]"
                        : "bg-[#FFFAEB] text-[#B54708]"
                    }`}
                  >
                    {emp.kycVerified ? "Verified" : "Unverified"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-[#667085]">
                  <span>Salary: <strong className="text-[#101828]">{formatNaira(emp.salaryAmount, { decimals: 0 })}</strong></span>
                  <span>Paid: <strong className="text-[#101828]">{formatNaira(emp.totalAmountPaid, { decimals: 0 })}</strong></span>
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
            ))
          )}
        </div>

        {/* Pagination */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F2F4F7] pt-4 text-xs text-[#667085]">
          <p>
            Showing {items.length} of {data?.total ?? 0} employees
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full hover:bg-gray-100 disabled:text-gray-300"
            >
              &lsaquo;
            </button>
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n)}
                className={`inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full text-xs font-medium ${
                  n === page ? "bg-[#101828] text-white" : "text-[#667085] hover:bg-gray-100"
                }`}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-11 w-11 md:h-7 md:w-7 items-center justify-center rounded-full hover:bg-gray-100 disabled:text-gray-300"
            >
              &rsaquo;
            </button>
          </div>
        </div>
      </section>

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
