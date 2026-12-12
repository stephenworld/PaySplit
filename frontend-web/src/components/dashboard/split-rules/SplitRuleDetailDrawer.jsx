import { useEffect, useRef } from "react";
import {
  computeRuleMonthlyAmount,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";

const ITEM_STATUS_BADGES = {
  Success: "bg-[#ECFDF3] text-[#027A48]",
  Pending: "bg-[#EFF8FF] text-[#0B5A91]",
  Failed: "bg-[#FEF3F2] text-[#B42318]",
};

/**
 * Slide-over drawer showing an individual split rule's full configuration and
 * filtered per-rule execution history (PRD FR-17).
 */
export default function SplitRuleDetailDrawer({
  rule,
  monthlySalary = 0,
  executions = [],
  kycApproved = true,
  onClose,
  onEdit,
  onToggle,
  onOpenExecution,
}) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!rule) return undefined;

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
  }, [rule, onClose]);

  if (!rule) return null;

  const isDraft = rule.status === "draft";
  const isPaused = rule.status === "paused";
  const toggleBlocked = !kycApproved && rule.status !== "active";
  const projectedMonthly = computeRuleMonthlyAmount(rule, monthlySalary);

  const ruleHistory = executions
    .map((ex) => {
      const matchedItem = (ex.items ?? []).find(
        (item) =>
          item.ruleId === rule.id ||
          (item.ruleName === rule.name &&
            item.destinationLabel === rule.destination),
      );
      if (!matchedItem) return null;
      return { execution: ex, item: matchedItem };
    })
    .filter(Boolean);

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
        aria-label={`Split rule details: ${rule.name}`}
        className="flex h-[100dvh] sm:h-auto sm:max-h-[90vh] w-full max-w-full sm:max-w-[440px] flex-col justify-between bg-white sm:rounded-2xl shadow-2xl overflow-y-auto"
      >
        <div>
          <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 sm:py-4">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-[#101828]">
                {rule.name}
              </h2>
              <p className="text-xs text-[#667085] truncate">
                {rule.destination}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close split rule details"
              className="inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-xl text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33A7F5] cursor-pointer"
            >
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <div className="space-y-5 p-5">
            <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#667085]">Status</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    isDraft
                      ? "bg-[#EFF8FF] text-[#0B5A91]"
                      : isPaused
                        ? "bg-gray-200 text-[#475467]"
                        : "bg-[#ECFDF3] text-[#027A48]"
                  }`}
                >
                  {isDraft ? "Draft" : isPaused ? "Paused" : "Active"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#667085]">Destination Type</span>
                <span className="font-medium capitalize text-[#101828]">
                  {rule.destinationType}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#667085]">Allocation</span>
                <span className="font-semibold text-[#33A7F5]">
                  {rule.method === "percentage"
                    ? `${rule.value}% (${formatNaira(projectedMonthly, { decimals: 0 })}/mo)`
                    : formatNaira(rule.value, { decimals: 0 })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#667085]">Priority Order</span>
                <span className="font-medium text-[#101828]">
                  Priority #{rule.priority}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#667085]">Created On</span>
                <span className="font-medium text-[#101828]">
                  {rule.dateCreated}
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-xs sm:text-sm font-semibold text-[#101828]">
                Rule Execution History ({ruleHistory.length})
              </h3>
              {ruleHistory.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-[#EAECF0] px-4 py-6 text-center text-xs text-[#667085]">
                  This rule has not executed against any salary pay-in yet.
                </p>
              ) : (
                <ul className="mt-2.5 space-y-2.5">
                  {ruleHistory.map(({ execution, item }) => {
                    const badgeStyle =
                      ITEM_STATUS_BADGES[item.status] ??
                      "bg-[#FFFAEB] text-[#B54708]";
                    return (
                      <li key={`${execution.id}-${item.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            onOpenExecution?.(execution);
                          }}
                          className="w-full rounded-xl border border-[#EAECF0] bg-white p-3 text-left transition hover:border-[#33A7F5]/50 hover:bg-[#F9FAFB] cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#101828] truncate">
                                {execution.payId}
                              </p>
                              <p className="text-[11px] text-[#667085]">
                                {execution.date}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium ${badgeStyle}`}
                            >
                              {item.status}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs text-[#344054]">
                            <span>
                              Requested:{" "}
                              <strong>
                                {formatNaira(item.requestedAmount, { decimals: 0 })}
                              </strong>
                            </span>
                            <span className="font-semibold text-[#101828]">
                              Allocated:{" "}
                              {formatNaira(item.allocatedAmount, { decimals: 0 })}
                            </span>
                          </div>
                          {item.reason && (
                            <p className="mt-1.5 text-[11px] text-[#B54708]">
                              {item.reason}
                            </p>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-[#EAECF0] px-5 py-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={toggleBlocked}
            onClick={() => {
              onToggle?.(rule.id);
              onClose?.();
            }}
            className="flex-1 rounded-xl border border-[#D0D5DD] bg-white py-2.5 text-xs sm:text-sm font-medium text-[#344054] transition hover:bg-gray-50 disabled:opacity-45 cursor-pointer"
          >
            {isPaused || isDraft ? "Activate" : "Pause"}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              onEdit?.(rule);
            }}
            className="flex-1 rounded-xl bg-[#33A7F5] py-2.5 text-xs sm:text-sm font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
          >
            Edit Rule
          </button>
        </div>
      </aside>
    </div>
  );
}
