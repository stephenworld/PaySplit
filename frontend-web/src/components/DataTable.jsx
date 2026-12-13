import { useMemo, useState } from "react";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  formatRangeSummary,
} from "../hooks/usePagination";

const STATUS_TONE_MAP = {
  success: "bg-[#ECFDF3] text-[#027A48]",
  completed: "bg-[#ECFDF3] text-[#027A48]",
  approved: "bg-[#ECFDF3] text-[#027A48]",
  resolved: "bg-[#ECFDF3] text-[#027A48]",
  verified: "bg-[#ECFDF3] text-[#027A48]",
  active: "bg-[#ECFDF3] text-[#027A48]",
  open: "bg-[#EFF8FF] text-[#0B5A91]",
  pending: "bg-[#FFFAEB] text-[#B54708]",
  "pending review": "bg-[#FFFAEB] text-[#B54708]",
  "partially completed": "bg-[#FFFAEB] text-[#B54708]",
  "skipped — insufficient funds": "bg-[#FFFAEB] text-[#B54708]",
  processing: "bg-[#EFF8FF] text-[#0B5A91]",
  "in progress": "bg-[#EFF8FF] text-[#0B5A91]",
  in_progress: "bg-[#EFF8FF] text-[#0B5A91]",
  draft: "bg-[#EFF8FF] text-[#0B5A91]",
  unverified: "bg-[#FFFAEB] text-[#B54708]",
  paused: "bg-[#F2F4F7] text-[#475467]",
  closed: "bg-[#F2F4F7] text-[#475467]",
  inactive: "bg-[#F2F4F7] text-[#475467]",
  failed: "bg-[#FEF3F2] text-[#B42318]",
  rejected: "bg-[#FEF3F2] text-[#B42318]",
  suspended: "bg-[#FEF3F2] text-[#B42318]",
};

export function TableCategoryPill({ children }) {
  return (
    <span className="inline-flex items-center rounded-md border border-[#EAECF0] bg-white px-2.5 py-0.5 text-xs font-medium text-[#344054] whitespace-nowrap">
      {children}
    </span>
  );
}

