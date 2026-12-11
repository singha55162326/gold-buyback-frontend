'use client';

import { useEffect, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { formatWeight, formatDate } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';
import { canPickDates, today } from '@/components/date-range';
import { Pagination } from '@/components/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const PAGE_SIZE = 30;

/** ໜຶ່ງແຖວຕໍ່ມື້ການຄ້າ — ຕົວເລກລ້ວນມາຈາກ server. */
interface WealthDay {
  businessDayId: string;
  date: string;
  broughtForwardG: string;
  netG: string;
  differenceG: string;
}

interface WealthHistoryResponse {
  rows: WealthDay[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  fromDate: string | null;
  toDate: string | null;
}

/**
 * TOR §3.7 — Wealth (ຍອດຄຳຕໍ່ມື້).
 *
 * ສະແດງສະເພາະຕາຕະລາງປະຫວັດຍອດຄຳຕໍ່ມື້ ພ້ອມຕົວກອງຊ່ວງວັນທີ (ຈາກວັນທີ – ຫາວັນທີ)
 * ແລະ Server-side Pagination ຈຳກັດ 30 ລາຍການຕໍ່ໜ້າ.
 */
export default function WealthPage() {
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [appliedFrom, setAppliedFrom] = useState('');
  const [appliedTo, setAppliedTo] = useState('');
  const [page, setPage] = useState(1);

  const rangeInvalid = Boolean(draftFrom && draftTo && draftFrom > draftTo);
  const dirty = draftFrom !== appliedFrom || draftTo !== appliedTo;
  const hasFilter = Boolean(appliedFrom || appliedTo || draftFrom || draftTo);

  const search = new URLSearchParams({
    page: String(page),
    page_size: String(PAGE_SIZE),
  });
  if (appliedFrom) search.set('from_date', appliedFrom);
  if (appliedTo) search.set('to_date', appliedTo);

  const days = useQuery({
    queryKey: ['ledger', 'wealth', 'history', page, appliedFrom, appliedTo],
    queryFn: () => api.get<WealthHistoryResponse>(`/ledger/wealth/history?${search.toString()}`),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const data = days.data;
  const historyRows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const pageCount = data?.pageCount ?? 1;

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const fromRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const toRow = Math.min(page * PAGE_SIZE, total);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (rangeInvalid || !dirty || days.isFetching) return;
    setAppliedFrom(draftFrom);
    setAppliedTo(draftTo);
    setPage(1);
  };

  const handleClear = () => {
    setDraftFrom('');
    setDraftTo('');
    setAppliedFrom('');
    setAppliedTo('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="Wealth"
        subtitle="ຍອດຄຳຕໍ່ມື້: ຍອດຄຳຍົກມາ, ຍອດຄຳສຸດທິ ແລະ ສ່ວນຕ່າງລາຍວັນ (TOR §3.7)"
      />

      {canPickDates() && (
        <Card className="overflow-hidden rounded-xl">
          <form onSubmit={handleApply} className="filter-bar border-b-0">
            <div className="filter-dates">
              <span className="filter-select-label">ວັນທີ</span>
              <input
                className="filter-date"
                type="date"
                aria-label="ຈາກວັນທີ"
                value={draftFrom}
                max={draftTo || today()}
                onChange={(e) => setDraftFrom(e.target.value)}
              />
              <span className="filter-sep">–</span>
              <input
                className="filter-date"
                type="date"
                aria-label="ຫາວັນທີ"
                value={draftTo}
                min={draftFrom || undefined}
                max={today()}
                onChange={(e) => setDraftTo(e.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                className="h-9 px-3.5"
                disabled={!dirty || rangeInvalid || days.isFetching}
              >
                ຄົ້ນຫາ
              </Button>
              {hasFilter && (
                <Button type="button" variant="ghost" size="sm" className="h-9 text-primary" onClick={handleClear}>
                  ລ້າງ
                </Button>
              )}
            </div>
            <div className="filter-tail">
              {rangeInvalid && (
                <span className="text-xs font-medium text-[var(--warning)]">ຈາກວັນທີ ຕ້ອງບໍ່ຫຼັງ ຫາວັນທີ</span>
              )}
              <Badge variant="secondary" className="num tabular-nums font-normal">
                {days.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ມື້`}
              </Badge>
            </div>
          </form>
        </Card>
      )}

      {/* ຕາຕະລາງຍອດຄຳຕໍ່ມື້ (Pagination 30 ລາຍການຕໍ່ໜ້າ) */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ຍອດຄຳຕໍ່ມື້</h2>
          <Badge variant="gold" className="num tabular-nums font-normal">
            {total.toLocaleString('en-US')} ມື້ · ໜ້າ {page}/{pageCount}
          </Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ຍອດຄຳຕໍ່ມື້">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ</TableHead>
                <TableHead className="text-right">ຍອດຄຳຍົກມາ (g)</TableHead>
                <TableHead className="text-right">ຍອດຄຳສຸດທິ (g)</TableHead>
                <TableHead className="text-right">ສ່ວນຕ່າງ (g)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={4}
                isLoading={days.isLoading}
                isError={days.isError}
                error={days.error}
                isEmpty={!days.isLoading && !days.isError && historyRows.length === 0}
                emptyText="ຍັງບໍ່ມີຂໍ້ມູນຍອດຄຳລາຍວັນ"
                onRetry={() => void days.refetch()}
              />
              {historyRows.map((row) => (
                <TableRow key={row.businessDayId}>
                  <TableCell className="num tabular-nums font-medium">{formatDate(row.date)}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatWeight(row.broughtForwardG)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatWeight(row.netG)}</TableCell>
                  <TableCell className={`num tabular-nums text-right font-medium ${Number(row.differenceG) < 0 ? 'text-[var(--danger)]' : ''}`}>
                    {formatWeight(row.differenceG)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Pagination
          compact
          page={page}
          pageCount={pageCount}
          pageSize={PAGE_SIZE}
          total={total}
          from={fromRow}
          to={toRow}
          setPage={setPage}
          setPageSize={() => {}}
        />
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          ຍົກມາ = ຍອດຕົ້ນມື້ຂອງ ສາງຄຳເກົ່າ + ສາງຄຳໃໝ່ · ສຸດທິ = ຍອດທ້າຍມື້ຂອງສອງສາງ ·
          ສ່ວນຕ່າງ = ຍົກມາ − ສຸດທິ
        </p>
      </Card>
    </div>
  );
}
