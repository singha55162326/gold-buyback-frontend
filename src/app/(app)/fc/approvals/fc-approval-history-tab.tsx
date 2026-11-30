'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatByCurrency, formatDate, formatDateTime } from '@/lib/format';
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

type FcApprovalModule = 'CASH_REQUEST' | 'SHIFT_CLOSE';
type TypeFilter = '' | FcApprovalModule;
type StatusFilter = '' | 'DECISION_APPROVED' | 'APPROVED' | 'COMPLETED' | 'CLOSED' | 'REJECTED';

export interface FcApprovalHistoryItem {
  id: string;
  type: FcApprovalModule;
  direction: 'WITHDRAW' | 'HANDOVER' | null;
  decision: 'APPROVED' | 'REJECTED';
  status: string;
  createdAt: string;
  approvedAt: string | null;
  completedAt: string | null;
  openedAt: string | null;
  closedAt: string | null;
  businessDate: string | null;
  rejectReason: string | null;
  note: string | null;
  requesterName: string;
  requesterRole: string;
  lakAmount: string;
  thbAmount: string;
  usdAmount: string;
  lines: Array<{ currency: 'LAK' | 'THB' | 'USD'; amount: string }>;
  createdBy: string;
  updatedBy: string;
}

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin',
  MANAGER: 'ຜູ້ຈັດການ',
  PAYMENT: 'ການເງິນ',
  VALUER: 'ຜູ້ປະເມີນ',
  WAREHOUSE: 'ສາງ',
  FINANCIAL_CONTROLLER: 'FC',
};

function typeLabelFor(item: FcApprovalHistoryItem): string {
  if (item.type === 'SHIFT_CLOSE') return 'ປິດກະ';
  return item.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)';
}

function statusLabelFor(type: FcApprovalModule, status: string): string {
  if (status === 'APPROVED') return 'ອະນຸມັດແລ້ວ (ລໍຖ້າຢືນຢັນ)';
  if (status === 'COMPLETED') return 'ສຳເລັດ';
  if (status === 'CLOSED') return 'ປິດກະແລ້ວ';
  if (status === 'REJECTED') return 'ປະຕິເສດ';
  return type === 'SHIFT_CLOSE' ? status : status;
}

function statusBadgeClass(status: string): string {
  if (status === 'CLOSED') return statusClass('COMPLETED');
  return statusClass(status);
}

/**
 * ແຖບ "ປະຫວັດ Approve" ສຳລັບໜ້າ FC Approvals:
 * ໃຊ້ Endpoint `GET /approvals/fc/history` ກອງຕາມ `approvedAt`,
 * ລວມ ເບີກ/ມອບເງິນ ແລະ ການປິດກະ ພ້ອມຕົວກອງ ແລະ Server-side Pagination.
 */
