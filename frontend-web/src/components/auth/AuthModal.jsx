import { useEffect, useId, useRef, useState } from "react";
import Modal from "../Modal";
import {
  AuthAlert,
  AuthField,
  AuthSubmitButton,
  OtpInput,
  PasswordField,
} from "./AuthFormFields";

/**
 * @typedef {"login" | "signup" | "forgot-password" | "verify" | "welcome"} AuthMode
 */

/**
 * @typedef {object} AuthFormData
 * @property {string} firstName
 * @property {string} lastName
 * @property {string} email
 * @property {string} password
 * @property {boolean} remember
 */

/**
 * @typedef {object} AuthModalProps
 * @property {boolean} [isOpen=true]
 * @property {AuthMode} [initialMode="login"]
 * @property {AuthMode} [mode] Controlled active mode
 * @property {(mode: AuthMode) => void} [onModeChange]
 * @property {() => void} [onClose]
 * @property {(values: { email: string, password: string, remember: boolean }) => Promise<unknown> | unknown} [onLogin]
 * @property {(values: { firstName: string, lastName: string, email: string }) => Promise<{ requiresVerification?: boolean } | unknown> | unknown} [onSignup]
 * @property {(values: { email: string }) => Promise<unknown> | unknown} [onForgotPassword]
 * @property {(values: { email: string, code: string, newPassword: string }) => Promise<unknown> | unknown} [onResetPassword]
 * @property {(values: { code: string, email: string }) => Promise<unknown> | unknown} [onVerifyOtp]
 * @property {(values: { email: string }) => Promise<unknown> | unknown} [onResendOtp]
 * @property {(payload: { mode: AuthMode, data: unknown, formData: AuthFormData }) => void} [onSuccess]
 * @property {string} [brandName]
 * @property {import("react").ReactNode} [logo]
 * @property {import("react").ReactNode | ((ctx: { mode: AuthMode, setMode: (next: AuthMode) => void }) => import("react").ReactNode)} [footer]
 * @property {(ctx: { formData: AuthFormData, authResult: unknown, onClose?: () => void, setMode: (next: AuthMode) => void }) => import("react").ReactNode} [renderWelcome]
 * @property {string} [welcomeClassName="max-w-[540px] p-6 sm:p-8"]
 * @property {import("react").ReactNode} [children]
 * @property {boolean} [showWelcome=true]
 * @property {string} [error]
 * @property {boolean} [isLoading=false]
 * @property {boolean} [closeOnBackdropClick=true]
 * @property {boolean} [closeOnEscape=true]
 */

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 30;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY_OTP = () => Array.from({ length: OTP_LENGTH }, () => "");

const PASSWORD_RULES = [
  { id: "len", label: "8+ characters", test: (v) => v.length >= 8 },
  { id: "case", label: "Upper & lowercase", test: (v) => /[A-Z]/.test(v) && /[a-z]/.test(v) },
  { id: "num", label: "Number", test: (v) => /\d/.test(v) },
];

function getPasswordValidationError(value) {
  if (!PASSWORD_RULES.every((rule) => rule.test(value))) {
    return "Password must be at least 8 characters with uppercase, lowercase, and a number.";
  }
  return "";
}

function isValidEmail(value) {
  return EMAIL_REGEX.test(value.trim());
}

function getErrorMessage(err, fallback) {
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object" && "message" in err && err.message) {
    return String(err.message);
  }
  return fallback;
}

/**
 * Reusable authentication modal supporting Login, Sign Up, Forgot Password,
 * OTP verification, and an extensible Welcome/Success step.
 *
 * @param {AuthModalProps} props
 */
