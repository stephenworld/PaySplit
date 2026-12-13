import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  buildRoundedBottomRectPath,
  buildRoundedTopRectPath,
  computeCashFlowAxisScale,
  DATE_RANGE_OPTIONS,
  formatNaira,
} from "../../pages/dashboard/dashboardData";

const CHART_LEFT = 56;
const CHART_RIGHT = 660;
const CHART_TOP = 20;
const CHART_ZERO_Y = 110;
const CHART_BOTTOM = 200;
const GRID_STEP_Y = 30;
const BAR_MAX_HEIGHT = 82;

function formatDeltaBadge(deltaPercent, sharePercent, direction) {
  if (deltaPercent !== null && deltaPercent !== undefined) {
    const abs = Math.abs(deltaPercent);
    const isUp = deltaPercent >= 0;
    const positiveColor = direction === "in" ? isUp : !isUp;
    return {
      text: `${isUp ? "↑" : "↓"} ${abs}%`,
      className: positiveColor ? "text-[#12B76A]" : "text-[#F04438]",
    };
  }
  if (sharePercent > 0) {
    return {
      text: `${sharePercent}%`,
      className: "text-[#667085]",
    };
  }
  return null;
}

/**
 * Salary Allocation & Split Cash Flow coordinate chart card.
 * Replicates the dual-direction capsule bar chart with live backend buckets,
 * interactive legend toggles, Allocation breakdown view, edge-safe tooltips, and loading/empty/error states.
 */
