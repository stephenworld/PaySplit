import { apiRequest, createIdempotencyKey } from "../lib/apiClient";

export const dashboardService = {
  getSummary: ({ period = "6m" } = {}) =>
    apiRequest(`/api/dashboard/summary?period=${encodeURIComponent(period)}`),

  setupPartitions: ({
    employer,
    currency = "NGN",
    monthlySalary,
    expectedPayday,
    paymentMethodType,
    paymentProvider,
    paymentLast4,
  }) =>
    apiRequest("/api/dashboard/partitions/setup", {
      method: "POST",
      body: {
        employer,
        currency,
        monthly_salary: Number(monthlySalary),
        expected_payday: expectedPayday,
        payment_method_type: paymentMethodType || null,
        payment_provider: paymentProvider || null,
        payment_last4: paymentLast4 || null,
      },
    }),

  recordSalaryDeposit: ({ amount, source, idempotencyKey }) =>
    apiRequest("/api/dashboard/salary/deposit", {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey || createIdempotencyKey(),
      },
      body: {
        amount: Number(amount),
        ...(source ? { source } : {}),
      },
    }),
};