export function FcApprovalHistoryTab() {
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
  const [viewing, setViewing] = useState<FcApprovalHistoryItem | null>(null);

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
      'fc',
      'history',
      applied.from,
      applied.to,
      typeFilter,
      statusFilter,
      debouncedSearch,
      page,
      pageSize,
    ],
    queryFn: () =>
      api.get<PagedResult<FcApprovalHistoryItem>>(`/approvals/fc/history?${qs.toString()}`),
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
            <h2 className="card-title">ປະຫວັດ Approve (FC)</h2>
            <p className="text-xs text-muted">
              ລາຍການເບີກ/ມອບເງິນ ແລະ ການປິດກະ ທີ່ຜ່ານການ Approve ຫຼື Reject ແລ້ວ
            </p>
          </div>
          <span className="num text-xs text-muted">
            {historyQuery.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ລາຍການ`}
          </span>
        </div>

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
                    <button type="button" className="filter-clear text-xs" onClick={resetDates}>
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
                  <option value="CASH_REQUEST">ເບີກ / ມອບເງິນ</option>
                  <option value="SHIFT_CLOSE">ປິດກະ</option>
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
                  <option value="CLOSED">ປິດກະແລ້ວ (CLOSED)</option>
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
                  placeholder="ຄົ້ນຫາ ຜູ້ຮ້ອງຂໍ / ໝາຍເຫດ / ຜູ້ Approve..."
                  aria-label="ຄົ້ນຫາ ຜູ້ຮ້ອງຂໍ / ໝາຍເຫດ / ຜູ້ Approve"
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

        <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດ Approve FC">
          <table className="table">
            <thead>
              <tr>
                <th>ປະເພດ</th>
                <th>ວັນທີ Approve/Reject</th>
                <th>ວັນທີຮ້ອງຂໍ / ປິດກະ</th>
                <th>ຜູ້ຮ້ອງຂໍ / ຜູ້ໃຊ້</th>
                <th className="text-right">LAK</th>
                <th className="text-right">THB</th>
                <th className="text-right">USD</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ Approve/Reject</th>
                <th>ສະຖານະ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={11}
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
              {rows.map((item) => {
                const lakNum = Number(item.lakAmount);
                const thbNum = Number(item.thbAmount);
                const usdNum = Number(item.usdAmount);
                return (
                  <tr key={`${item.type}:${item.id}`}>
                    <td>
                      <span className="badge recessed text-fg">{typeLabelFor(item)}</span>
                    </td>
                    <td>{item.approvedAt ? formatDateTime(item.approvedAt) : '—'}</td>
                    <td className="text-muted">{formatDateTime(item.createdAt)}</td>
                    <td>
                      <div className="font-medium text-fg">{item.requesterName}</div>
                      <div className="text-xs text-muted">
                        {ROLE_LABEL[item.requesterRole] ?? item.requesterRole}
                      </div>
                    </td>
                    <td className={`num text-right ${lakNum > 0 ? 'font-medium text-fg' : 'text-muted'}`}>
                      {formatByCurrency(item.lakAmount, 'LAK')}
                    </td>
                    <td className={`num text-right ${thbNum > 0 ? 'font-medium text-fg' : 'text-muted'}`}>
                      {formatByCurrency(item.thbAmount, 'THB')}
                    </td>
                    <td className={`num text-right ${usdNum > 0 ? 'font-medium text-fg' : 'text-muted'}`}>
                      {formatByCurrency(item.usdAmount, 'USD')}
                    </td>
                    <td className="max-w-[200px] truncate text-xs text-muted" title={item.note ?? ''}>
                      {item.note ?? '—'}
                    </td>
                    <td>{item.updatedBy}</td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <span className={statusBadgeClass(item.status)}>
                          {statusLabelFor(item.type, item.status)}
                        </span>
                        {item.status === 'REJECTED' && item.rejectReason && (
                          <span
                            className="max-w-[200px] truncate text-xs text-danger"
                            title={item.rejectReason}
                          >
                            ເຫດຜົນ: {item.rejectReason}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-label={`ເບິ່ງ ${item.requesterName}`}
                        onClick={() => setViewing(item)}
                      >
                        ເບິ່ງ
                      </button>
                    </td>
                  </tr>
                );
              })}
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
        title={`ລາຍລະອຽດ ${viewing ? typeLabelFor(viewing) : ''}`}
        subtitle={viewing?.requesterName}
        footer={
          <button type="button" className="btn-secondary" onClick={() => setViewing(null)}>
            ປິດ
          </button>
        }
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="badge recessed text-fg">{typeLabelFor(viewing)}</span>
              <span className={statusBadgeClass(viewing.status)}>
                {statusLabelFor(viewing.type, viewing.status)}
              </span>
            </div>

            <div className="recessed rounded-lg p-3 space-y-1.5 text-xs">
              <div>
                ຜູ້ຮ້ອງຂໍ / ຜູ້ໃຊ້: <b className="text-fg">{viewing.requesterName}</b> (
                {ROLE_LABEL[viewing.requesterRole] ?? viewing.requesterRole})
              </div>
              {viewing.type === 'SHIFT_CLOSE' && (
                <>
                  {viewing.businessDate && (
                    <div>
                      ວັນທີການຄ້າ: <b className="num text-fg">{formatDate(viewing.businessDate)}</b>
                    </div>
                  )}
                  <div>
                    ເປີດກະ: <b className="text-fg">{formatDateTime(viewing.openedAt)}</b>
                  </div>
                  <div>
                    ປິດກະ: <b className="text-fg">{formatDateTime(viewing.closedAt)}</b>
                  </div>
                </>
              )}
              {viewing.type === 'CASH_REQUEST' && (
                <>
                  <div>
                    ວັນທີຮ້ອງຂໍ: <b className="text-fg">{formatDateTime(viewing.createdAt)}</b>
                  </div>
                  {viewing.completedAt && (
                    <div>
                      ຢືນຢັນສຳເລັດ: <b className="text-fg">{formatDateTime(viewing.completedAt)}</b>
                    </div>
                  )}
                </>
              )}
              <div>
                ຜູ້ Approve/Reject: <b className="text-fg">{viewing.updatedBy}</b>{' '}
                {viewing.approvedAt ? `(${formatDateTime(viewing.approvedAt)})` : ''}
              </div>
              {viewing.note && (
                <div>
                  ໝາຍເຫດ: <b className="text-fg">{viewing.note}</b>
                </div>
              )}
              {viewing.rejectReason && (
                <div className="text-danger">
                  ເຫດຜົນປະຕິເສດ: <b>{viewing.rejectReason}</b>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <div className="text-xs font-medium text-gold">
                {viewing.type === 'SHIFT_CLOSE' ? 'ຍອດເງິນປິດກະ' : 'ຈຳນວນເງິນຕາມສະກຸນ'}
              </div>
              <div className="recessed rounded-lg p-3 space-y-1 text-xs">
                {(['LAK', 'THB', 'USD'] as const).map((curr) => {
                  const val =
                    curr === 'LAK'
                      ? viewing.lakAmount
                      : curr === 'THB'
                        ? viewing.thbAmount
                        : viewing.usdAmount;
                  return (
                    <div key={curr} className="flex justify-between gap-2">
                      <span className="text-muted">{curr}</span>
                      <span className="num font-medium text-fg">
                        {formatByCurrency(val, curr)} {curr}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
