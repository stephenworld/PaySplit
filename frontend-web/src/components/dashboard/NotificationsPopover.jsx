import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";

function formatRelativeTimestamp(isoString, fallback) {
  if (!isoString) return fallback || "";
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return fallback || "";
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return fallback || new Date(parsed).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatBadgeCount(count) {
  if (count <= 0) return "";
  if (count > 99) return "99+";
  return String(count);
}

function EventIcon({ eventType }) {
  if (eventType === "payment.received") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF3] text-[#12B76A]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 7L7 17M7 17h8M7 17V9" />
        </svg>
      </span>
    );
  }
  if (eventType === "split.executed") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF8FF] text-[#33A7F5]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 20v-7m0 0L6.5 7.5m5.5 5.5l5.5-5.5M6.5 11V7.5H10M17.5 11V7.5H14" />
        </svg>
      </span>
    );
  }
  if (eventType === "salary.paid") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF8FF] text-[#0B5A91]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      </span>
    );
  }
  if (eventType === "kyc.updated") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFFAEB] text-[#B54708]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 4.8-3 8.8-7 10-4-1.2-7-5.2-7-10V6l7-3z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12l1.8 1.8L15 10" />
        </svg>
      </span>
    );
  }
  if (eventType === "user.registered") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#3538CD]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 8v6M22 11h-6" />
        </svg>
      </span>
    );
  }
  if (eventType === "support.created" || eventType === "support.updated") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F4F3FF] text-[#5925DC]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      </span>
    );
  }
  if (eventType === "account.alert") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF3F2] text-[#F04438]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" d="M12 8v4.5M12 16h.01" />
        </svg>
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2F4F7] text-[#475467]">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
        />
      </svg>
    </span>
  );
}

/**
 * Shared responsive Notification Center:
 * - Desktop: anchored popover clamped safely within the viewport
 * - Mobile (< md): full-width bottom sheet via portal with backdrop & scroll lock
 */
