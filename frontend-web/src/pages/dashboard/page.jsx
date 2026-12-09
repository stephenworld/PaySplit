import { useState } from "react";
import { Outlet } from "react-router";
import DashboardNavbar from "../../components/dashboard/DashboardNavbar";
import {
  INITIAL_DASHBOARD_STATE,
  INITIAL_NOTIFICATIONS,
  SPLIT_RULE_COLORS,
} from "./dashboardData";

export default function Dashboard() {
  const [dashboardState, setDashboardState] = useState(INITIAL_DASHBOARD_STATE);
  const [searchQuery, setSearchQuery] = useState("");

  const addWallet = ({
    id,
    name,
    category,
    targetAmount = 0,
    accent = "green",
    noTarget = false,
  }) => {
    const cleanTarget = noTarget ? 0 : Number(targetAmount) || 0;

    if (id) {
      setDashboardState((prev) => ({
        ...prev,
        destinationWallets: prev.destinationWallets.map((wallet) =>
          wallet.id === id
            ? {
                ...wallet,
                name: name.trim(),
                category,
                targetAmount: cleanTarget,
                accent,
              }
            : wallet,
        ),
      }));
      return null;
    }

    const createdId = `dest-wal-${Date.now()}`;
    const newWallet = {
      id: createdId,
      name: name.trim(),
      category: category || "Savings",
      balance: 0,
      totalAllocated: 0,
      totalMovedBack: 0,
      targetAmount: cleanTarget,
      progressPercent: 0,
      accent,
      createdAt: "Dec 09 2026",
      linkedRulePercent: 0,
      lastModified: "Dec, 09 2026",
    };

    const newActivity = {
      id: `act-${Date.now()}`,
      destination: newWallet.name,
      category: "Wallet Created",
      date: "Today",
      status: "Active",
      amount: 0,
      type: "wallets",
    };

    setDashboardState((prev) => ({
      ...prev,
      wallets: [newWallet, ...prev.wallets],
      destinationWallets: [newWallet, ...prev.destinationWallets],
      activities: [newActivity, ...prev.activities],
    }));

    return newWallet;
  };

  const moveWalletFunds = ({ walletId, amount, direction }) => {
    const numericAmount = Number(amount) || 0;
    if (numericAmount <= 0) return;

    setDashboardState((prev) => {
      const targetWallet = prev.destinationWallets.find((w) => w.id === walletId);
      if (!targetWallet) return prev;

      const updatedWallets = prev.destinationWallets.map((w) => {
        if (w.id !== walletId) return w;
        const nextBalance =
          direction === "to_salary"
            ? Math.max(0, w.balance - numericAmount)
            : w.balance + numericAmount;
        const nextMovedBack =
          direction === "to_salary"
            ? w.totalMovedBack + numericAmount
            : w.totalMovedBack;
        const nextAllocated =
          direction === "from_salary"
            ? w.totalAllocated + numericAmount
            : w.totalAllocated;
        const nextProgress =
          w.targetAmount > 0
            ? Math.min(100, Math.round((nextBalance / w.targetAmount) * 100))
            : w.progressPercent;

        return {
          ...w,
          balance: nextBalance,
          totalMovedBack: nextMovedBack,
          totalAllocated: nextAllocated,
          progressPercent: nextProgress,
        };
      });

      const newTxn = {
        id: `txn-${Date.now()}`,
        reference: `PAY-${String(Date.now()).slice(-8)}`,
        destination:
          direction === "to_salary"
            ? "Moved to Main Salary"
            : `${targetWallet.name} Wallet`,
        recipientLabel: targetWallet.name,
        destinationType: "Wallet",
        type: "wallet",
        direction: direction === "to_salary" ? "inflow" : "outflow",
        category: targetWallet.category,
        date: "Dec 09, 2026 | 05:15PM",
        timestamp: "Dec 09, 2026 at 05:15 PM",
        status: "Success",
        amount: numericAmount,
      };

      return {
        ...prev,
        destinationWallets: updatedWallets,
        transactions: [newTxn, ...prev.transactions],
      };
    });
  };

  const saveBeneficiary = (beneficiaryInput) => {
    if (beneficiaryInput.id) {
      setDashboardState((prev) => ({
        ...prev,
        beneficiaries: prev.beneficiaries.map((item) =>
          item.id === beneficiaryInput.id
            ? { ...item, ...beneficiaryInput }
            : item,
        ),
      }));
      return null;
    }

    const created = {
      ...beneficiaryInput,
      id: `dest-ben-${Date.now()}`,
      nextSplit: "Dec 25th",
      status: "active",
      totalAllocated: 0,
      linkedRulePercent: 0,
      lastModified: "Dec, 09 2026",
    };

    setDashboardState((prev) => ({
      ...prev,
      beneficiaries: [created, ...prev.beneficiaries],
    }));

    return created;
  };

  const toggleBeneficiaryStatus = (beneficiaryId) => {
    setDashboardState((prev) => ({
      ...prev,
      beneficiaries: prev.beneficiaries.map((item) =>
        item.id === beneficiaryId
          ? { ...item, status: item.status === "active" ? "paused" : "active" }
          : item,
      ),
    }));
  };

  const deleteBeneficiary = (beneficiaryId) => {
    setDashboardState((prev) => ({
      ...prev,
      beneficiaries: prev.beneficiaries.filter(
        (item) => item.id !== beneficiaryId,
      ),
    }));
  };

  const completeOnboarding = (kycUpdates) => {
    setDashboardState((prev) => ({
      ...prev,
      onboardingCompleted: true,
      fundStatus: "Ready",
      kycData: {
        ...prev.kycData,
        ...kycUpdates,
      },
    }));
  };

  const updateKycDraft = (kycUpdates) => {
    setDashboardState((prev) => ({
      ...prev,
      kycData: {
        ...prev.kycData,
        ...kycUpdates,
      },
    }));
  };

  const updateProfile = ({ userUpdates, salaryUpdates }) => {
    setDashboardState((prev) => {
      const nextUser = { ...prev.user, ...userUpdates };
      const initials = `${(nextUser.firstName?.[0] || "P").toUpperCase()}${(nextUser.lastName?.[0] || "C").toUpperCase()}`;
      return {
        ...prev,
        user: {
          ...nextUser,
          avatarInitials: initials,
        },
        salaryIncome: salaryUpdates
          ? { ...prev.salaryIncome, ...salaryUpdates }
          : prev.salaryIncome,
      };
    });
  };

  const toggleNotificationPref = (channel, prefId) => {
    setDashboardState((prev) => ({
      ...prev,
      notificationPrefs: {
        ...prev.notificationPrefs,
        [channel]: prev.notificationPrefs[channel].map((item) =>
          item.id === prefId ? { ...item, enabled: !item.enabled } : item,
        ),
      },
    }));
  };

  const saveSplitRule = (ruleInput) => {
    setDashboardState((prev) => {
      if (ruleInput.id) {
        return {
          ...prev,
          splitRules: prev.splitRules.map((existing) =>
            existing.id === ruleInput.id
              ? { ...existing, ...ruleInput }
              : existing,
          ),
        };
      }

      const nextColor =
        SPLIT_RULE_COLORS[prev.splitRules.length % SPLIT_RULE_COLORS.length];
      const created = {
        ...ruleInput,
        id: `rule-${Date.now()}`,
        dateCreated: "Dec 09, 2025 | 01:20PM",
        status: "active",
        color: nextColor,
      };
      return {
        ...prev,
        splitRules: [created, ...prev.splitRules],
      };
    });
  };

  const toggleSplitRuleStatus = (ruleId) => {
    setDashboardState((prev) => ({
      ...prev,
      splitRules: prev.splitRules.map((rule) =>
        rule.id === ruleId
          ? {
              ...rule,
              status: rule.status === "active" ? "paused" : "active",
            }
          : rule,
      ),
    }));
  };

  const deleteSplitRule = (ruleId) => {
    setDashboardState((prev) => ({
      ...prev,
      splitRules: prev.splitRules.filter((rule) => rule.id !== ruleId),
    }));
  };

  const linkPaymentMethod = (paymentMethod) => {
    setDashboardState((prev) => ({
      ...prev,
      linkedPaymentMethod: paymentMethod,
    }));
  };

  const completePartitionSetup = ({ salaryUpdates, paymentMethod }) => {
    setDashboardState((prev) => ({
      ...prev,
      partitionsConfigured: true,
      onboardingCompleted: true,
      fundStatus: "Ready",
      nextSplitRun: "Nov 25, 2026",
      salaryBalance:
        Number(salaryUpdates?.monthlySalary) || prev.salaryIncome.monthlySalary,
      salaryIncome: salaryUpdates
        ? { ...prev.salaryIncome, ...salaryUpdates }
        : prev.salaryIncome,
      linkedPaymentMethod: paymentMethod ?? prev.linkedPaymentMethod,
      wallets:
        prev.wallets.length > 0 ? prev.wallets : prev.destinationWallets,
      activities:
        prev.activities.length > 0
          ? prev.activities
          : prev.transactions.slice(0, 5),
    }));
  };

  const toggleDemoPopulatedState = () => {
    setDashboardState((prev) => {
      const nextActive = !prev.partitionsConfigured;
      return {
        ...prev,
        partitionsConfigured: nextActive,
        fundStatus: nextActive ? "Ready" : "Unavailable",
        nextSplitRun: nextActive ? "Nov 25, 2026" : null,
        salaryBalance: nextActive ? prev.salaryIncome.monthlySalary : 0,
        wallets: nextActive ? prev.destinationWallets : [],
        activities: nextActive ? prev.transactions.slice(0, 5) : [],
      };
    });
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-[Inter] text-[#101828]">
      <DashboardNavbar
        user={dashboardState.user}
        notificationCount={
          dashboardState.onboardingCompleted ? 0 : INITIAL_NOTIFICATIONS.length
        }
        onOpenSearch={() => {
          const searchInput =
            document.getElementById("dashboard-activity-search") ||
            document.querySelector('input[type="search"]');
          searchInput?.focus();
        }}
      />

      <main>
        <Outlet
          context={{
            dashboardState,
            searchQuery,
            setSearchQuery,
            addWallet,
            moveWalletFunds,
            saveBeneficiary,
            toggleBeneficiaryStatus,
            deleteBeneficiary,
            completeOnboarding,
            updateKycDraft,
            updateProfile,
            toggleNotificationPref,
            saveSplitRule,
            toggleSplitRuleStatus,
            deleteSplitRule,
            linkPaymentMethod,
            completePartitionSetup,
            toggleDemoPopulatedState,
          }}
        />
      </main>
    </div>
  );
}
