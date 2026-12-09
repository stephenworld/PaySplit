import { apiRequest } from "../lib/apiClient";

export const onboardingService = {
  saveProfileBasics: ({ country, dialCode, phone }) =>
    apiRequest("/api/onboarding/profile-basics", {
      method: "PUT",
      body: { country, dial_code: dialCode, phone },
    }),

  initiateIdentity: ({ region, method, idNumber }) =>
    apiRequest("/api/onboarding/identity/initiate", {
      method: "POST",
      body: { region, method, id_number: idNumber },
    }),

  verifyIdentityOtp: ({ code }) =>
    apiRequest("/api/onboarding/identity/verify-otp", {
      method: "POST",
      body: { code },
    }),

  completeLiveness: ({ imageData = null } = {}) =>
    apiRequest("/api/onboarding/liveness", {
      method: "POST",
      body: { image_data: imageData },
    }),
};