export function CashFlowCard({
  totalAmount = 0,
  splitAllocation = 0,
  monthlySalary = 0,
  deltaPercent = null,
  deltaLabel = "from last month",
  rangeLabel = "",
  dateRange = "6m",
  onDateRangeChange,
  series = [],
  allocationBreakdown = [],
  loading = false,
  refreshing = false,
  error = "",
  onRetry,
}) {
  const [viewMode, setViewMode] = useState("cashflow"); // "cashflow" | "allocation"
  const [showWallets, setShowWallets] = useState(true);
  const [showBeneficiaries, setShowBeneficiaries] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [hoveredRuleId, setHoveredRuleId] = useState(null);

  const visibleSeriesHasData = useMemo(
    () =>
      series.some(
        (point) =>
          (showWallets && Number(point.wallets) > 0) ||
          (showBeneficiaries && Number(point.beneficiaries) > 0),
      ),
    [series, showWallets, showBeneficiaries],
  );

  const defaultActiveIndex = useMemo(() => {
    for (let i = series.length - 1; i >= 0; i -= 1) {
      const pt = series[i];
      if (
        (showWallets && Number(pt.wallets) > 0) ||
        (showBeneficiaries && Number(pt.beneficiaries) > 0)
      ) {
        return i;
      }
    }
    return Math.max(0, series.length - 1);
  }, [series, showWallets, showBeneficiaries]);

  const activeIndex =
    selectedIndex !== null && selectedIndex < series.length
      ? selectedIndex
      : defaultActiveIndex;

  const activePoint =
    visibleSeriesHasData && series.length > 0 ? series[activeIndex] ?? null : null;

  const { maxVal, ticks: yAxisTicks } = useMemo(
    () => computeCashFlowAxisScale(series, showWallets, showBeneficiaries),
    [series, showWallets, showBeneficiaries],
  );

  const count = Math.max(1, series.length);
  const colWidth = (CHART_RIGHT - CHART_LEFT) / count;
  const barWidth = Math.min(46, Math.max(18, colWidth * 0.56));
  const getColumnX = (idx) => CHART_LEFT + colWidth * (idx + 0.5);

  const activeX = series.length > 0 ? getColumnX(activeIndex) : CHART_LEFT + 60;
  const tooltipOnLeft = series.length > 1 && (activeIndex + 0.5) / count > 0.55;

  const headlineAmount =
    viewMode === "allocation"
      ? splitAllocation > 0
        ? splitAllocation
        : monthlySalary
      : totalAmount;

  const handleToggleSeries = (target) => {
    if (target === "wallets") {
      if (showWallets && !showBeneficiaries) return;
      setShowWallets((v) => !v);
    } else {
      if (showBeneficiaries && !showWallets) return;
      setShowBeneficiaries((v) => !v);
    }
  };

  const walletDeltaMeta = activePoint
    ? formatDeltaBadge(
        activePoint.walletDeltaPercent,
        activePoint.walletSharePercent,
        "in",
      )
    : null;
  const benDeltaMeta = activePoint
    ? formatDeltaBadge(
        activePoint.beneficiaryDeltaPercent,
        activePoint.beneficiarySharePercent,
        "out",
      )
    : null;

  const activeRulesList = allocationBreakdown.filter((r) => r.status === "active");
  const totalAllocationSum = allocationBreakdown.reduce(
    (sum, item) => sum + (item.status === "active" ? Number(item.monthlyAmount) || 0 : 0),
    0,
  );

  return (
    <section className="rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm sm:text-[15px] font-medium text-[#344054]">
              Salary Allocation &amp; Split Cash Flow
            </h2>
            {refreshing && (
              <span
                className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#33A7F5]"
                title="Updating chart data"
              />
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            {loading ? (
              <div className="h-9 w-40 animate-pulse rounded-lg bg-gray-100" />
            ) : (
              <>
                <span className="text-2xl sm:text-[32px] font-semibold tracking-tight text-[#101828] tabular-nums">
                  {formatNaira(headlineAmount, { decimals: headlineAmount > 0 ? 0 : 1 })}
                </span>
                {viewMode === "cashflow" &&
                  deltaPercent !== null &&
                  deltaPercent !== undefined && (
                    <span className="inline-flex items-baseline gap-1.5 text-xs">
                      <span
                        className={`font-medium ${
                          deltaPercent >= 0 ? "text-[#12B76A]" : "text-[#F04438]"
                        }`}
                      >
                        {deltaPercent >= 0 ? `+${deltaPercent}%` : `${deltaPercent}%`}
                      </span>
                      <span className="text-[#667085]">{deltaLabel}</span>
                    </span>
                  )}
                {viewMode === "allocation" && monthlySalary > 0 && (
                  <span className="text-xs text-[#667085]">
                    allocated from {formatNaira(monthlySalary, { decimals: 0 })} baseline
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Interactive Legend, View Switch & Timeframe Control */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          {viewMode === "cashflow" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={showWallets}
                onClick={() => handleToggleSeries("wallets")}
                className={`inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
                  showWallets
                    ? "font-medium text-[#101828] hover:bg-[#F9FAFB]"
                    : "text-[#98A2B3] line-through opacity-70 hover:bg-[#F9FAFB]"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-[#33A7F5]" />
                <span>Wallets</span>
              </button>
              <button
                type="button"
                aria-pressed={showBeneficiaries}
                onClick={() => handleToggleSeries("beneficiaries")}
                className={`inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
                  showBeneficiaries
                    ? "font-medium text-[#101828] hover:bg-[#F9FAFB]"
                    : "text-[#98A2B3] line-through opacity-70 hover:bg-[#F9FAFB]"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-[#1D2025]" />
                <span>Beneficiaries</span>
              </button>
            </div>
          )}

          {/* Mode Toggle: Split Cash Flow vs Salary Allocation */}
          <div
            role="tablist"
            aria-label="Chart display mode"
            className="inline-flex rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs"
          >
            {[
              { id: "cashflow", label: "Cash Flow" },
              { id: "allocation", label: "Allocation" },
            ].map((mode) => {
              const selected = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setViewMode(mode.id)}
                  className={`min-h-10 sm:min-h-7 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    selected
                      ? "bg-white font-medium text-[#101828] shadow-xs"
                      : "text-[#667085] hover:text-[#101828]"
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {viewMode === "cashflow" && (
            <div className="relative">
              <label className="sr-only" htmlFor="cash-flow-date-range">
                Cash flow timeframe
              </label>
              <select
                id="cash-flow-date-range"
                value={dateRange}
                onChange={(e) => {
                  setSelectedIndex(null);
                  onDateRangeChange?.(e.target.value);
                }}
                aria-label={rangeLabel ? `Timeframe (${rangeLabel})` : "Timeframe"}
                className="min-h-11 sm:min-h-9 appearance-none rounded-xl border border-[#EAECF0] bg-[#F9FAFB] pl-3.5 pr-8 py-1.5 text-xs font-medium text-[#101828] outline-none transition hover:border-[#D0D5DD] focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
              >
                {DATE_RANGE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <svg
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#475467]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Main Chart Body */}
      {error ? (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-8 text-center">
          <p className="text-sm font-medium text-red-700">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-11 rounded-xl bg-white px-4 py-2 text-xs font-medium text-[#101828] border border-[#EAECF0] hover:bg-gray-50 cursor-pointer"
            >
              Retry loading chart
            </button>
          )}
        </div>
      ) : loading ? (
        <div className="mt-5 space-y-3">
          <div className="h-[235px] w-full animate-pulse rounded-xl border border-[#F2F4F7] bg-[#F9FAFB]" />
        </div>
      ) : viewMode === "allocation" ? (
        <div className="mt-5">
          {allocationBreakdown.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#EAECF0] bg-[#FCFCFD] px-5 py-12 text-center">
              <p className="text-sm font-medium text-[#101828]">
                No split rules configured yet
              </p>
              <p className="mt-1 text-xs text-[#667085]">
                Create a wallet or beneficiary split rule to visualize your monthly salary partition.
              </p>
              <Link
                to="/dashboard/split-rules"
                className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white hover:bg-[#2696e3]"
              >
                Configure Split Rules
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Proportional allocation ribbon */}
              {monthlySalary > 0 && (
                <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#344054]">
                      Monthly Split Distribution ({activeRulesList.length} active rule
                      {activeRulesList.length === 1 ? "" : "s"})
                    </span>
                    <span className="font-semibold text-[#101828] tabular-nums">
                      {Math.min(100, Math.round((totalAllocationSum / monthlySalary) * 100))}%
                      {" "}allocated
                    </span>
                  </div>
                  <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-[#EAECF0]">
                    {activeRulesList.map((rule) => {
                      const pct = Math.max(
                        2,
                        Math.min(100, (rule.monthlyAmount / monthlySalary) * 100),
                      );
                      const isWallet = rule.destinationType === "wallet";
                      return (
                        <div
                          key={rule.id}
                          title={`${rule.name}: ${formatNaira(rule.monthlyAmount, { decimals: 0 })} (${rule.percentOfSalary}%)`}
                          style={{ width: `${pct}%` }}
                          className={`h-full transition-opacity ${
                            hoveredRuleId && hoveredRuleId !== rule.id ? "opacity-45" : "opacity-100"
                          } ${isWallet ? "bg-[#2CA4F4]" : "bg-[#1D2025]"}`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Per-rule horizontal bars */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {allocationBreakdown.map((rule) => {
                  const isWallet = rule.destinationType === "wallet";
                  const barPct =
                    monthlySalary > 0
                      ? Math.min(100, Math.max(4, Math.round((rule.monthlyAmount / monthlySalary) * 100)))
                      : rule.method === "percentage"
                        ? Math.min(100, Math.max(4, rule.value))
                        : 25;
                  return (
                    <div
                      key={rule.id}
                      onMouseEnter={() => setHoveredRuleId(rule.id)}
                      onMouseLeave={() => setHoveredRuleId(null)}
                      onClick={() =>
                        setHoveredRuleId((prev) => (prev === rule.id ? null : rule.id))
                      }
                      className={`rounded-xl border p-3.5 transition cursor-pointer ${
                        hoveredRuleId === rule.id
                          ? "border-[#33A7F5] bg-[#EFF8FF]/40"
                          : "border-[#EAECF0] bg-white hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                isWallet ? "bg-[#2CA4F4]" : "bg-[#1D2025]"
                              }`}
                            />
                            <p className="truncate text-xs font-semibold text-[#101828]">
                              {rule.name}
                            </p>
                          </div>
                          <p className="mt-0.5 truncate pl-4 text-[11px] text-[#667085]">
                            {rule.destinationLabel}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-xs font-semibold text-[#101828]">
                            {formatNaira(rule.monthlyAmount, { decimals: 0 })}
                          </p>
                          <p className="text-[11px] text-[#667085]">
                            {rule.method === "percentage"
                              ? `${rule.value}%`
                              : `${rule.percentOfSalary}%`}
                            {rule.status !== "active" ? " · Paused" : ""}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F2F4F7]">
                        <div
                          style={{ width: `${rule.status === "active" ? barPct : 0}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            isWallet ? "bg-[#2CA4F4]" : "bg-[#1D2025]"
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="relative mt-5 overflow-x-auto pb-1">
          <div className="relative min-w-[460px] sm:min-w-[540px]">
            {/* Edge-Aware Hover / Tap Floating Tooltip Card */}
            {activePoint && (
              <div
                className="pointer-events-none absolute top-4 z-10 min-w-[186px] rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2.5 text-[11px] shadow-[0_12px_28px_rgba(16,24,40,0.08)] transition-all duration-150"
                style={
                  tooltipOnLeft
                    ? {
                        right: `${Math.min(72, Math.max(4, 100 - (activeX / 680) * 100 + 3))}%`,
                      }
                    : {
                        left: `${Math.min(68, Math.max(9, (activeX / 680) * 100 + 3))}%`,
                      }
                }
              >
                <p className="text-[11px] font-medium text-[#667085]">
                  {activePoint.fullDateLabel || activePoint.month}
                </p>
                {showWallets && (
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#101828] tabular-nums">
                      <span className="h-2 w-2 rounded-full bg-[#2CA4F4]" />
                      <span>+{formatNaira(activePoint.wallets, { decimals: 0 })}</span>
                    </span>
                    {walletDeltaMeta && (
                      <span className={`text-[10px] font-medium ${walletDeltaMeta.className}`}>
                        {walletDeltaMeta.text}
                      </span>
                    )}
                  </div>
                )}
                {showBeneficiaries && (
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#101828] tabular-nums">
                      <span className="h-2 w-2 rounded-full bg-[#1D2025]" />
                      <span>-{formatNaira(activePoint.beneficiaries, { decimals: 0 })}</span>
                    </span>
                    {benDeltaMeta && (
                      <span className={`text-[10px] font-medium ${benDeltaMeta.className}`}>
                        {benDeltaMeta.text}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Empty-Period Guidance Pill over Grid */}
            {!visibleSeriesHasData && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center px-4">
                <div className="rounded-xl border border-[#EAECF0] bg-white/95 px-4 py-2 text-center shadow-xs backdrop-blur-xs">
                  <p className="text-xs font-medium text-[#101828]">
                    No split cash flow recorded for this period
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667085]">
                    {rangeLabel ? `${rangeLabel} · ` : ""}Fund your account or run a split to see live cash flow
                  </p>
                </div>
              </div>
            )}

            <svg
              viewBox="0 0 680 236"
              className="h-[230px] w-full select-none"
              role="img"
              aria-label="Salary allocation and split cash flow chart"
            >
              <defs>
                <linearGradient id="cashflowWalletFade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#33A7F5" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#33A7F5" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="cashflowBenFade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1D2025" stopOpacity="0.01" />
                  <stop offset="100%" stopColor="#1D2025" stopOpacity="0.16" />
                </linearGradient>
              </defs>

              {/* Left & Bottom Axis Frame */}
              <line
                x1={CHART_LEFT}
                y1={CHART_TOP - 4}
                x2={CHART_LEFT}
                y2={CHART_BOTTOM + 2}
                stroke="#EAECF0"
                strokeWidth="1"
              />
              <line
                x1={CHART_LEFT}
                y1={CHART_BOTTOM + 2}
                x2={CHART_RIGHT + 4}
                y2={CHART_BOTTOM + 2}
                stroke="#EAECF0"
                strokeWidth="1"
              />

              {/* Horizontal Gridlines & Y-Axis Ticks */}
              {yAxisTicks.map((label, idx) => {
                const y = CHART_TOP + idx * GRID_STEP_Y;
                const isZero = label === "₦0";
                return (
                  <g key={`${label}-${idx}`}>
                    <text
                      x={CHART_LEFT - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-[#667085] text-[10px] tabular-nums"
                    >
                      {label}
                    </text>
                    <line
                      x1={CHART_LEFT}
                      y1={y}
                      x2={CHART_RIGHT + 4}
                      y2={y}
                      stroke={isZero ? "#475467" : "#F2F4F7"}
                      strokeWidth={isZero ? "1.35" : "1"}
                      strokeDasharray={isZero ? "5 5" : undefined}
                    />
                  </g>
                );
              })}

              {/* Vertical Column Gridlines & X-Axis Labels */}
              {series.map((point, idx) => {
                const x = getColumnX(idx);
                const isSelected = visibleSeriesHasData && activeIndex === idx;
                return (
                  <g key={`${point.key || point.month}-${idx}`}>
                    <line
                      x1={x}
                      y1={CHART_TOP - 4}
                      x2={x}
                      y2={CHART_BOTTOM + 2}
                      stroke={isSelected ? "#475467" : "#F2F4F7"}
                      strokeWidth={isSelected ? "1.25" : "1"}
                      strokeDasharray={isSelected ? "4 4" : "3 3"}
                    />
                    <text
                      x={x}
                      y={224}
                      textAnchor="middle"
                      className={`text-[11px] ${
                        isSelected
                          ? "fill-[#101828] font-semibold"
                          : "fill-[#667085]"
                      }`}
                    >
                      {point.month}
                    </text>
                  </g>
                );
              })}

              {/* Capsule Bars & Interactive Hit Targets */}
              {series.map((point, idx) => {
                const x = getColumnX(idx);
                const barX = x - barWidth / 2;
                const walletVal = showWallets ? Number(point.wallets) || 0 : 0;
                const benVal = showBeneficiaries ? Number(point.beneficiaries) || 0 : 0;

                const walletHeight =
                  walletVal > 0
                    ? Math.min(
                        BAR_MAX_HEIGHT,
                        Math.max(10, Math.round((walletVal / maxVal) * BAR_MAX_HEIGHT)),
                      )
                    : 0;
                const benHeight =
                  benVal > 0
                    ? Math.min(
                        BAR_MAX_HEIGHT,
                        Math.max(10, Math.round((benVal / maxVal) * BAR_MAX_HEIGHT)),
                      )
                    : 0;

                const isActive = visibleSeriesHasData && idx === activeIndex;
                const cornerRadius = Math.min(12, Math.round(barWidth * 0.26));

                return (
                  <g
                    key={point.key || point.month || idx}
                    tabIndex={visibleSeriesHasData ? 0 : undefined}
                    role={visibleSeriesHasData ? "button" : undefined}
                    aria-label={
                      visibleSeriesHasData
                        ? `${point.fullDateLabel || point.month}: Wallets ${formatNaira(walletVal, { decimals: 0 })}, Beneficiaries ${formatNaira(benVal, { decimals: 0 })}`
                        : undefined
                    }
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onFocus={() => setSelectedIndex(idx)}
                    onClick={() => setSelectedIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") {
                        setSelectedIndex(Math.min(series.length - 1, idx + 1));
                      } else if (e.key === "ArrowLeft") {
                        setSelectedIndex(Math.max(0, idx - 1));
                      }
                    }}
                    className={visibleSeriesHasData ? "cursor-pointer outline-none" : undefined}
                  >
                    {/* Invisible generous column hit target */}
                    <rect
                      x={CHART_LEFT + idx * colWidth}
                      y={CHART_TOP - 4}
                      width={colWidth}
                      height={CHART_BOTTOM - CHART_TOP + 24}
                      fill="transparent"
                    />

                    {walletHeight > 0 && (
                      <>
                        <path
                          d={buildRoundedTopRectPath(
                            barX,
                            CHART_ZERO_Y - walletHeight,
                            barWidth,
                            walletHeight,
                            cornerRadius,
                          )}
                          fill={isActive ? "#2CA4F4" : "url(#cashflowWalletFade)"}
                          className="transition-all duration-200"
                        />
                        {!isActive && (
                          <line
                            x1={barX}
                            y1={CHART_ZERO_Y - walletHeight}
                            x2={barX + barWidth}
                            y2={CHART_ZERO_Y - walletHeight}
                            stroke="#33A7F5"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                          />
                        )}
                      </>
                    )}

                    {benHeight > 0 && (
                      <>
                        <path
                          d={buildRoundedBottomRectPath(
                            barX,
                            CHART_ZERO_Y,
                            barWidth,
                            benHeight,
                            cornerRadius,
                          )}
                          fill={isActive ? "#1D2025" : "url(#cashflowBenFade)"}
                          className="transition-all duration-200"
                        />
                        {!isActive && (
                          <line
                            x1={barX}
                            y1={CHART_ZERO_Y + benHeight}
                            x2={barX + barWidth}
                            y2={CHART_ZERO_Y + benHeight}
                            stroke="#1D2025"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                          />
                        )}
                      </>
                    )}

                    {isActive && (
                      <circle
                        cx={x}
                        cy={CHART_ZERO_Y}
                        r="4"
                        fill="#FFFFFF"
                        stroke="#2CA4F4"
                        strokeWidth="2.2"
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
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

      {/* Inset Donut Frame */}
      <div className="my-4 rounded-2xl border border-[#F2F4F7] bg-[#FCFCFD] py-5">
        <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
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
              {formatNaira(remaining, { decimals: remaining > 0 ? 0 : 1 })}
            </span>
            <span className="mt-0.5 text-[11px] font-medium text-[#12B76A]">
              {remainingPercentLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Partition Breakdown */}
      <div className="grid grid-cols-2 gap-3 pt-1">
        <Link
          to="/dashboard/destinations"
          className="group flex items-center justify-between border-l-4 border-[#33A7F5] pl-3 py-0.5"
        >
          <div>
            <p className="text-sm font-semibold text-[#101828]">
              {formatNaira(walletsTotal, { decimals: walletsTotal > 0 ? 0 : 1 })}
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
              {formatNaira(beneficiariesTotal, {
                decimals: beneficiariesTotal > 0 ? 0 : 1,
              })}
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
