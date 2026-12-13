import {
  apiDownload,
  apiFetchBlob,
  apiRequest,
  createIdempotencyKey,
} from "../lib/apiClient";

export const adminService = {
  login: ({ email, password, remember = false }) =>
    apiRequest("/api/admin/auth/login", {
      method: "POST",
      body: { email, password, remember },
      skipAuthRedirect: true,
    }),

  getOverview: () => apiRequest("/api/admin/overview"),

  listUsers: ({ search = "", status = "all", page = 1, limit = 10 } = {}) =>
    apiRequest("/api/admin/users", {
      query: { search, status, page, limit },
    }),

  getUserDetail: (userId) => apiRequest(`/api/admin/users/${userId}`),

  listUserActivities: (userId, { category = "all", search = "", page = 1, limit = 10 } = {}) =>
    apiRequest(`/api/admin/users/${userId}/activities`, {
      query: { category, search, page, limit },
    }),

  listSupportTickets: ({ status = "all", search = "", page = 1, limit = 10 } = {}) =>
    apiRequest("/api/admin/support", {
      query: { status, search, page, limit },
    }),

  getSupportTicket: (ticketId) => apiRequest(`/api/admin/support/${ticketId}`),

  updateSupportTicket: (ticketId, payload) =>
    apiRequest(`/api/admin/support/${ticketId}`, {
      method: "PATCH",
      body: payload,
    }),

  fetchUserKycDocumentBlob: (userId, docId) =>
    apiFetchBlob(`/api/admin/users/${userId}/kyc-documents/${docId}`),

  updateUserStatus: (userId, payload) =>
    apiRequest(`/api/admin/users/${userId}/status`, {
      method: "PATCH",
      body: payload,
    }),

  paySalary: (userId, { amount, source, idempotencyKey }) =>
    apiRequest(`/api/admin/users/${userId}/pay-salary`, {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey || createIdempotencyKey(),
      },
      body: { amount, ...(source ? { source } : {}) },
    }),

  listTransactions: ({
    search = "",
    status = "all",
    type = "all",
    dateFrom = "",
    dateTo = "",
    page = 1,
    limit = 10,
    execPage = 1,
    execLimit = 10,
  } = {}) =>
    apiRequest("/api/admin/transactions", {
      query: {
        search,
        status,
        type,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        limit,
        exec_page: execPage,
        exec_limit: execLimit,
      },
    }),

  getSplitExecution: (executionId) =>
    apiRequest(`/api/admin/splits/${executionId}`),

  exportTransactionsPdf: ({
    search = "",
    status = "all",
    type = "all",
    dateFrom = "",
    dateTo = "",
    filename,
  } = {}) => {
    const fallbackDate = new Date().toISOString().slice(0, 10);
    return apiDownload("/api/admin/transactions/export/pdf", {
      query: {
        search,
        status,
        type,
        date_from: dateFrom,
        date_to: dateTo,
      },
      filename: filename || `PaySplit_Payroll_Report_${fallbackDate}.pdf`,
    });
  },

  downloadTransactionReceipt: (txn) => {
    const safeRef = String(txn.reference || txn.id).replace(/\//g, "-");
    return apiDownload(`/api/admin/transactions/${txn.id}/receipt`, {
      filename: `PaySplit_Receipt_${safeRef}.pdf`,
    });
  },

  retryTransaction: (transactionId) =>
    apiRequest(`/api/admin/transactions/${transactionId}/retry`, {
      method: "POST",
    }),

  listDestinations: ({ kind = "beneficiaries", search = "", page = 1, limit = 10 } = {}) =>
    apiRequest("/api/admin/destinations", {
      query: { kind, search, page, limit },
    }),

  updateBeneficiaryStatus: (beneficiaryId, status) =>
    apiRequest(`/api/admin/destinations/beneficiaries/${beneficiaryId}`, {
      method: "PATCH",
      body: { status },
    }),

  listAuditLogs: ({ page = 1, limit = 10 } = {}) =>
    apiRequest("/api/admin/audit-logs", {
      query: { page, limit },
    }),

  getSettings: () => apiRequest("/api/admin/settings"),

  updateSettings: (payload) =>
    apiRequest("/api/admin/settings", {
      method: "PATCH",
      body: payload,
    }),

  changePassword: ({ currentPassword, newPassword }) =>
    apiRequest("/api/admin/settings/password", {
      method: "POST",
      body: {
        current_password: currentPassword,
        new_password: newPassword,
      },
    }),
};
