import { useCallback, useEffect, useRef, useState } from "react";
import { notificationsService } from "../services/notificationsService";

/**
 * Manages persistent notification feed state, optimistic read mutations,
 * and automatic silent background synchronization driven by SSE updates.
 */
export function useNotifications({ enabled = true, realtimeVersion = 0 } = {}) {
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState("");
  const prevRealtimeRef = useRef(realtimeVersion);

  const loadNotifications = useCallback(
    async ({ silent = false } = {}) => {
      if (!enabled) return;
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const res = await notificationsService.list({ filter: "all", limit: 30 });
        setItems(res?.items ?? []);
        setUnreadCount(Number(res?.unreadCount ?? 0));
        setError("");
      } catch (err) {
        if (!silent) {
          setError(err?.message || "Unable to load notifications.");
        }
      } finally {
        setLoading(false);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const isSilent = prevRealtimeRef.current !== realtimeVersion;
    prevRealtimeRef.current = realtimeVersion;
    loadNotifications({ silent: isSilent });
    return undefined;
  }, [enabled, realtimeVersion, loadNotifications]);

  const markRead = useCallback(async (notificationId) => {
    let didDecrement = false;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === notificationId && !item.isRead) {
          didDecrement = true;
          return { ...item, isRead: true };
        }
        return item;
      }),
    );
    if (didDecrement) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }

    try {
      const res = await notificationsService.markRead(notificationId);
      if (typeof res?.unreadCount === "number") {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      loadNotifications({ silent: true });
    }
  }, [loadNotifications]);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
    setUnreadCount(0);
    try {
      await notificationsService.markAllRead();
    } catch (err) {
      loadNotifications({ silent: true });
      throw err;
    }
  }, [loadNotifications]);

  return {
    notifications: items,
    unreadCount,
    loading,
    error,
    reload: () => loadNotifications({ silent: false }),
    markRead,
    markAllRead,
  };
}
