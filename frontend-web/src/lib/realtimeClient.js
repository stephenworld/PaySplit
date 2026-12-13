import {
  buildApiUrl,
  getAuthToken,
  handleUnauthorizedSession,
} from "./apiClient";

const BACKOFF_STEPS_MS = [1000, 2000, 5000, 10000, 20000, 30000];

function parseSseFrame(rawFrame) {
  const lines = rawFrame.split("\n");
  let eventName = "message";
  const dataLines = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) {
      continue;
    }
    const colonIdx = line.indexOf(":");
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    if (field === "event") {
      eventName = value || "message";
    } else if (field === "data") {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawData = dataLines.join("\n");
  let payload = rawData;
  try {
    payload = JSON.parse(rawData);
  } catch {
    // Preserve raw string payload when event data is plain text.
  }

  return { eventName, payload };
}

/**
 * Subscribe to the authenticated PaySplit SSE stream using fetch + ReadableStream
 * so Bearer tokens and credentials work cleanly across cross-origin deployments.
 */
export function subscribeRealtimeStream({ onEvent, onStatusChange } = {}) {
  let closed = false;
  let attempt = 0;
  let reconnectTimer = null;
  let activeController = null;

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const baseDelay =
      BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
    const jitter = Math.floor(Math.random() * 400);
    attempt += 1;
    onStatusChange?.("reconnecting");
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, baseDelay + jitter);
  };

  const connect = async () => {
    if (closed) return;
    const token = getAuthToken();
    const controller = new AbortController();
    activeController = controller;
    onStatusChange?.(attempt === 0 ? "connecting" : "reconnecting");

    try {
      const response = await fetch(buildApiUrl("/api/events/stream"), {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });

      if (closed) return;

      if (response.status === 401) {
        onStatusChange?.("unauthorized");
        handleUnauthorizedSession();
        return;
      }

      if (!response.ok || !response.body) {
        scheduleReconnect();
        return;
      }

      attempt = 0;
      onStatusChange?.("live");

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

        let boundaryIndex = buffer.indexOf("\n\n");
        while (boundaryIndex !== -1) {
          const rawFrame = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);
          const parsed = parseSseFrame(rawFrame);
          if (parsed) {
            const eventObj =
              parsed.payload && typeof parsed.payload === "object"
                ? { event: parsed.eventName, ...parsed.payload }
                : { event: parsed.eventName, type: parsed.eventName, data: parsed.payload };
            onEvent?.(eventObj);
          }
          boundaryIndex = buffer.indexOf("\n\n");
        }
      }

      if (!closed) {
        scheduleReconnect();
      }
    } catch (err) {
      if (closed || err?.name === "AbortError") {
        return;
      }
      scheduleReconnect();
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  };

  connect();

  return {
    reconnect() {
      if (closed) return;
      clearReconnectTimer();
      activeController?.abort();
      attempt = 0;
      connect();
    },
    close() {
      closed = true;
      clearReconnectTimer();
      activeController?.abort();
      activeController = null;
      onStatusChange?.("closed");
    },
  };
}
