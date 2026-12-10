import { useEffect, useRef } from "react";
import { formatNaira } from "../../../pages/dashboard/dashboardData";

const STATUS_BADGES = {
  Success: "bg-[#ECFDF3] text-[#027A48]",
  Pending: "bg-[#FFFAEB] text-[#B54708]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

/**
 * Right-aligned Transaction Details slide-over drawer with Escape & backdrop dismissal.
 */
export default function TransactionDetailsDrawer({
  transaction,
  onClose,
  onExportReceipt,
}) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!transaction) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [transaction, onClose]);

  if (!transaction) return null;

  const badgeStyle =
    STATUS_BADGES[transaction.status] ?? STATUS_BADGES.Success;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px] p-0 sm:p-4 font-[Inter]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Transaction Details"
        className="flex h-[100dvh] sm:h-auto sm:max-h-[540px] w-full max-w-full sm:max-w-[390px] flex-col justify-between bg-white sm:rounded-2xl shadow-2xl overflow-y-auto"
      >
        <div>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 sm:py-4">
            <h2 className="text-base font-medium text-[#101828]">
              Transaction Details
            </h2>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close transaction details"
              className="inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="p-5">
            {/* Summary Amount Card */}
            <div className="rounded-xl border border-[#F2F4F7] bg-[#F9FAFB]/70 px-4 py-6 text-center">
              <p className="text-xs text-[#667085]">
                {transaction.direction === "inflow"
                  ? "Total Received Amount"
                  : "Total Disbursed Amount"}
              </p>
              <p className="mt-1.5 text-3xl font-semibold tracking-tight text-[#101828]">
                {formatNaira(transaction.amount, { decimals: 0 })}
              </p>
              <span
                className={`mt-2.5 inline-block rounded-md px-2.5 py-0.5 text-[11px] font-medium ${badgeStyle}`}
              >
                {transaction.status}
              </span>
            </div>

            {/* Detail Rows */}
            <dl className="mt-5 space-y-3.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#667085]">Recipient / Destination</dt>
                <dd className="font-medium text-[#101828] text-right">
                  {transaction.recipientLabel || transaction.destination}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#667085]">Destination Type</dt>
                <dd className="font-medium text-[#101828] text-right">
                  {transaction.destinationType}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#667085]">Timestamp</dt>
                <dd className="font-medium text-[#101828] text-right">
                  {transaction.timestamp}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[#667085]">Settlement Reference</dt>
                <dd className="font-medium text-[#101828] text-right">
                  Ref: {transaction.reference}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Footer Export */}
        <div className="flex justify-end border-t border-[#F2F4F7] px-5 py-4">
          <button
            type="button"
            onClick={() => onExportReceipt?.(transaction)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-100 cursor-pointer"
          >
            <svg
              className="h-4 w-4 text-[#475467]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              />
            </svg>
            <span>Export</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
