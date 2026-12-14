import { useEffect, useRef, useState } from "react";
import Modal from "../../Modal";
import { AuthAlert, AuthSubmitButton, OtpInput } from "../../auth/AuthFormFields";

const OTP_LENGTH = 6;
const EMPTY_OTP = () => Array.from({ length: OTP_LENGTH }, () => "");

/**
 * Overlay OTP verification modal backed by KYC verification API.
 */
export function VerifyIdentityOtpModal({
  isOpen,
  methodLabel = "BVN",
  verificationTarget = "",
  onClose,
  onVerifyCode,
  onResendCode,
}) {
  const [digits, setDigits] = useState(EMPTY_OTP);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const firstInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const frame = window.requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const code = digits.join("");
    if (code.length < OTP_LENGTH) {
      setError(`Please enter all ${OTP_LENGTH} digits.`);
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onVerifyCode?.(code);
      setDigits(EMPTY_OTP());
    } catch (err) {
      setError(err?.message || "Invalid verification code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || submitting) return;
    setError("");
    try {
      const res = await onResendCode?.();
      setDigits(EMPTY_OTP());
      setCooldown(30);
      const deliveredTo =
        (res && typeof res === "object" && res.email) ||
        verificationTarget ||
        "your registration email";
      setStatusMessage(
        res?.message
          ? `${String(res.message).replace(/\.$/, "")} (sent to ${deliveredTo}).`
          : `A new 6-digit verification code has been sent to ${deliveredTo}.`,
      );
      firstInputRef.current?.focus();
    } catch (err) {
      setError(err?.message || "Unable to resend verification code.");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={`Verify ${methodLabel}`}
      className="max-w-[440px] p-6 sm:p-8"
    >
      <div className="text-center">
        <h2 className="text-xl sm:text-2xl font-semibold text-[#101828]">
          Verify {methodLabel}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          We&apos;ve sent a code to{" "}
          <span className="font-medium text-[#344054]">
            {verificationTarget || "your registration email"}
          </span>
        </p>
      </div>

      <AuthAlert variant="error" message={error} />
      <AuthAlert variant="success" message={statusMessage} />

      <form onSubmit={handleSubmit} noValidate className="mt-6">
        <OtpInput
          length={OTP_LENGTH}
          digits={digits}
          disabled={submitting}
          onChange={(next) => {
            setDigits(next);
            if (error) setError("");
          }}
          firstInputRef={firstInputRef}
        />

        <p className="mt-4 text-center text-xs text-[#667085]">
          Didn&apos;t get a code?{" "}
          <button
            type="button"
            onClick={handleResend}
            disabled={cooldown > 0 || submitting}
            className="font-medium text-[#344054] underline underline-offset-2 hover:text-[#33A7F5] disabled:text-gray-400 disabled:no-underline cursor-pointer"
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Click to resend."}
          </button>
        </p>

        <AuthSubmitButton
          isLoading={submitting}
          loadingText="Verifying..."
          className="mt-6"
        >
          Verify {methodLabel} code
        </AuthSubmitButton>
      </form>
    </Modal>
  );
}

/**
 * Identity Approved completion modal matching the sunburst checkmark aesthetic.
 */
export function IdentityApprovedModal({
  isOpen,
  methodLabel = "BVN",
  isPendingReview = false,
  dvaInfo = null,
  onContinue,
  onClose,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      ariaLabel={isPendingReview ? "Submitted for Review" : "Identity Approved"}
      className="max-w-[390px] p-6 pt-8 sm:p-8 sm:pt-10"
    >
      <div className="relative text-center">
        <div className="relative mx-auto mb-6 flex h-24 w-24 items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-[300px] w-[380px] -translate-x-1/2 bg-[repeating-conic-gradient(from_-8deg,rgba(148,163,184,0.13)_0deg_11deg,transparent_11deg_22deg)] [mask-image:radial-gradient(circle_at_50%_46%,black_15%,transparent_70%)]"
          />
          <div className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full bg-[linear-gradient(180deg,#050B12_0%,#0B3F6C_55%,#33A7F5_100%)] text-white shadow-[0_10px_24px_rgba(11,63,108,0.28)]">
            <svg
              className="h-9 w-9"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={3.25}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 12.5l4.5 4.5L19 7.5"
              />
            </svg>
          </div>
        </div>

        <h2 className="relative text-xl font-semibold text-[#101828]">
          {isPendingReview ? "Submitted for Review" : "Identity Approved"}
        </h2>
        <p className="relative mx-auto mt-2 max-w-[280px] text-xs sm:text-sm leading-relaxed text-[#667085]">
          {isPendingReview
            ? `Your ${methodLabel} details and liveness check have been received and are pending compliance review.`
            : `Your ${methodLabel} and liveness check have been authenticated by the provider.`}
        </p>

        {!isPendingReview && dvaInfo?.dvaStatus === "active" && dvaInfo?.accountNumber && (
          <div className="relative mt-4 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF]/70 px-3.5 py-2.5 text-left text-xs">
            <p className="font-medium text-[#0B5A91]">Dedicated Salary Account Ready</p>
            <p className="mt-0.5 font-semibold text-[#101828]">
              {dvaInfo.accountNumber} &middot; {dvaInfo.bankName}
            </p>
          </div>
        )}
        {!isPendingReview && dvaInfo?.dvaStatus === "pending" && (
          <p className="relative mt-3 text-xs text-[#0B5A91]">
            Your dedicated receiving account is being finalized by Paystack.
          </p>
        )}

        <button
          type="button"
          onClick={onContinue}
          className="relative mt-6 w-full rounded-xl bg-[#33A7F5] py-3 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 cursor-pointer"
        >
          {isPendingReview ? "Return to Dashboard" : "Continue to Setup Checklist"}
        </button>
      </div>
    </Modal>
  );
}
