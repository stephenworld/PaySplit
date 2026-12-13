import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import DataTable, { TableCategoryPill, TableStatusPill } from "../../components/DataTable";
import Modal from "../../components/Modal";
import { AuthAlert, AuthSubmitButton } from "../../components/auth/AuthFormFields";
import PaySalaryModal from "../../components/admin/PaySalaryModal";
import SalaryPaidConfirmationModal from "../../components/admin/SalaryPaidConfirmationModal";
import SplitExecutionDrawer from "../../components/admin/SplitExecutionDrawer";
import TransactionDetailsDrawer from "../../components/dashboard/transactions/TransactionDetailsDrawer";
import { usePagination } from "../../hooks/usePagination";
import { adminService } from "../../services/adminService";
import { KYC_STATUS_META, formatNaira } from "../dashboard/dashboardData";

const DETAIL_TABS = [
  { id: "transactions", label: "Transactions" },
  { id: "split", label: "Split" },
  { id: "wallets", label: "Wallets" },
  { id: "beneficiary", label: "Beneficiary" },
  { id: "profile", label: "Profile & Verification" },
  { id: "activity", label: "User Activity" },
];

const ACTIVITY_CATEGORY_TABS = [
  { id: "all", label: "All" },
  { id: "auth_kyc", label: "Auth & KYC" },
  { id: "payments_splits", label: "Payments & Splits" },
  { id: "rules_destinations", label: "Rules & Destinations" },
  { id: "support", label: "Support" },
];

const ACCENT_CARD = {
  green: "border-[#D1FADF] bg-[linear-gradient(180deg,#ECFDF3_0%,#FFFFFF_100%)]",
  red: "border-[#FEE4E2] bg-[linear-gradient(180deg,#FFF1EE_0%,#FFFFFF_100%)]",
  purple: "border-[#E9D7FE] bg-[linear-gradient(180deg,#F5F0FF_0%,#FFFFFF_100%)]",
  blue: "border-[#D1E9FF] bg-[linear-gradient(180deg,#EFF8FF_0%,#FFFFFF_100%)]",
};

