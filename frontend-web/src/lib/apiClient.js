const TOKEN_STORAGE_KEY = "paysplit_auth_token";
const DEFAULT_API_BASE_URL = import.meta.env.PROD
  ? "https://paysplit-production-1c233b71.up.railway.app"
  : "http://localhost:8000";
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/$/, "");

let unauthorizedHandler = null;

class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function getAuthToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors.
  }
}

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

export function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildApiUrl(path, query) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${API_BASE_URL}${normalizedPath}`);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });
  }
  return url.toString();
}

export function handleUnauthorizedSession() {
  setAuthToken(null);
  unauthorizedHandler?.();
}

function extractErrorMessage(data, fallback) {
  if (typeof data === "string" && data.trim()) {
    return data;
  }
  if (data && typeof data === "object") {
    const rawDetail = data.detail ?? data.message;
    if (typeof rawDetail === "string" && rawDetail.trim()) {
      return rawDetail;
    }
    if (Array.isArray(rawDetail) && rawDetail.length > 0) {
      const messages = rawDetail
        .map((item) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object" && item.msg) return String(item.msg);
          return "";
        })
        .filter(Boolean);
      if (messages.length > 0) {
        return messages.join("; ");
      }
    }
  }
  return fallback;
}

export async function apiRequest(
  path,
  { method = "GET", body, query, headers = {}, skipAuthRedirect = false } = {},
) {
  const token = getAuthToken();
  const isFormData = body instanceof FormData;

  const requestHeaders = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  let response;
  try {
    response = await fetch(buildApiUrl(path, query), {
      method,
      headers: requestHeaders,
      credentials: "include",
      body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
    });
  } catch (err) {
    throw new ApiError(
      err?.message || "Unable to reach the server. Please try again.",
      0,
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && !skipAuthRedirect) {
      handleUnauthorizedSession();
    }
    const detail = extractErrorMessage(
      data,
      `Request failed (${response.status})`,
    );
    throw new ApiError(String(detail), response.status, data);
  }

  return data;
}

export async function apiFetchBlob(path) {
  const token = getAuthToken();
  const response = await fetch(buildApiUrl(path), {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });

  if (!response.ok) {
    if (response.status === 401) {
      handleUnauthorizedSession();
    }
    throw new ApiError(`Failed to load file (${response.status})`, response.status);
  }

  return response.blob();
}

export async function apiDownload(path, { query, filename } = {}) {
  const token = getAuthToken();
  const response = await fetch(buildApiUrl(path, query), {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });

  if (!response.ok) {
    if (response.status === 401) {
      handleUnauthorizedSession();
    }
    throw new ApiError(`Export failed (${response.status})`, response.status);
  }

  const headerDisposition = response.headers.get("content-disposition") || "";
  const match = headerDisposition.match(/filename="?([^";]+)"?/i);
  const resolvedFilename = filename || match?.[1] || "paysplit-export.csv";

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = resolvedFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
