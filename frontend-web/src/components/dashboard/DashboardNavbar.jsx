import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import logo from "../../assets/logo.png";
import Modal from "../Modal";
import NotificationsPopover from "./NotificationsPopover";

const DASHBOARD_LINKS = [
  { label: "Dashboard", mobileLabel: "Home", to: "/dashboard", end: true, icon: "home" },
  { label: "Transactions", mobileLabel: "History", to: "/dashboard/transactions", icon: "history" },
  { label: "Destination", mobileLabel: "Destination", to: "/dashboard/destinations", icon: "destination" },
  { label: "Split Rules", mobileLabel: "Split Rules", to: "/dashboard/split-rules", icon: "rules" },
];

function MobileTabIcon({ icon }) {
  if (icon === "home") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11.47 3.84a.75.75 0 011.06 0l8.69 8.69a.75.75 0 101.06-1.06l-8.689-8.69a2.25 2.25 0 00-3.182 0l-8.69 8.69a.75.75 0 001.061 1.06l8.69-8.69z" />
        <path d="M12 5.432l8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 01-.75-.75v-4.5a.75.75 0 00-.75-.75h-3a.75.75 0 00-.75.75V21a.75.75 0 01-.75.75H5.625a1.875 1.875 0 01-1.875-1.875v-6.198a2.29 2.29 0 00.091-.086L12 5.43z" />
      </svg>
    );
  }
  if (icon === "history") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5v4.8l3 1.8" />
      </svg>
    );
  }
  if (icon === "destination") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
        <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
        <path strokeLinecap="round" d="M3 10h18M7 14.5h4" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 20v-7m0 0L6.5 7.5m5.5 5.5l5.5-5.5M6.5 11V7.5H10M17.5 11V7.5H14" />
    </svg>
  );
}

/**
 * Shared responsive navigation shell for /dashboard pages:
 * - Desktop sticky top bar (md+)
 * - Compact mobile subpage header (hidden on mobile Home, which renders its dark hero header)
 * - Slide-over mobile account drawer & floating pill bottom tab bar (< md)
 */
