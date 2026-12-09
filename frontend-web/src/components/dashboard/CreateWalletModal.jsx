import { useState } from "react";
import Modal from "../Modal";
import { AuthField, AuthSubmitButton } from "../auth/AuthFormFields";

/**
 * Reusable modal for creating a new PaySplit savings/allocation wallet.
 */
export default function CreateWalletModal({ isOpen, onClose, onCreate }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Savings Vault");
  const [targetAmount, setTargetAmount] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Please enter a wallet name.");
      return;
    }

    onCreate?.({
      name: name.trim(),
      category,
      targetAmount: Number(targetAmount) || 0,
    });
    setName("");
    setTargetAmount("");
    setError("");
    onClose?.();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Create wallet"
      className="max-w-[440px] p-6 sm:p-7"
    >
      <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
        Create Wallet
      </h2>
      <p className="mt-1 text-xs sm:text-sm text-[#667085]">
        Set up a dedicated pocket for rent, savings, or recurring bills.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <AuthField
          id="create-wallet-name"
          label="Wallet Name"
          name="walletName"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError("");
          }}
          placeholder="e.g., Emergency Fund"
          error={error}
        />

        <div>
          <label
            htmlFor="create-wallet-category"
            className="mb-1.5 block text-xs sm:text-sm font-medium text-[#344054]"
          >
            Category
          </label>
          <select
            id="create-wallet-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 sm:py-3 text-sm text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
          >
            <option value="Savings Vault">Savings Vault</option>
            <option value="Bills & Utilities">Bills &amp; Utilities</option>
            <option value="Rent & Housing">Rent &amp; Housing</option>
            <option value="Investments">Investments</option>
          </select>
        </div>

        <AuthField
          id="create-wallet-amount"
          label="Initial Allocation (₦)"
          name="targetAmount"
          type="number"
          value={targetAmount}
          onChange={(e) => setTargetAmount(e.target.value)}
          placeholder="0.00"
        />

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            Cancel
          </button>
          <AuthSubmitButton>Create Wallet</AuthSubmitButton>
        </div>
      </form>
    </Modal>
  );
}