export default function AuthModal({
  isOpen = true,
  initialMode = "login",
  mode: controlledMode,
  onModeChange,
  onClose,
  onLogin,
  onSignup,
  onForgotPassword,
  onResetPassword,
  onVerifyOtp,
  onResendOtp,
  onSuccess,
  brandName,
  logo,
  footer,
  renderWelcome,
  welcomeClassName = "max-w-[540px] p-6 sm:p-8",
  children,
  showWelcome = true,
  error: externalError,
  isLoading: externalLoading = false,
  closeOnBackdropClick = true,
  closeOnEscape = true,
}) {
  const [internalMode, setInternalMode] = useState(initialMode);
  const [previousMode, setPreviousMode] = useState("signup");

  const activeMode = controlledMode ?? internalMode;
  const titleId = useId();

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    resetCode: "",
    newPassword: "",
    remember: false,
  });
  const [otp, setOtp] = useState(EMPTY_OTP);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [authResult, setAuthResult] = useState(null);

  const loginEmailRef = useRef(null);
  const signupFirstNameRef = useRef(null);
  const forgotEmailRef = useRef(null);
  const verifyFirstDigitRef = useRef(null);

  const busy = submitting || externalLoading;
  const activeError = externalError || formError;

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const frame = window.requestAnimationFrame(() => {
      if (activeMode === "login") {
        loginEmailRef.current?.focus();
      } else if (activeMode === "signup") {
        signupFirstNameRef.current?.focus();
      } else if (activeMode === "forgot-password" && !forgotSent) {
        forgotEmailRef.current?.focus();
      } else if (activeMode === "verify") {
        verifyFirstDigitRef.current?.focus();
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, activeMode, forgotSent]);

  const switchMode = (nextMode) => {
    if (nextMode !== activeMode) {
      setPreviousMode(activeMode);
    }
    setFieldErrors({});
    setFormError("");
    setStatusMessage("");
    setForgotSent(false);
    if (controlledMode === undefined) {
      setInternalMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const handleFieldChange = (event) => {
    const { name, value, type, checked } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    if (formError) setFormError("");
  };

  const handleOtpChange = (nextDigits) => {
    setOtp(nextDigits);
    if (fieldErrors.otp) {
      setFieldErrors((prev) => ({ ...prev, otp: undefined }));
    }
    if (formError) setFormError("");
  };

  const runAsyncAction = async (action, fallbackMessage) => {
    setSubmitting(true);
    setFormError("");
    setStatusMessage("");
    try {
      const result = action ? await action() : undefined;
      if (
        result &&
        typeof result === "object" &&
        "error" in result &&
        result.error
      ) {
        setFormError(String(result.error));
        return { ok: false, data: result };
      }
      return { ok: true, data: result };
    } catch (err) {
      setFormError(getErrorMessage(err, fallbackMessage));
      return { ok: false, data: null };
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!isValidEmail(formData.email)) {
      errors.email = "Please enter a valid email address.";
    }
    if (!formData.password) {
      errors.password = "Please enter your password.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const { ok, data } = await runAsyncAction(
      () =>
        onLogin?.({
          email: formData.email.trim(),
          password: formData.password,
          remember: formData.remember,
        }),
      "Unable to sign in. Please check your credentials and try again.",
    );
    if (!ok) return;

    setAuthResult(data);
    if (onSuccess) {
      onSuccess({ mode: "login", data, formData });
    } else {
      onClose?.();
    }
  };

  const handleSignupSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!formData.firstName.trim()) {
      errors.firstName = "First name is required.";
    }
    if (!formData.lastName.trim()) {
      errors.lastName = "Last name is required.";
    }
    if (!isValidEmail(formData.email)) {
      errors.email = "Please enter a valid email address.";
    }
    const passwordErr = getPasswordValidationError(formData.password);
    if (passwordErr) {
      errors.password = passwordErr;
    }
    if (!formData.confirmPassword) {
      errors.confirmPassword = "Please confirm your password.";
    } else if (formData.confirmPassword !== formData.password) {
      errors.confirmPassword = "Passwords do not match.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const { ok, data } = await runAsyncAction(
      () =>
        onSignup?.({
          firstName: formData.firstName.trim(),
          lastName: formData.lastName.trim(),
          email: formData.email.trim(),
          password: formData.password,
        }),
      "Unable to create your account right now. Please try again.",
    );
    if (!ok) return;

    setAuthResult(data);
    const requiresVerification =
      data &&
      typeof data === "object" &&
      "requiresVerification" in data &&
      data.requiresVerification === false
        ? false
        : true;

    if (requiresVerification) {
      setOtp(EMPTY_OTP());
      switchMode("verify");
      if (data && typeof data === "object" && data.message) {
        setStatusMessage(String(data.message));
      }
      return;
    }

    onSuccess?.({ mode: "signup", data, formData });
    if (showWelcome) {
      switchMode("welcome");
    } else if (!onSuccess) {
      onClose?.();
    }
  };

  const handleForgotPasswordSubmit = async (event) => {
    event.preventDefault();
    if (!isValidEmail(formData.email)) {
      setFieldErrors({ email: "Please enter a valid email address." });
      return;
    }

    const { ok, data } = await runAsyncAction(
      () => onForgotPassword?.({ email: formData.email.trim() }),
      "Unable to send reset instructions. Please try again.",
    );
    if (!ok) return;

    const targetEmail = formData.email.trim();
    setForgotSent(true);
    setStatusMessage(
      `If an account exists for ${targetEmail}, a 6-digit reset code has been sent to ${targetEmail}.`,
    );
    onSuccess?.({ mode: "forgot-password", data, formData });
  };

  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (formData.resetCode.trim().length !== OTP_LENGTH) {
      errors.resetCode = `Enter the ${OTP_LENGTH}-digit reset code.`;
    }
    const newPasswordErr = getPasswordValidationError(formData.newPassword);
    if (newPasswordErr) {
      errors.newPassword = newPasswordErr;
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const { ok } = await runAsyncAction(
      () =>
        onResetPassword?.({
          email: formData.email.trim(),
          code: formData.resetCode.trim(),
          newPassword: formData.newPassword,
        }),
      "Unable to reset password. Please check your code and try again.",
    );
    if (!ok) return;

    switchMode("login");
    setStatusMessage("Password updated. Sign in with your new password.");
  };

  const handleVerifySubmit = async (event) => {
    event.preventDefault();
    const code = otp.join("");
    if (code.length < OTP_LENGTH) {
      setFieldErrors({ otp: `Please enter all ${OTP_LENGTH} digits.` });
      return;
    }

    const { ok, data } = await runAsyncAction(
      () => onVerifyOtp?.({ code, email: formData.email.trim() }),
      "Invalid verification code. Please try again.",
    );
    if (!ok) return;

    setAuthResult(data);
    onSuccess?.({ mode: "verify", data, formData });
    if (showWelcome) {
      switchMode("welcome");
    } else if (!onSuccess) {
      onClose?.();
    }
  };

  const handleResendOtp = async () => {
    if (busy || resendCooldown > 0) return;

    const { ok, data } = await runAsyncAction(
      () => onResendOtp?.({ email: formData.email.trim() }),
      "Could not resend verification code. Please try again.",
    );
    if (!ok) return;

    setOtp(EMPTY_OTP());
    setFieldErrors({});
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    const targetEmail = registrationEmail || "your registration email";
    setStatusMessage(
      data && typeof data === "object" && data.message
        ? `${String(data.message).replace(/\.$/, "")} (sent to ${targetEmail}).`
        : `A new 6-digit verification code has been sent to ${targetEmail}.`,
    );
    verifyFirstDigitRef.current?.focus();
  };

  const registrationEmail =
    formData.email.trim() ||
    authResult?.user?.email ||
    authResult?.email ||
    "";
  const displayName = formData.firstName.trim() || "there";
  const modalWidthClass =
    activeMode === "welcome"
      ? welcomeClassName
      : "max-w-130 p-6 sm:p-8";

  const resolvedFooter =
    typeof footer === "function"
      ? footer({ mode: activeMode, setMode: switchMode })
      : footer;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnBackdropClick={closeOnBackdropClick}
      closeOnEscape={closeOnEscape}
      showCloseButton={activeMode !== "welcome"}
      ariaLabelledBy={titleId}
      className={modalWidthClass}
    >
      {activeMode !== "welcome" && logo && (
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center">
          {logo}
        </div>
      )}

      {/* LOGIN */}
      {activeMode === "login" && (
        <div>
          <h2
            id={titleId}
            className="text-center text-xl sm:text-[22px] font-semibold text-[#101828]"
          >
            Welcome back!
          </h2>
          <p className="mt-1 text-center text-xs sm:text-sm text-[#667085]">
            Please enter your details, to log in to your account
          </p>

          <AuthAlert variant="error" message={activeError} />
          <AuthAlert variant="success" message={statusMessage} />

          <form onSubmit={handleLoginSubmit} noValidate className="mt-6 space-y-4">
            <AuthField
              id="auth-login-email"
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              value={formData.email}
              onChange={handleFieldChange}
              placeholder="Enter your email"
              error={fieldErrors.email}
              disabled={busy}
              inputRef={loginEmailRef}
            />

            <PasswordField
              id="auth-login-password"
              label="Password"
              name="password"
              autoComplete="current-password"
              placeholder="******"
              value={formData.password}
              onChange={handleFieldChange}
              error={fieldErrors.password}
              disabled={busy}
            />

            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <label className="inline-flex items-center gap-2 text-[#344054] cursor-pointer">
                <input
                  type="checkbox"
                  name="remember"
                  checked={formData.remember}
                  onChange={handleFieldChange}
                  disabled={busy}
                  className="h-4 w-4 rounded border-gray-300 accent-[#33A7F5]"
                />
                <span>Remember for 30 days</span>
              </label>
              <button
                type="button"
                onClick={() => switchMode("forgot-password")}
                disabled={busy}
                className="font-medium text-[#33A7F5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded cursor-pointer"
              >
                Forgot password
              </button>
            </div>

            <AuthSubmitButton isLoading={busy} loadingText="Signing in...">
              Confirm
            </AuthSubmitButton>
          </form>

          {children}

          <p className="mt-5 text-center text-xs sm:text-sm text-[#667085]">
            Don&apos;t have an account?{" "}
            <button
              type="button"
              onClick={() => switchMode("signup")}
              disabled={busy}
              className="font-medium text-[#33A7F5] underline underline-offset-2 hover:text-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded cursor-pointer"
            >
              Create One
            </button>
          </p>

          {resolvedFooter}
        </div>
      )}

      {/* SIGN UP */}
      {activeMode === "signup" && (
        <div>
          <h2
            id={titleId}
            className="text-center text-xl sm:text-[22px] font-semibold text-[#101828]"
          >
            Create an account
          </h2>
          <p className="mt-1 text-center text-xs sm:text-sm text-[#667085]">
            Enter your email to create account
          </p>

          <AuthAlert variant="error" message={activeError} />
          <AuthAlert variant="success" message={statusMessage} />

          <form onSubmit={handleSignupSubmit} noValidate className="mt-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <AuthField
                id="auth-signup-first-name"
                label="First Name"
                name="firstName"
                autoComplete="given-name"
                value={formData.firstName}
                onChange={handleFieldChange}
                placeholder="Enter first name"
                error={fieldErrors.firstName}
                disabled={busy}
                inputRef={signupFirstNameRef}
              />

              <AuthField
                id="auth-signup-last-name"
                label="Last Name"
                name="lastName"
                autoComplete="family-name"
                value={formData.lastName}
                onChange={handleFieldChange}
                placeholder="Enter last name"
                error={fieldErrors.lastName}
                disabled={busy}
              />
            </div>

            <AuthField
              id="auth-signup-email"
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              value={formData.email}
              onChange={handleFieldChange}
              placeholder="Enter your email address"
              error={fieldErrors.email}
              disabled={busy}
            />

            <div>
              <PasswordField
                id="auth-signup-password"
                label="Password"
                name="password"
                autoComplete="new-password"
                placeholder="Create a strong password"
                value={formData.password}
                onChange={handleFieldChange}
                error={fieldErrors.password}
                disabled={busy}
              />
              <div className="mt-1.5 flex flex-wrap gap-2">
                {PASSWORD_RULES.map((rule) => {
                  const passed = rule.test(formData.password);
                  return (
                    <span
                      key={rule.id}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                        passed
                          ? "bg-[#ECFDF3] text-[#027A48]"
                          : "bg-[#F2F4F7] text-[#667085]"
                      }`}
                    >
                      <span aria-hidden="true">{passed ? "✓" : "•"}</span>
                      <span>{rule.label}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            <PasswordField
              id="auth-signup-confirm-password"
              label="Confirm password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={formData.confirmPassword}
              onChange={handleFieldChange}
              error={fieldErrors.confirmPassword}
              disabled={busy}
            />

            <AuthSubmitButton isLoading={busy} loadingText="Creating account...">
              Confirm
            </AuthSubmitButton>
          </form>

          {children}

          <p className="mt-5 text-center text-xs sm:text-sm text-[#667085]">
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => switchMode("login")}
              disabled={busy}
              className="font-medium text-[#33A7F5] underline underline-offset-2 hover:text-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded cursor-pointer"
            >
              Sign in
            </button>
          </p>

          {resolvedFooter}
        </div>
      )}

      {/* FORGOT PASSWORD */}
      {activeMode === "forgot-password" && (
        <div>
          <h2
            id={titleId}
            className="text-center text-xl sm:text-2xl font-semibold text-[#101828]"
          >
            {forgotSent ? "Check your email" : "Forgot password?"}
          </h2>
          <p className="mt-1 text-center text-xs sm:text-sm text-[#667085]">
            {forgotSent ? (
              <>
                Follow the instructions sent to{" "}
                <span className="font-medium text-[#344054]">
                  {registrationEmail || "your registration email"}
                </span>
                .
              </>
            ) : (
              "No worries, we'll send you reset instructions."
            )}
          </p>

          <AuthAlert variant="error" message={activeError} />
          <AuthAlert variant="success" message={statusMessage} />

          {!forgotSent ? (
            <form
              onSubmit={handleForgotPasswordSubmit}
              noValidate
              className="mt-6 space-y-4"
            >
              <AuthField
                id="auth-forgot-email"
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleFieldChange}
                placeholder="Enter your email"
                error={fieldErrors.email}
                disabled={busy}
                inputRef={forgotEmailRef}
              />

              <AuthSubmitButton
                isLoading={busy}
                loadingText="Sending instructions..."
              >
                Reset password
              </AuthSubmitButton>
            </form>
          ) : onResetPassword ? (
            <form
              onSubmit={handleResetPasswordSubmit}
              noValidate
              className="mt-6 space-y-4"
            >
              <AuthField
                id="auth-reset-code"
                label="6-Digit Reset Code"
                name="resetCode"
                value={formData.resetCode}
                onChange={handleFieldChange}
                placeholder="Enter 6-digit code"
                error={fieldErrors.resetCode}
                disabled={busy}
              />

              <PasswordField
                id="auth-reset-new-password"
                label="New Password"
                name="newPassword"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={formData.newPassword}
                onChange={handleFieldChange}
                error={fieldErrors.newPassword}
                disabled={busy}
              />

              <AuthSubmitButton
                isLoading={busy}
                loadingText="Updating password..."
              >
                Update password
              </AuthSubmitButton>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="w-full rounded-lg border border-gray-200 bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="w-full rounded-lg bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
              >
                Back to sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotSent(false);
                  setStatusMessage("");
                }}
                className="w-full rounded-lg border border-gray-200 bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Try a different email
              </button>
            </div>
          )}

          {!forgotSent && (
            <p className="mt-5 text-center text-xs sm:text-sm text-[#667085]">
              <button
                type="button"
                onClick={() => switchMode("login")}
                disabled={busy}
                className="inline-flex items-center gap-1.5 font-medium text-[#33A7F5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded cursor-pointer"
              >
                <span aria-hidden="true">&larr;</span>
                <span>Back to sign in</span>
              </button>
            </p>
          )}

          {resolvedFooter}
        </div>
      )}

      {/* OTP VERIFICATION */}
      {activeMode === "verify" && (
        <div>
          <h2
            id={titleId}
            className="text-center text-xl sm:text-2xl font-semibold text-[#101828]"
          >
            Please check your email
          </h2>
          <p className="mt-1 text-center text-xs sm:text-sm text-[#667085]">
            We&apos;ve sent a code to{" "}
            <span className="font-medium text-[#344054]">
              {registrationEmail || "your registration email"}
            </span>
          </p>

          <AuthAlert variant="error" message={activeError} />
          <AuthAlert variant="success" message={statusMessage} />

          <form onSubmit={handleVerifySubmit} noValidate className="mt-6">
            <OtpInput
              length={OTP_LENGTH}
              digits={otp}
              onChange={handleOtpChange}
              disabled={busy}
              error={fieldErrors.otp}
              firstInputRef={verifyFirstDigitRef}
            />

            <p className="mt-4 text-center text-xs text-[#667085]">
              Didn&apos;t get a code?{" "}
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={busy || resendCooldown > 0}
                className="font-medium text-[#344054] underline underline-offset-2 hover:text-[#33A7F5] disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
              >
                {resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : "Click to resend."}
              </button>
            </p>

            <AuthSubmitButton
              isLoading={busy}
              loadingText="Verifying..."
              className="mt-6"
            >
              Verify email
            </AuthSubmitButton>
          </form>

          <p className="mt-4 text-center text-xs text-[#667085]">
            <button
              type="button"
              onClick={() =>
                switchMode(previousMode === "signup" ? "signup" : "login")
              }
              disabled={busy}
              className="inline-flex items-center gap-1 font-medium text-[#667085] hover:text-[#33A7F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] rounded cursor-pointer"
            >
              <span aria-hidden="true">&larr;</span>
              <span>
                {previousMode === "signup"
                  ? "Change email or details"
                  : "Back to sign in"}
              </span>
            </button>
          </p>

          {resolvedFooter}
        </div>
      )}

      {/* WELCOME / SUCCESS */}
      {activeMode === "welcome" &&
        (renderWelcome ? (
          renderWelcome({
            titleId,
            formData,
            authResult,
            onClose,
            setMode: switchMode,
          })
        ) : (
          <div className="text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,#64C5FF,#1D8FE1)] text-white shadow-lg shadow-[#33A7F5]/30">
              <svg
                className="h-8 w-8"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.75}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h2
              id={titleId}
              className="text-xl sm:text-2xl font-semibold text-[#101828]"
            >
              Welcome{brandName ? ` to ${brandName}` : ""}, {displayName}!
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs sm:text-sm leading-relaxed text-[#667085]">
              Your account has been verified and is ready to use.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-lg bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
            >
              Continue
            </button>
          </div>
        ))}
    </Modal>
  );
}
