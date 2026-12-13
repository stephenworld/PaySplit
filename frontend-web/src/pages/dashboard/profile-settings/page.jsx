import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import CurrencyInput from "../../../components/CurrencyInput";
import Modal from "../../../components/Modal";
import { AuthAlert, AuthSubmitButton } from "../../../components/auth/AuthFormFields";
import ChangePasswordModal from "../../../components/dashboard/profile/ChangePasswordModal";
import ProfileSidebar from "../../../components/dashboard/profile/ProfileSidebar";
import { useAuth } from "../../../context/AuthContext";
import { profileService } from "../../../services/profileService";
import { formatMoneyInput, parseMoneyInput } from "../../../utils/currency";
import { PAYDAY_OPTIONS } from "../dashboardData";

const NOTIFICATION_CHANNELS = [
  { id: "push", label: "Push Notifications" },
  { id: "sms", label: "SMS Alerts" },
  { id: "email", label: "Email Notifications" },
];

const CURRENCY_OPTIONS = ["NGN", "USD", "GBP", "EUR"];
const DIAL_CODES = ["+1", "+234", "+44", "+233", "+254"];

function SwitchToggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 disabled:opacity-60 cursor-pointer ${
        checked ? "bg-[#33A7F5]" : "bg-[#E4E7EC]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-4.5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

export default function Profile() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { dashboardState, refreshDashboard } = useOutletContext();

  const [profileUser, setProfileUser] = useState(dashboardState.user);
  const [salarySource, setSalarySource] = useState(dashboardState.salaryIncome);
  const [notificationPrefs, setNotificationPrefs] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [formState, setFormState] = useState({
    firstName: dashboardState.user.firstName,
    lastName: dashboardState.user.lastName,
    email: dashboardState.user.email,
    dialCode: dashboardState.user.dialCode,
    phone: dashboardState.user.phone,
    employer: dashboardState.salaryIncome.employer,
    currency: dashboardState.salaryIncome.currency,
    monthlySalary: dashboardState.salaryIncome.monthlySalary
      ? formatMoneyInput(dashboardState.salaryIncome.monthlySalary)
      : "",
    expectedPayday: dashboardState.salaryIncome.expectedPayday,
  });

  const [activeChannel, setActiveChannel] = useState("push");
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);
  const [formError, setFormError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportCategory, setSupportCategory] = useState("general");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportError, setSupportError] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);
  const [myTickets, setMyTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closePassword, setClosePassword] = useState("");
  const [closeConfirmText, setCloseConfirmText] = useState("");
  const [closeError, setCloseError] = useState("");
  const [closeBusy, setCloseBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    profileService
      .getProfile()
      .then((res) => {
        if (cancelled) return;
        if (res?.user) setProfileUser(res.user);
        if (res?.salaryIncome) setSalarySource(res.salaryIncome);
        if (res?.notificationPrefs) setNotificationPrefs(res.notificationPrefs);
        if (res?.user && res?.salaryIncome) {
          setFormState({
            firstName: res.user.firstName,
            lastName: res.user.lastName,
            email: res.user.email,
            dialCode: res.user.dialCode,
            phone: res.user.phone,
            employer: res.salaryIncome.employer,
            currency: res.salaryIncome.currency,
            monthlySalary: res.salaryIncome.monthlySalary
              ? formatMoneyInput(res.salaryIncome.monthlySalary)
              : "",
            expectedPayday: res.salaryIncome.expectedPayday,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFormError(err?.message || "Failed to load profile settings.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });

    profileService
      .listMySupportTickets()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.items)) {
          setMyTickets(res.items);
        }
      })
      .catch(() => {
        // Non-blocking support history load
      })
      .finally(() => {
        if (!cancelled) setLoadingTickets(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty =
    formState.firstName !== profileUser.firstName ||
    formState.lastName !== profileUser.lastName ||
    formState.email !== profileUser.email ||
    formState.dialCode !== profileUser.dialCode ||
    formState.phone !== profileUser.phone ||
    formState.employer !== salarySource.employer ||
    formState.currency !== salarySource.currency ||
    parseMoneyInput(formState.monthlySalary) !==
      Number(salarySource.monthlySalary || 0) ||
    formState.expectedPayday !== salarySource.expectedPayday;

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (formError) setFormError("");
    if (statusMessage) setStatusMessage("");
  };

  const handleReset = () => {
    setFormState({
      firstName: profileUser.firstName,
      lastName: profileUser.lastName,
      email: profileUser.email,
      dialCode: profileUser.dialCode,
      phone: profileUser.phone,
      employer: salarySource.employer,
      currency: salarySource.currency,
      monthlySalary: salarySource.monthlySalary
        ? formatMoneyInput(salarySource.monthlySalary)
        : "",
      expectedPayday: salarySource.expectedPayday,
    });
    setFormError("");
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!formState.firstName.trim() || !formState.lastName.trim()) {
      setFormError("First name and last name are required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.email.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }
    const parsedSalary = parseMoneyInput(formState.monthlySalary);
    if (Number.isNaN(parsedSalary) || parsedSalary < 0) {
      setFormError("Monthly salary amount cannot be negative.");
      return;
    }

    setSavingForm(true);
    setFormError("");
    setStatusMessage("");
    try {
      const res = await profileService.updateProfile({
        firstName: formState.firstName.trim(),
        lastName: formState.lastName.trim(),
        email: formState.email.trim(),
        dialCode: formState.dialCode,
        phone: formState.phone.trim(),
        employer: formState.employer.trim(),
        currency: formState.currency,
        monthlySalary: parsedSalary,
        expectedPayday: formState.expectedPayday,
      });
      if (res?.user) setProfileUser(res.user);
      if (res?.salaryIncome) setSalarySource(res.salaryIncome);
      await refreshDashboard();
      setStatusMessage("Profile and salary settings saved.");
    } catch (err) {
      setFormError(err?.message || "Unable to save profile settings.");
    } finally {
      setSavingForm(false);
    }
  };

  const handlePhotoUpload = async (file) => {
    setUploadingPhoto(true);
    setFormError("");
    try {
      const res = await profileService.uploadAvatar(file);
      if (res?.user) setProfileUser(res.user);
      await refreshDashboard();
      setStatusMessage("Profile photo updated.");
    } catch (err) {
      setFormError(err?.message || "Failed to upload profile photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleToggleNotification = async (prefId) => {
    if (!notificationPrefs) return;
    const channelList = notificationPrefs[activeChannel] ?? [];
    const updatedList = channelList.map((item) =>
      item.id === prefId ? { ...item, enabled: !item.enabled } : item,
    );

    setNotificationPrefs((prev) => ({
      ...prev,
      [activeChannel]: updatedList,
    }));
    setSavingNotif(true);
    try {
      const res = await profileService.updateNotifications({
        channel: activeChannel,
        preferences: updatedList,
      });
      if (res?.notificationPrefs) {
        setNotificationPrefs(res.notificationPrefs);
      }
    } catch (err) {
      setFormError(err?.message || "Failed to update notification preferences.");
    } finally {
      setSavingNotif(false);
    }
  };

  const currentChannelPrefs = notificationPrefs?.[activeChannel] ?? [];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 pb-12 sm:px-6 lg:px-10">
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-medium text-[#101828]">
          Profile &amp; Setting
        </h1>
        <nav aria-label="Breadcrumb" className="mt-1 text-xs sm:text-sm">
          <Link to="/dashboard" className="text-[#33A7F5] hover:underline">
            Dashboard
          </Link>
          <span className="mx-2 text-[#98A2B3]">/</span>
          <span className="text-[#667085]">Profile &amp; Setting</span>
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <ProfileSidebar
            user={{ ...profileUser, ...dashboardState.user }}
            sharedPaystackAccount={dashboardState.sharedPaystackAccount}
            wallets={dashboardState.wallets}
            uploadingPhoto={uploadingPhoto}
            onPhotoUpload={handlePhotoUpload}
            onContactSupport={() => {
              setSupportError("");
              setSupportModalOpen(true);
            }}
          />
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
          {formError && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700"
            >
              {formError}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-[#D1E9FF] bg-[#EFF8FF] px-4 py-2.5 text-xs sm:text-sm text-[#0B5A91]"
            >
              {statusMessage}
            </div>
          )}

          <form onSubmit={handleSave} noValidate className="space-y-7">
            <section>
              <h2 className="text-base font-medium text-[#101828]">
                Personal details
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-first-name"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    First name
                  </label>
                  <input
                    id="profile-first-name"
                    type="text"
                    disabled={savingForm}
                    value={formState.firstName}
                    onChange={(e) => handleFieldChange("firstName", e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-last-name"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Last name
                  </label>
                  <input
                    id="profile-last-name"
                    type="text"
                    disabled={savingForm}
                    value={formState.lastName}
                    onChange={(e) => handleFieldChange("lastName", e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-email"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Email address
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    disabled={savingForm}
                    value={formState.email}
                    onChange={(e) => handleFieldChange("email", e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Phone Number
                  </label>
                  <div className="flex overflow-hidden rounded-xl border border-gray-200 transition focus-within:border-[#33A7F5] focus-within:ring-2 focus-within:ring-[#33A7F5]/20">
                    <label className="sr-only" htmlFor="profile-dial-code">
                      Dial code
                    </label>
                    <select
                      id="profile-dial-code"
                      disabled={savingForm}
                      value={formState.dialCode}
                      onChange={(e) =>
                        handleFieldChange("dialCode", e.target.value)
                      }
                      className="border-r border-gray-200 bg-white px-3 py-2.5 text-sm text-[#475467] outline-none cursor-pointer"
                    >
                      {DIAL_CODES.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                    <input
                      id="profile-phone"
                      type="tel"
                      disabled={savingForm}
                      value={formState.phone}
                      onChange={(e) => handleFieldChange("phone", e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm text-[#101828] outline-none"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section>
              <h2 className="text-base font-medium text-[#101828]">
                Salary Income Source
              </h2>

              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="profile-employer"
                    className="mb-1.5 block text-xs text-[#475467]"
                  >
                    Employer
                  </label>
                  <input
                    id="profile-employer"
                    type="text"
                    disabled={savingForm}
                    placeholder="Enter employer name"
                    value={formState.employer}
                    onChange={(e) =>
                      handleFieldChange("employer", e.target.value)
                    }
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-salary"
                      className="mb-1.5 block text-xs text-[#475467]"
                    >
                      Monthly Salary Amount
                    </label>
                    <div className="flex overflow-hidden rounded-xl border border-gray-200 transition focus-within:border-[#33A7F5] focus-within:ring-2 focus-within:ring-[#33A7F5]/20">
                      <label className="sr-only" htmlFor="profile-currency">
                        Currency
                      </label>
                      <select
                        id="profile-currency"
                        disabled={savingForm}
                        value={formState.currency}
                        onChange={(e) =>
                          handleFieldChange("currency", e.target.value)
                        }
                        className="border-r border-gray-200 bg-white px-3 py-2.5 text-sm text-[#475467] outline-none cursor-pointer"
                      >
                        {CURRENCY_OPTIONS.map((currency) => (
                          <option key={currency} value={currency}>
                            {currency}
                          </option>
                        ))}
                      </select>
                      <CurrencyInput
                        id="profile-salary"
                        bare
                        prefix="₦"
                        disabled={savingForm}
                        placeholder="0"
                        value={formState.monthlySalary}
                        onValueChange={(val) =>
                          handleFieldChange("monthlySalary", val)
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-payday"
                      className="mb-1.5 block text-xs text-[#475467]"
                    >
                      Expected Payday Day of Month
                    </label>
                    <select
                      id="profile-payday"
                      disabled={savingForm}
                      value={formState.expectedPayday}
                      onChange={(e) =>
                        handleFieldChange("expectedPayday", e.target.value)
                      }
                      className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
                    >
                      {PAYDAY_OPTIONS.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {isDirty && (
                <div className="mt-4 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2.5 border-t border-[#F2F4F7] pt-4">
                  <button
                    type="button"
                    disabled={savingForm}
                    onClick={handleReset}
                    className="min-h-11 sm:min-h-0 rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingForm}
                    className="min-h-11 sm:min-h-0 rounded-xl bg-[#33A7F5] px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:opacity-60 cursor-pointer"
                  >
                    {savingForm ? "Saving..." : "Save changes"}
                  </button>
                </div>
              )}
            </section>

            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-medium text-[#101828]">
                  Notifications
                </h2>
                <span className="text-[11px] text-[#667085]">
                  Mandatory security, OTP, and KYC compliance emails always deliver.
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Notification channels"
                className="mt-3.5 inline-flex max-w-full overflow-x-auto rounded-xl bg-[#F2F4F7] p-1 no-scrollbar"
              >
                {NOTIFICATION_CHANNELS.map((channel) => {
                  const isActive = activeChannel === channel.id;
                  return (
                    <button
                      key={channel.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveChannel(channel.id)}
                      className={`min-h-10 sm:min-h-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs transition cursor-pointer ${
                        isActive
                          ? "bg-[#E0EFFC] font-medium text-[#0B5A91]"
                          : "text-[#667085] hover:text-[#101828]"
                      }`}
                    >
                      {channel.label}
                    </button>
                  );
                })}
              </div>

              {loadingProfile ? (
                <div className="mt-4 space-y-2.5">
                  <div className="h-9 animate-pulse rounded-lg bg-gray-100" />
                  <div className="h-9 animate-pulse rounded-lg bg-gray-100" />
                </div>
              ) : (
                <div className="mt-4 divide-y divide-[#F2F4F7]">
                  {currentChannelPrefs.map((pref) => (
                    <div
                      key={pref.id}
                      className="flex items-center justify-between gap-4 py-3"
                    >
                      <span className="text-xs sm:text-sm text-[#344054]">
                        {pref.label}
                      </span>
                      <SwitchToggle
                        checked={pref.enabled}
                        disabled={savingNotif}
                        label={pref.label}
                        onChange={() => handleToggleNotification(pref.id)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="text-base font-medium text-[#101828]">Security</h2>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EAECF0] px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-[#101828]">Password</p>
                  <p className="mt-0.5 text-xs text-[#667085]">
                    Last updated {profileUser.passwordLastUpdated}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  className="rounded-xl border border-[#33A7F5]/60 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  {profileUser.hasPassword ? "Change password" : "Set password"}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FECDCA] bg-[#FEF3F2]/40 px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-[#101828]">
                    Close Account
                  </p>
                  <p className="mt-0.5 text-xs text-[#667085]">
                    Permanently deactivate access. Historical transaction and ledger records remain archived.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCloseError("");
                    setClosePassword("");
                    setCloseConfirmText("");
                    setCloseModalOpen(true);
                  }}
                  className="rounded-xl border border-[#F04438]/50 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#B42318] transition hover:bg-[#FEF3F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F04438] cursor-pointer"
                >
                  Close account
                </button>
              </div>
            </section>

            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-medium text-[#101828]">
                  Support Requests
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setSupportError("");
                    setSupportModalOpen(true);
                  }}
                  className="text-xs font-medium text-[#33A7F5] hover:underline cursor-pointer"
                >
                  + New ticket
                </button>
              </div>

              {loadingTickets ? (
                <div className="mt-3 h-16 animate-pulse rounded-xl bg-gray-100" />
              ) : myTickets.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-[#EAECF0] px-4 py-3 text-xs text-[#667085]">
                  No support requests submitted yet. Click &ldquo;Contact support&rdquo; if you need help.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {myTickets.slice(0, 5).map((ticket) => (
                    <div
                      key={ticket.id}
                      className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-4 py-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-[#101828]">
                          <span className="mr-1.5 font-mono text-[11px] text-[#667085]">
                            {ticket.ticketId}
                          </span>
                          {ticket.subject}
                        </p>
                        <span className="inline-flex items-center rounded-full bg-[#EFF8FF] px-2.5 py-0.5 text-[11px] font-medium text-[#0B5A91]">
                          {ticket.statusLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#667085]">
                        {ticket.categoryLabel} &middot; {ticket.createdAt}
                      </p>
                      {ticket.adminResponse && (
                        <div className="mt-2 rounded-lg border border-[#D1E9FF] bg-white px-3 py-2 text-xs text-[#344054]">
                          <span className="font-medium text-[#0B5A91]">Support Reply: </span>
                          {ticket.adminResponse}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </form>
        </div>
      </div>

      <ChangePasswordModal
        isOpen={passwordModalOpen}
        hasPassword={profileUser.hasPassword}
        onClose={() => setPasswordModalOpen(false)}
        onSave={async ({ currentPassword, newPassword }) => {
          const res = await profileService.changePassword({
            currentPassword,
            newPassword,
          });
          setProfileUser((prev) => ({
            ...prev,
            hasPassword: true,
            passwordLastUpdated: res?.passwordLastUpdated || "Just now",
          }));
          setStatusMessage("Your password has been updated.");
        }}
      />

      {supportModalOpen && (
        <Modal
          isOpen={supportModalOpen}
          onClose={() => setSupportModalOpen(false)}
          ariaLabel="Contact PaySplit support"
          className="max-w-[440px] p-6 sm:p-7"
        >
          <h2 className="text-lg font-semibold text-[#101828]">Contact Support</h2>
          <p className="mt-1 text-xs sm:text-sm text-[#667085]">
            Send a message to our support team about onboarding, splits, or transfers.
          </p>
          <AuthAlert variant="error" message={supportError} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (supportSubject.trim().length < 3) {
                setSupportError("Please enter a short subject.");
                return;
              }
              if (supportMessage.trim().length < 10) {
                setSupportError("Please describe your issue (at least 10 characters).");
                return;
              }
              setSupportBusy(true);
              setSupportError("");
              try {
                const res = await profileService.submitSupportRequest({
                  subject: supportSubject.trim(),
                  category: supportCategory,
                  message: supportMessage.trim(),
                });
                if (res?.ticket) {
                  setMyTickets((prev) => [res.ticket, ...prev]);
                }
                setSupportSubject("");
                setSupportCategory("general");
                setSupportMessage("");
                setSupportModalOpen(false);
                setStatusMessage(
                  res?.message || "Support ticket submitted.",
                );
              } catch (err) {
                setSupportError(err?.message || "Unable to submit support request.");
              } finally {
                setSupportBusy(false);
              }
            }}
            noValidate
            className="mt-4 space-y-3.5"
          >
            <div>
              <label htmlFor="support-category" className="mb-1 block text-xs font-medium text-[#344054]">
                Category
              </label>
              <select
                id="support-category"
                disabled={supportBusy}
                value={supportCategory}
                onChange={(e) => setSupportCategory(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-base md:text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              >
                <option value="general">General</option>
                <option value="onboarding">Onboarding &amp; KYC</option>
                <option value="splits">Split Rules</option>
                <option value="transfers">Transfers &amp; Payouts</option>
                <option value="account">Account &amp; Security</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="support-subject" className="mb-1 block text-xs font-medium text-[#344054]">
                Subject
              </label>
              <input
                id="support-subject"
                type="text"
                disabled={supportBusy}
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="e.g., Salary account verification question"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
            <div>
              <label htmlFor="support-message" className="mb-1 block text-xs font-medium text-[#344054]">
                Message
              </label>
              <textarea
                id="support-message"
                rows={4}
                disabled={supportBusy}
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Include relevant transaction references or details..."
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={supportBusy}
                onClick={() => setSupportModalOpen(false)}
                className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <AuthSubmitButton isLoading={supportBusy} loadingText="Sending...">
                Send Request
              </AuthSubmitButton>
            </div>
          </form>
        </Modal>
      )}

      {closeModalOpen && (
        <Modal
          isOpen={closeModalOpen}
          onClose={() => setCloseModalOpen(false)}
          ariaLabel="Close account"
          className="max-w-[440px] p-6 sm:p-7"
        >
          <h2 className="text-lg font-semibold text-[#101828]">Close PaySplit Account</h2>
          <p className="mt-1 text-xs sm:text-sm text-[#667085]">
            Closing your account pauses all active split rules and disables login access. Required financial and ledger records are retained safely.
          </p>
          <AuthAlert variant="error" message={closeError} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (closeConfirmText.trim().toUpperCase() !== "CLOSE") {
                setCloseError('Type "CLOSE" in uppercase to confirm.');
                return;
              }
              if (profileUser.hasPassword && !closePassword) {
                setCloseError("Enter your current password to confirm.");
                return;
              }
              setCloseBusy(true);
              setCloseError("");
              try {
                await profileService.closeAccount({
                  password: closePassword,
                  confirmation: closeConfirmText.trim(),
                });
                setCloseModalOpen(false);
                await logout?.();
                navigate("/", { replace: true });
              } catch (err) {
                setCloseError(err?.message || "Unable to close account.");
              } finally {
                setCloseBusy(false);
              }
            }}
            noValidate
            className="mt-4 space-y-3.5"
          >
            {profileUser.hasPassword && (
              <div>
                <label htmlFor="close-account-password" className="mb-1 block text-xs font-medium text-[#344054]">
                  Current Password
                </label>
                <input
                  id="close-account-password"
                  type="password"
                  disabled={closeBusy}
                  value={closePassword}
                  onChange={(e) => setClosePassword(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                />
              </div>
            )}
            <div>
              <label htmlFor="close-account-confirm" className="mb-1 block text-xs font-medium text-[#344054]">
                Type CLOSE to confirm
              </label>
              <input
                id="close-account-confirm"
                type="text"
                disabled={closeBusy}
                value={closeConfirmText}
                onChange={(e) => setCloseConfirmText(e.target.value)}
                placeholder="CLOSE"
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              />
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={closeBusy}
                onClick={() => setCloseModalOpen(false)}
                className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={closeBusy}
                className="w-full rounded-xl bg-[#D92D20] py-2.5 text-sm font-medium text-white transition hover:bg-[#B42318] disabled:opacity-60 cursor-pointer"
              >
                {closeBusy ? "Closing..." : "Close Account"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
