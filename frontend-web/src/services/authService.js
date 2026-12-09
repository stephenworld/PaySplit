import { apiRequest } from "../lib/apiClient";

export const authService = {
  signup: ({ firstName, lastName, email, password }) =>
    apiRequest("/api/auth/signup", {
      method: "POST",
      body: {
        first_name: firstName,
        last_name: lastName,
        email,
        ...(password ? { password } : {}),
      },
      skipAuthRedirect: true,
    }),

  verifyOtp: ({ email, code, purpose = "signup" }) =>
    apiRequest("/api/auth/verify-otp", {
      method: "POST",
      body: { email, code, purpose },
      skipAuthRedirect: true,
    }),

  resendOtp: ({ email, purpose = "signup" }) =>
    apiRequest("/api/auth/resend-otp", {
      method: "POST",
      body: { email, purpose },
      skipAuthRedirect: true,
    }),

  login: ({ email, password, remember = false }) =>
    apiRequest("/api/auth/login", {
      method: "POST",
      body: { email, password, remember },
      skipAuthRedirect: true,
    }),

  forgotPassword: ({ email }) =>
    apiRequest("/api/auth/forgot-password", {
      method: "POST",
      body: { email },
      skipAuthRedirect: true,
    }),

  resetPassword: ({ email, code, newPassword }) =>
    apiRequest("/api/auth/reset-password", {
      method: "POST",
      body: { email, code, new_password: newPassword },
      skipAuthRedirect: true,
    }),

  getMe: () => apiRequest("/api/auth/me"),

  logout: () =>
    apiRequest("/api/auth/logout", {
      method: "POST",
      skipAuthRedirect: true,
    }),
};
