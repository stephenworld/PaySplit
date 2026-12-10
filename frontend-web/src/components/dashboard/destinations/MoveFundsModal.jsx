import { useState } from "react";
import Modal from "../../Modal";
import { AuthAlert, AuthSubmitButton } from "../../auth/AuthFormFields";
import {
  formatNaira,
  maskAccountNumber,
} from "../../../pages/dashboard/dashboardData";

/**
 * Modal to move funds between a destination wallet and the main salary account.
 */
export default function MoveFundsModal({
  isOpen,
  wallet,
  salaryBalance = 0,
  salaryAccount,
  onClose,
  onMove,
}) {
  const [direction, setDirection] = useState("to_salary");
  const [amount, setAmount] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!wallet) return null;

  const numericAmount = Number(amount);
  const accountLabel = salaryAccount?.accountNumber
    ? `${salaryAccount.bankName || "PaySplit"} (${maskAccountNumber(salaryAccount.accountNumber)})`
    : "Main Salary Account";

  const handleClose = () => {
    setConfirming(false);
    setError("");
    onClose?.();
  };

  const handleContinue = (event) => {
    event.preventDefault();
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError("Please enter an amount greater than zero.");
      return;
    }
    if (direction === "to_salary" && numericAmount > wallet.balance) {
      setError(
        `Insufficient wallet balance (${formatNaira(wallet.balance, { decimals: 0 })} available).`,
      );
      return;
    }
    if (direction === "from_salary" && numericAmount > salaryBalance) {
      setError(
        `Insufficient salary balance (${formatNaira(salaryBalance, { decimals: 0 })} available).`,
      );
      return;
    }

    setError("");
    setConfirming(true);
  };

  const handleConfirmMove = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await onMove?.({
        walletId: wallet.id,
        amount: numericAmount,
        direction,
      });
      setAmount("");
      setConfirming(false);
      onClose?.();
    } catch (err) {
      setError(err?.message || "Unable to complete fund transfer.");
    } finally {
      setSubmitting(false);
    }
  };

  const sourceLabel =
    direction === "to_salary" ? `${wallet.name} Wallet` : accountLabel;
  const destinationLabel =
    direction === "to_salary" ? accountLabel : `${wallet.name} Wallet`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Move wallet funds"
      className="max-w-[440px] p-6 sm:p-7"
    >
      <h2 className="text-lg sm:text-xl font-semibold text-[#101828]">
        {confirming ? "Confirm Fund Move" : "Move Funds"}
      </h2>
      <p className="mt-1 text-xs sm:text-sm text-[#667085]">
        {confirming
          ? "Review the transfer summary below before completing the move."
          : `Transfer between ${wallet.name} and your main salary account.`}
      </p>

      <AuthAlert variant="error" message={error} />

      {confirming ? (
        <form onSubmit={handleConfirmMove} noValidate className="mt-5 space-y-4">
          <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-2.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Source</span>
              <span className="font-medium text-[#101828] text-right">
                {sourceLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Destination</span>
              <span className="font-medium text-[#101828] text-right">
                {destinationLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#667085]">Transfer Amount</span>
              <span className="font-semibold text-[#101828]">
                {formatNaira(numericAmount, { decimals: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[#EAECF0] pt-2.5">
              <span className="text-[#667085]">Applicable Fee</span>
              <span className="font-medium text-[#027A48]">₦0.00 (Free)</span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setConfirming(false);
                setError("");
              }}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Back
            </button>
            <AuthSubmitButton isLoading={submitting} loadingText="Moving...">
              Confirm Move
            </AuthSubmitButton>
          </div>
        </form>
      ) : (
        <form onSubmit={handleContinue} noValidate className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F2F4F7] p-1 text-xs">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setDirection("to_salary");
                setError("");
              }}
              className={`rounded-lg py-2 font-medium transition cursor-pointer ${
                direction === "to_salary"
                  ? "bg-white text-[#101828] shadow-xs"
                  : "text-[#667085] hover:text-[#101828]"
              }`}
            >
              To Main Salary
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setDirection("from_salary");
                setError("");
              }}
              className={`rounded-lg py-2 font-medium transition cursor-pointer ${
                direction === "from_salary"
                  ? "bg-white text-[#101828] shadow-xs"
                  : "text-[#667085] hover:text-[#101828]"
              }`}
            >
              Top Up Wallet
            </button>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label htmlFor="move-funds-amount" className="font-medium text-[#344054]">
                Amount (₦)
              </label>
              <span className="text-[#667085]">
                {direction === "to_salary"
                  ? `Wallet: ${formatNaira(wallet.balance, { decimals: 0 })}`
                  : `Salary: ${formatNaira(salaryBalance, { decimals: 0 })}`}
              </span>
            </div>
            <input
              id="move-funds-amount"
              type="number"
              min="1"
              disabled={submitting}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g ₦50,000"
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 disabled:bg-gray-50"
            />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="w-full rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <AuthSubmitButton isLoading={submitting} loadingText="Checking...">
              Review Move
            </AuthSubmitButton>
          </div>
        </form>
      )}
    </Modal>
  );
}
