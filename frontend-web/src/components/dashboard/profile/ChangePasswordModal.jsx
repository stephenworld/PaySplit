import { useState } from "react";
import Modal from "../../Modal";
import {
  AuthAlert,
  AuthSubmitButton,
  PasswordField,
} from "../../auth/AuthFormFields";

/**
 * Modal for setting or updating account password via API.
 */
export default function ChangePasswordModal({
  isOpen,
  hasPassword = true,
  onClose,
  onSave,
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (hasPassword && !currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onSave?.({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onClose?.();
    } catch (err) {
      setError(err?.message || "Unable to update password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={hasPassword ? "Change password" : "Set account password"}
      className="max-w-[440px] p-6 sm:p-7"
    >
      <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
        {hasPassword ? "Change password" : "Set account password"}
      </h2>
      <p className="mt-1 text-xs sm:text-sm text-[#667085]">
        Choose a strong password of at least 8 characters to keep your account
        secure.
      </p>

      <AuthAlert variant="error" message={error} />

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        {hasPassword && (
          <PasswordField
            id="profile-current-password"
            label="Current password"
            name="currentPassword"
            disabled={submitting}
            value={currentPassword}
            onChange={(e) => {
              setCurrentPassword(e.target.value);
              if (error) setError("");
            }}
          />
        )}
        <PasswordField
          id="profile-new-password"
          label="New password"
          name="newPassword"
          autoComplete="new-password"
          disabled={submitting}
          value={newPassword}
          onChange={(e) => {
            setNewPassword(e.target.value);
            if (error) setError("");
          }}
        />
        <PasswordField
          id="profile-confirm-password"
          label="Confirm new password"
          name="confirmPassword"
          autoComplete="new-password"
          disabled={submitting}
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (error) setError("");
          }}
        />

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            Cancel
          </button>
          <AuthSubmitButton isLoading={submitting} loadingText="Updating...">
            {hasPassword ? "Update password" : "Set password"}
          </AuthSubmitButton>
        </div>
      </form>
    </Modal>
  );
}
