import { useCallback, useEffect, useState } from "react";
import { Outlet } from "react-router";
import DashboardNavbar from "../../components/dashboard/DashboardNavbar";
import { useAuth } from "../../context/AuthContext";
import { dashboardService } from "../../services/dashboardService";
import { destinationsService } from "../../services/destinationsService";
import { splitRulesService } from "../../services/splitRulesService";

export default function Dashboard() {
  const { user: authUser, setUser: setAuthUser, logout } = useAuth();

  const [dashboardState, setDashboardState] = useState(null);
  const [banks, setBanks] = useState([]);
  const [cashFlowPeriod, setCashFlowPeriod] = useState("6m");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const loadDashboardData = useCallback(async (period = "6m") => {
    const [summary, banksRes] = await Promise.all([
      dashboardService.getSummary({ period }),
      destinationsService.listBanks().catch(() => ({ banks: [] })),
    ]);
    return { summary, banksRes };
  }, []);

  const refreshDashboard = useCallback(
    async (periodOverride) => {
      const targetPeriod = periodOverride || cashFlowPeriod;
      setLoadError("");
      try {
        const { summary, banksRes } = await loadDashboardData(targetPeriod);
        setDashboardState(summary);
        if (summary?.user) {
          setAuthUser(summary.user);
        }
        if (banksRes?.banks) {
          setBanks(banksRes.banks);
        }
      } catch (err) {
        setLoadError(err?.message || "Unable to load dashboard data.");
      } finally {
        setIsLoading(false);
      }
    },
    [cashFlowPeriod, loadDashboardData, setAuthUser],
  );

  const changeCashFlowPeriod = useCallback(
    async (nextPeriod) => {
      setCashFlowPeriod(nextPeriod);
      await refreshDashboard(nextPeriod);
    },
    [refreshDashboard],
  );

  useEffect(() => {
    let cancelled = false;
    loadDashboardData()
      .then(({ summary, banksRes }) => {
        if (cancelled) return;
        setLoadError("");
        setDashboardState(summary);
        if (summary?.user) {
          setAuthUser(summary.user);
        }
        if (banksRes?.banks) {
          setBanks(banksRes.banks);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err?.message || "Unable to load dashboard data.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadDashboardData, setAuthUser]);

  const addWallet = async (walletInput) => {
    let result;
    if (walletInput.id) {
      result = await destinationsService.updateWallet(walletInput.id, walletInput);
    } else {
      result = await destinationsService.createWallet(walletInput);
    }
    await refreshDashboard();
    return result?.wallet ?? null;
  };

  const deleteWallet = async (walletId) => {
    await destinationsService.deleteWallet(walletId);
    await refreshDashboard();
  };

  const moveWalletFunds = async ({ walletId, amount, direction }) => {
    const res = await destinationsService.moveWalletFunds(walletId, {
      amount,
      direction,
    });
    await refreshDashboard();
    return res;
  };

  const saveBeneficiary = async (beneficiaryInput) => {
    let result;
    if (beneficiaryInput.id) {
      result = await destinationsService.updateBeneficiary(
        beneficiaryInput.id,
        beneficiaryInput,
      );
    } else {
      result = await destinationsService.createBeneficiary(beneficiaryInput);
    }
    await refreshDashboard();
    return result?.beneficiary ?? null;
  };

  const toggleBeneficiaryStatus = async (beneficiaryId) => {
    await destinationsService.toggleBeneficiary(beneficiaryId);
    await refreshDashboard();
  };

  const deleteBeneficiary = async (beneficiaryId) => {
    await destinationsService.deleteBeneficiary(beneficiaryId);
    await refreshDashboard();
  };

  const saveSplitRule = async (ruleInput) => {
    if (ruleInput.id) {
      await splitRulesService.update(ruleInput.id, ruleInput);
    } else {
      await splitRulesService.create(ruleInput);
    }
    await refreshDashboard();
  };

  const toggleSplitRuleStatus = async (ruleId) => {
    await splitRulesService.toggle(ruleId);
    await refreshDashboard();
  };

  const deleteSplitRule = async (ruleId) => {
    await splitRulesService.remove(ruleId);
    await refreshDashboard();
  };

  const completePartitionSetup = async ({ salaryUpdates, paymentMethod }) => {
    const summary = await dashboardService.setupPartitions({
      employer: salaryUpdates.employer,
      currency: salaryUpdates.currency || "NGN",
      monthlySalary: salaryUpdates.monthlySalary,
      expectedPayday: salaryUpdates.expectedPayday,
      paymentMethodType: paymentMethod?.type,
      paymentProvider: paymentMethod?.provider,
      paymentBankCode: paymentMethod?.bankCode,
      paymentAccountNumber: paymentMethod?.accountNumber,
      paymentAccountName: paymentMethod?.accountName,
      paymentLast4: paymentMethod?.last4,
    });
    setDashboardState(summary);
    if (summary?.user) {
      setAuthUser(summary.user);
    }
    return summary;
  };

  const recordSalaryDeposit = async ({ amount, source }) => {
    const summary = await dashboardService.recordSalaryDeposit({ amount, source });
    setDashboardState(summary);
    return summary;
  };

  const markNotificationRead = async (notificationId) => {
    await dashboardService.markNotificationRead(notificationId);
    setDashboardState((prev) =>
      prev
        ? {
            ...prev,
            notifications: (prev.notifications ?? []).filter(
              (n) => n.id !== notificationId,
            ),
          }
        : prev,
    );
  };

  const markAllNotificationsRead = async () => {
    await dashboardService.markAllNotificationsRead();
    setDashboardState((prev) =>
      prev ? { ...prev, notifications: [] } : prev,
    );
  };

  const activeUser = dashboardState?.user ?? authUser;

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-[Inter] text-[#101828]">
      <DashboardNavbar
        user={activeUser}
        notifications={dashboardState?.notifications ?? []}
        onMarkNotificationRead={markNotificationRead}
        onMarkAllNotificationsRead={markAllNotificationsRead}
        onLogout={logout}
        onOpenSearch={() => {
          const searchInput =
            document.getElementById("dashboard-activity-search") ||
            document.querySelector('input[type="search"]');
          searchInput?.focus();
        }}
      />

      <main className="pb-24 md:pb-0">
        {isLoading ? (
          <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-8 sm:px-6 lg:px-10">
            <div className="h-36 animate-pulse rounded-2xl bg-gray-200" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="h-28 animate-pulse rounded-2xl bg-gray-200" />
              <div className="h-28 animate-pulse rounded-2xl bg-gray-200" />
              <div className="h-28 animate-pulse rounded-2xl bg-gray-200" />
            </div>
            <div className="h-64 animate-pulse rounded-2xl bg-gray-200" />
          </div>
        ) : loadError && !dashboardState ? (
          <div className="mx-auto max-w-lg px-4 py-16 text-center">
            <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-[#101828]">
                Could not load your dashboard
              </h2>
              <p className="mt-1.5 text-sm text-[#667085]">{loadError}</p>
              <button
                type="button"
                onClick={refreshDashboard}
                className="mt-4 rounded-xl bg-[#33A7F5] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : (
          <Outlet
            context={{
              dashboardState,
              banks,
              searchQuery,
              setSearchQuery,
              cashFlowPeriod,
              changeCashFlowPeriod,
              refreshDashboard,
              addWallet,
              deleteWallet,
              moveWalletFunds,
              saveBeneficiary,
              toggleBeneficiaryStatus,
              deleteBeneficiary,
              saveSplitRule,
              toggleSplitRuleStatus,
              deleteSplitRule,
              completePartitionSetup,
              recordSalaryDeposit,
              markNotificationRead,
              markAllNotificationsRead,
            }}
          />
        )}
      </main>
    </div>
  );
}
