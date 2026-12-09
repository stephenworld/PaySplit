import {
  computeRuleMonthlyAmount,
  computeSplitSummary,
  formatNaira,
} from "../../../pages/dashboard/dashboardData";

/**
 * Top Monthly Salary Baseline & multi-segment allocation progress bar card.
 */
export default function SplitAllocationSummary({ rules, monthlySalary }) {
  const summary = computeSplitSummary(rules, monthlySalary);
  const {
    salary,
    allocated,
    remainder,
    overAllocatedBy,
    allocationPercent,
    activeRules,
  } = summary;

  return (
    <section className="rounded-2xl border border-[#E3EFFB] bg-[linear-gradient(180deg,#EAF5FF_0%,#F6FAFF_60%,#FFFFFF_100%)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-[#667085]">Monthly Salary Baseline</p>
          <p className="mt-1 text-2xl sm:text-[28px] font-semibold tracking-tight text-[#101828]">
            {formatNaira(salary, { decimals: 0 })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 sm:gap-8">
          <div>
            <p className="text-xs text-[#667085]">Total Allocated</p>
            <p className="mt-1 text-base sm:text-lg font-semibold text-[#101828]">
              {formatNaira(allocated, { decimals: 0 })}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#667085]">Spend Account Remainder</p>
            <p
              className={`mt-1 text-base sm:text-lg font-semibold ${
                overAllocatedBy > 0 ? "text-[#B42318]" : "text-[#12B76A]"
              }`}
            >
              {overAllocatedBy > 0
                ? `-${formatNaira(overAllocatedBy, { decimals: 0 })}`
                : formatNaira(remainder, { decimals: 0 })}
            </p>
          </div>
        </div>
      </div>

      {/* Allocation Progress Metadata */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-[#475467]">
          Allocation Progress:{" "}
          <span className="font-semibold text-[#101828]">
            {allocationPercent}% of Salary
          </span>
        </p>
        <p
          className={
            overAllocatedBy > 0
              ? "font-medium text-[#B42318]"
              : "text-[#667085]"
          }
        >
          {overAllocatedBy > 0
            ? `Over-allocated by ${formatNaira(overAllocatedBy, { decimals: 0 })}`
            : `${formatNaira(remainder, { decimals: 0 })} unallocated`}
        </p>
      </div>

      {/* Multi-segment Stacked Bar */}
      <div
        className="mt-2.5 flex h-4 w-full overflow-hidden rounded-full bg-[#ECEFF3]"
        role="progressbar"
        aria-valuenow={allocationPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Salary allocation progress"
      >
        {salary > 0 &&
          activeRules.map((rule, idx) => {
            const amount = computeRuleMonthlyAmount(rule, salary);
            const rawWidth = (amount / salary) * 100;
            const scaleFactor = allocated > salary ? salary / allocated : 1;
            const widthPercent = Math.max(0, rawWidth * scaleFactor);
            if (widthPercent <= 0) return null;

            return (
              <div
                key={rule.id}
                title={`${rule.name}: ${formatNaira(amount, { decimals: 0 })}`}
                style={{
                  width: `${widthPercent}%`,
                  backgroundColor: rule.color,
                  backgroundImage:
                    idx % 2 === 1
                      ? "repeating-linear-gradient(-45deg, rgba(255,255,255,0.10) 0 4px, transparent 4px 8px)"
                      : undefined,
                }}
                className="h-full transition-all duration-300 first:rounded-l-full"
              />
            );
          })}
      </div>

      {/* Legend */}
      <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#344054]">
        {activeRules.map((rule) => (
          <span key={rule.id} className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: rule.color }}
              aria-hidden="true"
            />
            <span>{rule.name}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[#667085]">
          <span className="h-2 w-2 rounded-full bg-[#D0D5DD]" aria-hidden="true" />
          <span>Spend Balance</span>
        </span>
      </div>
    </section>
  );
}
