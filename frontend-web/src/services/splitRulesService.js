import { apiRequest, createIdempotencyKey } from "../lib/apiClient";

export const splitRulesService = {
  list: () => apiRequest("/api/split-rules"),

  listExecutions: ({ page = 1, limit = 10 } = {}) =>
    apiRequest("/api/split-rules/executions", { query: { page, limit } }),

  runNow: ({ idempotencyKey } = {}) =>
    apiRequest("/api/split-rules/run-now", {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey || createIdempotencyKey(),
      },
    }),

  create: ({ name, priority, destinationType, walletId, beneficiaryId, method, value }) =>
    apiRequest("/api/split-rules", {
      method: "POST",
      body: {
        name,
        priority: Number(priority),
        destination_type: destinationType,
        wallet_id: walletId ?? null,
        beneficiary_id: beneficiaryId ?? null,
        method,
        value: Number(value),
      },
    }),

  update: (ruleId, { name, priority, destinationType, walletId, beneficiaryId, method, value }) =>
    apiRequest(`/api/split-rules/${ruleId}`, {
      method: "PATCH",
      body: {
        ...(name !== undefined ? { name } : {}),
        ...(priority !== undefined ? { priority: Number(priority) } : {}),
        ...(destinationType !== undefined ? { destination_type: destinationType } : {}),
        ...(walletId !== undefined ? { wallet_id: walletId } : {}),
        ...(beneficiaryId !== undefined ? { beneficiary_id: beneficiaryId } : {}),
        ...(method !== undefined ? { method } : {}),
        ...(value !== undefined ? { value: Number(value) } : {}),
      },
    }),

  toggle: (ruleId) =>
    apiRequest(`/api/split-rules/${ruleId}/toggle`, { method: "PATCH" }),

  remove: (ruleId) =>
    apiRequest(`/api/split-rules/${ruleId}`, { method: "DELETE" }),
};
