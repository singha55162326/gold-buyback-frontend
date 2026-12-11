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
      <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
        <div className="card-header flex-wrap">
          <div>
            <h2 className="card-title">ປະຫວັດ Approve (FC)</h2>
            <p className="text-xs text-muted-foreground">
              ລາຍການເບີກ/ມອບເງິນ ແລະ ການປິດກະ ທີ່ຜ່ານການ Approve ຫຼື Reject ແລ້ວ
            </p>
          </div>
          <Badge variant="secondary" className="num text-xs">
            {historyQuery.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ລາຍການ`}
          </Badge>
        </div>

        <div className="space-y-2.5 border-b border-border bg-secondary/50 px-4 py-3.5 sm:px-5">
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
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-9 px-3.5 text-xs font-semibold"
                    onClick={applyDates}
                    disabled={!dirty || !isValidRange(draftFrom, draftTo) || historyQuery.isFetching}
                  >
                    ຄົ້ນຫາ
                  </Button>
                  {!isToday && (
                    <Button type="button" variant="ghost" size="sm" className="text-xs text-primary hover:text-primary" onClick={resetDates}>
                      ລ້າງວັນທີ
                    </Button>
                  )}
                </div>
              ) : (
                <span className="filter-select-label">ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້</span>
              )}

              <span className="hidden h-6 w-px bg-border sm:inline-block" aria-hidden="true" />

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
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-xs text-primary hover:text-primary"
                  onClick={clearFilters}
                >
                  ລ້າງ
                </Button>
              )}
            </div>
          </div>

          {problem && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-warning">{problem}</span>
            </div>
          )}
        </div>

        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Approve FC">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ປະເພດ</TableHead>
                <TableHead>ວັນທີ Approve/Reject</TableHead>
                <TableHead>ວັນທີຮ້ອງຂໍ / ປິດກະ</TableHead>
                <TableHead>ຜູ້ຮ້ອງຂໍ / ຜູ້ໃຊ້</TableHead>
                <TableHead className="text-right">LAK</TableHead>
                <TableHead className="text-right">THB</TableHead>
                <TableHead className="text-right">USD</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
                <TableHead>ຜູ້ Approve/Reject</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
                  <TableRow key={`${item.type}:${item.id}`}>
                    <TableCell>
                      <Badge variant="secondary">{typeLabelFor(item)}</Badge>
                    </TableCell>
                    <TableCell className="num">{item.approvedAt ? formatDateTime(item.approvedAt) : '—'}</TableCell>
                    <TableCell className="num text-muted-foreground">{formatDateTime(item.createdAt)}</TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{item.requesterName}</div>
                      <div className="text-xs text-muted-foreground">
                        {ROLE_LABEL[item.requesterRole] ?? item.requesterRole}
                      </div>
                    </TableCell>
                    <TableCell className={`num text-right ${lakNum > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                      {formatByCurrency(item.lakAmount, 'LAK')}
                    </TableCell>
                    <TableCell className={`num text-right ${thbNum > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                      {formatByCurrency(item.thbAmount, 'THB')}
                    </TableCell>
                    <TableCell className={`num text-right ${usdNum > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                      {formatByCurrency(item.usdAmount, 'USD')}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground" title={item.note ?? ''}>
                      {item.note ?? '—'}
                    </TableCell>
                    <TableCell>{item.updatedBy}</TableCell>
                    <TableCell>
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
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`ເບິ່ງ ${item.requesterName}`}
                        onClick={() => setViewing(item)}
                      >
                        ເບິ່ງ
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
      </Card>

      <Dialog
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`ລາຍລະອຽດ ${viewing ? typeLabelFor(viewing) : ''}`}
        subtitle={viewing?.requesterName}
        footer={
          <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
            ປິດ
          </Button>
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
