import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

/**
 * Shared notification bell button + popover dropdown used by both
 * DashboardNavbar (desktop & subpages) and DashboardHero (mobile home header).
 */
export default function NotificationsPopover({
  notifications = [],
  onMarkRead,
  onMarkAllRead,
  variant = "light",
}) {
  const [open, setOpen] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();

  const unreadCount = notifications.length;

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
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
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleOpenNotification = async (notice) => {
    setOpen(false);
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

  const triggerClass =
    variant === "dark"
      ? "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
      : "relative inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl border border-[#EAECF0] bg-white text-[#344054] transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer";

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
            className={`absolute rounded-full bg-[#33A7F5] ${
              variant === "dark"
                ? "right-2.5 top-2.5 h-2 w-2"
                : "right-2.5 top-2.5 md:right-2 md:top-2 h-1.5 w-1.5"
            }`}
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 mt-2 w-[min(90vw,360px)] z-50 rounded-2xl border border-[#EAECF0] bg-white text-[#101828] shadow-xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#EAECF0] px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[#101828]">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#EFF8FF] px-2 py-0.5 text-[11px] font-medium text-[#0B5A91]">
                  {unreadCount}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyAll}
                onClick={handleMarkAll}
                className="text-xs font-medium text-[#33A7F5] hover:underline disabled:opacity-50 cursor-pointer"
              >
                {busyAll ? "Clearing..." : "Mark all as read"}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#F2F4F7]">
            {unreadCount === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs font-medium text-[#344054]">
                  You&apos;re all caught up
                </p>
                <p className="mt-1 text-[11px] text-[#667085]">
                  New KYC, split execution, and transfer notifications will
                  appear here.
                </p>
              </div>
            ) : (
              notifications.map((notice) => (
                <div
                  key={notice.id}
                  className="flex items-start justify-between gap-3 px-4 py-3 transition hover:bg-[#F9FAFB]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs leading-relaxed text-[#101828]">
                      {notice.message}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3">
                      {notice.actionPath && (
                        <button
                          type="button"
                          onClick={() => handleOpenNotification(notice)}
                          className="text-xs font-medium text-[#33A7F5] hover:underline cursor-pointer"
                        >
                          {notice.actionLabel || "View"} &rarr;
                        </button>
                      )}
                      {notice.createdAt && (
                        <span className="text-[11px] text-[#98A2B3]">
                          {notice.createdAt}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onMarkRead?.(notice.id)}
                    aria-label="Mark notification as read"
                    title="Mark as read"
                    className="shrink-0 rounded-lg p-1 text-[#98A2B3] transition hover:bg-gray-100 hover:text-[#344054] cursor-pointer"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
