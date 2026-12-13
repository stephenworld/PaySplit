import { apiRequest } from "../lib/apiClient";

export const profileService = {
  getProfile: () => apiRequest("/api/profile"),

  updateProfile: ({
    firstName,
    lastName,
    email,
    dialCode,
    phone,
    employer,
    currency,
    monthlySalary,
    expectedPayday,
  }) =>
    apiRequest("/api/profile", {
      method: "PATCH",
      body: {
        first_name: firstName,
        last_name: lastName,
        email,
        dial_code: dialCode,
        phone,
        employer,
        currency,
        monthly_salary: Number(monthlySalary) || 0,
        expected_payday: expectedPayday,
      },
    }),

  uploadAvatar: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest("/api/profile/avatar", {
      method: "POST",
      body: formData,
    });
  },

  updateNotifications: ({ channel, preferences }) =>
    apiRequest("/api/profile/notifications", {
      method: "PUT",
      body: {
        channel,
        preferences: preferences.map((p) => ({
          pref_key: p.id,
          enabled: Boolean(p.enabled),
        })),
      },
    }),

  changePassword: ({ currentPassword, newPassword }) =>
    apiRequest("/api/profile/change-password", {
      method: "POST",
      body: {
        current_password: currentPassword || null,
        new_password: newPassword,
      },
    }),

  submitSupportRequest: ({ subject, category = "general", message }) =>
    apiRequest("/api/support", {
      method: "POST",
      body: { subject, category, message },
    }),

  listMySupportTickets: () => apiRequest("/api/support/my-tickets"),

  closeAccount: ({ password, confirmation }) =>
    apiRequest("/api/profile/close-account", {
      method: "POST",
      body: {
        password: password || null,
        confirmation,
      },
    }),
};
