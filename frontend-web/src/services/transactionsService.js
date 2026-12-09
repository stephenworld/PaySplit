import { apiDownload, apiRequest } from "../lib/apiClient";

export const transactionsService = {
  list: ({
    search,
    type = "all",
    status = "all",
    direction = "all",
    walletId,
    beneficiaryId,
    page = 1,
    limit = 10,
  } = {}) =>
    apiRequest("/api/transactions", {
      query: {
        search,
        type,
        status,
        direction,
        wallet_id: walletId,
        beneficiary_id: beneficiaryId,
        page,
        limit,
      },
    }),

  getDetail: (transactionId) =>
    apiRequest(`/api/transactions/${transactionId}`),

  exportCsv: ({ search, type = "all", status = "all", direction = "all", filename } = {}) =>
    apiDownload("/api/transactions/export", {
      query: { search, type, status, direction },
      filename,
    }),
};
