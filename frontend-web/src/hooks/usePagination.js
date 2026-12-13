import { useCallback, useMemo, useState } from "react";

export const DEFAULT_PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = [10, 25, 50];

export function formatRangeSummary({
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
  total,
  visibleCount = 0,
}) {
  const resolvedTotal =
    typeof total === "number" ? Math.max(0, total) : Math.max(0, visibleCount);
  if (resolvedTotal === 0 || visibleCount === 0) {
    return "Showing 0 of 0";
  }
  const start = (Math.max(1, page) - 1) * Math.max(1, pageSize) + 1;
  const end = Math.min(resolvedTotal, start + visibleCount - 1);
  return `Showing ${start}–${end} of ${resolvedTotal}`;
}

/**
 * Reusable pagination state hook supporting both server-paginated queries and
 * client-side collections, with automatic clamping and page-size resets.
 */
export function usePagination({
  initialPage = 1,
  initialPageSize = DEFAULT_PAGE_SIZE,
  totalItems = 0,
  totalPages: totalPagesProp,
} = {}) {
  const [page, setPageState] = useState(initialPage);
  const [pageSize, setPageSizeState] = useState(initialPageSize);

  const totalPages = useMemo(() => {
    if (typeof totalPagesProp === "number" && totalPagesProp >= 1) {
      return Math.max(1, Math.floor(totalPagesProp));
    }
    return Math.max(1, Math.ceil((Number(totalItems) || 0) / pageSize));
  }, [totalPagesProp, totalItems, pageSize]);

  const safePage = Math.min(Math.max(1, page), totalPages);

  const setPage = useCallback(
    (nextPage) => {
      setPageState((prev) => {
        const resolved =
          typeof nextPage === "function" ? nextPage(Math.min(Math.max(1, prev), totalPages)) : nextPage;
        const parsed = Math.max(1, Number(resolved) || 1);
        return Math.min(parsed, totalPages);
      });
    },
    [totalPages],
  );

  const setPageSize = useCallback((nextSize) => {
    const parsed = Math.max(1, Number(nextSize) || DEFAULT_PAGE_SIZE);
    setPageSizeState(parsed);
    setPageState(1);
  }, []);

  const resetPage = useCallback(() => {
    setPageState(1);
  }, []);

  const sliceItems = useCallback(
    (items = []) => {
      const start = (safePage - 1) * pageSize;
      return items.slice(start, start + pageSize);
    },
    [safePage, pageSize],
  );

  return {
    page: safePage,
    pageSize,
    totalPages,
    setPage,
    setPageSize,
    resetPage,
    sliceItems,
  };
}
