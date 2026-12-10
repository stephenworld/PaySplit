import { useEffect } from "react";
import { formatNaira } from "../../pages/dashboard/dashboardData";

const EXEC_BADGES = {
  Completed: "bg-[#ECFDF3] text-[#027A48]",
  "Partially Completed": "bg-[#FFFAEB] text-[#B54708]",
  Pending: "bg-[#EFF8FF] text-[#0B5A91]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

/**
 * Slide-over drawer displaying a PaySplit salary execution and rule-by-rule breakdown.
 */
export default function SplitExecutionDrawer({ execution, onClose }) {
  useEffect(() => {
    if (!execution) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [execution, onClose]);

  if (!execution) return null;

  const badgeClass = EXEC_BADGES[execution.status] ?? EXEC_BADGES.Completed;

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
        aria-label="Split Execution Breakdown"
        className="flex h-[100dvh] sm:h-auto sm:max-h-[90dvh] w-full max-w-full sm:max-w-[460px] flex-col bg-white sm:rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#101828]">
              Split Execution Breakdown
            </h2>
            <p className="text-xs text-[#667085]">{execution.payId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close split execution details"
            className="inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <span className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium ${badgeClass}`}>
                {execution.status}
              </span>
              {execution.executionType === "manual" && (
                <span className="rounded-md bg-[#F2F4F7] px-2 py-0.5 text-[11px] font-medium text-[#344054]">
                  Manual Run Now
                </span>
              )}
              {execution.isTestPayin && (
                <span className="rounded-md bg-[#EFF8FF] px-2 py-0.5 text-[11px] font-medium text-[#0B5A91]">
                  Admin Test Pay-in
                </span>
              )}
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#101828]">
              {formatNaira(execution.submittedAmount, { decimals: 2 })}
            </p>
            <p className="mt-1 text-xs text-[#667085]">
              {execution.employeeName ? `${execution.employeeName} · ` : ""}
              {execution.date}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl border border-[#EAECF0] p-3">
              <p className="text-[11px] text-[#667085]">To Wallets</p>
              <p className="mt-1 text-sm font-semibold text-[#33A7F5]">
                {formatNaira(execution.allocatedWalletsTotal, { decimals: 0 })}
              </p>
            </div>
            <div className="rounded-xl border border-[#EAECF0] p-3">
              <p className="text-[11px] text-[#667085]">To Beneficiaries</p>
              <p className="mt-1 text-sm font-semibold text-[#101828]">
                {formatNaira(execution.allocatedBeneficiariesTotal, { decimals: 0 })}
              </p>
            </div>
            <div className="rounded-xl border border-[#EAECF0] p-3">
              <p className="text-[11px] text-[#667085]">Remaining</p>
              <p className="mt-1 text-sm font-semibold text-[#027A48]">
                {formatNaira(execution.remainingAmount, { decimals: 0 })}
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#667085]">
              Rule Allocations ({execution.items?.length ?? 0})
            </h3>
            {!execution.items || execution.items.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-[#EAECF0] p-4 text-center text-xs text-[#667085]">
                No active split rules ran for this pay-in. Full balance remained in the salary account.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {execution.items.map((item) => {
                  const ok = item.status === "Success";
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[#EAECF0] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#101828]">
                            P{item.priority} &middot; {item.ruleName}
                          </p>
                          <p className="mt-0.5 text-[#667085]">{item.destinationLabel}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            ok
                              ? "bg-[#ECFDF3] text-[#027A48]"
                              : "bg-[#FFFAEB] text-[#B54708]"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-[#F2F4F7] pt-2 text-[#475467]">
                        <span>
                          Requested: <strong>{formatNaira(item.requestedAmount, { decimals: 2 })}</strong>
                        </span>
                        <span>
                          Allocated: <strong className="text-[#101828]">{formatNaira(item.allocatedAmount, { decimals: 2 })}</strong>
                        </span>
                      </div>
                      {item.reason && (
                        <p className="mt-1.5 text-[11px] text-[#B54708]">{item.reason}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
