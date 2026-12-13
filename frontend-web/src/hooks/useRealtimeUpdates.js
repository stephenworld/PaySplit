import { useEffect, useRef, useState } from "react";
import { subscribeRealtimeStream } from "../lib/realtimeClient";

const FOCUS_SYNC_COOLDOWN_MS = 2000;

/**
 * Mounts a single authenticated SSE connection and dispatches debounced
 * background sync callbacks on live events, tab focus, and network recovery.
 */
export function useRealtimeUpdates({
  enabled = true,
  onEvents,
  onFocusSync,
  debounceMs = 150,
} = {}) {
  const [streamStatus, setStreamStatus] = useState("idle");
  const onEventsRef = useRef(onEvents);
  const onFocusSyncRef = useRef(onFocusSync);

  useEffect(() => {
    onEventsRef.current = onEvents;
  }, [onEvents]);

  useEffect(() => {
    onFocusSyncRef.current = onFocusSync;
  }, [onFocusSync]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let pendingEvents = [];
    let flushTimer = null;
    let lastFocusSyncAt = 0;

    const flushEvents = () => {
      flushTimer = null;
      if (pendingEvents.length === 0) return;
      const batch = pendingEvents;
      pendingEvents = [];
      onEventsRef.current?.(batch);
    };

    const subscription = subscribeRealtimeStream({
      onStatusChange: (status) => {
        setStreamStatus(status);
      },
      onEvent: (eventObj) => {
        pendingEvents.push(eventObj);
        if (flushTimer === null) {
          flushTimer = window.setTimeout(flushEvents, debounceMs);
        }
      },
    });

    const triggerFocusSync = (reason) => {
      const now = Date.now();
      if (now - lastFocusSyncAt < FOCUS_SYNC_COOLDOWN_MS) return;
      lastFocusSyncAt = now;
      onFocusSyncRef.current?.(reason);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerFocusSync("visibility");
      }
    };

    const handleOnline = () => {
      subscription.reconnect();
      triggerFocusSync("online");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      subscription.close();
    };
  }, [enabled, debounceMs]);

  const connectionState = enabled ? streamStatus : "idle";
  return { connectionState };
}
