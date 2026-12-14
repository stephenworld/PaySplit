import { useState } from "react";
import CurrencyInput from "../CurrencyInput";
import Modal from "../Modal";
import { AuthAlert } from "../auth/AuthFormFields";
import {
  WALLET_ACCENT_OPTIONS,
  findDuplicateWallet,
  normalizeWalletName,
} from "../../pages/dashboard/dashboardData";
import { formatMoneyInput, parseMoneyInput } from "../../utils/currency";

const WALLET_CATEGORIES = [
  "Savings",
  "Emergency",
  "Rent",
  "Bills",
  "Education",
  "Travel",
  "Investment",
  "Other",
];

/**
 * Reusable modal for creating or editing a PaySplit allocation wallet.
 */
export default function CreateWalletModal({
  isOpen,
  initialWallet,
  existingWallets = [],
  onClose,
  onCreate,
  onCreateAndRule,
}) {
  const isEditing = Boolean(initialWallet);

  const [name, setName] = useState(initialWallet?.name ?? "");
  const [category, setCategory] = useState(
    initialWallet?.category ?? "Savings",
  );
  const [description, setDescription] = useState(
    initialWallet?.description ?? "",
  );
  const [targetAmount, setTargetAmount] = useState(
    initialWallet?.targetAmount
      ? formatMoneyInput(initialWallet.targetAmount)
      : "",
  );
  const [noTarget, setNoTarget] = useState(
    initialWallet ? initialWallet.targetAmount === 0 : false,
  );
  const [accent, setAccent] = useState(initialWallet?.accent ?? "green");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const categoryOptions =
    initialWallet?.category && !WALLET_CATEGORIES.includes(initialWallet.category)
      ? [initialWallet.category, ...WALLET_CATEGORIES]
      : WALLET_CATEGORIES;

  const activeAccent =
    WALLET_ACCENT_OPTIONS.find((item) => item.id === accent) ??
    WALLET_ACCENT_OPTIONS[0];

  const normalizedName = normalizeWalletName(name);
  const duplicateWallet = findDuplicateWallet(
    existingWallets,
    normalizedName,
    initialWallet?.id ?? null,
  );
  const duplicateNameError = duplicateWallet
    ? "You already have a wallet with this name. Please choose a different name."
    : "";

  const handleSave = async (triggerRuleFlow) => {
    if (!normalizedName) {
      setError("Wallet name is required.");
      return;
    }
    if (duplicateWallet) {
      setError(duplicateNameError);
      return;
    }

    const trimmedTarget = targetAmount.trim();
    const hasTargetValue = !noTarget && trimmedTarget !== "";
    const parsedTarget = hasTargetValue ? parseMoneyInput(trimmedTarget) : 0;
    if (hasTargetValue && (Number.isNaN(parsedTarget) || parsedTarget <= 0)) {
      setError("Enter a valid target amount or leave it blank.");
      return;
    }

    const payload = {
      id: initialWallet?.id,
      name: normalizedName,
      category,
      description: description.trim(),
      targetAmount: hasTargetValue ? parsedTarget : 0,
      noTarget: !hasTargetValue,
      accent,
    };

    setSubmitting(true);
    setError("");
    try {
      const createdWallet = await onCreate?.(payload);
      if (!isEditing) {
        setName("");
        setDescription("");
        setTargetAmount("");
        setNoTarget(false);
      }
      onClose?.();
      if (triggerRuleFlow && onCreateAndRule) {
        onCreateAndRule(createdWallet ?? payload);
      }
    } catch (err) {
      setError(err?.message || "Could not save wallet. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isEditing ? "Edit Wallet" : "Create New Wallet"}
      className="max-w-[490px] p-6 sm:p-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(ellipse_at_top,rgba(148,163,184,0.14),transparent_72%)]"
      />

      <h2 className="relative text-center text-lg sm:text-xl font-semibold text-[#101828]">
        {isEditing ? "Edit Wallet" : "Create New Wallet"}
      </h2>

      <AuthAlert variant="error" message={error} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(false);
        }}
        noValidate
        className="relative mt-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-wallet-name"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Wallet Name <span className="text-[#33A7F5]">*</span>
            </label>
            <input
              id="create-wallet-name"
              type="text"
              disabled={submitting}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              aria-invalid={Boolean(duplicateNameError)}
              aria-describedby={duplicateNameError ? "create-wallet-name-error" : undefined}
              placeholder="e.g Children school fees"
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition disabled:bg-gray-50 ${
                duplicateNameError
                  ? "border-red-300 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                  : "border-gray-200 focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
              }`}
            />
            {duplicateNameError && (
              <p
                id="create-wallet-name-error"
                role="alert"
                className="mt-1 text-xs text-red-600"
              >
                {duplicateNameError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="create-wallet-category"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Select Category
            </label>
            <select
              id="create-wallet-category"
              disabled={submitting}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="create-wallet-amount"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Target Amount (₦, optional)
            </label>
            <CurrencyInput
              id="create-wallet-amount"
              disabled={noTarget || submitting}
              value={noTarget ? "" : targetAmount}
              onValueChange={(val) => {
                setTargetAmount(val);
                if (error) setError("");
              }}
              placeholder="e.g ₦1,500,000"
            />
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#475467] cursor-pointer">
              <input
                type="checkbox"
                checked={noTarget}
                disabled={submitting}
                onChange={(e) => {
                  setNoTarget(e.target.checked);
                  if (error) setError("");
                }}
                className="h-3.5 w-3.5 rounded border-gray-300 accent-[#33A7F5]"
              />
              <span>No Targeted Amount</span>
            </label>
          </div>

          <div>
            <label
              htmlFor="create-wallet-accent"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Accent Color
            </label>
            <div className="relative flex items-center">
              <span
                className="pointer-events-none absolute left-3.5 h-4 w-4 rounded-full"
                style={{ backgroundColor: activeAccent.swatch }}
                aria-hidden="true"
              />
              <select
                id="create-wallet-accent"
                disabled={submitting}
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
              >
                {WALLET_ACCENT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="create-wallet-description"
              className="mb-1.5 block text-xs font-medium text-[#344054]"
            >
              Description (optional)
            </label>
            <textarea
              id="create-wallet-description"
              rows={2}
              maxLength={240}
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What are you saving or partitioning towards?"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 disabled:bg-gray-50"
            />
          </div>
        </div>

        <div className="-mx-6 sm:-mx-7 border-t border-[#EAECF0] px-6 sm:px-7 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="submit"
              disabled={submitting || Boolean(duplicateNameError)}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              disabled={submitting || Boolean(duplicateNameError)}
              onClick={() => handleSave(true)}
              className="w-full rounded-xl bg-[#33A7F5] py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isEditing ? "Save & Edit Rule" : "Create Rule"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
