import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import logo from "../../assets/logo.png";
import NotificationsPopover from "../dashboard/NotificationsPopover";

const ADMIN_LINKS = [
  { label: "Overview", to: "/admin", end: true },
  { label: "Manage Users", to: "/admin/users" },
  { label: "Support", to: "/admin/support" },
  { label: "Settings", to: "/admin/settings" },
];

/**
 * Shared top navigation bar for /admin matching the Overview / Manage Users / Settings mockups,
 * with a responsive mobile drawer and floating bottom tab bar on < md screens.
 */
export default function AdminNavbar({
  adminUser,
  onOpenSearch,
  onLogout,
  badgeCount = 0,
  openSupportCount = 0,
  notifications = [],
  unreadCount,
  notificationsLoading = false,
  notificationsError = "",
  onReloadNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) {
  const [openedPath, setOpenedPath] = useState(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const drawerOpen = openedPath === pathname;

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpenedPath(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  const handleSignOut = async () => {
    setOpenedPath(null);
    await onLogout?.();
    navigate("/admin/login");
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#EAECF0] bg-white font-[Inter]">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          {/* Brand */}
          <Link to="/admin" className="flex items-center gap-2.5 shrink-0 md:flex-1">
            <img src={logo} alt="PaySplit logo" className="h-7 w-7 object-contain" />
            <span className="text-base sm:text-lg font-semibold tracking-tight text-[#101828]">
              Paysplit
            </span>
          </Link>

          {/* Center Navigation Tabs */}
          <nav aria-label="Admin navigation" className="hidden md:flex h-full items-center gap-8">
            {ADMIN_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex h-full items-center border-b-2 text-sm transition whitespace-nowrap ${
                    isActive
                      ? "border-[#33A7F5] font-medium text-[#101828]"
                      : "border-transparent text-[#667085] hover:text-[#101828]"
                  }`
                }
              >
                {item.label}
                {item.to === "/admin/support" && openSupportCount > 0 && (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[#EFF8FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#0B5A91]">
                    {openSupportCount > 99 ? "99+" : openSupportCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center justify-end gap-2 md:flex-1">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search admin"
              className="inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
            </button>

            <NotificationsPopover
              notifications={notifications}
              unreadCount={
                typeof unreadCount === "number" && unreadCount > 0
                  ? unreadCount
                  : badgeCount
              }
              loading={notificationsLoading}
              error={notificationsError}
              onRetry={onReloadNotifications}
              onMarkRead={onMarkNotificationRead}
              onMarkAllRead={onMarkAllNotificationsRead}
              variant="light"
            />

            <Link
              to="/admin/settings"
              className="inline-flex h-11 md:h-9 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-2.5 text-sm font-medium text-[#101828] transition hover:bg-gray-50"
            >
              {adminUser?.avatarUrl ? (
                <img
                  src={adminUser.avatarUrl}
                  alt={adminUser.firstName}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1D2939] text-[11px] font-semibold text-white">
                  {adminUser?.avatarInitials || "MV"}
                </span>
              )}
              <span className="hidden sm:inline">{adminUser?.firstName || "Admin"}</span>
            </Link>

            <button
              type="button"
              onClick={() => setOpenedPath(pathname)}
              aria-label="Open admin menu"
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#EAECF0] text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/50 backdrop-blur-[1px]"
          onClick={() => setOpenedPath(null)}
        >
          <aside
            aria-label="Admin mobile menu"
            className="ml-auto flex h-full w-72 max-w-[85vw] flex-col justify-between bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-4">
                <div>
                  <p className="text-sm font-semibold text-[#101828]">
                    {adminUser?.firstName} {adminUser?.lastName}
                  </p>
                  <p className="text-xs text-[#667085]">{adminUser?.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenedPath(null)}
                  aria-label="Close admin menu"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#667085] hover:bg-gray-100"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <nav className="mt-4 space-y-1">
                {[
                  ...ADMIN_LINKS,
                  { label: "Ledger & Splits", to: "/admin/transactions" },
                  { label: "Destinations Oversight", to: "/admin/destinations" },
                  { label: "Audit Trail", to: "/admin/audit-logs" },
                ].map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setOpenedPath(null)}
                    className={({ isActive }) =>
                      `flex min-h-11 items-center rounded-xl px-3.5 text-sm transition ${
                        isActive
                          ? "bg-[#EFF8FF] font-medium text-[#0B5A91]"
                          : "text-[#344054] hover:bg-gray-50"
                      }`
                    }
                  >
                    {item.label}
                    {item.to === "/admin/support" && openSupportCount > 0 && (
                      <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-[#EFF8FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#0B5A91]">
                        {openSupportCount > 99 ? "99+" : openSupportCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </nav>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="flex min-h-11 w-full items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-[#B42318]"
            >
              Sign out
            </button>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Admin mobile navigation"
        className="md:hidden fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-full border border-[#EAECF0] bg-white/95 px-2 py-1.5 shadow-[0_10px_30px_rgba(16,24,40,0.14)] backdrop-blur-md"
      >
        <ul className="grid grid-cols-4 items-center gap-1">
          {[
            { label: "Overview", to: "/admin", end: true },
            { label: "Users", to: "/admin/users" },
            { label: "Support", to: "/admin/support" },
            { label: "Settings", to: "/admin/settings" },
          ].map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center justify-center rounded-full px-2 text-xs font-medium transition ${
                    isActive
                      ? "bg-[#EFF8FF] text-[#33A7F5]"
                      : "text-[#667085] hover:text-[#101828]"
                  }`
                }
              >
                {item.label}
                {item.to === "/admin/support" && openSupportCount > 0 && (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[#EFF8FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#0B5A91]">
                    {openSupportCount > 99 ? "99+" : openSupportCount}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
