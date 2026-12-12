import Modal from "../Modal";
import { formatNaira } from "../../pages/dashboard/dashboardData";

const STATUS_BADGES = {
  Completed: "border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]",
  "Partially Completed": "border-[#FEDF89] bg-[#FFFAEB] text-[#B54708]",
  Pending: "border-[#D1E9FF] bg-[#EFF8FF] text-[#175CD3]",
  Failed: "border-[#FECDCA] bg-[#FEF3F2] text-[#B42318]",
};

/**
 * Decoupled confirmation modal shown strictly after a successful Admin salary payout.
 */
export default function SalaryPaidConfirmationModal({
  isOpen,
  paymentResult,
  employee,
  onClose,
  onViewTransaction,
}) {
  if (!isOpen || !paymentResult) return null;

  const recipientName =
    paymentResult.employeeName || employee?.fullName || "Recipient";
  const recipientEmail =
    paymentResult.employeeEmail || employee?.email || "";
  const txReference =
    paymentResult.transactionReference || paymentResult.payId || "";
  const timestamp = paymentResult.date || "";
  const items = paymentResult.items || [];
  const totalAllocated =
    Number(paymentResult.allocatedWalletsTotal || 0) +
    Number(paymentResult.allocatedBeneficiariesTotal || 0);
  const succeededCount = items.filter((item) => item.status === "Success").length;
  const badgeTone =
    STATUS_BADGES[paymentResult.status] ||
    "border-[#D1E9FF] bg-[#EFF8FF] text-[#175CD3]";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="User Salary Paid confirmation"
      className="max-w-[500px] p-6 sm:p-7"
    >
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#ECFDF3] text-[#027A48]">
          <svg
            className="h-7 w-7"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M5 13l4 4L19 7"
            />
          </svg>
        </div>

        <h2 className="mt-4 text-xl font-semibold text-[#101828]">
          User Salary Paid
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#667085]">
          {recipientName}
          {recipientEmail ? ` · ${recipientEmail}` : ""}
        </p>
      </div>

      <div className="mt-5 rounded-2xl border border-[#EAECF0] bg-[#F9FAFB] p-4 sm:p-5">
        <div className="text-center">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeTone}`}
          >
            {paymentResult.status}
          </span>
          <p className="mt-2.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#101828]">
            {formatNaira(paymentResult.submittedAmount, { decimals: 2 })}
          </p>
          {paymentResult.sourceLabel && (
            <p className="mt-1 text-xs text-[#667085]">
              Source: {paymentResult.sourceLabel}
            </p>
          )}
        </div>

        <dl className="mt-4 space-y-2 border-t border-[#EAECF0] pt-3.5 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#667085]">Recipient</dt>
            <dd className="font-medium text-[#101828] text-right">
              {recipientName}
            </dd>
          </div>
          {recipientEmail && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[#667085]">Email</dt>
              <dd className="font-medium text-[#101828] text-right truncate">
                {recipientEmail}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#667085]">Transaction Reference</dt>
            <dd className="font-mono font-medium text-[#101828] text-right">
              {txReference}
            </dd>
          </div>
          {timestamp && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[#667085]">Timestamp</dt>
              <dd className="font-medium text-[#101828] text-right">
                {timestamp}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#667085]">Split Execution</dt>
            <dd className="font-medium text-[#101828] text-right">
              {items.length > 0
                ? `${succeededCount}/${items.length} rules · ${formatNaira(totalAllocated, { decimals: 2 })} allocated`
                : "No active split rules"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#667085]">Unallocated Remainder</dt>
            <dd className="font-medium text-[#101828] text-right">
              {formatNaira(paymentResult.remainingAmount ?? 0, { decimals: 2 })}
            </dd>
          </div>
        </dl>
      </div>

      {items.length > 0 && (
        <div className="mt-4 max-h-40 space-y-2 overflow-y-auto pr-0.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#EAECF0] px-3.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-[#101828]">
                  P{item.priority} &middot; {item.ruleName}
                </p>
                <p className="truncate text-[#667085]">{item.destinationLabel}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold text-[#101828]">
                  {formatNaira(item.allocatedAmount, { decimals: 0 })}
                </p>
                <span className="text-[11px] text-[#667085]">{item.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        className={`mt-6 grid gap-3 ${
          onViewTransaction ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {onViewTransaction && (
          <button
            type="button"
            onClick={() => onViewTransaction(paymentResult)}
            className="min-h-11 rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-gray-50 cursor-pointer"
          >
            View Transaction
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-xl bg-[#33A7F5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
        >
          Done
        </button>
      </div>
    </Modal>
  );
}
