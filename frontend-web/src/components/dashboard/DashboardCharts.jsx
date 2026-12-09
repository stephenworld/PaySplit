import { Link } from "react-router";
import {
  CASH_FLOW_MONTHS,
  DATE_RANGE_OPTIONS,
  formatNaira,
} from "../../pages/dashboard/dashboardData";

const Y_AXIS_TICKS = ["₦65", "₦45", "₦25", "₦0", "-₦25", "-₦45", "-₦65"];

/**
 * Salary Allocation & Split Cash Flow coordinate chart card.
 */
export function CashFlowCard({
  totalAmount = 0,
  changeLabel = "+18%",
  dateRange,
  onDateRangeChange,
  series = [],
}) {
  const hasSeriesData = series.some((point) => point.wallets > 0 || point.beneficiaries > 0);

  return (
    <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-[#344054]">
            Salary Allocation &amp; Split Cash Flow
          </h2>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-semibold text-[#101828]">
              {formatNaira(totalAmount)}
            </span>
            <span className="text-xs font-medium text-[#12B76A]">
              {changeLabel}
            </span>
            <span className="text-xs text-[#667085]">from last month</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-3 text-xs text-[#667085]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#33A7F5]" />
              <span>Wallets</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#101828]" />
              <span>Beneficiaries</span>
            </span>
          </div>

          <label className="sr-only" htmlFor="cash-flow-date-range">
            Date range
          </label>
          <select
            id="cash-flow-date-range"
            value={dateRange}
            onChange={(e) => onDateRangeChange?.(e.target.value)}
            className="rounded-xl border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-medium text-[#344054] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
          >
            {DATE_RANGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Responsive SVG Grid Chart */}
      <div className="mt-5 overflow-x-auto">
        <div className="min-w-[500px]">
          <svg
            viewBox="0 0 680 230"
            className="h-[220px] w-full"
            role="img"
            aria-label="Salary allocation and split cash flow chart"
          >
            {Y_AXIS_TICKS.map((label, idx) => {
              const y = 18 + idx * 30;
              const isZero = label === "₦0";
              return (
                <g key={label}>
                  <text
                    x="32"
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#98A2B3] text-[10px]"
                  >
                    {label}
                  </text>
                  <line
                    x1="46"
                    y1={y}
                    x2="664"
                    y2={y}
                    stroke={isZero ? "#98A2B3" : "#EAECF0"}
                    strokeWidth={isZero ? "1.35" : "1"}
                    strokeDasharray={isZero ? "4 4" : "3 3"}
                  />
                </g>
              );
            })}

            {CASH_FLOW_MONTHS.map((month, idx) => {
              const x = 80 + idx * 70;
              return (
                <g key={month}>
                  <line
                    x1={x}
                    y1="18"
                    x2={x}
                    y2="198"
                    stroke="#F2F4F7"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={x}
                    y="220"
                    textAnchor="middle"
                    className="fill-[#667085] text-[11px]"
                  >
                    {month}
                  </text>
                </g>
              );
            })}

            {hasSeriesData &&
              series.map((point, idx) => {
                const x = 80 + idx * 70;
                const walletHeight = Math.min(80, Math.max(4, point.wallets / 1000));
                return (
                  <rect
                    key={point.month || idx}
                    x={x - 10}
                    y={108 - walletHeight}
                    width="20"
                    height={walletHeight}
                    rx="4"
                    fill="#33A7F5"
                  />
                );
              })}
          </svg>
        </div>
      </div>
    </section>
  );
}

/**
 * Salary Partition donut ring card with Wallets & Beneficiaries breakdown.
 */
export function SalaryPartitionCard({
  remaining = 0,
  walletsTotal = 0,
  beneficiariesTotal = 0,
  remainingPercentLabel = "-% Left",
}) {
  const totalAllocated = walletsTotal + beneficiariesTotal + remaining;
  const circumference = 2 * Math.PI * 56;
  const walletArc =
    totalAllocated > 0
      ? (walletsTotal / totalAllocated) * circumference
      : circumference * 0.42;
  const beneficiaryArc =
    totalAllocated > 0
      ? (beneficiariesTotal / totalAllocated) * circumference
      : circumference * 0.3;

  return (
    <section className="flex flex-col justify-between rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-[#344054]">Salary Partition</h2>
        <Link
          to="/dashboard/split-rules"
          className="text-xs font-medium text-[#33A7F5] hover:underline"
        >
          See rules &rsaquo;
        </Link>
      </div>

      {/* Donut Ring */}
      <div className="relative mx-auto my-5 flex h-44 w-44 items-center justify-center">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r="56"
            fill="none"
            stroke="#E5E7EB"
            strokeWidth="8"
          />
          <circle
            cx="70"
            cy="70"
            r="56"
            fill="none"
            stroke="#101828"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${beneficiaryArc} ${circumference}`}
            strokeDashoffset={0}
          />
          <circle
            cx="70"
            cy="70"
            r="56"
            fill="none"
            stroke="#33A7F5"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${walletArc} ${circumference}`}
            strokeDashoffset={-beneficiaryArc - 8}
          />
          <circle
            cx="70"
            cy="70"
            r="44"
            fill="none"
            stroke="#E5E7EB"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-[#667085]">Salary Remaining</span>
          <span className="mt-0.5 text-xl font-semibold text-[#101828]">
            {formatNaira(remaining)}
          </span>
          <span className="mt-0.5 text-[11px] font-medium text-[#12B76A]">
            {remainingPercentLabel}
          </span>
        </div>
      </div>

      {/* Bottom Partition Breakdown */}
      <div className="grid grid-cols-2 gap-3 pt-2">
        <Link
          to="/dashboard/destinations"
          className="group flex items-center justify-between border-l-4 border-[#33A7F5] pl-3 py-0.5"
        >
          <div>
            <p className="text-sm font-semibold text-[#101828]">
              {formatNaira(walletsTotal)}
            </p>
            <p className="text-xs text-[#667085]">Wallets</p>
          </div>
          <span className="text-[#98A2B3] transition group-hover:text-[#101828]">
            &rsaquo;
          </span>
        </Link>

        <Link
          to="/dashboard/destinations"
          className="group flex items-center justify-between border-l-4 border-[#101828] pl-3 py-0.5"
        >
          <div>
            <p className="text-sm font-semibold text-[#101828]">
              {formatNaira(beneficiariesTotal)}
            </p>
            <p className="text-xs text-[#667085]">Beneficiaries</p>
          </div>
          <span className="text-[#98A2B3] transition group-hover:text-[#101828]">
            &rsaquo;
          </span>
        </Link>
      </div>
    </section>
  );
}
