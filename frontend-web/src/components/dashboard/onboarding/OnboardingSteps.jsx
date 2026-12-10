import { useEffect, useRef, useState } from "react";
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
    label: "International Passport",
    shortLabel: "Passport",
    placeholder: "e.g., A09482711",
    hint: "Enter the passport number shown on your government-issued travel document. All details are encrypted in transit.",
  },
  {
    id: "license",
    label: "Driver's License",
    shortLabel: "Driver's License",
    placeholder: "e.g., DL-8849201",
    hint: "Enter your active driver's license identifier. All details are encrypted in transit and never stored in plaintext.",
  },
];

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
  const [submitting, setSubmitting] = useState(false);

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
    });
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleaned = (values.idNumber || "").trim();
    if (values.region === "nigeria") {
      if (!/^\d{11}$/.test(cleaned)) {
        setError(`Please enter a valid 11-digit ${activeMethod.shortLabel}.`);
        return;
      }
    } else {
      if (!(values.legalName || "").trim()) {
        setError("Legal full name is required for international verification.");
        return;
      }
      if (!(values.dateOfBirth || "").trim()) {
        setError("Date of birth is required for international verification.");
        return;
      }
      if (!(values.residentialAddress || "").trim()) {
        setError("Residential address is required for international verification.");
        return;
      }
      if (cleaned.length < 6) {
        setError(`Please enter a valid ${activeMethod.shortLabel} number.`);
        return;
      }
    }

    setSubmitting(true);
    setError("");
    try {
      await onVerify(activeMethod);
    } catch (err) {
      setError(err?.message || "Failed to initiate identity verification.");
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

      {values.region === "international" && (
        <div className="mt-4 space-y-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4">
          <div>
            <label
              htmlFor="onboarding-legal-name"
              className="mb-1 block text-xs font-medium text-[#344054]"
            >
              Legal Full Name <span className="text-[#33A7F5]">*</span>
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
              placeholder="As shown on your identity document"
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="onboarding-dob"
                className="mb-1 block text-xs font-medium text-[#344054]"
              >
                Date of Birth <span className="text-[#33A7F5]">*</span>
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

            <div>
              <label
                htmlFor="onboarding-address"
                className="mb-1 block text-xs font-medium text-[#344054]"
              >
                Residential Address <span className="text-[#33A7F5]">*</span>
              </label>
              <input
                id="onboarding-address"
                type="text"
                disabled={submitting}
                value={values.residentialAddress || ""}
                onChange={(e) => {
                  onChange({ residentialAddress: e.target.value });
                  if (error) setError("");
                }}
                placeholder="Street, city, postal code"
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
          </div>

          <p className="text-[11px] text-[#667085]">
            International submissions undergo compliance review before financial
            splits are unlocked.
          </p>
        </div>
      )}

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

      <AuthSubmitButton
        isLoading={submitting}
        loadingText={`Sending ${activeMethod.shortLabel} OTP...`}
        className="mt-8"
      >
        Verify {activeMethod.shortLabel}
      </AuthSubmitButton>
    </form>
  );
}

/**
 * Step 3: Biometric Liveness Verification with webcam capture & API submission.
 */
export function BiometricLivenessStep({ onCapture }) {
  const videoRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let activeStream = null;
    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          activeStream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = activeStream;
          setCameraActive(true);
        }
      } catch {
        setCameraActive(false);
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleTakeShot = async () => {
    setCapturing(true);
    setError("");
    let snapshotData = null;

    if (cameraActive && videoRef.current) {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = videoRef.current.videoWidth || 320;
        canvas.height = videoRef.current.videoHeight || 240;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        snapshotData = canvas.toDataURL("image/jpeg", 0.7);
      } catch {
        snapshotData = null;
      }
    }

    try {
      await onCapture?.(snapshotData);
    } catch (err) {
      setError(err?.message || "Liveness verification failed. Please retry.");
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[500px] py-4 sm:py-6">
      <h2 className="text-xl sm:text-2xl font-medium text-[#101828]">
        Biometric Liveness Verification
      </h2>
      <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
        Ensure you are in good lighting. Look directly into the camera frame.
      </p>

      <AuthAlert variant="error" message={error} />

      <div className="relative mt-6 flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#EAECF0] bg-[radial-gradient(circle_at_center,#F9FAFB_0%,#EEF2F6_100%)]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${
            cameraActive ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        />

        {!cameraActive && (
          <div
            aria-hidden="true"
            className="flex flex-col items-center justify-center text-[#98A2B3]"
          >
            <svg className="h-24 w-24" viewBox="0 0 96 96" fill="none">
              <circle cx="48" cy="36" r="16" fill="#CBD5E1" />
              <path
                d="M22 78c0-13.255 11.64-24 26-24s26 10.745 26 24"
                fill="#CBD5E1"
              />
            </svg>
          </div>
        )}

        <div
          aria-hidden="true"
          className={`pointer-events-none relative z-10 h-40 w-40 sm:h-48 sm:w-48 rounded-full border-[3.5px] transition-all ${
            capturing
              ? "scale-95 border-[#33A7F5] shadow-[0_0_0_999px_rgba(255,255,255,0.6)]"
              : "border-[#16A34A] shadow-[0_0_0_999px_rgba(255,255,255,0.45)]"
          }`}
        />
      </div>

      <p className="mt-3.5 text-center text-xs font-medium text-[#101828]">
        Position your face inside the oval
      </p>

      <AuthSubmitButton
        type="button"
        onClick={handleTakeShot}
        isLoading={capturing}
        loadingText="Verifying liveness..."
        className="mt-5"
        disabled={capturing}
      >
        Take shot
      </AuthSubmitButton>
    </div>
  );
}
