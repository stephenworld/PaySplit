import { useRef, useState } from "react";
import { useFaceDetectionCamera } from "../../../hooks/useFaceDetectionCamera";
import { AuthAlert, AuthSubmitButton } from "../../auth/AuthFormFields";

const COUNTRY_OPTIONS = [
  { name: "Nigeria", dialCode: "+234" },
  { name: "Ghana", dialCode: "+233" },
  { name: "Kenya", dialCode: "+254" },
  { name: "United Kingdom", dialCode: "+44" },
  { name: "United States", dialCode: "+1" },
];

const NIGERIA_METHODS = [
  {
    id: "bvn",
    label: "Bank Verification Number (BVN)",
    shortLabel: "BVN",
    placeholder: "e.g., 22234918239",
    hint: "Dial *565*0# on your registered mobile number to check BVN. Your identifier is strictly encrypted and transmitted via secure TLS to the approved verification provider.",
  },
  {
    id: "nin",
    label: "National ID (NIN)",
    shortLabel: "NIN",
    placeholder: "e.g., 12345678901",
    hint: "Dial *346# on your registered mobile number to retrieve your NIN. Your identifier is encrypted and transmitted via secure TLS.",
  },
];

const INTERNATIONAL_METHODS = [
  {
    id: "passport",
    label: "Passport",
    shortLabel: "Passport",
  },
  {
    id: "license",
    label: "Driver's License",
    shortLabel: "Driver's License",
  },
];

const MAX_DOC_BYTES = 2 * 1024 * 1024;
const ALLOWED_DOC_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "application/pdf",
]);
const ALLOWED_DOC_EXTENSIONS = [".png", ".jpg", ".jpeg", ".pdf"];

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateDocumentFile(file) {
  if (!file) return "Please upload your Passport or Driver's License document.";
  const lower = (file.name || "").toLowerCase();
  const hasValidExt = ALLOWED_DOC_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const hasValidMime = ALLOWED_DOC_TYPES.has((file.type || "").toLowerCase());
  if (!hasValidExt || !hasValidMime) {
    return "Unsupported file format. Please upload a PNG, JPG, or PDF file.";
  }
  if (file.size <= 0) {
    return "Selected file appears to be empty.";
  }
  if (file.size > MAX_DOC_BYTES) {
    return "File size exceeds 2MB. Please upload a smaller PNG, JPG, or PDF file.";
  }
  return "";
}

const PHONE_RULES_BY_DIAL_CODE = {
  "+234": { min: 10, max: 11, label: "Nigeria" },
  "+233": { min: 9, max: 10, label: "Ghana" },
  "+254": { min: 9, max: 10, label: "Kenya" },
  "+44": { min: 10, max: 11, label: "United Kingdom" },
  "+1": { min: 10, max: 10, label: "United States" },
};

function validatePhoneByDialCode(dialCode, phone) {
  const digits = (phone || "").replace(/\D/g, "");
  const rule = PHONE_RULES_BY_DIAL_CODE[dialCode];
  if (rule) {
    if (digits.length < rule.min || digits.length > rule.max) {
      const rangeText =
        rule.min === rule.max ? `${rule.min}` : `${rule.min}–${rule.max}`;
      return `Please enter a valid ${rule.label} phone number (${rangeText} digits).`;
    }
    return "";
  }
  if (digits.length < 7 || digits.length > 15) {
    return "Please enter a valid mobile phone number.";
  }
  return "";
}

/**
 * Step 1: Country & Mobile Phone Number.
 */
