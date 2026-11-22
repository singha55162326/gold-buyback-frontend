'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatByCurrency, formatDateTime, formatLak, formatWeight } from '@/lib/format';
import { statusClass } from '@/lib/status';
import {
  canPickDates,
  isValidRange,
  rangeProblem,
  today,
  type PagedResult,
} from '@/components/date-range';
import { Dialog } from '@/components/dialog';
import { DEFAULT_PAGE_SIZE, Pagination } from '@/components/pagination';
import { TableStateRow } from '@/components/query-state';

type Currency = 'LAK' | 'THB' | 'USD';
type ApprovalModule = 'BUYBACK' | 'EXCHANGE' | 'CREDIT';
type TypeFilter = '' | ApprovalModule;
type StatusFilter = '' | 'DECISION_APPROVED' | 'APPROVED' | 'COMPLETED' | 'REJECTED';

export interface ApprovalHistoryLeg {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId: string | null;
  bankNameLo: string | null;
  currency: Currency;
  amount: string;
  amountLak: string;
  changeLak: string;
}

export interface ApprovalHistoryLine {
  id: string;
  label: string;
  weightG: string;
  quantity: number;
  amountLak: string | null;
}

export interface ApprovalHistoryItem {
  id: string;
  type: ApprovalModule;
  code: string;
  decision: 'APPROVED' | 'REJECTED' | 'CANCELLED';
  status: string;
  createdAt: string;
  approvedAt: string | null;
  confirmedAt: string | null;
  settledAt: string | null;
  rejectReason: string | null;
  customerPhone: string;
  detailSummary: string;
  amountLak: string;
  sellPrice: string | null;
  downPayment: string | null;
  outstanding: string | null;
  createdBy: string;
  updatedBy: string;
  legs: ApprovalHistoryLeg[];
  lines: ApprovalHistoryLine[];
}

const MODULE_LABEL: Record<ApprovalModule, string> = {
  BUYBACK: 'Buyback',
  EXCHANGE: 'ປ່ຽນເປັນເງິນ',
  CREDIT: 'ສິນເຊື່ອ',
};

function statusLabelFor(type: ApprovalModule, status: string): string {
  if (status === 'APPROVED') {
    return type === 'BUYBACK' ? 'ອະນຸມັດແລ້ວ — ລໍຖ້າຢືນຢັນ' : 'ອະນຸມັດແລ້ວ';
  }
  if (status === 'COMPLETED') return 'ສຳເລັດ';
  if (status === 'REJECTED') return 'ປະຕິເສດ';
  if (status === 'CANCELLED') return 'ຍົກເລີກ';
  return status;
}

function formatLegsSummary(legs: ApprovalHistoryLeg[]): string {
  if (legs.length === 0) return '—';
  return legs
    .map(
      (leg) =>
        `${leg.method === 'CASH' ? 'ສົດ' : `ໂອນ ${leg.bankNameLo ?? ''}`.trim()} ${formatByCurrency(leg.amount, leg.currency)}`,
    )
    .join(' + ');
}

/**
 * ແຖບ "ປະຫວັດ Approve" ສຳລັບໜ້າ Payment Approvals:
 * ໃຊ້ Endpoint ລວມ `GET /approvals/history` ທີ່ກອງຕາມ `approvedAt`,
 * ລວມ Buyback / ປ່ຽນເປັນເງິນ / ສິນເຊື່ອ ພ້ອມຕົວກອງ ແລະ Server-side Pagination.
 */
