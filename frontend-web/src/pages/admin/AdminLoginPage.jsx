import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import logo from "../../assets/logo.png";
import Modal from "../../components/Modal";
import {
  AuthAlert,
  AuthField,
  AuthSubmitButton,
  PasswordField,
} from "../../components/auth/AuthFormFields";
import { useAuth } from "../../context/AuthContext";
import { authService } from "../../services/authService";

export default function AdminLoginPage() {
  const { user, isAuthenticated, adminLogin } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const nextPath = searchParams.get("next") || "/admin";
  const expiredNotice =
    searchParams.get("reason") === "expired"
      ? "Your admin session has expired. Please sign in again."
      : "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(expiredNotice);

  // Admin Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetStatus, setResetStatus] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  if (
    isAuthenticated &&
    (user?.role === "admin" || user?.role === "super_admin")
  ) {
    return <Navigate to={nextPath} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await adminLogin({ email: email.trim(), password, remember });
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err?.message || "Invalid administrator credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      setResetError("Please enter your admin email address.");
      return;
    }
    setResetBusy(true);
    setResetError("");
    setResetStatus("");
    try {
      const targetEmail = resetEmail.trim();
      const res = await authService.forgotPassword({ email: targetEmail });
      setResetSent(true);
      setResetStatus(
        res?.message
          ? `${String(res.message).replace(/\.$/, "")} (target: ${targetEmail}).`
          : `If an admin account exists for ${targetEmail}, reset instructions have been sent.`,
      );
    } catch (err) {
      setResetError(err?.message || "Unable to send reset instructions.");
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetConfirm = async (e) => {
    e.preventDefault();
    if (resetCode.trim().length !== 6 || newPassword.length < 8) {
      setResetError("Enter the 6-digit code and a password of at least 8 characters.");
      return;
    }
    setResetBusy(true);
    setResetError("");
    try {
      const res = await authService.resetPassword({
        email: resetEmail.trim(),
        code: resetCode.trim(),
        newPassword,
      });
      setForgotOpen(false);
      setResetSent(false);
      setResetCode("");
      setNewPassword("");
      setError("");
      setEmail(resetEmail.trim());
      setResetStatus(res?.message || "Password updated.");
    } catch (err) {
      setResetError(err?.message || "Unable to reset password.");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-white font-[Inter] text-[#101828]">
      {/* Top Left Brand */}
      <header className="px-6 py-5 sm:px-10">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="PaySplit logo" className="h-7 w-7 object-contain" />
          <span className="text-lg font-semibold tracking-tight text-[#101828]">
            Paysplit
          </span>
        </div>
      </header>

      {/* Centered Login Card */}
      <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center px-5 py-8">
        <div className="text-center">
          <h1 className="text-2xl sm:text-[26px] font-semibold text-[#101828]">
            Welcome back!
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[#667085]">
            Please enter your details, to log in to your account
          </p>
        </div>

        <AuthAlert variant="error" message={error} />

        <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-4">
          <AuthField
            id="admin-login-email"
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            disabled={submitting}
          />

          <PasswordField
            id="admin-login-password"
            label="Password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            disabled={submitting}
          />

          <div className="flex items-center justify-between pt-1 text-xs sm:text-sm">
            <label className="inline-flex items-center gap-2 text-[#475467] cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 accent-[#33A7F5]"
              />
              <span>Remember for 30 days</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setResetEmail(email);
                setResetSent(false);
                setResetError("");
                setResetStatus("");
                setForgotOpen(true);
              }}
              className="font-medium text-[#33A7F5] hover:underline cursor-pointer"
            >
              Forgot password
            </button>
          </div>

          <div className="border-t border-[#F2F4F7] pt-5">
            <AuthSubmitButton isLoading={submitting} loadingText="Signing in...">
              Confirm
            </AuthSubmitButton>
          </div>
        </form>
      </main>

      {/* Footer matching mockup */}
      <footer className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 text-xs text-[#667085] sm:px-10">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-medium text-[#101828]">Paysplit 2026</span>
          <a href="#terms" className="underline underline-offset-2 hover:text-[#101828]">
            Terms of Use
          </a>
          <a href="#privacy" className="underline underline-offset-2 hover:text-[#101828]">
            Privacy Policy
          </a>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium text-[#101828]">English</span>
          <span className="text-[#98A2B3]">United States</span>
        </div>
      </footer>

      {/* Admin Forgot / Reset Password Modal */}
      <Modal
        isOpen={forgotOpen}
        onClose={() => setForgotOpen(false)}
        ariaLabel="Admin password reset"
        className="max-w-[440px] p-6 sm:p-7"
      >
        <h2 className="text-center text-xl font-semibold text-[#101828]">
          {resetSent ? "Enter Reset Code" : "Reset Admin Password"}
        </h2>
        <p className="mt-1 text-center text-xs sm:text-sm text-[#667085]">
          {resetSent ? (
            <>
              Enter the 6-digit code sent to{" "}
              <span className="font-medium text-[#344054]">
                {resetEmail.trim() || "your administrator email"}
              </span>{" "}
              and your new password.
            </>
          ) : (
            "We will send password reset instructions to your administrator email."
          )}
        </p>

        <AuthAlert variant="error" message={resetError} />
        <AuthAlert variant="success" message={resetStatus} />

        {!resetSent ? (
          <form onSubmit={handleForgotSubmit} noValidate className="mt-5 space-y-4">
            <AuthField
              id="admin-reset-email"
              label="Admin Email"
              name="resetEmail"
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="Enter your admin email"
              disabled={resetBusy}
            />
            <AuthSubmitButton isLoading={resetBusy} loadingText="Sending...">
              Send reset code
            </AuthSubmitButton>
          </form>
        ) : (
          <form onSubmit={handleResetConfirm} noValidate className="mt-5 space-y-4">
            <AuthField
              id="admin-reset-code"
              label="6-Digit Code"
              name="resetCode"
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value)}
              placeholder="e.g. 123456"
              disabled={resetBusy}
            />
            <PasswordField
              id="admin-new-password"
              label="New Password"
              name="newPassword"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              disabled={resetBusy}
            />
            <AuthSubmitButton isLoading={resetBusy} loadingText="Updating...">
              Update password
            </AuthSubmitButton>
          </form>
        )}
      </Modal>
    </div>
  );
}
