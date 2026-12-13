import { apiDownload, apiRequest } from "../lib/apiClient";

export const transactionsService = {
  list: ({
    search,
    type = "all",
    status = "all",
    direction = "all",
    walletId,
    beneficiaryId,
    dateFrom,
    dateTo,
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
        date_from: dateFrom,
        date_to: dateTo,
        page,
        limit,
      },
    }),

  exportCsv: ({
    search,
    type = "all",
    status = "all",
    direction = "all",
    walletId,
    beneficiaryId,
    dateFrom,
    dateTo,
    filename,
  } = {}) =>
    apiDownload("/api/transactions/export", {
      query: {
        search,
        type,
        status,
        direction,
        wallet_id: walletId,
        beneficiary_id: beneficiaryId,
        date_from: dateFrom,
        date_to: dateTo,
      },
      filename,
    }),

  exportPdf: ({
    search,
    type = "all",
    status = "all",
    direction = "all",
    walletId,
    beneficiaryId,
    dateFrom,
    dateTo,
    filename,
  } = {}) => {
    const fallbackDate = new Date().toISOString().slice(0, 10);
    return apiDownload("/api/transactions/export/pdf", {
      query: {
        search,
        type,
        status,
        direction,
        wallet_id: walletId,
        beneficiary_id: beneficiaryId,
        date_from: dateFrom,
        date_to: dateTo,
      },
      filename: filename || `PaySplit_Statement_${fallbackDate}.pdf`,
    });
  },

  downloadReceipt: (txn) => {
    const safeRef = String(txn.reference || txn.id).replace(/\//g, "-");
    return apiDownload(`/api/transactions/${txn.id}/receipt`, {
      filename: `PaySplit_Receipt_${safeRef}.pdf`,
    });
  },
};
