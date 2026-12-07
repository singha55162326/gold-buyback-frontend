'use client';

import { useEffect, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { formatWeight, formatDate } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';
import { canPickDates, today } from '@/components/date-range';
import { Pagination } from '@/components/pagination';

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
        <form onSubmit={handleApply} className="filter-bar">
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
            <button
              type="submit"
              className="btn-secondary h-9 py-0"
              disabled={!dirty || rangeInvalid || days.isFetching}
            >
              ຄົ້ນຫາ
            </button>
            {hasFilter && (
              <button type="button" className="filter-clear" onClick={handleClear}>
                ລ້າງ
              </button>
            )}
          </div>
          <div className="filter-tail">
            {rangeInvalid && (
              <span className="text-xs font-medium text-warning">ຈາກວັນທີ ຕ້ອງບໍ່ຫຼັງ ຫາວັນທີ</span>
            )}
            <span className="filter-note">
              {days.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ມື້`}
            </span>
          </div>
        </form>
      )}

      {/* ຕາຕະລາງຍອດຄຳຕໍ່ມື້ (Pagination 30 ລາຍການຕໍ່ໜ້າ) */}
      <div data-fade className="card">
        <div className="card-header">
          <h2 className="card-title">ຍອດຄຳຕໍ່ມື້</h2>
          <span className="num text-xs text-muted">
            {total.toLocaleString('en-US')} ມື້ · ໜ້າ {page}/{pageCount}
          </span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ຍອດຄຳຕໍ່ມື້">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th className="text-right">ຍອດຄຳຍົກມາ (g)</th>
                <th className="text-right">ຍອດຄຳສຸດທິ (g)</th>
                <th className="text-right">ສ່ວນຕ່າງ (g)</th>
              </tr>
            </thead>
            <tbody>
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
                <tr key={row.businessDayId}>
                  <td>{formatDate(row.date)}</td>
                  <td className="num text-right">{formatWeight(row.broughtForwardG)}</td>
                  <td className="num text-right">{formatWeight(row.netG)}</td>
                  <td className={`num text-right font-medium ${Number(row.differenceG) < 0 ? 'text-danger' : ''}`}>
                    {formatWeight(row.differenceG)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ຍົກມາ = ຍອດຕົ້ນມື້ຂອງ ສາງຄຳເກົ່າ + ສາງຄຳໃໝ່ · ສຸດທິ = ຍອດທ້າຍມື້ຂອງສອງສາງ ·
          ສ່ວນຕ່າງ = ຍົກມາ − ສຸດທິ
        </p>
      </div>
    </div>
  );
}
