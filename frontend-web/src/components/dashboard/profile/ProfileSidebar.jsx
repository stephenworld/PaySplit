import { useRef, useState } from "react";
import { Link } from "react-router";
import {
  KYC_STATUS_META,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";

const WALLET_TONES = {
  green: {
    card: "bg-[linear-gradient(90deg,#ECFDF3_0%,#FFFFFF_100%)] border-[#D1FADF]",
    iconBg: "bg-[#16A34A] text-white",
  },
  red: {
    card: "bg-[linear-gradient(90deg,#FFF1EE_0%,#FFFFFF_100%)] border-[#FEE4E2]",
    iconBg: "bg-[#EF4444] text-white",
  },
  purple: {
    card: "bg-[linear-gradient(90deg,#F5F0FF_0%,#FFFFFF_100%)] border-[#E9D7FE]",
    iconBg: "bg-[#7C3AED] text-white",
  },
  blue: {
    card: "bg-[linear-gradient(90deg,#EFF8FF_0%,#FFFFFF_100%)] border-[#D1E9FF]",
    iconBg: "bg-[#33A7F5] text-white",
  },
};

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      title={copied ? "Copied!" : label}
      className="inline-flex items-center gap-1 rounded-md p-1 text-[#344054] transition hover:bg-black/5 cursor-pointer"
    >
      {copied ? (
        <span className="text-[11px] font-medium text-[#12B76A]">Copied</span>
      ) : (
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
        </svg>
      )}
    </button>
  );
}

/**
 * Left column of Profile & Setting: User summary, Account Details, live Wallets, and Support.
 */
