import { apiRequest } from "../lib/apiClient";

export const dashboardService = {
  getSummary: () => apiRequest("/api/dashboard/summary"),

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

  recordSalaryDeposit: ({ amount, source }) =>
    apiRequest("/api/dashboard/salary/deposit", {
      method: "POST",
      body: {
        amount: Number(amount),
        ...(source ? { source } : {}),
      },
    }),

  markNotificationRead: (notificationId) =>
    apiRequest(`/api/dashboard/notifications/${notificationId}/read`, {
      method: "PATCH",
    }),
};