export default function DashboardNavbar({
  user,
  sharedPaystackAccount = {},
  onOpenSearch,
  onLogout,
  notifications = [],
  unreadCount,
  notificationsLoading = false,
  notificationsError = "",
  onReloadNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) {
  const [openedPath, setOpenedPath] = useState(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const isHomeRoute = pathname === "/dashboard" || pathname === "/dashboard/";
  const drawerOpen = openedPath === pathname;

  const isDedicatedMode = Boolean(sharedPaystackAccount?.dedicatedEnabled);
  const hasPersonalDva = Boolean(
    user?.accountNumber && (user?.dvaStatus === "active" || isDedicatedMode),
  );
  const displayAccountNumber = hasPersonalDva
    ? user.accountNumber
    : sharedPaystackAccount?.accountNumber || "";
  const displayBankName = hasPersonalDva
    ? user.bankName
    : sharedPaystackAccount?.bankName || "";
  const displayAccountName = hasPersonalDva
    ? user.dvaAccountName || `${user?.firstName || ""} ${user?.lastName || ""}`.trim()
    : sharedPaystackAccount?.accountName ||
      `${user?.firstName || ""} ${user?.lastName || ""}`.trim();

  const handleCopyAccount = async () => {
    if (!displayAccountNumber) return;
    try {
      await navigator.clipboard.writeText(displayAccountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      setCopiedAccount(false);
    }
  };

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpenedPath(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  const handleSignOut = async () => {
    setOpenedPath(null);
    setAccountModalOpen(false);
    setSignOutConfirmOpen(false);
    await onLogout?.();
    navigate("/");
  };

  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b border-[#EAECF0] bg-white font-[Inter] ${
          isHomeRoute ? "hidden md:block" : "block"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          {/* Brand */}
          <Link to="/dashboard" className="flex items-center gap-2.5 shrink-0 md:flex-1">
            <img
              src={logo}
              alt="PaySplit logo"
              className="h-7 w-7 object-contain"
            />
            <span className="text-base sm:text-lg font-semibold tracking-tight text-[#101828]">
              Paysplit
            </span>
          </Link>

          {/* Center Navigation Tabs (Desktop) */}
          <nav aria-label="Dashboard navigation" className="hidden md:flex h-full items-center gap-7 lg:gap-9">
            {DASHBOARD_LINKS.map((item) => (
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
              </NavLink>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 md:flex-1">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search dashboard"
              className="inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
            </button>

            <NotificationsPopover
              notifications={notifications}
              unreadCount={unreadCount}
              loading={notificationsLoading}
              error={notificationsError}
              onRetry={onReloadNotifications}
              onMarkRead={onMarkNotificationRead}
              onMarkAllRead={onMarkAllNotificationsRead}
              variant="light"
            />

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              aria-label="Open account details"
              aria-expanded={accountModalOpen}
              className="inline-flex h-11 md:h-9 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-2.5 text-sm font-medium text-[#101828] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.firstName}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1D2939] text-[11px] font-semibold text-white">
                  {user?.avatarInitials || "PS"}
                </span>
              )}
              <span className="hidden sm:inline">{user?.firstName || "Account"}</span>
            </button>

            {/* Mobile Account & Quick Links Drawer Trigger */}
            <button
              type="button"
              onClick={() => setOpenedPath(pathname)}
              aria-label="Open account menu"
              aria-expanded={drawerOpen}
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#EAECF0] text-[#344054] hover:bg-gray-50 cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out Mobile Menu Drawer (accessible via backdrop/Escape) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/50 backdrop-blur-[1px]"
          onClick={() => setOpenedPath(null)}
        >
          <aside
            aria-label="Mobile account navigation"
            className="ml-auto flex h-full w-72 max-w-[85vw] flex-col justify-between bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-4">
                <div className="flex items-center gap-2.5">
                  {user?.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.firstName}
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1D2939] text-xs font-semibold text-white">
                      {user?.avatarInitials || "PS"}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#101828]">
                      {user?.firstName} {user?.lastName}
                    </p>
                    <p className="truncate text-xs text-[#667085]">{user?.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenedPath(null)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#667085] hover:bg-gray-100"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <nav className="mt-4 space-y-1">
                {[
                  ...DASHBOARD_LINKS,
                  { label: "Profile & Settings", to: "/dashboard/profile" },
                  { label: "Analytics", to: "/dashboard/analytics" },
                  { label: "KYC Onboarding", to: "/dashboard/onboarding" },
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
                  </NavLink>
                ))}
              </nav>
            </div>

            <button
              type="button"
              onClick={() => {
                setOpenedPath(null);
                setSignOutConfirmOpen(true);
              }}
              className="flex min-h-11 w-full items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-medium text-[#B42318] transition hover:bg-red-100"
            >
              Sign out
            </button>
          </aside>
        </div>
      )}

      {/* Top-Right Profile Quick Account Modal */}
      <Modal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        showCloseButton={false}
        containerClassName="items-start justify-end pt-14 sm:pt-16 sm:pr-6 lg:pr-10"
        ariaLabel="Account quick overview"
        className="max-w-[360px] p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.firstName}
                className="h-10 w-10 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1D2939] text-xs font-semibold text-white">
                {user?.avatarInitials || "PS"}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#101828]">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-xs text-[#667085]">
                {user?.tier || (user?.onboardingCompleted ? "Tier 2" : "Tier 1")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAccountModalOpen(false)}
            aria-label="Close account modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#667085] transition hover:bg-gray-100 hover:text-[#101828] cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-[#F2F4F7] bg-[#F9FAFB] p-4 space-y-3 text-xs">
          {displayAccountNumber ? (
            <>
              <div>
                <p className="text-[#667085]">Account Number:</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-lg font-semibold tracking-tight text-[#101828]">
                    {displayAccountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    aria-label="Copy account number"
                    title={copiedAccount ? "Copied!" : "Copy account number"}
                    className="inline-flex items-center gap-1 rounded-lg p-1.5 text-[#12B76A] transition hover:bg-white cursor-pointer"
                  >
                    {copiedAccount ? (
                      <span className="text-[11px] font-medium">Copied</span>
                    ) : (
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <rect x="9" y="9" width="13" height="13" rx="2" />
                        <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              {displayAccountName && (
                <div>
                  <p className="text-[#667085]">Account Name:</p>
                  <p className="mt-0.5 font-medium text-[#101828]">{displayAccountName}</p>
                </div>
              )}
              {displayBankName && (
                <div>
                  <p className="text-[#667085]">Bank Name:</p>
                  <p className="mt-0.5 font-medium text-[#101828]">{displayBankName}</p>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <p className="text-[#667085]">Receiving Mode:</p>
                <p className="mt-0.5 font-medium text-[#101828]">
                  {isDedicatedMode
                    ? user?.onboardingCompleted
                      ? "Virtual Account Provisioning"
                      : "Complete KYC to Unlock Account"
                    : "Paystack Shared Checkout"}
                </p>
              </div>
              {user?.email && (
                <div>
                  <p className="text-[#667085]">Account Email:</p>
                  <p className="mt-0.5 truncate font-medium text-[#101828]">{user.email}</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setAccountModalOpen(false);
              setSignOutConfirmOpen(true);
            }}
            className="min-h-10 rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            Log Out
          </button>
          <button
            type="button"
            onClick={() => {
              setAccountModalOpen(false);
              navigate("/dashboard/profile");
            }}
            className="min-h-10 rounded-xl bg-[#33A7F5] px-3 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
          >
            View Profile
          </button>
        </div>
      </Modal>

      {/* Sign Out Confirmation Modal */}
      <Modal
        isOpen={signOutConfirmOpen}
        onClose={() => setSignOutConfirmOpen(false)}
        showCloseButton={false}
        containerClassName="items-start justify-end pt-14 sm:pt-16 sm:pr-6 lg:pr-10"
        ariaLabel="Confirm sign out"
        className="max-w-[360px] p-5 sm:p-6"
      >
        <h2 className="text-base font-semibold text-[#101828]">
          Sign out of Paysplit?
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#667085]">
          If you sign out you&apos;ll need to sign in again to access your account.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSignOutConfirmOpen(false)}
            className="min-h-10 rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-10 rounded-xl bg-[#33A7F5] px-3 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </Modal>

      {/* Floating Pill Bottom Navigation Bar (Mobile < md) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-full border border-[#EAECF0] bg-white/95 px-2 py-1.5 shadow-[0_10px_30px_rgba(16,24,40,0.14)] backdrop-blur-md"
      >
        <ul className="grid grid-cols-4 items-center gap-1">
          {DASHBOARD_LINKS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium transition ${
                    isActive
                      ? "bg-[#EFF8FF] text-[#33A7F5]"
                      : "text-[#667085] hover:text-[#101828]"
                  }`
                }
              >
                <MobileTabIcon icon={item.icon} />
                <span className="truncate max-w-full">{item.mobileLabel}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