export default function NotificationsPopover({
  notifications = [],
  unreadCount: unreadCountProp,
  loading = false,
  error = "",
  onRetry,
  onMarkRead,
  onMarkAllRead,
  variant = "light",
}) {
  const [open, setOpen] = useState(false);
  const [filterTab, setFilterTab] = useState("all"); // "all" | "unread"
  const [busyAll, setBusyAll] = useState(false);
  const containerRef = useRef(null);
  const mobileSheetRef = useRef(null);
  const navigate = useNavigate();

  const computedUnread = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications],
  );
  const unreadCount =
    typeof unreadCountProp === "number" ? unreadCountProp : computedUnread;

  const visibleNotifications = useMemo(
    () =>
      filterTab === "unread"
        ? notifications.filter((item) => !item.isRead)
        : notifications,
    [notifications, filterTab],
  );

  // Close on outside pointer click and Escape key; lock body scroll on mobile sheets
  useEffect(() => {
    if (!open) return undefined;

    const isMobileViewport = window.innerWidth < 768;
    const prevOverflow = document.body.style.overflow;
    if (isMobileViewport) {
      document.body.style.overflow = "hidden";
    }

    const handlePointerDown = (event) => {
      const inTriggerOrDesktop =
        containerRef.current && containerRef.current.contains(event.target);
      const inMobileSheet =
        mobileSheetRef.current && mobileSheetRef.current.contains(event.target);
      if (!inTriggerOrDesktop && !inMobileSheet) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      if (isMobileViewport) {
        document.body.style.overflow = prevOverflow;
      }
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleOpenNotification = async (notice) => {
    setOpen(false);
    if (!notice.isRead) {
      onMarkRead?.(notice.id);
    }
    if (notice.actionPath) {
      navigate(notice.actionPath);
    }
  };

  const handleMarkAll = async () => {
    if (busyAll || unreadCount === 0) return;
    setBusyAll(true);
    try {
      await onMarkAllRead?.();
    } finally {
      setBusyAll(false);
    }
  };

  const badgeLabel = formatBadgeCount(unreadCount);

  const triggerClass =
    variant === "dark"
      ? "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
      : "relative inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 hover:border-[#D0D5DD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer";

  const renderFeedBody = (scrollHeightClass) => (
    <>
      {/* Header */}
      <div className="border-b border-[#EAECF0] px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#101828]">Notifications</h3>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#EFF8FF] px-2 py-0.5 text-[11px] font-semibold text-[#0B5A91] tabular-nums">
                {badgeLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyAll}
                onClick={handleMarkAll}
                className="min-h-11 md:min-h-0 rounded-lg px-2 py-1 text-xs font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] hover:underline disabled:opacity-50 cursor-pointer"
              >
                {busyAll ? "Marking..." : "Mark all as read"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications"
              className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#667085] hover:bg-gray-100 cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* All / Unread Tabs */}
        <div
          role="tablist"
          aria-label="Filter notifications"
          className="mt-2.5 inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs"
        >
          {[
            { id: "all", label: `All (${notifications.length})` },
            { id: "unread", label: `Unread (${unreadCount})` },
          ].map((tab) => {
            const selected = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-10 md:min-h-7 rounded-lg px-3 py-1 transition cursor-pointer ${
                  selected
                    ? "bg-white font-medium text-[#101828] shadow-xs"
                    : "text-[#667085] hover:text-[#101828]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Feed */}
      <div className={`${scrollHeightClass} overflow-y-auto divide-y divide-[#F2F4F7]`}>
        {loading && notifications.length === 0 ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-gray-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-gray-100" />
                  <div className="h-3 w-full animate-pulse rounded bg-gray-100" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-4 py-8 text-center">
            <p className="text-xs font-medium text-red-600">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-3 min-h-11 md:min-h-8 rounded-xl border border-[#EAECF0] bg-white px-4 py-1.5 text-xs font-medium text-[#101828] hover:bg-gray-50 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        ) : visibleNotifications.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#F2F4F7] text-[#667085]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="mt-2.5 text-xs font-medium text-[#344054]">
              You&apos;re all caught up
            </p>
            <p className="mt-1 text-[11px] text-[#667085]">
              {filterTab === "unread"
                ? "No unread alerts remain. Switch to All to view past activity."
                : "New deposits, split runs, and KYC updates will appear here."}
            </p>
          </div>
        ) : (
          visibleNotifications.map((notice) => {
            const isUnread = !notice.isRead;
            const relTime = formatRelativeTimestamp(
              notice.createdAtIso,
              notice.createdAt,
            );
            return (
              <div
                key={notice.id}
                className={`group flex items-start gap-3 px-4 py-3.5 transition ${
                  isUnread ? "bg-[#F5FAFF]/75 hover:bg-[#EFF8FF]/70" : "bg-white hover:bg-[#F9FAFB]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleOpenNotification(notice)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded-lg"
                >
                  <EventIcon eventType={notice.eventType} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-xs ${
                          isUnread
                            ? "font-semibold text-[#101828]"
                            : "font-medium text-[#344054]"
                        }`}
                      >
                        {notice.title || "Notification"}
                      </p>
                      <span className="shrink-0 text-[11px] text-[#98A2B3]">
                        {relTime}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 line-clamp-2 text-xs leading-relaxed ${
                        isUnread ? "text-[#344054]" : "text-[#667085]"
                      }`}
                    >
                      {notice.message}
                    </p>
                    {notice.actionPath && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#33A7F5] group-hover:underline">
                        {notice.actionLabel || "View details"} &rarr;
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
                  {isUnread && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkRead?.(notice.id);
                      }}
                      aria-label="Mark notification as read"
                      title="Mark as read"
                      className="inline-flex h-11 w-11 md:h-8 md:w-8 items-center justify-center rounded-xl text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
                    >
                      <span className="h-2.5 w-2.5 rounded-full bg-[#33A7F5]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={triggerClass}
      >
        <svg
          className={variant === "dark" ? "h-5 w-5" : "h-4 w-4"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={variant === "dark" ? 1.9 : 2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {unreadCount > 0 && (
          <span
            className={`absolute -right-1 -top-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#33A7F5] px-1 text-[10px] font-semibold leading-none text-white ring-2 tabular-nums ${
              variant === "dark" ? "ring-[#0F1720]" : "ring-white"
            }`}
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {/* Desktop Anchored Popover */}
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="hidden md:block absolute right-0 mt-2 w-[min(calc(100vw-2rem),390px)] z-50 overflow-hidden rounded-2xl border border-[#EAECF0] bg-white text-[#101828] shadow-[0_16px_40px_rgba(16,24,40,0.12)]"
        >
          {renderFeedBody("max-h-[420px]")}
        </div>
      )}

      {/* Mobile Full-Width Sheet via Portal (escapes any hero overflow-hidden clipping) */}
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-[1px] md:hidden font-[Inter]"
            onClick={() => setOpen(false)}
          >
            <div
              ref={mobileSheetRef}
              role="dialog"
              aria-modal="true"
              aria-label="Notifications"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[82dvh] overflow-hidden rounded-t-3xl bg-white text-[#101828] shadow-2xl pb-safe"
            >
              <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-[#D0D5DD]" />
              {renderFeedBody("max-h-[calc(82dvh-110px)]")}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
