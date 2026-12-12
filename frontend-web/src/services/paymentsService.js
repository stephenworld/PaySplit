import { apiRequest } from "../lib/apiClient";

export const paymentsService = {
  getSharedAccount: () => apiRequest("/api/payments/shared-account"),

  initializePayment: ({ amount, callbackUrl }) =>
    apiRequest("/api/payments/initialize", {
      method: "POST",
      body: {
        amount: Number(amount),
        ...(callbackUrl ? { callback_url: callbackUrl } : {}),
      },
    }),

  verifyPayment: (reference) =>
    apiRequest(`/api/payments/verify/${encodeURIComponent(reference)}`),

  provisionDva: ({ preferredBank } = {}) =>
    apiRequest("/api/payments/dva/provision", {
      method: "POST",
      body: preferredBank ? { preferred_bank: preferredBank } : {},
    }),
};