export default function ProfileSidebar({
  user,
  sharedPaystackAccount = {},
  wallets = [],
  uploadingPhoto = false,
  onPhotoUpload,
  onContactSupport,
}) {
  const fileInputRef = useRef(null);
  const kycMeta = KYC_STATUS_META[user.kycStatus] || KYC_STATUS_META.not_started;

  const handleFileSelected = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await onPhotoUpload?.(file);
    event.target.value = "";
  };

  return (
    <aside className="space-y-4">
      <section className="rounded-2xl border border-[#E3EFFB] bg-[linear-gradient(180deg,#EAF5FF_0%,#F6FAFF_60%,#FFFFFF_100%)] p-5">
        <div className="flex items-center gap-3.5">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={`${user.firstName} ${user.lastName}`}
              className="h-14 w-14 rounded-full object-cover border border-white shadow-xs"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#1D2939] text-base font-semibold text-white shadow-xs">
              {user.avatarInitials}
            </div>
          )}
          <div>
            <h2 className="text-base sm:text-lg font-medium text-[#101828]">
              {user.firstName} {user.lastName}
            </h2>
            <p className="text-xs text-[#667085]">{user.tier}</p>
          </div>
        </div>

        <dl className="mt-5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#667085]">Account ID:</dt>
            <dd className="inline-flex items-center gap-1 font-medium text-[#101828]">
              <span>{user.accountId}</span>
              <CopyButton value={user.accountId} label="Copy Account ID" />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#667085]">Member since:</dt>
            <dd className="font-medium text-[#101828]">{user.memberSince}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#667085]">KYC Status:</dt>
            <dd>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${kycMeta.tone}`}
              >
                {kycMeta.label}
              </span>
            </dd>
          </div>
        </dl>
        {user.kycStatus !== "approved" && (
          <p className="mt-2.5 text-[11px] text-[#475467]">
            {kycMeta.nextStep}{" "}
            <Link to="/dashboard/onboarding" className="font-medium text-[#33A7F5] hover:underline">
              Continue KYC &rarr;
            </Link>
          </p>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileSelected}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploadingPhoto}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 w-full rounded-xl border border-[#33A7F5]/60 bg-white/70 py-2.5 text-xs sm:text-sm font-medium text-[#33A7F5] transition hover:bg-[#EFF8FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] disabled:opacity-60 cursor-pointer"
        >
          {uploadingPhoto ? "Uploading photo..." : "Change profile photo"}
        </button>
      </section>

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-[#101828]">Receiving Account</h3>
          {sharedPaystackAccount?.dedicatedEnabled && user.dvaStatus && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                user.dvaStatus === "active"
                  ? "border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]"
                  : user.dvaStatus === "pending"
                    ? "border-[#B2DDFF] bg-[#EFF8FF] text-[#0B5A91]"
                    : user.dvaStatus === "failed"
                      ? "border-[#FECDCA] bg-[#FEF3F2] text-[#B42318]"
                      : "border-[#EAECF0] bg-[#F9FAFB] text-[#475467]"
              }`}
            >
              {user.dvaStatus === "active"
                ? "Active"
                : user.dvaStatus === "pending"
                  ? "Pending"
                  : user.dvaStatus === "failed"
                    ? "Action Needed"
                    : "Not Provisioned"}
            </span>
          )}
        </div>
        <div className="mt-3 rounded-xl border border-[#F2F4F7] bg-[#F9FAFB]/70 p-4">
          {user.accountNumber ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#667085]">Account Number:</span>
                <CopyButton
                  value={user.accountNumber}
                  label="Copy Account Number"
                />
              </div>
              <p className="mt-1 text-2xl font-medium tracking-tight text-[#101828]">
                {user.accountNumber}
              </p>

              <dl className="mt-3.5 space-y-2.5 text-xs">
                <div>
                  <dt className="text-[11px] text-[#667085]">Account Name:</dt>
                  <dd className="mt-0.5 font-medium text-[#101828]">
                    {user.dvaAccountName ||
                      (!sharedPaystackAccount?.dedicatedEnabled &&
                        sharedPaystackAccount?.accountName) ||
                      `${user.firstName} ${user.lastName}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#667085]">Bank Name:</dt>
                  <dd className="mt-0.5 font-medium text-[#101828]">
                    {user.bankName || sharedPaystackAccount?.bankName}
                  </dd>
                </div>
              </dl>
            </>
          ) : sharedPaystackAccount?.dedicatedEnabled ? (
            <div className="space-y-1.5 text-xs">
              <p className="font-medium text-[#101828]">
                {user.dvaStatus === "pending"
                  ? "Dedicated Account Provisioning"
                  : user.dvaStatus === "failed"
                    ? "Account Assignment Failed"
                    : "Dedicated Virtual Account"}
              </p>
              <p className="text-[#667085]">
                {user.dvaStatus === "failed"
                  ? user.dvaFailureReason || "Retry generating your receiving account from Dashboard Home."
                  : user.kycStatus === "approved"
                    ? "Generate or refresh your dedicated salary receiving account from Dashboard Home."
                    : "Complete KYC verification to unlock your dedicated PaySplit account number."}
              </p>
              <Link
                to="/dashboard"
                className="mt-1 inline-block font-medium text-[#33A7F5] hover:underline"
              >
                Open Dashboard &rarr;
              </Link>
            </div>
          ) : sharedPaystackAccount?.hasDisplayAccount ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#667085]">Account Number:</span>
                <CopyButton
                  value={sharedPaystackAccount.accountNumber}
                  label="Copy Account Number"
                />
              </div>
              <p className="mt-1 text-2xl font-medium tracking-tight text-[#101828]">
                {sharedPaystackAccount.accountNumber}
              </p>

              <dl className="mt-3.5 space-y-2.5 text-xs">
                <div>
                  <dt className="text-[11px] text-[#667085]">Account Name:</dt>
                  <dd className="mt-0.5 font-medium text-[#101828]">
                    {sharedPaystackAccount.accountName ||
                      `${user.firstName} ${user.lastName}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#667085]">Bank Name:</dt>
                  <dd className="mt-0.5 font-medium text-[#101828]">
                    {sharedPaystackAccount.bankName}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <div className="space-y-1.5 text-xs">
              <p className="font-medium text-[#101828]">
                Shared Paystack Checkout
              </p>
              <p className="text-[#667085]">
                Fund your salary balance directly from Dashboard Home using Paystack Checkout.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
        <h3 className="text-sm font-medium text-[#101828]">Wallets</h3>
        {wallets.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-[#EAECF0] p-4 text-center">
            <p className="text-xs text-[#667085]">No wallets created yet.</p>
            <Link
              to="/dashboard/destinations"
              className="mt-2 inline-block text-xs font-medium text-[#33A7F5] hover:underline"
            >
              Create a wallet &rarr;
            </Link>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {wallets.slice(0, 3).map((wallet) => {
              const tone = WALLET_TONES[wallet.accent] ?? WALLET_TONES.green;
              return (
                <Link
                  key={wallet.id}
                  to="/dashboard/destinations"
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 transition hover:shadow-xs ${tone.card}`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.iconBg}`}
                      aria-hidden="true"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <rect x="3" y="6" width="18" height="13" rx="2" />
                        <path d="M16 12h2" strokeLinecap="round" />
                      </svg>
                    </span>
                    <div>
                      <p className="text-xs font-medium text-[#101828]">
                        {wallet.name}
                      </p>
                      <p className="text-[11px] text-[#667085]">
                        {wallet.category}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#101828]">
                    <span>{formatNaira(wallet.balance, { decimals: 0 })}</span>
                    <span className="text-[#98A2B3]">&rsaquo;</span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#EAECF0] bg-white p-5">
        <h3 className="text-sm font-medium text-[#101828]">Here to help</h3>
        <div className="mt-3 rounded-xl border border-[#F2F4F7] bg-[#F9FAFB]/70 p-3.5">
          <p className="text-xs leading-relaxed text-[#667085]">
            Questions about your account? Our support team is available around
            the clock.
          </p>
          <button
            type="button"
            onClick={onContactSupport}
            className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#33A7F5] hover:underline cursor-pointer"
          >
            <span>Contact support</span>
            <span aria-hidden="true">&rarr;</span>
          </button>
        </div>
      </section>
    </aside>
  );
}
