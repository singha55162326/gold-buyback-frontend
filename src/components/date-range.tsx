'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Calendar, Search } from 'lucide-react';
import { api, getStoredUser } from '@/lib/api';
import { Button } from '@/components/ui/button';

/** What every paginated history endpoint returns. */
export interface PagedResult<T> {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  fromDate: string;
  toDate: string;
}

/** The server's ceiling for `all=true` — keep in step with MAX_EXPORT_ROWS. */
const MAX_ROWS = 5000;

/** Today as YYYY-MM-DD in the shop's local time, never UTC. */
export function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function canPickDates(): boolean {
  return getStoredUser()?.role !== 'VALUER';
}

export function isValidRange(from: string, to: string): boolean {
  return Boolean(from) && Boolean(to) && from <= to;
}

export function rangeProblem(from: string, to: string): string | null {
  if (!from || !to) return 'ກອກທັງ ຈາກວັນທີ ແລະ ຫາວັນທີ';
  if (from > to) return 'ຈາກວັນທີ ຕ້ອງບໍ່ຫຼັງ ຫາວັນທີ';
  return null;
}

interface Options {
  params?: Record<string, string | number | undefined>;
  enabled?: boolean;
  refetchInterval?: number;
}

export function useHistoryRange<T>(queryKey: readonly unknown[], path: string, options: Options = {}) {
  const { params = {}, enabled = true, refetchInterval } = options;
  const live = refetchInterval !== undefined;

  const [draftFrom, setDraftFrom] = useState(today());
  const [draftTo, setDraftTo] = useState(today());
  const [applied, setApplied] = useState({ from: today(), to: today() });

  const startTimeParam = params.start_time !== undefined ? String(params.start_time) : '';
  const endTimeParam = params.end_time !== undefined ? String(params.end_time) : '';
  const hasInvalidSameDayTime = Boolean(
    applied.from &&
      applied.to &&
      applied.from === applied.to &&
      startTimeParam &&
      endTimeParam &&
      startTimeParam > endTimeParam,
  );

  const search = new URLSearchParams({ all: 'true' });
  if (applied.from) search.set('from_date', applied.from);
  if (applied.to) search.set('to_date', applied.to);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') search.set(k, String(v));
  }

  const query = useQuery({
    queryKey: [...queryKey, applied.from, applied.to, params],
    queryFn: () => api.get<PagedResult<T>>(`${path}?${search.toString()}`),
    enabled: enabled && !hasInvalidSameDayTime,
    placeholderData: keepPreviousData,
    refetchInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: live,
    ...(live ? { staleTime: 0 } : {}),
  });

  const data = query.data;
  const rows = data?.rows ?? [];

  return {
    rows,
    data,
    total: data?.total ?? 0,
    truncated: (data?.total ?? 0) > rows.length,
    maxRows: MAX_ROWS,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: () => void query.refetch(),

    from: data?.fromDate ?? applied.from,
    to: data?.toDate ?? applied.to,
    draftFrom,
    draftTo,
    setDraftFrom,
    setDraftTo,
    canApply: isValidRange(draftFrom, draftTo),
    problem: rangeProblem(draftFrom, draftTo),
    apply: () => {
      if (!isValidRange(draftFrom, draftTo)) return;
      setApplied({ from: draftFrom, to: draftTo });
    },
    reset: () => {
      setDraftFrom(today());
      setDraftTo(today());
      setApplied({ from: today(), to: today() });
    },
    isToday: applied.from === today() && applied.to === today(),
  };
}

export type HistoryRangeState<T> = ReturnType<typeof useHistoryRange<T>>;

export function DateRangeFilter<T>({
  history,
  labelLo = 'ວັນທີ',
}: {
  history: HistoryRangeState<T>;
  labelLo?: string;
}) {
  if (!canPickDates()) {
    return (
      <div className="filter-bar">
        <span className="filter-select-label">ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້</span>
      </div>
    );
  }

  const dirty = history.draftFrom !== history.from || history.draftTo !== history.to;

  return (
    <div className="filter-bar">
      <div className="filter-dates">
        <span className="filter-select-label inline-flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
          <span>{labelLo}</span>
        </span>
        <input
          className="filter-date"
          type="date"
          value={history.draftFrom}
          max={history.draftTo || undefined}
          onChange={(e) => history.setDraftFrom(e.target.value)}
          aria-label="ຈາກວັນທີ"
        />
        <span className="filter-sep">–</span>
        <input
          className="filter-date"
          type="date"
          value={history.draftTo}
          min={history.draftFrom || undefined}
          onChange={(e) => history.setDraftTo(e.target.value)}
          aria-label="ຫາວັນທີ"
        />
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
          <button type="button" className="filter-clear" onClick={history.reset}>
            ລ້າງ
          </button>
        )}
      </div>

      <div className="filter-tail">
        {history.problem && (
          <span className="text-xs font-medium text-warning">{history.problem}</span>
        )}
        {history.truncated && (
          <span className="text-xs font-medium text-warning">
            ເກີນ {history.maxRows.toLocaleString('en-US')} ແຖວ — ແຄບຊ່ວງວັນທີລົງ
          </span>
        )}
        <span className="filter-note">
          {history.isFetching ? 'ກຳລັງໂຫຼດ...' : `${history.total.toLocaleString('en-US')} ລາຍການ`}
        </span>
      </div>
    </div>
  );
}