export function ApprovalHistoryTab() {
  const allowDates = canPickDates();
  const [draftFrom, setDraftFrom] = useState(today());
  const [draftTo, setDraftTo] = useState(today());
  const [applied, setApplied] = useState({ from: today(), to: today() });

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [viewing, setViewing] = useState<ApprovalHistoryItem | null>(null);

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const rangeOk = isValidRange(applied.from, applied.to);
  const problem = rangeProblem(draftFrom, draftTo);
  const dirty = draftFrom !== applied.from || draftTo !== applied.to;
  const isToday = applied.from === today() && applied.to === today();

  const qs = new URLSearchParams({
    from_date: applied.from,
    to_date: applied.to,
    page: String(page),
    page_size: String(pageSize),
  });
  if (typeFilter) qs.set('type', typeFilter);
  if (statusFilter === 'DECISION_APPROVED') qs.set('decision', 'APPROVED');
  else if (statusFilter) qs.set('status', statusFilter);
  if (debouncedSearch) qs.set('search', debouncedSearch);

  const historyQuery = useQuery({
    queryKey: [
      'approvals',
      'history',
      applied.from,
      applied.to,
      typeFilter,
      statusFilter,
      debouncedSearch,
      page,
      pageSize,
    ],
    queryFn: () => api.get<PagedResult<ApprovalHistoryItem>>(`/approvals/history?${qs.toString()}`),
    enabled: rangeOk,
    placeholderData: keepPreviousData,
  });

  const rows = Array.isArray(historyQuery.data?.rows) ? historyQuery.data.rows : [];
  const total = historyQuery.data?.total ?? 0;
  const pageCount = historyQuery.data?.pageCount ?? 1;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const applyDates = () => {
    if (!isValidRange(draftFrom, draftTo)) return;
    setApplied({ from: draftFrom, to: draftTo });
    setPage(1);
  };

  const resetDates = () => {
    const t = today();
    setDraftFrom(t);
    setDraftTo(t);
    setApplied({ from: t, to: t });
    setPage(1);
  };

  const hasFilters = Boolean(typeFilter || statusFilter || searchTerm.trim());

  const clearFilters = () => {
    setTypeFilter('');
    setStatusFilter('');
    setSearchTerm('');
    setDebouncedSearch('');
    setPage(1);
  };

  return (
    <>
      <div data-fade className="card">
        <div className="card-header flex-wrap">
          <div>
            <h2 className="card-title">ປະຫວັດ Approve</h2>
            <p className="text-xs text-muted">
              ລາຍການ Buyback, ປ່ຽນເປັນເງິນ ແລະ ສິນເຊື່ອ ທີ່ຜ່ານການ Approve ຫຼື Reject ແລ້ວ (ກອງຕາມວັນທີ Approve/Reject)
            </p>
          </div>
          <span className="num text-xs text-muted">
            {historyQuery.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ລາຍການ`}
          </span>
        </div>

        {/* Filter bar: ວັນທີ + ປະເພດ + ສະຖານະ + ຄົ້ນຫາ */}
        <div className="border-b border-line bg-recessed px-4 py-3.5 sm:px-5 space-y-2.5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
              {allowDates ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="filter-select-label">ວັນທີ</span>
                  <input
                    className="filter-date"
                    type="date"
                    value={draftFrom}
                    max={draftTo || undefined}
                    onChange={(e) => setDraftFrom(e.target.value)}
                    aria-label="ຈາກວັນທີ"
                  />
                  <span className="filter-sep text-xs" aria-hidden="true">–</span>
                  <input
                    className="filter-date"
                    type="date"
                    value={draftTo}
                    min={draftFrom || undefined}
                    onChange={(e) => setDraftTo(e.target.value)}
                    aria-label="ຫາວັນທີ"
                  />
                  <button
                    type="button"
                    className="btn-secondary h-[38px] px-3.5 py-0 text-xs font-semibold"
                    onClick={applyDates}
                    disabled={!dirty || !isValidRange(draftFrom, draftTo) || historyQuery.isFetching}
                  >
                    ຄົ້ນຫາ
                  </button>
                  {!isToday && (
                    <button
                      type="button"
                      className="filter-clear text-xs"
                      onClick={resetDates}
                    >
                      ລ້າງວັນທີ
                    </button>
                  )}
                </div>
              ) : (
                <span className="filter-select-label">ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້</span>
              )}

              <span className="hidden sm:inline-block h-6 w-px bg-line" aria-hidden="true" />

              <label className="flex items-center gap-2">
                <span className="filter-select-label">ປະເພດ</span>
                <select
                  className="filter-date"
                  aria-label="ກັ່ນຕອງຕາມປະເພດ"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as TypeFilter);
                    setPage(1);
                  }}
                >
                  <option value="">ທຸກປະເພດ</option>
                  <option value="BUYBACK">Buyback</option>
                  <option value="EXCHANGE">ປ່ຽນເປັນເງິນ</option>
                  <option value="CREDIT">ສິນເຊື່ອ</option>
                </select>
              </label>

              <label className="flex items-center gap-2">
                <span className="filter-select-label">ສະຖານະ</span>
                <select
                  className="filter-date"
                  aria-label="ກັ່ນຕອງຕາມສະຖານະ"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as StatusFilter);
                    setPage(1);
                  }}
                >
                  <option value="">ທຸກສະຖານະ</option>
                  <option value="DECISION_APPROVED">Approve ແລ້ວ (ທັງໝົດ)</option>
                  <option value="APPROVED">ອະນຸມັດແລ້ວ (APPROVED)</option>
                  <option value="COMPLETED">ສຳເລັດ (COMPLETED)</option>
                  <option value="REJECTED">ປະຕິເສດ (REJECTED)</option>
                </select>
              </label>
            </div>

            <div className="flex w-full items-center gap-2 xl:w-auto xl:min-w-[300px] xl:max-w-[380px]">
              <div className="relative flex-1">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gold-icon)]"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  className="filter-date w-full pl-9 pr-3"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ເບີໂທ / ຜູ້ສ້າງ / ຜູ້ Approve..."
                  aria-label="ຄົ້ນຫາ ລະຫັດ / ເບີໂທ / ຜູ້ສ້າງ / ຜູ້ Approve"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    if (!e.target.value.trim()) setPage(1);
                  }}
                />
              </div>
              {hasFilters && (
                <button
                  type="button"
                  className="filter-clear text-xs shrink-0"
                  onClick={clearFilters}
                >
                  ລ້າງ
                </button>
              )}
            </div>
          </div>

          {problem && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-warning">{problem}</span>
            </div>
          )}
        </div>

        <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດ Approve">
          <table className="table">
            <thead>
              <tr>
                <th>ລະຫັດລາຍການ</th>
                <th>ປະເພດ</th>
                <th>ວັນທີ Approve/Reject</th>
                <th>ວັນທີສ້າງ</th>
                <th>ເບີໂທ</th>
                <th>ລາຍລະອຽດ</th>
                <th className="text-right">ມູນຄ່າ (LAK)</th>
                <th>ຊ່ອງທາງ</th>
                <th>ຜູ້ສ້າງ</th>
                <th>ຜູ້ Approve/Reject</th>
                <th>ສະຖານະ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={12}
                isLoading={historyQuery.isLoading}
                isError={historyQuery.isError}
                error={historyQuery.error}
                isEmpty={rows.length === 0}
                emptyText={
                  hasFilters
                    ? 'ບໍ່ພົບລາຍການທີ່ຕົງກັບຕົວກອງ'
                    : 'ຍັງບໍ່ມີປະຫວັດ Approve ໃນຊ່ວງວັນທີນີ້'
                }
                onRetry={() => void historyQuery.refetch()}
              />
              {rows.map((item) => (
                <tr key={`${item.type}:${item.id}`}>
                  <td className="font-mono text-xs">{item.code}</td>
                  <td>
                    <span className="badge recessed text-fg">
                      {MODULE_LABEL[item.type] ?? item.type}
                    </span>
                  </td>
                  <td>{item.approvedAt ? formatDateTime(item.approvedAt) : '—'}</td>
                  <td className="text-muted">{formatDateTime(item.createdAt)}</td>
                  <td className="num">{item.customerPhone}</td>
                  <td className="max-w-[240px] truncate" title={item.detailSummary}>
                    {item.detailSummary}
                  </td>
                  <td className="num text-right font-medium">{formatLak(item.amountLak)}</td>
                  <td className="max-w-[220px] truncate text-xs" title={formatLegsSummary(item.legs)}>
                    {formatLegsSummary(item.legs)}
                  </td>
                  <td className="text-muted">{item.createdBy}</td>
                  <td>{item.updatedBy}</td>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      <span className={statusClass(item.status)}>
                        {statusLabelFor(item.type, item.status)}
                      </span>
                      {item.status === 'REJECTED' && item.rejectReason && (
                        <span className="max-w-[200px] truncate text-xs text-danger" title={item.rejectReason}>
                          ເຫດຜົນ: {item.rejectReason}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`ເບິ່ງ ${item.code}`}
                      onClick={() => setViewing(item)}
                    >
                      ເບິ່ງ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageCount={pageCount}
          pageSize={pageSize}
          total={total}
          from={from}
          to={to}
          setPage={setPage}
          setPageSize={(n) => {
            setPageSize(n);
            setPage(1);
          }}
        />
      </div>

      <Dialog
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`ລາຍລະອຽດ ${viewing?.code ?? ''}`}
        subtitle={viewing ? MODULE_LABEL[viewing.type] : undefined}
        footer={
          <button type="button" className="btn-secondary" onClick={() => setViewing(null)}>
            ປິດ
          </button>
        }
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted">{viewing.code}</span>
              <span className={statusClass(viewing.status)}>
                {statusLabelFor(viewing.type, viewing.status)}
              </span>
            </div>

            <div className="recessed rounded-lg p-3 space-y-1.5 text-xs">
              <div>ປະເພດ: <b className="text-fg">{MODULE_LABEL[viewing.type]}</b></div>
              <div>ເບີໂທລູກຄ້າ: <b className="num text-fg">{viewing.customerPhone}</b></div>
              <div>ລາຍລະອຽດ: <b className="text-fg">{viewing.detailSummary}</b></div>
              <div>ມູນຄ່າ: <b className="num text-fg">{formatLak(viewing.amountLak)} ກີບ</b></div>
              <div>ຊ່ອງທາງຈ່າຍ/ຮັບ: <b className="num text-fg">{formatLegsSummary(viewing.legs)}</b></div>
              <div>
                ຜູ້ສ້າງລາຍການ: <b className="text-fg">{viewing.createdBy}</b> ({formatDateTime(viewing.createdAt)})
              </div>
              <div>
                ຜູ້ Approve/Reject: <b className="text-fg">{viewing.updatedBy}</b>{' '}
                {viewing.approvedAt ? `(${formatDateTime(viewing.approvedAt)})` : ''}
              </div>
              {viewing.confirmedAt && (
                <div>ຢືນຢັນສຳເລັດ: <b className="text-fg">{formatDateTime(viewing.confirmedAt)}</b></div>
              )}
              {viewing.settledAt && (
                <div>ຊຳລະຄົບ: <b className="text-fg">{formatDateTime(viewing.settledAt)}</b></div>
              )}
              {viewing.rejectReason && (
                <div className="text-danger">ເຫດຜົນປະຕິເສດ: <b>{viewing.rejectReason}</b></div>
              )}
            </div>

            {viewing.lines.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-gold">ລາຍການຄຳໃນບິນ</div>
                <div className="recessed rounded-lg p-3 space-y-1 text-xs">
                  {viewing.lines.map((l) => (
                    <div key={l.id} className="flex justify-between gap-2">
                      <span>
                        {l.label} ({formatWeight(l.weightG)} g × {l.quantity})
                      </span>
                      {l.amountLak !== null && (
                        <span className="num font-medium">{formatLak(l.amountLak)}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {viewing.type === 'CREDIT' && (
              <div className="recessed rounded-lg p-3 space-y-1 text-xs">
                <div>ລາຄາຂາຍ: <b className="num text-fg">{formatLak(viewing.sellPrice)} ກີບ</b></div>
                <div>ເງິນວາງດາວ: <b className="num text-fg">{formatLak(viewing.downPayment)} ກີບ</b></div>
                <div>ຍອດຕິດໜີ້: <b className="num text-fg">{formatLak(viewing.outstanding)} ກີບ</b></div>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
