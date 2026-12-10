import { useState } from "react";
import { Link } from "react-router";
import {
  DATE_RANGE_OPTIONS,
  formatNaira,
} from "../../pages/dashboard/dashboardData";

const Y_AXIS_TICKS = ["₦65", "₦45", "₦25", "₦0", "-₦25", "-₦45", "-₦65"];

/**
 * Salary Allocation & Split Cash Flow coordinate chart card.
 * Supports both empty first-time grid state and populated dual-bar view with hover tooltip.
 */
export function CashFlowCard({
  totalAmount = 0,
  changeLabel = "",
  dateRange,
  onDateRangeChange,
  series = [],
}) {
  const [hoveredIndex, setHoveredIndex] = useState(0);
  const hasSeriesData = series.some(
    (point) => point.wallets > 0 || point.beneficiaries > 0,
  );
  const safeHovered = Math.min(hoveredIndex, Math.max(0, series.length - 1));
  const activePoint = hasSeriesData ? series[safeHovered] ?? series[0] : null;
  const maxSeriesValue = hasSeriesData
    ? Math.max(
        1,
        ...series.flatMap((p) => [p.wallets || 0, p.beneficiaries || 0]),
      )
    : 1;
  const xMonths = hasSeriesData ? series.map((p) => p.month) : [];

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
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Responsive SVG Grid Chart */}
      <div className="relative mt-5 overflow-x-auto">
        <div className="relative min-w-[500px]">
          {activePoint && (
            <div className="pointer-events-none absolute right-4 top-1 z-10 rounded-xl border border-[#EAECF0] bg-white/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs">
              <p className="font-medium text-[#101828]">{activePoint.month}</p>
              <div className="mt-1 flex items-center gap-2 text-[#33A7F5]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#33A7F5]" />
                <span>Wallets: {formatNaira(activePoint.wallets, { decimals: 0 })}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[#101828]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#101828]" />
                <span>
                  Beneficiaries:{" "}
                  {formatNaira(activePoint.beneficiaries, { decimals: 0 })}
                </span>
              </div>
            </div>
          )}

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

            {xMonths.map((month, idx) => {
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
                    className={`text-[11px] ${
                      hasSeriesData && safeHovered === idx
                        ? "fill-[#101828] font-semibold"
                        : "fill-[#667085]"
                    }`}
                  >
                    {month}
                  </text>
                </g>
              );
            })}

            {hasSeriesData &&
              series.map((point, idx) => {
                const x = 80 + idx * 70;
                const walletHeight =
                  point.wallets > 0
                    ? Math.min(78, Math.max(10, Math.round((point.wallets / maxSeriesValue) * 76)))
                    : 0;
                const beneficiaryHeight =
                  point.beneficiaries > 0
                    ? Math.min(68, Math.max(10, Math.round((point.beneficiaries / maxSeriesValue) * 68)))
                    : 0;
                const isActive = idx === safeHovered;

                return (
                  <g
                    key={point.month || idx}
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onClick={() => setHoveredIndex(idx)}
                    className="cursor-pointer"
                  >
                    {isActive && (
                      <rect
                        x={x - 16}
                        y="22"
                        width="32"
                        height="172"
                        rx="8"
                        fill="#EFF8FF"
                        opacity="0.7"
                      />
                    )}
                    <rect
                      x={x - 11}
                      y={108 - walletHeight}
                      width="22"
                      height={walletHeight}
                      rx="5"
                      fill={isActive ? "#33A7F5" : "#BAE6FD"}
                      className="transition-colors duration-200"
                    />
                    <rect
                      x={x - 11}
                      y={108}
                      width="22"
                      height={beneficiaryHeight}
                      rx="5"
                      fill={isActive ? "#101828" : "#D0D5DD"}
                      className="transition-colors duration-200"
                    />
                  </g>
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
