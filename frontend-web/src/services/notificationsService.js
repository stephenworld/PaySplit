import { apiRequest } from "../lib/apiClient";

export const notificationsService = {
  list: ({ filter = "all", limit = 30 } = {}) =>
    apiRequest("/api/notifications", {
      query: { filter, limit },
    }),

  markRead: (notificationId) =>
    apiRequest(`/api/notifications/${notificationId}/read`, {
      method: "PATCH",
    }),

  markAllRead: () =>
    apiRequest("/api/notifications/read-all", {
      method: "POST",
    }),
};
