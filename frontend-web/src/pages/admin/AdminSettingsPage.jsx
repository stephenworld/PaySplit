import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { adminService } from "../../services/adminService";

export default function AdminSettingsPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [adminProfile, setAdminProfile] = useState(user);
  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName, setLastName] = useState(user?.lastName || "");
  const [dialCode, setDialCode] = useState(user?.dialCode || "+234");
  const [phone, setPhone] = useState(user?.phone || "");

  const [transferFee, setTransferFee] = useState("0");
  const [minPayin, setMinPayin] = useState("1000");
  const [maxPayin, setMaxPayin] = useState("50000000");
  const [requireKyc, setRequireKyc] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminService
      .getSettings()
      .then((res) => {
        if (cancelled) return;
        if (res?.admin) {
          setAdminProfile(res.admin);
          setFirstName(res.admin.firstName || "");
          setLastName(res.admin.lastName || "");
          setDialCode(res.admin.dialCode || "+234");
          setPhone(res.admin.phone || "");
        }
        if (res?.platformSettings) {
          setTransferFee(String(res.platformSettings.transferFeeNgn ?? 0));
          setMinPayin(String(res.platformSettings.minSalaryPayinNgn ?? 1000));
          setMaxPayin(String(res.platformSettings.maxSalaryPayinNgn ?? 50000000));
          setRequireKyc(Boolean(res.platformSettings.requireKycForSplits));
        }
      })
      .catch((err) => {
        if (!cancelled) setErrorMessage(err?.message || "Failed to load admin settings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const res = await adminService.updateSettings({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        dial_code: dialCode.trim(),
        phone: phone.trim(),
        transfer_fee_ngn: Number(transferFee) || 0,
        min_salary_payin_ngn: Number(minPayin) || 1000,
        max_salary_payin_ngn: Number(maxPayin) || 50000000,
        require_kyc_for_splits: requireKyc,
      });
      if (res?.admin) {
        setAdminProfile(res.admin);
        setUser(res.admin);
      }
      setStatusMessage("Admin details and platform limits saved.");
    } catch (err) {
      setErrorMessage(err?.message || "Could not update settings.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      setErrorMessage("Enter your current password and a new password of at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("New password and confirmation do not match.");
      return;
    }

    setSavingPassword(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const res = await adminService.changePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (res?.passwordLastUpdated) {
        setAdminProfile((prev) =>
          prev ? { ...prev, passwordLastUpdated: res.passwordLastUpdated } : prev,
        );
      }
      setStatusMessage("Administrator password updated.");
    } catch (err) {
      setErrorMessage(err?.message || "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate("/admin/login");
  };

  const roleLabel =
    adminProfile?.role === "super_admin" ? "Super Admin" : "Administrator";

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
            Setting
          </h1>
          <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
            <Link to="/admin" className="text-[#33A7F5] hover:underline">
              Dashboard
            </Link>
            <span className="mx-2 text-[#98A2B3]">/</span>
            <span className="text-[#667085]">Setting</span>
          </nav>
        </div>

        <Link
          to="/admin/audit-logs"
          className="inline-flex min-h-11 md:min-h-0 items-center rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50"
        >
          View Audit Trail &rsaquo;
        </Link>
      </div>

      {loading ? (
        <div className="h-96 animate-pulse rounded-3xl bg-gray-200" />
      ) : (
        <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
          {/* Left Sidebar Card matching mockup */}
          <div className="lg:col-span-4 rounded-2xl border border-[#EAECF0] bg-[linear-gradient(180deg,#EBF5FF_0%,#FFFFFF_55%)] p-5 sm:p-6">
            <div className="flex items-center gap-4">
              {adminProfile?.avatarUrl ? (
                <img
                  src={adminProfile.avatarUrl}
                  alt={adminProfile.firstName}
                  className="h-14 w-14 rounded-full object-cover border border-white shadow-xs"
                />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1D2939] text-base font-semibold text-white">
                  {adminProfile?.avatarInitials || "MV"}
                </span>
              )}
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-[#101828]">
                  {adminProfile?.firstName} {adminProfile?.lastName}
                </h2>
                <p className="text-xs text-[#667085]">{roleLabel}</p>
              </div>
            </div>

            <dl className="mt-6 space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#667085]">Account ID:</dt>
                <dd className="truncate font-medium text-[#101828]">
                  {adminProfile?.email}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#667085]">Created:</dt>
                <dd className="font-medium text-[#101828]">
                  {adminProfile?.memberSince || "Active"}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={handleSignOut}
              className="mt-6 min-h-11 w-full rounded-xl border border-[#7AC7FB] bg-white py-2.5 text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] cursor-pointer"
            >
              Sign Out
            </button>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-8 space-y-6 rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
              >
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div
                role="status"
                className="rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
              >
                {statusMessage}
              </div>
            )}

            {/* Personal Details */}
            <form onSubmit={handleSaveDetails} className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-medium text-[#101828]">
                  Personal details
                </h2>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-11 md:min-h-0 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
                >
                  {savingProfile ? "Saving..." : "Save changes"}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-first-name" className="mb-1.5 block text-xs text-[#475467]">
                    First name
                  </label>
                  <input
                    id="admin-first-name"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-last-name" className="mb-1.5 block text-xs text-[#475467]">
                    Last name
                  </label>
                  <input
                    id="admin-last-name"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-email" className="mb-1.5 block text-xs text-[#475467]">
                    Email address
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    disabled
                    value={adminProfile?.email || ""}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-[#667085]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-phone" className="mb-1.5 block text-xs text-[#475467]">
                    Phone Number
                  </label>
                  <div className="flex overflow-hidden rounded-xl border border-gray-200">
                    <select
                      aria-label="Dial code"
                      value={dialCode}
                      onChange={(e) => setDialCode(e.target.value)}
                      className="border-r border-gray-200 bg-white px-2.5 py-2.5 text-sm text-[#344054] outline-none"
                    >
                      <option value="+234">+234</option>
                      <option value="+1">+1</option>
                      <option value="+44">+44</option>
                      <option value="+233">+233</option>
                    </select>
                    <input
                      id="admin-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="345 567 4567"
                      className="w-full px-3 py-2.5 text-sm text-[#101828] outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Platform Fee & Limit Controls (PRD §2 / Audit Controls) */}
              <div className="border-t border-[#F2F4F7] pt-5">
                <h3 className="text-sm font-medium text-[#101828]">
                  Platform Limits &amp; Risk Controls
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="platform-fee" className="mb-1.5 block text-xs text-[#475467]">
                      Transfer Fee (NGN)
                    </label>
                    <input
                      id="platform-fee"
                      type="number"
                      min="0"
                      value={transferFee}
                      onChange={(e) => setTransferFee(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                    />
                  </div>
                  <div>
                    <label htmlFor="platform-min" className="mb-1.5 block text-xs text-[#475467]">
                      Min Salary Pay-in (NGN)
                    </label>
                    <input
                      id="platform-min"
                      type="number"
                      min="1"
                      value={minPayin}
                      onChange={(e) => setMinPayin(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                    />
                  </div>
                  <div>
                    <label htmlFor="platform-max" className="mb-1.5 block text-xs text-[#475467]">
                      Max Salary Pay-in (NGN)
                    </label>
                    <input
                      id="platform-max"
                      type="number"
                      min="1"
                      value={maxPayin}
                      onChange={(e) => setMaxPayin(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                    />
                  </div>
                </div>

                <label className="mt-3 inline-flex items-center gap-2 text-xs sm:text-sm text-[#344054] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireKyc}
                    onChange={(e) => setRequireKyc(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 accent-[#33A7F5]"
                  />
                  <span>Require approved KYC verification before salary pay-ins and split execution</span>
                </label>
              </div>
            </form>

            {/* Security Section matching mockup */}
            <form onSubmit={handlePasswordChange} className="border-t border-[#F2F4F7] pt-5 space-y-4">
              <div>
                <h2 className="text-base font-medium text-[#101828]">Security</h2>
                <p className="mt-1 text-xs text-[#667085]">
                  Password &middot; Last updated {adminProfile?.passwordLastUpdated || "—"}
                </p>
              </div>

              <div>
                <label htmlFor="admin-current-pw" className="mb-1.5 block text-xs text-[#475467]">
                  Current Password
                </label>
                <input
                  id="admin-current-pw"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-new-pw" className="mb-1.5 block text-xs text-[#475467]">
                    New Password
                  </label>
                  <input
                    id="admin-new-pw"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-confirm-pw" className="mb-1.5 block text-xs text-[#475467]">
                    Confirm New Password
                  </label>
                  <input
                    id="admin-confirm-pw"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none focus:border-[#33A7F5]"
                  />
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="min-h-11 md:min-h-0 rounded-xl border border-[#7AC7FB] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] disabled:opacity-60 cursor-pointer"
                >
                  {savingPassword ? "Updating..." : "Change password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