export function ProfileBasicsStep({ values, onChange, onContinue }) {
  const [phoneError, setPhoneError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleCountryChange = (event) => {
    const selectedCountry = event.target.value;
    const match = COUNTRY_OPTIONS.find((c) => c.name === selectedCountry);
    const nextRegion = selectedCountry === "Nigeria" ? "nigeria" : "international";
    const nextMethod = nextRegion === "nigeria" ? "bvn" : "passport";
    onChange({
      country: selectedCountry,
      dialCode: match?.dialCode ?? values.dialCode,
      region: nextRegion,
      method: nextMethod,
      idNumber: "",
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErr = validatePhoneByDialCode(values.dialCode, values.phone);
    if (validationErr) {
      setPhoneError(validationErr);
      return;
    }

    setSubmitting(true);
    setPhoneError("");
    try {
      await onContinue();
    } catch (err) {
      setPhoneError(err?.message || "Could not save profile basics.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto w-full max-w-[480px] py-4 sm:py-8">
      <h2 className="text-xl sm:text-2xl font-medium text-[#101828]">
        Profile Basics
      </h2>
      <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
        Select your operating region and default currency for salary processing.
      </p>

      <div className="mt-7 space-y-5">
        <div>
          <label
            htmlFor="onboarding-country"
            className="mb-1.5 block text-xs sm:text-sm font-medium text-[#344054]"
          >
            Country
          </label>
          <select
            id="onboarding-country"
            disabled={submitting}
            value={values.country}
            onChange={handleCountryChange}
            className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
          >
            {COUNTRY_OPTIONS.map((country) => (
              <option key={country.name} value={country.name}>
                {country.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="onboarding-phone"
            className="mb-1.5 block text-xs sm:text-sm font-medium text-[#344054]"
          >
            Mobile Phone Number
          </label>
          <div
            className={`flex overflow-hidden rounded-xl border bg-white transition focus-within:ring-2 ${
              phoneError
                ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-500/20"
                : "border-gray-200 focus-within:border-[#33A7F5] focus-within:ring-[#33A7F5]/20"
            }`}
          >
            <label className="sr-only" htmlFor="onboarding-dial-code">
              Country dial code
            </label>
            <select
              id="onboarding-dial-code"
              disabled={submitting}
              value={values.dialCode}
              onChange={(e) => onChange({ dialCode: e.target.value })}
              className="border-r border-gray-200 bg-white px-3 py-3 text-sm text-[#475467] outline-none cursor-pointer"
            >
              {COUNTRY_OPTIONS.map((country) => (
                <option key={country.dialCode} value={country.dialCode}>
                  {country.dialCode}
                </option>
              ))}
            </select>

            <input
              id="onboarding-phone"
              type="tel"
              disabled={submitting}
              value={values.phone}
              onChange={(e) => {
                onChange({ phone: e.target.value });
                if (phoneError) setPhoneError("");
              }}
              placeholder="803 456 7890"
              aria-invalid={Boolean(phoneError)}
              className="w-full px-3.5 py-3 text-sm text-[#101828] placeholder:text-gray-400 outline-none"
            />
          </div>
          {phoneError && (
            <p className="mt-1.5 text-xs text-red-600">{phoneError}</p>
          )}
        </div>
      </div>

      <AuthSubmitButton
        isLoading={submitting}
        loadingText="Saving..."
        className="mt-12 sm:mt-16"
      >
        Continue
      </AuthSubmitButton>
    </form>
  );
}

/**
 * Step 2: Select Verification Region & Identity Method (BVN / NIN / International).
 */
export function IdentityVerificationStep({ values, onChange, onVerify }) {
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  const methods =
    values.region === "nigeria" ? NIGERIA_METHODS : INTERNATIONAL_METHODS;
  const activeMethod =
    methods.find((item) => item.id === values.method) ?? methods[0];

  const handleRegionSelect = (nextRegion) => {
    const nextMethods =
      nextRegion === "nigeria" ? NIGERIA_METHODS : INTERNATIONAL_METHODS;
    onChange({
      region: nextRegion,
      method: nextMethods[0].id,
      idNumber: "",
      documentFile: null,
    });
    setError("");
  };

  const handleFileChosen = (file) => {
    if (!file) return;
    const fileErr = validateDocumentFile(file);
    if (fileErr) {
      setError(fileErr);
      return;
    }
    onChange({ documentFile: file });
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (values.region === "nigeria") {
      const cleaned = (values.idNumber || "").trim();
      if (!/^\d{11}$/.test(cleaned)) {
        setError(`Please enter a valid 11-digit ${activeMethod.shortLabel}.`);
        return;
      }
    } else {
      if ((values.legalName || "").trim().length < 2) {
        setError("Please enter your full legal name as shown on your ID.");
        return;
      }
      if (!(values.dateOfBirth || "").trim()) {
        setError("Please enter your date of birth.");
        return;
      }
      if ((values.residentialAddress || "").trim().length < 5) {
        setError("Please enter your current residential address.");
        return;
      }
      const docErr = validateDocumentFile(values.documentFile);
      if (docErr) {
        setError(docErr);
        return;
      }
    }

    setSubmitting(true);
    setError("");
    try {
      await onVerify(activeMethod);
    } catch (err) {
      setError(
        err?.message ||
          (values.region === "nigeria"
            ? "Failed to initiate identity verification."
            : "Failed to upload identity document."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto w-full max-w-[500px] py-4 sm:py-6">
      <h2 className="text-xl sm:text-2xl font-medium text-[#101828]">
        Select Verification Region
      </h2>
      <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
        Provide government identification credentials corresponding to your
        country.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          {
            id: "nigeria",
            title: "Nigeria Identity",
            subtitle: "BVN + NIN",
          },
          {
            id: "international",
            title: "International ID",
            subtitle: "Passport / Driver's License",
          },
        ].map((option) => {
          const selected = values.region === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={submitting}
              onClick={() => handleRegionSelect(option.id)}
              aria-pressed={selected}
              className={`flex items-start justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
                selected
                  ? "border-[#101828] ring-1 ring-[#101828]"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div>
                <p className="text-xs sm:text-sm font-medium text-[#101828]">
                  {option.title}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs text-[#667085]">
                  {option.subtitle}
                </p>
              </div>
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  selected ? "border-[#101828]" : "border-gray-200"
                }`}
              >
                {selected && (
                  <span className="h-2 w-2 rounded-full bg-[#101828]" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5">
        <p className="text-xs font-medium text-[#344054]">
          Select Identity Verification Method{" "}
          <span className="text-[#33A7F5]">*</span>
        </p>

        <div className="mt-2.5 inline-flex flex-wrap rounded-xl bg-[#F2F4F7] p-1">
          {methods.map((method) => {
            const isSelected = activeMethod.id === method.id;
            return (
              <button
                key={method.id}
                type="button"
                disabled={submitting}
                onClick={() => {
                  onChange({ method: method.id, idNumber: "" });
                  setError("");
                }}
                className={`rounded-lg px-3 py-1.5 text-xs transition cursor-pointer ${
                  isSelected
                    ? "bg-[#E4E7EC] font-medium text-[#101828]"
                    : "text-[#667085] hover:text-[#101828]"
                }`}
              >
                {method.label}
              </button>
            );
          })}
        </div>
      </div>

      {values.region === "international" ? (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="onboarding-legal-name"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Full Legal Name
              </label>
              <input
                id="onboarding-legal-name"
                type="text"
                disabled={submitting}
                value={values.legalName || ""}
                onChange={(e) => {
                  onChange({ legalName: e.target.value });
                  if (error) setError("");
                }}
                placeholder="As shown on ID document"
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>

            <div>
              <label
                htmlFor="onboarding-dob"
                className="mb-1.5 block text-xs font-medium text-[#344054]"
              >
                Date of Birth
              </label>
              <input
                id="onboarding-dob"
                type="date"
                disabled={submitting}
                value={values.dateOfBirth || ""}
                onChange={(e) => {
                  onChange({ dateOfBirth: e.target.value });
                  if (error) setError("");
                }}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="onboarding-residential-address"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Residential Address
            </label>
            <input
              id="onboarding-residential-address"
              type="text"
              disabled={submitting}
              value={values.residentialAddress || ""}
              onChange={(e) => {
                onChange({ residentialAddress: e.target.value });
                if (error) setError("");
              }}
              placeholder="Street address, city, postal code"
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <input
            ref={fileInputRef}
            id="onboarding-document-file"
            type="file"
            accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
            disabled={submitting}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              handleFileChosen(selected);
              e.target.value = "";
            }}
            className="hidden"
          />

          {!values.documentFile ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => !submitting && fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !submitting) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!submitting) setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (!submitting) {
                  handleFileChosen(e.dataTransfer?.files?.[0]);
                }
              }}
              aria-label={`Upload ${activeMethod.label} document`}
              className={`flex flex-col items-center justify-center rounded-xl border px-4 py-7 text-center transition cursor-pointer ${
                dragActive
                  ? "border-[#33A7F5] bg-[#EFF8FF]/70"
                  : error
                    ? "border-red-300 bg-red-50/30"
                    : "border-gray-200 bg-white hover:border-[#33A7F5]/60 hover:bg-[#F9FAFB]"
              }`}
            >
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F2F4F7] text-[#475467]"
                aria-hidden="true"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </span>
              <p className="mt-3 text-xs sm:text-sm text-[#475467]">
                <strong className="font-semibold text-[#101828]">Click to upload</strong>{" "}
                or drag and drop
              </p>
              <p className="mt-1 text-[11px] text-[#667085]">
                PNG, JPG, PDF (up to 2MB)
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF]/50 px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-[#D1E9FF] text-xs font-semibold text-[#0B5A91]">
                  {values.documentFile.name.toLowerCase().endsWith(".pdf") ? "PDF" : "IMG"}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-sm font-medium text-[#101828]">
                    {values.documentFile.name}
                  </p>
                  <p className="text-[11px] text-[#667085]">
                    {activeMethod.label} &middot; {formatFileSize(values.documentFile.size)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#344054] hover:bg-gray-50 cursor-pointer"
                >
                  Replace
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    onChange({ documentFile: null });
                    setError("");
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-[#B42318] hover:bg-red-50 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>
          )}

          {submitting && (
            <div className="mt-3 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAECF0]">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-[#33A7F5]" />
              </div>
              <p className="text-[11px] text-[#667085]">
                Encrypting and uploading your {activeMethod.shortLabel} for review...
              </p>
            </div>
          )}

          {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
        </div>
      ) : (
        <div className="mt-4">
          <label htmlFor="onboarding-id-number" className="sr-only">
            {activeMethod.label}
          </label>
          <input
            id="onboarding-id-number"
            type="text"
            disabled={submitting}
            value={values.idNumber}
            onChange={(e) => {
              onChange({ idNumber: e.target.value });
              if (error) setError("");
            }}
            placeholder={activeMethod.placeholder}
            aria-invalid={Boolean(error)}
            className={`w-full rounded-xl border bg-white px-3.5 py-3 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:ring-2 ${
              error
                ? "border-red-400 focus:border-red-500 focus:ring-red-500/20"
                : "border-gray-200 focus:border-[#33A7F5] focus:ring-[#33A7F5]/20"
            }`}
          />
          {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
          <p className="mt-2 text-[11px] leading-relaxed text-[#667085]">
            {activeMethod.hint}
          </p>
        </div>
      )}

      <AuthSubmitButton
        isLoading={submitting}
        loadingText={
          values.region === "international"
            ? "Submitting for review..."
            : `Sending ${activeMethod.shortLabel} OTP...`
        }
        className="mt-8"
      >
        {values.region === "international"
          ? "Submit for verification"
          : `Verify ${activeMethod.shortLabel}`}
      </AuthSubmitButton>
    </form>
  );
}

/**
 * Step 3: Live Camera & Real-Time Face Detection KYC Verification.
 */
export function BiometricLivenessStep({ onCapture }) {
  const {
    videoRef,
    cameraState,
    cameraError,
    faceStatus,
    statusMessage,
    isValidFace,
    previewDataUrl,
    captureSnapshot,
    retake,
    retryCamera,
    stopCamera,
  } = useFaceDetectionCamera();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const handleCaptureFrame = () => {
    setSubmitError("");
    const snapshot = captureSnapshot();
    if (!snapshot) {
      setSubmitError("Position one face clearly inside the oval frame before capturing.");
    }
  };

  const handleRetake = () => {
    setSubmitError("");
    retake();
  };

  const handleSubmitSnapshot = async () => {
    if (!previewDataUrl) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      await onCapture?.(previewDataUrl);
      stopCamera();
    } catch (err) {
      setSubmitError(err?.message || "Face verification failed. Please retake and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const ringClass = previewDataUrl || isValidFace
    ? "border-[#16A34A] shadow-[0_0_0_999px_rgba(255,255,255,0.42)]"
    : faceStatus === "multiple"
      ? "border-[#F04438] shadow-[0_0_0_999px_rgba(255,255,255,0.5)]"
      : "border-[#33A7F5] shadow-[0_0_0_999px_rgba(255,255,255,0.48)]";

  const statusTone = previewDataUrl || isValidFace
    ? "border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]"
    : faceStatus === "multiple"
      ? "border-[#FECDCA] bg-[#FEF3F2] text-[#B42318]"
      : "border-[#D1E9FF] bg-[#EFF8FF] text-[#175CD3]";

  return (
    <div className="mx-auto w-full max-w-[500px] py-4 sm:py-6">
      <h2 className="text-xl sm:text-2xl font-medium text-[#101828]">
        Live Face Verification
      </h2>
      <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
        Use your front camera in good lighting. Center a single face inside the oval guide to unlock Capture &amp; Continue.
      </p>

      <AuthAlert variant="error" message={submitError || cameraError} />

      <div className="relative mt-6 flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_center,#F9FAFB_0%,#EEF2F6_100%)]">
        {previewDataUrl ? (
          <img
            src={previewDataUrl}
            alt="Captured face verification preview"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 h-full w-full -scale-x-100 object-cover ${
              cameraState === "ready" ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />
        )}

        {cameraState === "error" && !previewDataUrl && (
          <div className="relative z-20 flex flex-col items-center justify-center px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF3F2] text-[#B42318]">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M4 6h8a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z" />
              </svg>
            </div>
            <p className="mt-3 text-xs font-medium text-[#101828]">Camera unavailable</p>
            <button
              type="button"
              onClick={retryCamera}
              className="mt-3 min-h-[44px] rounded-xl border border-[#D0D5DD] bg-white px-4 py-2 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
            >
              Retry Camera
            </button>
          </div>
        )}

        {cameraState === "initializing" && !previewDataUrl && (
          <div className="relative z-20 flex flex-col items-center justify-center text-center">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#33A7F5] border-t-transparent" />
            <p className="mt-3 text-xs font-medium text-[#475467]">
              Initializing camera &amp; face detector...
            </p>
          </div>
        )}

        {cameraState === "ready" && (
          <div
            aria-hidden="true"
            className={`pointer-events-none relative z-10 h-44 w-36 sm:h-52 sm:w-44 rounded-full border-[3.5px] transition-colors duration-200 ${ringClass}`}
          />
        )}
      </div>

      {cameraState === "ready" && (
        <div className="mt-3.5 flex justify-center">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium ${statusTone}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                previewDataUrl || isValidFace
                  ? "bg-[#16A34A]"
                  : faceStatus === "multiple"
                    ? "bg-[#F04438]"
                    : "bg-[#33A7F5]"
              }`}
            />
            {previewDataUrl ? "Face snapshot ready — review and submit" : statusMessage}
          </span>
        </div>
      )}

      {previewDataUrl ? (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleRetake}
            className="min-h-[44px] min-w-[44px] w-full rounded-xl border border-[#D0D5DD] bg-white px-4 py-3 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB] disabled:opacity-60 cursor-pointer"
          >
            Retake
          </button>
          <AuthSubmitButton
            type="button"
            onClick={handleSubmitSnapshot}
            isLoading={submitting}
            loadingText="Approving KYC..."
            disabled={submitting}
          >
            Submit Verification
          </AuthSubmitButton>
        </div>
      ) : (
        <AuthSubmitButton
          type="button"
          onClick={handleCaptureFrame}
          className="mt-5"
          disabled={cameraState !== "ready" || !isValidFace}
        >
          Capture &amp; Continue
        </AuthSubmitButton>
      )}
    </div>
  );
}
