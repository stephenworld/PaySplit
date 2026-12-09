import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import ChangePasswordModal from "../../../components/dashboard/profile/ChangePasswordModal";
import ProfileSidebar from "../../../components/dashboard/profile/ProfileSidebar";

const NOTIFICATION_CHANNELS = [
  { id: "push", label: "Push Notifications" },
  { id: "sms", label: "SMS Alerts" },
  { id: "email", label: "Email Notifications" },
];

const PAYDAY_OPTIONS = [
  "1st",
  "5th",
  "15th",
  "20th",
  "25th",
  "28th",
  "30th",
];

const CURRENCY_OPTIONS = ["NGN", "USD", "GBP", "EUR"];
const DIAL_CODES = ["+1", "+234", "+44", "+233", "+254"];

function SwitchToggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] focus-visible:ring-offset-2 cursor-pointer ${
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
  const {
    dashboardState,
    updateProfile,
    toggleNotificationPref,
  } = useOutletContext();

  const { user, salaryIncome, notificationPrefs } = dashboardState;

  const [formState, setFormState] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    dialCode: user.dialCode,
    phone: user.phone,
    employer: salaryIncome.employer,
    currency: salaryIncome.currency,
    monthlySalary: String(salaryIncome.monthlySalary),
    expectedPayday: salaryIncome.expectedPayday,
  });
  const [activeChannel, setActiveChannel] = useState("push");
  const [formError, setFormError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const isDirty =
    formState.firstName !== user.firstName ||
    formState.lastName !== user.lastName ||
    formState.email !== user.email ||
    formState.dialCode !== user.dialCode ||
    formState.phone !== user.phone ||
    formState.employer !== salaryIncome.employer ||
    formState.currency !== salaryIncome.currency ||
    Number(formState.monthlySalary) !== salaryIncome.monthlySalary ||
    formState.expectedPayday !== salaryIncome.expectedPayday;

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (formError) setFormError("");
    if (statusMessage) setStatusMessage("");
  };

  const handleReset = () => {
    setFormState({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      dialCode: user.dialCode,
      phone: user.phone,
      employer: salaryIncome.employer,
      currency: salaryIncome.currency,
      monthlySalary: String(salaryIncome.monthlySalary),
      expectedPayday: salaryIncome.expectedPayday,
    });
    setFormError("");
  };

  const handleSave = (event) => {
    event.preventDefault();
    if (!formState.firstName.trim() || !formState.lastName.trim()) {
      setFormError("First name and last name are required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.email.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }
    const parsedSalary = Number(formState.monthlySalary.replace(/,/g, ""));
    if (Number.isNaN(parsedSalary) || parsedSalary <= 0) {
      setFormError("Monthly salary amount must be greater than zero.");
      return;
    }

    updateProfile({
      userUpdates: {
        firstName: formState.firstName.trim(),
        lastName: formState.lastName.trim(),
        email: formState.email.trim(),
        dialCode: formState.dialCode,
        phone: formState.phone.trim(),
      },
      salaryUpdates: {
        employer: formState.employer.trim(),
        currency: formState.currency,
        monthlySalary: parsedSalary,
        expectedPayday: formState.expectedPayday,
      },
    });
    setFormError("");
    setStatusMessage("Profile and salary settings saved.");
  };

  const currentChannelPrefs = notificationPrefs[activeChannel] ?? [];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 pb-12 sm:px-6 lg:px-10">
      {/* Header & Breadcrumb */}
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

      {/* Main Two-Column Container */}
      <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#EAECF0] bg-white p-4 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <ProfileSidebar
            user={user}
            onPhotoChange={(avatarUrl) => {
              updateProfile({ userUpdates: { avatarUrl } });
              setStatusMessage("Profile photo updated.");
            }}
            onContactSupport={() =>
              setStatusMessage(
                "Support request channel opened — typical response time is under 5 minutes.",
              )
            }
          />
        </div>

        {/* Right Form Panel */}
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
            {/* Personal Details */}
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
                      value={formState.phone}
                      onChange={(e) => handleFieldChange("phone", e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm text-[#101828] outline-none"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Salary Income Source */}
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
                      <div className="flex w-full items-center px-3.5">
                        <span className="mr-1 text-sm text-[#667085]">₦</span>
                        <input
                          id="profile-salary"
                          type="number"
                          min="0"
                          value={formState.monthlySalary}
                          onChange={(e) =>
                            handleFieldChange("monthlySalary", e.target.value)
                          }
                          className="w-full py-2.5 text-sm text-[#101828] outline-none"
                        />
                      </div>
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
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#F2F4F7] pt-4">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="rounded-xl border border-[#D0D5DD] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#33A7F5] px-4 py-2 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
                  >
                    Save changes
                  </button>
                </div>
              )}
            </section>

            {/* Notifications */}
            <section>
              <h2 className="text-base font-medium text-[#101828]">
                Notifications
              </h2>

              <div
                role="tablist"
                aria-label="Notification channels"
                className="mt-3.5 inline-flex flex-wrap rounded-xl bg-[#F2F4F7] p-1"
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
                      className={`rounded-lg px-3 py-1.5 text-xs transition cursor-pointer ${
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
                      label={pref.label}
                      onChange={() =>
                        toggleNotificationPref(activeChannel, pref.id)
                      }
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Security */}
            <section>
              <h2 className="text-base font-medium text-[#101828]">Security</h2>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EAECF0] px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-[#101828]">Password</p>
                  <p className="mt-0.5 text-xs text-[#667085]">
                    Last updated {user.passwordLastUpdated}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  className="rounded-xl border border-[#33A7F5]/60 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
                >
                  Change password
                </button>
              </div>
            </section>
          </form>
        </div>
      </div>

      <ChangePasswordModal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        onSave={() => {
          updateProfile({
            userUpdates: { passwordLastUpdated: "Just now" },
          });
          setStatusMessage("Your password has been updated.");
        }}
      />
    </div>
  );
}