export function TableStatusPill({ status, className = "" }) {
  const key = String(status || "").trim().toLowerCase();
  const tone = STATUS_TONE_MAP[key] || "bg-[#F2F4F7] text-[#344054]";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${tone} ${className}`}
    >
      {status}
    </span>
  );
}

function buildPageTokens(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const tokens = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    tokens.push("ellipsis-left");
  }
  for (let p = windowStart; p <= windowEnd; p += 1) {
    tokens.push(p);
  }
  if (windowEnd < totalPages - 1) {
    tokens.push("ellipsis-right");
  }
  tokens.push(totalPages);
  return tokens;
}

export function TablePagination({
  page = 1,
  totalPages = 1,
  pageSize = DEFAULT_PAGE_SIZE,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  onPageChange,
  onPageSizeChange,
}) {
  if (!onPageChange) return null;

  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.min(Math.max(1, Number(page) || 1), safeTotalPages);
  const tokens = buildPageTokens(safePage, safeTotalPages);

  return (
    <div className="flex w-full sm:w-auto flex-wrap items-center justify-between sm:justify-end gap-2.5">
      {typeof onPageSizeChange === "function" && (
        <label className="inline-flex items-center gap-1.5 text-xs text-[#667085]">
          <span>Rows</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="min-h-11 md:min-h-8 rounded-lg border border-[#EAECF0] bg-white px-2 text-base md:text-xs font-medium text-[#101828] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 cursor-pointer"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      )}

      <nav
        aria-label="Table pagination"
        className="flex flex-wrap items-center gap-1"
      >
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label="Previous page"
          className="inline-flex min-h-11 min-w-11 md:min-h-8 md:min-w-0 items-center justify-center rounded-lg border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#344054] transition hover:bg-[#F9FAFB] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          Prev
        </button>

        {tokens.map((token) =>
          typeof token === "string" ? (
            <span
              key={token}
              aria-hidden="true"
              className="inline-flex min-h-11 md:min-h-8 items-center px-1.5 text-xs text-[#98A2B3]"
            >
              &hellip;
            </span>
          ) : (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-label={`Page ${token}`}
              aria-current={token === safePage ? "page" : undefined}
              className={`inline-flex h-11 w-11 md:h-8 md:w-8 items-center justify-center rounded-lg text-xs font-medium transition cursor-pointer ${
                token === safePage
                  ? "bg-[#101828] text-white"
                  : "text-[#667085] hover:bg-gray-100"
              }`}
            >
              {token}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={safePage >= safeTotalPages}
          onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
          aria-label="Next page"
          className="inline-flex min-h-11 min-w-11 md:min-h-8 md:min-w-0 items-center justify-center rounded-lg border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#344054] transition hover:bg-[#F9FAFB] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          Next
        </button>
      </nav>
    </div>
  );
}

/**
 * Standardized presentational table primitive matching the mockup anatomy:
 * - Outer card surface with optional header toolbar (title, search, filter pills, custom controls)
 * - Framed inner rounded table (#EAECF0 border, #F9FAFB header with bottom border, #F2F4F7 row dividers)
 * - Unified skeleton loading, empty state, error alert, mobile stacked card list, and 10-per-page pagination footer
 */
export default function DataTable({
  title,
  headerActions,
  toolbarContent,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search",
  searchId,
  tabs = [],
  activeTab,
  onTabChange,
  tabsAriaLabel = "Table filter",
  columns = [],
  rows = [],
  getRowKey = (row, idx) => row?.id ?? idx,
  rowClassName,
  onRowClick,
  showRowChevron = false,
  selectable = false,
  selectedIds = [],
  onToggleRow,
  onToggleAll,
  allSelected = false,
  selectAllLabel = "Select all rows",
  getRowSelectLabel = () => "Select row",
  tableMinWidth = "min-w-[760px]",
  cellPaddingX = "px-4 sm:px-5",
  loading = false,
  skeletonRows = 4,
  error = "",
  emptyTitle = "No records found",
  emptyDescription = "",
  emptyActionLabel = "",
  onEmptyAction,
  footerSummary,
  footerAction,
  pagination,
  disablePagination = false,
  defaultPageSize = DEFAULT_PAGE_SIZE,
  showPageSizeSelector = true,
  embedded = false,
  className = "",
}) {
  const filterKey = `${String(searchValue ?? "")}::${String(activeTab ?? "")}`;
  const [clientState, setClientState] = useState({
    filterKey,
    page: 1,
    pageSize: defaultPageSize,
  });

  const isServerPaginated = Boolean(pagination && typeof pagination.onPageChange === "function");

  const activeClientPage =
    clientState.filterKey === filterKey ? clientState.page : 1;
  const activeClientPageSize = clientState.pageSize || defaultPageSize;
  const clientTotal = rows.length;
  const clientTotalPages = Math.max(1, Math.ceil(clientTotal / activeClientPageSize));
  const safeClientPage = Math.min(Math.max(1, activeClientPage), clientTotalPages);

  const displayRows = useMemo(() => {
    if (isServerPaginated || disablePagination) return rows;
    const start = (safeClientPage - 1) * activeClientPageSize;
    return rows.slice(start, start + activeClientPageSize);
  }, [
    isServerPaginated,
    disablePagination,
    rows,
    safeClientPage,
    activeClientPageSize,
  ]);

  const effectivePagination = useMemo(() => {
    if (disablePagination) return null;
    if (isServerPaginated) {
      return {
        page: pagination.page ?? 1,
        totalPages: pagination.totalPages ?? 1,
        pageSize: pagination.pageSize ?? defaultPageSize,
        onPageChange: pagination.onPageChange,
        onPageSizeChange: pagination.onPageSizeChange,
      };
    }
    return {
      page: safeClientPage,
      totalPages: clientTotalPages,
      pageSize: activeClientPageSize,
      onPageChange: (nextPage) =>
        setClientState((prev) => ({
          ...prev,
          filterKey,
          page: Math.min(Math.max(1, nextPage), clientTotalPages),
        })),
      onPageSizeChange: showPageSizeSelector
        ? (nextSize) =>
            setClientState({
              filterKey,
              page: 1,
              pageSize: nextSize,
            })
        : undefined,
    };
  }, [
    disablePagination,
    isServerPaginated,
    pagination,
    defaultPageSize,
    safeClientPage,
    clientTotalPages,
    activeClientPageSize,
    filterKey,
    showPageSizeSelector,
  ]);

  const resolvedFooterSummary = useMemo(() => {
    if (footerSummary !== undefined) return footerSummary;
    if (isServerPaginated) {
      return formatRangeSummary({
        page: pagination.page ?? 1,
        pageSize: pagination.pageSize ?? defaultPageSize,
        total: pagination.total,
        visibleCount: displayRows.length,
      });
    }
    if (disablePagination) {
      return displayRows.length > 0
        ? `Showing 1–${displayRows.length} of ${displayRows.length}`
        : "Showing 0 of 0";
    }
    return formatRangeSummary({
      page: safeClientPage,
      pageSize: activeClientPageSize,
      total: clientTotal,
      visibleCount: displayRows.length,
    });
  }, [
    footerSummary,
    isServerPaginated,
    pagination,
    defaultPageSize,
    displayRows.length,
    disablePagination,
    safeClientPage,
    activeClientPageSize,
    clientTotal,
  ]);

  const showToolbar =
    Boolean(title) ||
    Boolean(headerActions) ||
    typeof onSearchChange === "function" ||
    tabs.length > 0;

  const colSpan =
    columns.length + (selectable ? 1 : 0) + (showRowChevron ? 1 : 0);

  const outerClasses = embedded
    ? className
    : `rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6 ${className}`;

  const renderEmptyState = (compact = false) => (
    <div className={`${compact ? "py-10" : "py-12"} px-4 text-center`}>
      <p className="text-sm font-semibold text-[#101828]">{emptyTitle}</p>
      {emptyDescription && (
        <p className="mt-1 text-xs text-[#667085]">{emptyDescription}</p>
      )}
      {emptyActionLabel && onEmptyAction && (
        <button
          type="button"
          onClick={onEmptyAction}
          className="mt-4 min-h-10 rounded-xl bg-[#33A7F5] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2696e3] cursor-pointer"
        >
          {emptyActionLabel}
        </button>
      )}
    </div>
  );

  return (
    <section className={outerClasses}>
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title ? (
            typeof title === "string" ? (
              <h2 className="text-sm sm:text-base font-medium text-[#101828]">
                {title}
              </h2>
            ) : (
              title
            )
          ) : (
            <div />
          )}

          <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            {typeof onSearchChange === "function" && (
              <div className="relative w-full sm:w-auto">
                <svg
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#98A2B3]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                </svg>
                <input
                  id={searchId}
                  type="search"
                  value={searchValue ?? ""}
                  onChange={(e) => {
                    setClientState((prev) => ({
                      ...prev,
                      filterKey: `${e.target.value}::${String(activeTab ?? "")}`,
                      page: 1,
                    }));
                    onSearchChange(e.target.value);
                  }}
                  placeholder={searchPlaceholder}
                  className="min-h-11 md:min-h-9 w-full sm:w-48 rounded-xl border border-[#EAECF0] bg-white py-2 md:py-1.5 pl-8 pr-3 text-base md:text-xs text-[#101828] placeholder:text-[#98A2B3] outline-none transition focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20"
                />
              </div>
            )}

            {tabs.length > 0 && (
              <div
                role="tablist"
                aria-label={tabsAriaLabel}
                className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-0.5 text-xs no-scrollbar"
              >
                {tabs.map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setClientState((prev) => ({
                          ...prev,
                          filterKey: `${String(searchValue ?? "")}::${String(tab.id ?? "")}`,
                          page: 1,
                        }));
                        onTabChange?.(tab.id);
                      }}
                      className={`min-h-9 md:min-h-0 flex-1 sm:flex-initial whitespace-nowrap rounded-lg px-3 md:px-2.5 py-1.5 md:py-1 transition cursor-pointer ${
                        selected
                          ? "bg-white font-medium text-[#101828] shadow-xs"
                          : "text-[#667085] hover:text-[#101828]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}

            {headerActions}
          </div>
        </div>
      )}

      {toolbarContent}

      {error && (
        <div
          role="alert"
          className={`${showToolbar || toolbarContent ? "mt-4 " : ""}rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs sm:text-sm text-red-700`}
        >
          {error}
        </div>
      )}

      {/* Framed Table (preserved across desktop & mobile inside contained horizontal scroll) */}
      <div
        className={`${showToolbar || toolbarContent || error ? "mt-4 " : ""}overflow-hidden rounded-xl border border-[#EAECF0] bg-white`}
      >
        <div className="overflow-x-auto">
          <table className={`w-full ${tableMinWidth} text-left border-collapse`}>
            <thead>
              <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                {selectable && (
                  <th className="w-11 py-3.5 pl-4 pr-2 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => onToggleAll?.()}
                      aria-label={selectAllLabel}
                      className="h-4 w-4 rounded border-[#D0D5DD] accent-[#33A7F5] cursor-pointer"
                    />
                  </th>
                )}
                {columns.map((col) => {
                  const alignCls =
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                        ? "text-center"
                        : "text-left";
                  return (
                    <th
                      key={col.key}
                      className={`py-3.5 ${cellPaddingX} font-medium whitespace-nowrap ${alignCls} ${col.headerClassName || ""}`}
                    >
                      {col.header}
                    </th>
                  );
                })}
                {showRowChevron && <th className="w-10 py-3.5 pr-4 whitespace-nowrap" aria-label="Details" />}
              </tr>
            </thead>

            {(loading || displayRows.length > 0) && (
              <tbody className="divide-y divide-[#F2F4F7] text-xs sm:text-sm text-[#344054]">
                {loading
                  ? Array.from({ length: skeletonRows }, (_, idx) => (
                      <tr key={idx}>
                        <td colSpan={colSpan || 1} className={`${cellPaddingX} py-3.5`}>
                          <div className="h-7 animate-pulse rounded-lg bg-gray-100" />
                        </td>
                      </tr>
                    ))
                  : displayRows.map((row, idx) => {
                      const rowKey = getRowKey(row, idx);
                      const isSelected = selectedIds.includes(rowKey);
                      const extraRowClass =
                        typeof rowClassName === "function"
                          ? rowClassName(row)
                          : rowClassName || "";

                      return (
                        <tr
                          key={rowKey}
                          onClick={onRowClick ? () => onRowClick(row) : undefined}
                          className={`transition-colors ${
                            onRowClick
                              ? "hover:bg-[#F9FAFB] cursor-pointer"
                              : "hover:bg-[#F9FAFB]/70"
                          } ${extraRowClass}`}
                        >
                          {selectable && (
                            <td
                              className="py-3.5 pl-4 pr-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => onToggleRow?.(rowKey, row)}
                                aria-label={getRowSelectLabel(row)}
                                className="h-4 w-4 rounded border-[#D0D5DD] accent-[#33A7F5] cursor-pointer"
                              />
                            </td>
                          )}

                          {columns.map((col) => {
                            const alignCls =
                              col.align === "right"
                                ? "text-right"
                                : col.align === "center"
                                  ? "text-center"
                                  : "text-left";
                            return (
                              <td
                                key={col.key}
                                className={`py-3.5 ${cellPaddingX} ${alignCls} ${col.cellClassName || ""}`}
                              >
                                {col.render ? col.render(row, idx) : row?.[col.key]}
                              </td>
                            );
                          })}

                          {showRowChevron && (
                            <td className="py-3.5 pr-4 text-right text-[#98A2B3]">
                              &rsaquo;
                            </td>
                          )}
                        </tr>
                      );
                    })}
              </tbody>
            )}
          </table>
        </div>

        {!loading && displayRows.length === 0 && (
          <div className="w-full">{renderEmptyState()}</div>
        )}
      </div>

      {(resolvedFooterSummary || footerAction || effectivePagination) && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between text-xs text-[#667085]">
          <div className="flex flex-wrap items-center gap-3">
            {resolvedFooterSummary && <span>{resolvedFooterSummary}</span>}
            {footerAction}
          </div>
          {effectivePagination && <TablePagination {...effectivePagination} />}
        </div>
      )}
    </section>
  );
}
