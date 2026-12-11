'use client';

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Calendar, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { canPickDates, type HistoryRangeState } from './date-range';
import { ORDER_SEARCH_PLACEHOLDER } from './time-search-filter';

export function useOrderSearchFilter(initialSearch = '') {
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch.trim());

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const setSearchImmediate = useCallback((value: string) => {
    setSearchTerm(value);
    setDebouncedSearch(value.trim());
  }, []);

  const clearSearch = useCallback(() => {
    setSearchTerm('');
    setDebouncedSearch('');
  }, []);

  return {
    searchTerm,
    setSearchTerm,
    debouncedSearch,
    setSearchImmediate,
    clearSearch,
    hasActiveFilter: Boolean(searchTerm.trim()),
  };
}

export type OrderSearchFilterState = ReturnType<typeof useOrderSearchFilter>;

interface OrderFilterBarProps<T> {
  history: HistoryRangeState<T>;
  search: OrderSearchFilterState;
  statusSlot?: ReactNode;
  searchPlaceholder?: string;
}

export function OrderFilterBar<T>({
  history,
  search,
  statusSlot,
  searchPlaceholder = ORDER_SEARCH_PLACEHOLDER,
}: OrderFilterBarProps<T>) {
  const allowDates = canPickDates();
  const dirty = history.draftFrom !== history.from || history.draftTo !== history.to;

  return (
    <div className="space-y-2.5 border-b border-border bg-secondary/55 px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* ກຸ່ມຕົວກອງດ້ານຊ້າຍ: ວັນທີ + ສະຖານະ (ຖ້າມີ) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          {allowDates ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="filter-select-label inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--gold)]" aria-hidden="true" />
                <span>ວັນທີ</span>
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  className="filter-date"
                  type="date"
                  value={history.draftFrom}
                  max={history.draftTo || undefined}
                  onChange={(e) => history.setDraftFrom(e.target.value)}
                  aria-label="ຈາກວັນທີ"
                />
                <span className="filter-sep text-xs" aria-hidden="true">
                  –
                </span>
                <input
                  className="filter-date"
                  type="date"
                  value={history.draftTo}
                  min={history.draftFrom || undefined}
                  onChange={(e) => history.setDraftTo(e.target.value)}
                  aria-label="ຫາວັນທີ"
                />
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9"
                onClick={history.apply}
                disabled={!dirty || !history.canApply || history.isFetching}
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                ຄົ້ນຫາ
              </Button>

              {!history.isToday && (
                <button
                  type="button"
                  className="filter-clear cursor-pointer text-xs"
                  onClick={history.reset}
                >
                  ລ້າງວັນທີ
                </button>
              )}
            </div>
          ) : (
            <span className="filter-select-label">ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້</span>
          )}

          {statusSlot && (
            <>
              <span className="hidden h-6 w-px bg-border sm:inline-block" aria-hidden="true" />
              {statusSlot}
            </>
          )}
        </div>

        {/* ກຸ່ມຄົ້ນຫາດ້ານຂວາ */}
        <div className="flex w-full items-center gap-2 xl:w-auto xl:min-w-[340px] xl:max-w-[400px]">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              className="filter-date w-full pl-9 pr-3"
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              value={search.searchTerm}
              onChange={(e) => search.setSearchTerm(e.target.value)}
            />
          </div>
          {search.searchTerm && (
            <button
              type="button"
              className="filter-clear shrink-0 cursor-pointer text-xs"
              onClick={search.clearSearch}
            >
              ລ້າງ
            </button>
          )}
        </div>
      </div>

      {(history.problem || history.truncated || history.isFetching) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {history.problem && (
              <span className="font-medium text-warning">{history.problem}</span>
            )}
            {history.truncated && (
              <span className="font-medium text-warning">
                ເກີນ {history.maxRows.toLocaleString('en-US')} ແຖວ — ແຄບຊ່ວງວັນທີລົງ
              </span>
            )}
          </div>
          {history.isFetching && <span className="text-muted-foreground">ກຳລັງໂຫຼດ...</span>}
        </div>
      )}
    </div>
  );
}
