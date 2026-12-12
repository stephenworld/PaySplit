import { apiFetchBlob, apiRequest } from "../lib/apiClient";

export const onboardingService = {
  saveProfileBasics: ({ country, dialCode, phone }) =>
    apiRequest("/api/onboarding/profile-basics", {
      method: "PUT",
      body: { country, dial_code: dialCode, phone },
    }),

  saveProgress: ({ step }) =>
    apiRequest("/api/onboarding/progress", {
      method: "PATCH",
      body: { step },
    }),

  initiateIdentity: ({ region, method, idNumber }) =>
    apiRequest("/api/onboarding/identity/initiate", {
      method: "POST",
      body: { region, method, id_number: idNumber },
    }),

  uploadDocument: ({
    method,
    legalName,
    dateOfBirth,
    residentialAddress,
    file,
  }) => {
    const formData = new FormData();
    formData.append("method", method);
    formData.append("legal_name", legalName);
    formData.append("date_of_birth", dateOfBirth);
    formData.append("residential_address", residentialAddress);
    formData.append("file", file);
    return apiRequest("/api/onboarding/identity/document", {
      method: "POST",
      body: formData,
    });
  },

  getDocument: () => apiRequest("/api/onboarding/kyc-document"),

  fetchDocumentBlob: (docId) =>
    apiFetchBlob(`/api/onboarding/kyc-document/${docId}/file`),

  resubmit: () =>
    apiRequest("/api/onboarding/resubmit", {
      method: "POST",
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