export default function AdminUserDetailPage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { setFlaggedCount, adminRefreshKey = 0 } = useOutletContext() || {};
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [activeTab, setActiveTab] = useState("transactions");

  const [txnSearch, setTxnSearch] = useState("");
  const [txnTypeFilter, setTxnTypeFilter] = useState("all");
  const [ruleFilter, setRuleFilter] = useState("all");
  const [walletSearch, setWalletSearch] = useState("");
  const [walletDirFilter, setWalletDirFilter] = useState("all");
  const [benFilter, setBenFilter] = useState("all");

  const [activityCategory, setActivityCategory] = useState("all");
  const [activitySearch, setActivitySearch] = useState("");
  const [activitiesData, setActivitiesData] = useState(null);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesError, setActivitiesError] = useState("");
  const [expandedActivityId, setExpandedActivityId] = useState(null);
  const {
    page: activityPage,
    pageSize: activityPageSize,
    totalPages: activityTotalPages,
    setPage: setActivityPage,
    setPageSize: setActivityPageSize,
    resetPage: resetActivityPage,
  } = usePagination({
    initialPageSize: 10,
    totalItems: activitiesData?.total ?? 0,
    totalPages: activitiesData?.totalPages ?? 1,
  });

  const [selectedTxn, setSelectedTxn] = useState(null);
  const [selectedExecution, setSelectedExecution] = useState(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paidConfirmation, setPaidConfirmation] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const [kycActionModal, setKycActionModal] = useState(null); // null | "rejected" | "action_required" | "reverification_required"
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [docPreview, setDocPreview] = useState(null);
  const [docLoadingId, setDocLoadingId] = useState(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const prevAdminRefreshRef = useRef(adminRefreshKey);

  useEffect(() => {
    let active = true;
    const isSilent = prevAdminRefreshRef.current !== adminRefreshKey;
    prevAdminRefreshRef.current = adminRefreshKey;
    const loadDetail = async () => {
      if (!isSilent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await adminService.getUserDetail(userId);
        if (active) {
          setError("");
          setDetail(res);
        }
      } catch (err) {
        if (active && !isSilent) {
          setError(err?.message || "Could not load user profile.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDetail();
    return () => {
      active = false;
    };
  }, [userId, refreshKey, adminRefreshKey]);

  const prevActivityAdminRefreshRef = useRef(adminRefreshKey);
  useEffect(() => {
    if (activeTab !== "activity") return undefined;
    let active = true;
    const isSilent = prevActivityAdminRefreshRef.current !== adminRefreshKey;
    prevActivityAdminRefreshRef.current = adminRefreshKey;
    const loadActivities = async () => {
      if (!isSilent) {
        setActivitiesLoading(true);
        setActivitiesError("");
      }
      try {
        const res = await adminService.listUserActivities(userId, {
          category: activityCategory,
          search: activitySearch,
          page: activityPage,
          limit: activityPageSize,
        });
        if (active) {
          setActivitiesError("");
          setActivitiesData(res);
        }
      } catch (err) {
        if (active && !isSilent) {
          setActivitiesError(err?.message || "Could not load user activity log.");
        }
      } finally {
        if (active) setActivitiesLoading(false);
      }
    };
    loadActivities();
    return () => {
      active = false;
    };
  }, [
    userId,
    activeTab,
    activityCategory,
    activitySearch,
    activityPage,
    activityPageSize,
    refreshKey,
    adminRefreshKey,
  ]);

  const handleStatusUpdate = async (payload, message) => {
    setBusyAction(true);
    setError("");
    setStatusNotice("");
    try {
      await adminService.updateUserStatus(userId, payload);
      setRefreshKey((k) => k + 1);
      setStatusNotice(message);
    } catch (err) {
      setError(err?.message || "Failed to update user status.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenDocPreview = async (doc) => {
    setDocLoadingId(doc.id);
    setError("");
    try {
      const blob = await adminService.fetchUserKycDocumentBlob(userId, doc.id);
      const blobUrl = URL.createObjectURL(blob);
      setDocPreview({
        fileName: doc.fileName,
        contentType: doc.contentType,
        blobUrl,
      });
    } catch (err) {
      setError(err?.message || "Unable to load KYC document.");
    } finally {
      setDocLoadingId(null);
    }
  };

  const handleCloseDocPreview = () => {
    if (docPreview?.blobUrl) {
      URL.revokeObjectURL(docPreview.blobUrl);
    }
    setDocPreview(null);
  };

  const employee = detail?.employee;
  const stats = detail?.stats;

  const filteredTxns = useMemo(() => {
    const q = txnSearch.trim().toLowerCase();
    return (detail?.transactions ?? []).filter((t) => {
      const matchesType = txnTypeFilter === "all" ? true : t.type === txnTypeFilter;
      const matchesQ =
        !q ||
        t.reference.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q);
      return matchesType && matchesQ;
    });
  }, [detail?.transactions, txnSearch, txnTypeFilter]);

  const filteredRules = useMemo(() => {
    return (detail?.splitRules ?? []).filter((r) =>
      ruleFilter === "all" ? true : r.status === ruleFilter,
    );
  }, [detail?.splitRules, ruleFilter]);

  const filteredWalletTxns = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return (detail?.walletTransactions ?? []).filter((t) => {
      const matchesDir =
        walletDirFilter === "all" ? true : t.direction === walletDirFilter;
      const matchesQ =
        !q ||
        t.reference.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q);
      return matchesDir && matchesQ;
    });
  }, [detail?.walletTransactions, walletSearch, walletDirFilter]);

  const filteredBeneficiaries = useMemo(() => {
    return (detail?.beneficiaries ?? []).filter((b) =>
      benFilter === "all" ? true : b.status === benFilter,
    );
  }, [detail?.beneficiaries, benFilter]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
        <div className="h-32 animate-pulse rounded-2xl bg-gray-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-gray-200" />
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm font-medium text-[#101828]">{error || "Employee not found."}</p>
        <Link to="/admin/users" className="mt-4 inline-block text-sm font-medium text-[#33A7F5] hover:underline">
          &larr; Back to Manage Users
        </Link>
      </div>
    );
  }

  const isSuspended = employee.accountStatus === "suspended";
  const kycMeta = KYC_STATUS_META[employee.kycStatus] || KYC_STATUS_META.not_started;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <div>
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">Users</h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/admin" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <Link to="/admin/users" className="text-[#33A7F5] hover:underline">
            Manage Users
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">{employee.fullName}</span>
        </nav>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700">
          {error}
        </div>
      )}
      {statusNotice && (
        <div role="status" className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]">
          {statusNotice}
        </div>
      )}

      {/* User Header Card matching mockups + Admin RBAC actions */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {employee.avatarUrl ? (
            <img
              src={employee.avatarUrl}
              alt={employee.fullName}
              className="h-14 w-14 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1D2939] text-base font-semibold text-white">
              {employee.avatarInitials}
            </span>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
                {employee.fullName}
              </h2>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${kycMeta.tone}`}
              >
                {kycMeta.label}
              </span>
              {isSuspended && (
                <span className="rounded-md bg-[#FEF3F2] px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                  Suspended
                </span>
              )}
            </div>
            <p className="mt-1 text-xs sm:text-sm text-[#667085]">
              {employee.email} &middot; Country: {employee.country} &middot; Joined:{" "}
              {employee.joinedDateShort}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!employee.kycVerified && (
            <>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleStatusUpdate(
                    { kyc_status: "approved" },
                    "KYC approved and dedicated salary account provisioned.",
                  )
                }
                className="min-h-10 rounded-xl border border-[#027A48]/30 bg-[#ECFDF3] px-3.5 py-2 text-xs font-medium text-[#027A48] hover:bg-[#D1FADF] cursor-pointer"
              >
                Approve KYC
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setRejectionReason("");
                  setRejectError("");
                  setKycActionModal("action_required");
                }}
                className="min-h-10 rounded-xl border border-[#F79009]/30 bg-[#FFFAEB] px-3.5 py-2 text-xs font-medium text-[#B54708] hover:bg-[#FEF0C7] cursor-pointer"
              >
                Request Action
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setRejectionReason("");
                  setRejectError("");
                  setKycActionModal("rejected");
                }}
                className="min-h-10 rounded-xl border border-[#F04438]/30 bg-[#FEF3F2] px-3.5 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FEE4E2] cursor-pointer"
              >
                Reject KYC
              </button>
            </>
          )}
          {employee.kycVerified && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                setRejectionReason("");
                setRejectError("");
                setKycActionModal("reverification_required");
              }}
              className="min-h-10 rounded-xl border border-[#F04438]/30 bg-[#FEF3F2] px-3.5 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FEE4E2] cursor-pointer"
            >
              Require Re-verification
            </button>
          )}

          <button
            type="button"
            disabled={busyAction}
            onClick={() =>
              handleStatusUpdate(
                { account_status: isSuspended ? "active" : "suspended" },
                isSuspended ? "User account reactivated." : "User account suspended.",
              )
            }
            className={`min-h-10 rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer ${
              isSuspended
                ? "border-[#027A48]/30 bg-[#ECFDF3] text-[#027A48]"
                : "border-red-200 bg-red-50 text-[#B42318]"
            }`}
          >
            {isSuspended ? "Activate Account" : "Suspend Account"}
          </button>

          <button
            type="button"
            disabled={!employee.eligibleForPayin}
            title={employee.eligibilityReason}
            onClick={() => setPayModalOpen(true)}
            className="min-h-10 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white hover:bg-[#2696e3] disabled:bg-gray-200 disabled:text-gray-500 cursor-pointer"
          >
            Pay salary
          </button>
        </div>
      </section>

      {/* 4 User Stat Cards matching mockup */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs font-medium text-[#344054]">Active Wallet</p>
          <p className="mt-2.5 text-2xl font-semibold text-[#101828]">
            {stats?.activeWallets ?? 0}
          </p>
          <p className="mt-2 text-xs text-[#667085]">
            Cumulative balance: {formatNaira(stats?.cumulativeWalletBalance ?? 0, { decimals: 2 })}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs font-medium text-[#344054]">Saved Beneficiaries</p>
          <p className="mt-2.5 text-2xl font-semibold text-[#101828]">
            {stats?.savedBeneficiaries ?? 0}
          </p>
          <p className="mt-2 text-xs text-[#667085]">
            Across {stats?.beneficiaryCategories ?? 0} categories
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs font-medium text-[#344054]">Active Split Rule</p>
          <p className="mt-2.5 text-2xl font-semibold text-[#101828]">
            {stats?.activeSplitRules ?? 0}
          </p>
          <p className="mt-2 text-xs text-[#667085]">Configured destinations</p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_90%_18%,rgba(51,167,245,0.08),transparent_55%)] bg-white p-5">
          <p className="text-xs font-medium text-[#344054]">Expected Salary Date</p>
          <p className="mt-2.5 text-2xl font-semibold text-[#101828]">
            {stats?.expectedSalaryDate || "28th of month"}
          </p>
        </div>
      </div>

      {/* Sub-Screen Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-white p-1 text-xs no-scrollbar">
        {DETAIL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-10 md:min-h-0 whitespace-nowrap rounded-lg px-3.5 py-2 transition cursor-pointer ${
              activeTab === tab.id
                ? "bg-[#F2F4F7] font-semibold text-[#101828]"
                : "text-[#667085] hover:text-[#101828]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Transactions */}
      {activeTab === "transactions" && (
        <DataTable
          title="Financial Activity"
          searchValue={txnSearch}
          onSearchChange={setTxnSearch}
          searchPlaceholder="Search"
          searchId="admin-user-detail-txn-search"
          tabs={[
            { id: "all", label: "All" },
            { id: "wallet", label: "Wallet" },
            { id: "beneficiary", label: "Beneficiary" },
          ]}
          activeTab={txnTypeFilter}
          onTabChange={setTxnTypeFilter}
          tabsAriaLabel="Filter user transactions by destination type"
          rows={filteredTxns}
          getRowKey={(txn) => txn.id}
          onRowClick={(txn) => setSelectedTxn(txn)}
          tableMinWidth="min-w-[820px]"
          cellPaddingX="px-5"
          emptyTitle="No transactions recorded yet."
          columns={[
            {
              key: "reference",
              header: "Reference",
              cellClassName: "font-medium text-[#344054]",
              render: (txn) => txn.reference,
            },
            {
              key: "destination",
              header: "Destination",
              cellClassName: "text-[#101828]",
              render: (txn) => txn.destination,
            },
            {
              key: "category",
              header: "Category",
              render: (txn) => <TableCategoryPill>{txn.category}</TableCategoryPill>,
            },
            {
              key: "date",
              header: "Date",
              cellClassName: "text-[#667085]",
              render: (txn) => txn.date,
            },
            {
              key: "status",
              header: "Status",
              render: (txn) => <TableStatusPill status={txn.status} />,
            },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              cellClassName: "whitespace-nowrap tabular-nums",
              render: (txn) => (
                <span
                  className={`font-semibold ${
                    txn.direction === "inflow" ? "text-[#12B76A]" : "text-[#F04438]"
                  }`}
                >
                  {txn.direction === "inflow"
                    ? formatNaira(txn.amount, { decimals: 0 })
                    : `-${formatNaira(txn.amount, { decimals: 0 })}`}
                </span>
              ),
            },
          ]}
        />
      )}

      {/* TAB 2: Split Rules & Execution Runs */}
      {activeTab === "split" && (
        <div className="space-y-5">
          <DataTable
            title="All Split Rules"
            tabs={[
              { id: "all", label: "All" },
              { id: "active", label: "Active" },
              { id: "paused", label: "Paused" },
            ]}
            activeTab={ruleFilter}
            onTabChange={setRuleFilter}
            tabsAriaLabel="Filter user split rules by status"
            rows={filteredRules}
            getRowKey={(rule) => rule.id}
            tableMinWidth="min-w-[820px]"
            cellPaddingX="px-5"
            emptyTitle="No split rules configured."
            columns={[
              {
                key: "name",
                header: "Rule Name",
                cellClassName: "font-medium text-[#101828]",
                render: (rule) => rule.name,
              },
              {
                key: "destination",
                header: "Destination",
                cellClassName: "text-[#344054]",
                render: (rule) => rule.destination,
              },
              {
                key: "priority",
                header: "Priority",
                cellClassName: "text-[#667085]",
                render: (rule) => `P${rule.priority}`,
              },
              {
                key: "method",
                header: "Method",
                cellClassName: "text-[#101828]",
                render: (rule) =>
                  rule.method === "percentage"
                    ? `${rule.value}%`
                    : formatNaira(rule.value, { decimals: 0 }),
              },
              {
                key: "status",
                header: "Status",
                render: (rule) => <TableStatusPill status={rule.status} />,
              },
              {
                key: "allocated",
                header: "Allocated This Month",
                align: "right",
                cellClassName: "font-semibold text-[#101828] whitespace-nowrap tabular-nums",
                render: (rule) => {
                  const monthly =
                    rule.method === "percentage"
                      ? Math.round((employee.salaryAmount * rule.value) / 100)
                      : rule.value;
                  return formatNaira(monthly, { decimals: 0 });
                },
              },
            ]}
          />

          <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
            <h3 className="text-base font-medium text-[#101828]">Split Execution History</h3>
            {(detail?.splitExecutions ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-[#667085]">No salary split runs executed yet.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {detail.splitExecutions.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedExecution(run)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#EAECF0] p-3.5 text-left text-xs hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <div>
                      <p className="font-semibold text-[#101828]">{run.payId}</p>
                      <p className="text-[#667085]">{run.date} &middot; {run.sourceLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-[#101828]">
                        {formatNaira(run.submittedAmount, { decimals: 0 })}
                      </p>
                      <span className="text-[11px] text-[#33A7F5]">{run.status} &rsaquo;</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Wallets */}
      {activeTab === "wallets" && (
        <div className="space-y-5 rounded-2xl border border-[#EAECF0] bg-white p-5">
          {(detail?.wallets ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-[#667085]">No wallets created yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {detail.wallets.map((w) => (
                <div
                  key={w.id}
                  className={`rounded-2xl border p-4 ${ACCENT_CARD[w.accent] ?? ACCENT_CARD.green}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#101828]">{w.name}</p>
                      <p className="text-xs text-[#667085]">{w.category}</p>
                    </div>
                    <p className="text-lg font-semibold text-[#101828]">
                      {formatNaira(w.balance, { decimals: 0 })}
                    </p>
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs text-[#475467]">
                      <span>Target: {w.targetAmount > 0 ? formatNaira(w.targetAmount, { decimals: 0 }) : "None"}</span>
                      <span className="font-semibold text-[#101828]">{w.progressPercent}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full rounded-full bg-[#ECEFF3]">
                      <div
                        className="h-full rounded-full bg-[#101828]"
                        style={{ width: `${w.progressPercent}%` }}
                      />
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] text-[#667085]">Created: {w.createdAt}</p>
                </div>
              ))}
            </div>
          )}

          <DataTable
            embedded
            className="border-t border-[#F2F4F7] pt-4"
            title="All Wallet Activity"
            searchValue={walletSearch}
            onSearchChange={setWalletSearch}
            searchPlaceholder="Search"
            searchId="admin-user-detail-wallet-search"
            tabs={[
              { id: "all", label: "All" },
              { id: "inflow", label: "Money in" },
              { id: "outflow", label: "Money out" },
            ]}
            activeTab={walletDirFilter}
            onTabChange={setWalletDirFilter}
            tabsAriaLabel="Filter user wallet activity by direction"
            rows={filteredWalletTxns}
            getRowKey={(t) => t.id}
            onRowClick={(t) => setSelectedTxn(t)}
            tableMinWidth="min-w-[760px]"
            cellPaddingX="px-5"
            emptyTitle="No wallet activity yet."
            columns={[
              {
                key: "reference",
                header: "Reference",
                cellClassName: "font-medium",
                render: (t) => t.reference,
              },
              {
                key: "destination",
                header: "Destination",
                render: (t) => t.destination,
              },
              {
                key: "date",
                header: "Date",
                cellClassName: "text-[#667085]",
                render: (t) => t.date,
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                cellClassName: "font-semibold text-[#101828] whitespace-nowrap tabular-nums",
                render: (t) => formatNaira(t.amount, { decimals: 0 }),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 4: Beneficiary */}
      {activeTab === "beneficiary" && (
        <DataTable
          title="All Beneficiary"
          tabs={[
            { id: "all", label: "All" },
            { id: "active", label: "Active" },
            { id: "paused", label: "Paused" },
          ]}
          activeTab={benFilter}
          onTabChange={setBenFilter}
          tabsAriaLabel="Filter user beneficiaries by status"
          rows={filteredBeneficiaries}
          getRowKey={(b) => b.id}
          tableMinWidth="min-w-[820px]"
          cellPaddingX="px-5"
          emptyTitle="No beneficiaries saved yet."
          columns={[
            {
              key: "name",
              header: "Recipient / Entity",
              cellClassName: "font-medium text-[#101828]",
              render: (b) => b.name,
            },
            {
              key: "bankName",
              header: "Bank Name",
              render: (b) => b.bankName,
            },
            {
              key: "accountNumber",
              header: "Account Number",
              render: (b) => `*****${String(b.accountNumber).slice(-4)}`,
            },
            {
              key: "category",
              header: "Category",
              render: (b) => <TableCategoryPill>{b.category}</TableCategoryPill>,
            },
            {
              key: "nextSplit",
              header: "Next split",
              render: (b) => b.nextSplit,
            },
            {
              key: "status",
              header: "Status",
              align: "right",
              render: (b) => <TableStatusPill status={b.status} />,
            },
          ]}
        />
      )}

      {/* TAB 5: Profile & Verification */}
      {activeTab === "profile" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4 rounded-2xl border border-[#EAECF0] bg-white p-5">
            <h3 className="text-sm font-medium text-[#101828]">Account Details</h3>
            <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-2 text-xs">
              <p className="text-[#667085]">Account Number:</p>
              <p className="text-2xl font-semibold tracking-tight text-[#101828]">
                {detail.profileVerification.accountNumber}
              </p>
              <p className="text-[#667085]">
                Account Name: <strong className="text-[#101828]">{detail.profileVerification.accountName}</strong>
              </p>
              <p className="text-[#667085]">
                Bank Name: <strong className="text-[#101828]">{detail.profileVerification.bankName}</strong>
              </p>
            </div>

            <div className="rounded-xl border border-[#EAECF0] p-4 space-y-2.5 text-xs">
              <h4 className="font-medium text-[#101828]">Other Details</h4>
              <p className="text-[#667085]">
                Salary Amount: <strong className="block text-[#101828]">{formatNaira(detail.profileVerification.salaryAmount, { decimals: 0 })}</strong>
              </p>
              <p className="text-[#667085]">
                Phone Number: <strong className="block text-[#101828]">{detail.profileVerification.maskedPhone}</strong>
              </p>
              <p className="text-[#667085]">
                Government ID / BVN / NIN: <strong className="block text-[#101828]">{detail.profileVerification.maskedGovernmentId}</strong>
              </p>
              {detail.profileVerification.legalName && (
                <p className="text-[#667085]">
                  Legal Name: <strong className="block text-[#101828]">{detail.profileVerification.legalName}</strong>
                </p>
              )}
              {detail.profileVerification.dateOfBirth && (
                <p className="text-[#667085]">
                  Date of Birth: <strong className="block text-[#101828]">{detail.profileVerification.dateOfBirth}</strong>
                </p>
              )}
              {detail.profileVerification.residentialAddress && (
                <p className="text-[#667085]">
                  Residential Address: <strong className="block text-[#101828]">{detail.profileVerification.residentialAddress}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5 rounded-2xl border border-[#EAECF0] bg-white p-5">
            <div>
              <h3 className="text-base font-medium text-[#101828]">
                KYC Verification Checklist:
              </h3>
              {detail.profileVerification.kycRejectionReason && (
                <div className="mt-3 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
                  <strong>Rejection Reason:</strong>{" "}
                  {detail.profileVerification.kycRejectionReason}
                </div>
              )}
              <div className="mt-4 space-y-3">
                {detail.profileVerification.kycChecklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAECF0] p-4 text-xs"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#101828]">{item.label}</p>
                      <p className="mt-1 text-[#667085]">Submitted: {item.submittedDate}</p>
                      {item.rejectionReason && (
                        <p className="mt-1 text-[#B42318]">Reason: {item.rejectionReason}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-block rounded-md px-2.5 py-0.5 text-[11px] font-medium ${
                          item.status === "Approved"
                            ? "bg-[#ECFDF3] text-[#027A48]"
                            : item.status === "Rejected"
                              ? "bg-[#FEF3F2] text-[#B42318]"
                              : "bg-[#FFFAEB] text-[#B54708]"
                        }`}
                      >
                        {item.status}
                      </span>
                      {item.verifiedBy && (
                        <p className="mt-1 text-[11px] text-[#667085]">by: {item.verifiedBy}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-medium text-[#101828]">
                Submitted KYC Documents
              </h4>
              {(detail.profileVerification.kycDocuments ?? []).length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-[#EAECF0] px-4 py-3 text-xs text-[#667085]">
                  No uploaded identity documents for this user.
                </p>
              ) : (
                <div className="mt-2.5 space-y-2.5">
                  {detail.profileVerification.kycDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#101828]">{doc.fileName}</p>
                        <p className="mt-0.5 text-[#667085]">
                          {doc.method === "liveness_selfie"
                            ? "Liveness Selfie"
                            : doc.method === "license"
                              ? "Driver's License"
                              : "Passport"}{" "}
                          &middot; {Math.max(1, Math.round(doc.fileSize / 1024))} KB &middot; {doc.uploadedAt}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={docLoadingId === doc.id}
                        onClick={() => handleOpenDocPreview(doc)}
                        className="rounded-lg border border-[#33A7F5]/60 bg-white px-3 py-1.5 font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
                      >
                        {docLoadingId === doc.id ? "Loading..." : "View Document"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: User Activity */}
      {activeTab === "activity" && (
        <DataTable
          title="User Activity Log"
          searchValue={activitySearch}
          onSearchChange={(val) => {
            setActivitySearch(val);
            resetActivityPage();
          }}
          searchPlaceholder="Search action or metadata..."
          searchId="admin-user-activity-search"
          tabs={ACTIVITY_CATEGORY_TABS}
          activeTab={activityCategory}
          onTabChange={(tabId) => {
            setActivityCategory(tabId);
            resetActivityPage();
          }}
          tabsAriaLabel="Filter user activities by category"
          loading={activitiesLoading}
          error={activitiesError}
          rows={activitiesData?.items ?? []}
          getRowKey={(act) => act.id}
          tableMinWidth="min-w-[1000px]"
          cellPaddingX="px-5"
          emptyTitle="No activity recorded for this filter yet."
          emptyDescription="Key user events (logins, KYC steps, split updates, deposits, and support tickets) appear here live."
          columns={[
            {
              key: "createdAt",
              header: "Timestamp",
              cellClassName: "whitespace-nowrap text-[#667085]",
              render: (act) => act.createdAt,
            },
            {
              key: "category",
              header: "Category",
              render: (act) => (
                <TableCategoryPill>{act.categoryLabel}</TableCategoryPill>
              ),
            },
            {
              key: "description",
              header: "Action & Details",
              headerClassName: "min-w-[300px]",
              render: (act) => {
                const hasMeta =
                  act.metadata && Object.keys(act.metadata).length > 0;
                const isExpanded = expandedActivityId === act.id;
                return (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#101828]">
                        {act.description}
                      </span>
                      <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 font-mono text-[10px] text-[#475467]">
                        {act.action}
                      </span>
                    </div>
                    {hasMeta && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedActivityId(isExpanded ? null : act.id)
                          }
                          className="text-[11px] font-medium text-[#33A7F5] hover:underline cursor-pointer"
                        >
                          {isExpanded ? "Hide metadata" : "Inspect metadata"}
                        </button>
                        {isExpanded && (
                          <pre className="mt-1.5 max-w-[460px] overflow-x-auto rounded-lg border border-[#EAECF0] bg-[#F9FAFB] p-2.5 font-mono text-[11px] text-[#344054]">
                            {JSON.stringify(act.metadata, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "ipAddress",
              header: "IP Address",
              align: "right",
              cellClassName: "whitespace-nowrap font-mono text-[11px] text-[#667085]",
              render: (act) => act.ipAddress || "—",
            },
          ]}
          pagination={{
            page: activityPage,
            pageSize: activityPageSize,
            total: activitiesData?.total ?? 0,
            totalPages: activityTotalPages,
            onPageChange: setActivityPage,
            onPageSizeChange: setActivityPageSize,
          }}
        />
      )}

      <TransactionDetailsDrawer
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onExportReceipt={async (txn) => {
          try {
            await adminService.downloadTransactionReceipt(txn);
            setStatusNotice(`Downloaded PDF receipt for ${txn.reference}.`);
          } catch (err) {
            setError(err?.message || "Unable to download transaction receipt.");
          }
        }}
      />
      <SplitExecutionDrawer
        execution={selectedExecution}
        onClose={() => setSelectedExecution(null)}
      />
      {payModalOpen && (
        <PaySalaryModal
          key={employee.id}
          isOpen={payModalOpen}
          employee={employee}
          activeRules={(detail?.splitRules ?? []).filter((r) => r.status === "active")}
          onClose={() => setPayModalOpen(false)}
          onExecuted={(execution) => {
            setPayModalOpen(false);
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
          }}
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

      {kycActionModal && (
        <Modal
          isOpen={Boolean(kycActionModal)}
          onClose={() => setKycActionModal(null)}
          ariaLabel="Update KYC status"
          className="max-w-[440px] p-6 sm:p-7"
        >
          <h2 className="text-lg font-semibold text-[#101828]">
            {kycActionModal === "rejected"
              ? "Reject KYC Verification"
              : kycActionModal === "reverification_required"
                ? "Require KYC Re-verification"
                : "Request KYC Action"}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#667085]">
            Provide clear instructions so the user knows what to update and resubmit.
          </p>
          <AuthAlert variant="error" message={rejectError} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!rejectionReason.trim()) {
                setRejectError("Please enter feedback or required action instructions.");
                return;
              }
              const targetStatus = kycActionModal;
              setRejectError("");
              await handleStatusUpdate(
                {
                  kyc_status: targetStatus,
                  rejection_reason: rejectionReason.trim(),
                },
                targetStatus === "rejected"
                  ? "KYC rejected and user notified to resubmit."
                  : "KYC status updated and user notified.",
              );
              setKycActionModal(null);
            }}
            noValidate
            className="mt-4 space-y-4"
          >
            <div>
              <label
                htmlFor="admin-kyc-rejection-reason"
                className="mb-1 block text-xs font-medium text-[#344054]"
              >
                {kycActionModal === "rejected" ? "Rejection Reason" : "Required Action / Note"}
              </label>
              <textarea
                id="admin-kyc-rejection-reason"
                rows={3}
                disabled={busyAction}
                value={rejectionReason}
                onChange={(e) => {
                  setRejectionReason(e.target.value);
                  if (rejectError) setRejectError("");
                }}
                placeholder="e.g., Passport image is blurry or address proof needed"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setKycActionModal(null)}
                className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <AuthSubmitButton isLoading={busyAction} loadingText="Submitting...">
                {kycActionModal === "rejected" ? "Confirm Rejection" : "Send Request"}
              </AuthSubmitButton>
            </div>
          </form>
        </Modal>
      )}

      {docPreview && (
        <Modal
          isOpen={Boolean(docPreview)}
          onClose={handleCloseDocPreview}
          ariaLabel={`Document preview: ${docPreview.fileName}`}
          className="max-w-[720px] p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="truncate text-base sm:text-lg font-semibold text-[#101828]">
              {docPreview.fileName}
            </h2>
            <a
              href={docPreview.blobUrl}
              download={docPreview.fileName}
              className="shrink-0 rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] hover:bg-gray-50"
            >
              Download
            </a>
          </div>
          <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-2">
            {docPreview.contentType === "application/pdf" ? (
              <iframe
                src={docPreview.blobUrl}
                title={docPreview.fileName}
                className="h-[62vh] w-full rounded-lg bg-white"
              />
            ) : (
              <img
                src={docPreview.blobUrl}
                alt={docPreview.fileName}
                className="mx-auto max-h-[62vh] rounded-lg object-contain"
              />
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
