import { apiRequest } from "../lib/apiClient";

export const destinationsService = {
  listBanks: () => apiRequest("/api/banks"),

  resolveBankAccount: ({ bankName, accountNumber }) =>
    apiRequest("/api/banks/resolve", {
      method: "POST",
      body: { bank_name: bankName, account_number: accountNumber },
    }),

  listWallets: () => apiRequest("/api/wallets"),

  createWallet: ({ name, category, targetAmount, noTarget, accent }) =>
    apiRequest("/api/wallets", {
      method: "POST",
      body: {
        name,
        category,
        target_amount: Number(targetAmount) || 0,
        no_target: Boolean(noTarget),
        accent: accent || "green",
      },
    }),

  updateWallet: (walletId, { name, category, targetAmount, noTarget, accent }) =>
    apiRequest(`/api/wallets/${walletId}`, {
      method: "PATCH",
      body: {
        ...(name !== undefined ? { name } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(targetAmount !== undefined ? { target_amount: Number(targetAmount) } : {}),
        ...(noTarget !== undefined ? { no_target: Boolean(noTarget) } : {}),
        ...(accent !== undefined ? { accent } : {}),
      },
    }),

  deleteWallet: (walletId) =>
    apiRequest(`/api/wallets/${walletId}`, { method: "DELETE" }),

  moveWalletFunds: (walletId, { amount, direction }) =>
    apiRequest(`/api/wallets/${walletId}/move`, {
      method: "POST",
      body: { amount: Number(amount), direction },
    }),

  listBeneficiaries: () => apiRequest("/api/beneficiaries"),

  createBeneficiary: ({ name, bankName, accountNumber, category, narration }) =>
    apiRequest("/api/beneficiaries", {
      method: "POST",
      body: {
        ...(name ? { name } : {}),
        bank_name: bankName,
        account_number: accountNumber,
        category,
        narration: narration || "",
      },
    }),

  updateBeneficiary: (beneficiaryId, { name, bankName, accountNumber, category, narration }) =>
    apiRequest(`/api/beneficiaries/${beneficiaryId}`, {
      method: "PATCH",
      body: {
        ...(name !== undefined ? { name } : {}),
        ...(bankName !== undefined ? { bank_name: bankName } : {}),
        ...(accountNumber !== undefined ? { account_number: accountNumber } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(narration !== undefined ? { narration } : {}),
      },
    }),

  toggleBeneficiary: (beneficiaryId) =>
    apiRequest(`/api/beneficiaries/${beneficiaryId}/toggle`, { method: "PATCH" }),

  deleteBeneficiary: (beneficiaryId) =>
    apiRequest(`/api/beneficiaries/${beneficiaryId}`, { method: "DELETE" }),
};
