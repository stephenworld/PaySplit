import { useState } from "react";
import { Link } from "react-router";
import NotificationsPopover from "./NotificationsPopover";

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function formatCurrentDate({ compact = false } = {}) {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: compact ? "short" : "long",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Dark gradient hero banner for Dashboard Home featuring live greeting,
 * mobile profile/notification header, notification carousel, and Export / Create Wallet actions.
 */
export default function DashboardHero({
  user,
  notifications = [],
  unreadCount,
  notificationsLoading = false,
  notificationsError = "",
  onReloadNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onExport,
  onCreateWallet,
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const unreadNotices = notifications.filter((n) => !n.isRead);
  const currentNotice = unreadNotices[activeSlide] ?? unreadNotices[0];

  return (
    <section className="relative overflow-hidden bg-[radial-gradient(45%_140%_at_50%_55%,rgba(51,167,245,0.20)_0%,rgba(11,17,24,0.92)_62%),linear-gradient(135deg,#070A0E_0%,#0F1720_52%,#070A0E_100%)] text-white">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-5 px-4 pt-5 pb-7 sm:px-6 sm:py-9 lg:grid-cols-12 lg:px-10">
        {/* Mobile Top Row: Avatar + Greeting + Notification Bell */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <Link
            to="/dashboard/profile"
            className="flex min-w-0 items-center gap-3 rounded-xl py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5]"
          >
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.firstName}
                className="h-11 w-11 shrink-0 rounded-full border border-white/20 object-cover"
              />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-[#33A7F5]/25 text-sm font-semibold text-white">
                {user?.avatarInitials || "PS"}
              </span>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg font-medium tracking-[-0.01em] text-white">
                Hello, {user?.firstName || "there"}!
              </h1>
              <p className="truncate text-xs text-white/60">
                {formatCurrentDate({ compact: true })}
              </p>
            </div>
          </Link>

          <NotificationsPopover
            notifications={notifications}
            unreadCount={unreadCount}
            loading={notificationsLoading}
            error={notificationsError}
            onRetry={onReloadNotifications}
            onMarkRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            variant="dark"
          />
        </div>

        {/* Desktop Left: Greeting & Date */}
        <div className="hidden md:block lg:col-span-4 lg:self-end">
          <h1 className="text-2xl sm:text-[28px] font-normal tracking-[-0.01em] text-white">
            {getTimeGreeting()}, {user?.firstName || "there"}!
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-white/60">
            {formatCurrentDate()}
          </p>
        </div>

        {/* Center: Stacked Glassmorphism Notification Card */}
        <div className="lg:col-span-4 flex justify-center">
          {currentNotice ? (
            <div className="relative w-full md:max-w-[310px]">
              <div
                aria-hidden="true"
                className="pointer-events-none hidden sm:block absolute -right-4 top-3 bottom-3 left-6 rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none hidden sm:block absolute -right-2 top-1.5 bottom-1.5 left-3 rounded-2xl border border-white/12 bg-white/[0.045] backdrop-blur-sm"
              />
              <div className="relative w-full rounded-2xl border border-white/15 bg-[linear-gradient(180deg,rgba(255,255,255,0.09)_0%,rgba(255,255,255,0.04)_100%)] p-4 sm:p-5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80">
                    <svg
                      className="h-3.5 w-3.5 text-white/75"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                      />
                    </svg>
                    <span>Notification</span>
                  </span>
                  <Link
                    to={currentNotice.actionPath}
                    onClick={() => onMarkNotificationRead?.(currentNotice.id)}
                    className="text-xs font-medium text-[#33A7F5] hover:underline"
                  >
                    {currentNotice.actionLabel} &rsaquo;
                  </Link>
                </div>

                <p className="mt-3 min-h-[44px] text-xs sm:text-[13px] leading-relaxed text-white/90">
                  {currentNotice.message}
                </p>

                {unreadNotices.length > 1 && (
                  <div
                    className="mt-3.5 flex items-center justify-start md:justify-center gap-1.5"
                    role="tablist"
                    aria-label="Notification slides"
                  >
                    {unreadNotices.map((notice, idx) => (
                      <button
                        key={notice.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeSlide}
                        aria-label={`Show notification ${idx + 1}`}
                        onClick={() => setActiveSlide(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === activeSlide
                            ? "w-5 bg-[#33A7F5]"
                            : "w-2 bg-white/30 hover:bg-white/50"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full md:max-w-[310px] rounded-2xl border border-white/12 bg-white/[0.05] p-4 sm:p-5 backdrop-blur-md">
              <p className="text-xs font-medium text-white/80">Notifications</p>
              <p className="mt-2.5 text-xs sm:text-[13px] text-white/65">
                You are all caught up. Automated split alerts will appear here.
              </p>
            </div>
          )}
        </div>

        {/* Right: Quick Actions (easy one-thumb row on mobile, right-aligned on desktop) */}
        <div className="lg:col-span-4 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 lg:justify-end lg:self-end">
          <button
            type="button"
            onClick={onExport}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
          >
            <span>Export</span>
            <svg
              className="h-4 w-4 text-white/80"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={onCreateWallet}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14] cursor-pointer"
          >
            <span aria-hidden="true">+</span>
            <span>Create Wallet</span>
          </button>
        </div>
      </div>
    </section>
  );
}
