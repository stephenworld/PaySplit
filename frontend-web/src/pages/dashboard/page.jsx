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

  const addWallet = ({ name, category, targetAmount }) => {
    const amount = Number(targetAmount) || 0;
    const newWallet = {
      id: `wallet-${Date.now()}`,
      name: name.trim(),
      category: category.trim() || "Savings Vault",
      balance: amount,
    };
    const newActivity = {
      id: `act-${Date.now()}`,
      destination: newWallet.name,
      category: "Wallet Created",
      date: "Today",
      status: "Active",
      amount,
      type: "wallets",
    };

    setDashboardState((prev) => ({
      ...prev,
      wallets: [newWallet, ...prev.wallets],
      activities: [newActivity, ...prev.activities],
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
            completeOnboarding,
            updateKycDraft,
            updateProfile,
            toggleNotificationPref,
            saveSplitRule,
            toggleSplitRuleStatus,
            deleteSplitRule,
          }}
        />
      </main>
    </div>
  );
}
