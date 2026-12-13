import { useCallback, useState } from "react";
import { Outlet, useNavigate } from "react-router";
import AdminNavbar from "../../components/admin/AdminNavbar";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../hooks/useNotifications";
import { useRealtimeUpdates } from "../../hooks/useRealtimeUpdates";

/**
 * Shared layout shell for all authenticated /admin screens.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [flaggedCount, setFlaggedCount] = useState(0);
  const [adminRefreshKey, setAdminRefreshKey] = useState(0);
  const navigate = useNavigate();

  const isAdminSession = Boolean(
    user && (user.role === "admin" || user.role === "super_admin"),
  );

  const triggerAdminRefresh = useCallback(() => {
    setAdminRefreshKey((k) => k + 1);
  }, []);

  useRealtimeUpdates({
    enabled: isAdminSession,
    onEvents: triggerAdminRefresh,
    onFocusSync: triggerAdminRefresh,
  });

  const {
    notifications,
    unreadCount,
    loading: notificationsLoading,
    error: notificationsError,
    reload: reloadNotifications,
    markRead: markNotificationRead,
    markAllRead: markAllNotificationsRead,
  } = useNotifications({
    enabled: isAdminSession,
    realtimeVersion: adminRefreshKey,
  });

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-[Inter] text-[#101828]">
      <AdminNavbar
        adminUser={user}
        badgeCount={flaggedCount}
        notifications={notifications}
        unreadCount={unreadCount}
        notificationsLoading={notificationsLoading}
        notificationsError={notificationsError}
        onReloadNotifications={reloadNotifications}
        onMarkNotificationRead={markNotificationRead}
        onMarkAllNotificationsRead={markAllNotificationsRead}
        onLogout={logout}
        onOpenSearch={() => {
          const input = document.querySelector('input[type="search"]');
          if (input) {
            input.focus();
          } else {
            navigate("/admin/users");
          }
        }}
      />

      <main className="pb-24 md:pb-10">
        <Outlet
          context={{
            adminUser: user,
            setFlaggedCount,
            adminRefreshKey,
            triggerAdminRefresh,
          }}
        />
      </main>
    </div>
  );
}
