'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDateTime, formatLak, formatWeight } from '@/lib/format';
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

type StockApprovalModule = 'STOCK_OUT' | 'HANDOVER';
type TypeFilter = '' | StockApprovalModule;
type StatusFilter = '' | 'DECISION_APPROVED' | 'APPROVED' | 'COMPLETED' | 'REJECTED';

export interface StockApprovalHistoryLine {
  id: string;
  label: string;
  weightG: string;
  quantity: number;
  goldG: string;
  costLak: string | null;
  goldPercent: string | null;
}

export interface StockApprovalHistoryItem {
  id: string;
  type: StockApprovalModule;
  code: string;
  decision: 'APPROVED' | 'REJECTED' | 'CANCELLED';
  status: string;
  createdAt: string;
  approvedAt: string | null;
  rejectReason: string | null;
  note: string | null;
  scope: 'NEW' | 'OLD' | null;
  partnerName: string | null;
  partnerType: string | null;
  cabinetName: string | null;
  transformType: string | null;
  goldPercent: string | null;
  expectedReturnG: string | null;
  goldTypeName: string | null;
  roundNo: number | null;
  grossWeightG: string | null;
  pureWeightG: string | null;
  glassWeightG: string | null;
  shortfallG: string | null;
  weightG: string;
  totalQuantity: number;
  amountLak: string | null;
  detailSummary: string;
  createdBy: string;
  updatedBy: string;
  lines: StockApprovalHistoryLine[];
}

const MODULE_LABEL: Record<StockApprovalModule, string> = {
  STOCK_OUT: 'Stock OUT',
  HANDOVER: 'ມອບຄຳເຂົ້າສາງ',
};

const TRANSFORM: Record<string, string> = {
  DYE: 'ຍ້ອມ',
  ETCH: 'ກັດ',
  MELT: 'ຫຼອມ',
};

function statusLabelFor(type: StockApprovalModule, status: string): string {
  if (status === 'APPROVED') {
    return type === 'STOCK_OUT' ? 'ອະນຸມັດແລ້ວ (ລໍຖ້າ FACTORY)' : 'ຮັບເຂົ້າສາງແລ້ວ';
  }
  if (status === 'COMPLETED') return 'ສຳເລັດ';
  if (status === 'REJECTED') return 'ປະຕິເສດ';
  if (status === 'CANCELLED') return 'ຍົກເລີກ';
  return status;
}

/**
 * ແຖບ "ປະຫວັດ Approve" ສຳລັບໜ້າ ອະນຸມັດ ສາງຄຳ:
 * ໃຊ້ Endpoint `GET /approvals/stock/history` ກອງຕາມ `approvedAt`,
 * ລວມ Stock OUT ແລະ ມອບຄຳເຂົ້າສາງ ພ້ອມຕົວກອງ ແລະ Server-side Pagination.
 */
export function StockApprovalHistoryTab({ canViewOut }: { canViewOut: boolean }) {
  const allowDates = canPickDates();
  const [draftFrom, setDraftFrom] = useState(today());
  const [draftTo, setDraftTo] = useState(today());
  const [applied, setApplied] = useState({ from: today(), to: today() });

  const [typeFilter, setTypeFilter] = useState<TypeFilter>(canViewOut ? '' : 'HANDOVER');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [viewing, setViewing] = useState<StockApprovalHistoryItem | null>(null);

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

  const effectiveType = canViewOut ? typeFilter : 'HANDOVER';

  const qs = new URLSearchParams({
    from_date: applied.from,
    to_date: applied.to,
    page: String(page),
    page_size: String(pageSize),
  });
  if (effectiveType) qs.set('type', effectiveType);
  if (statusFilter === 'DECISION_APPROVED') qs.set('decision', 'APPROVED');
  else if (statusFilter) qs.set('status', statusFilter);
  if (debouncedSearch) qs.set('search', debouncedSearch);

  const historyQuery = useQuery({
    queryKey: [
      'approvals',
      'stock',
      'history',
      applied.from,
      applied.to,
      effectiveType,
      statusFilter,
      debouncedSearch,
      page,
      pageSize,
    ],
    queryFn: () =>
      api.get<PagedResult<StockApprovalHistoryItem>>(`/approvals/stock/history?${qs.toString()}`),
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

  const hasFilters = Boolean((canViewOut && typeFilter) || statusFilter || searchTerm.trim());

  const clearFilters = () => {
    if (canViewOut) setTypeFilter('');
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
            <h2 className="card-title">ປະຫວັດ Approve ສາງຄຳ</h2>
            <p className="text-xs text-muted-foreground">
              {canViewOut
                ? 'ລາຍການ Stock OUT ແລະ ມອບຄຳເຂົ້າສາງ ທີ່ຜ່ານການ Approve ຫຼື Reject ແລ້ວ'
                : 'ລາຍການມອບຄຳເຂົ້າສາງ ທີ່ຜ່ານການຢືນຢັນ ຫຼື ປະຕິເສດແລ້ວ'}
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

              {canViewOut && (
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
                    <option value="STOCK_OUT">Stock OUT</option>
                    <option value="HANDOVER">ມອບຄຳເຂົ້າສາງ</option>
                  </select>
                </label>
              )}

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
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  className="filter-date w-full pl-9 pr-3"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ແຫຼ່ງ / ຜູ້ບັນທຶກ / ຜູ້ Approve..."
                  aria-label="ຄົ້ນຫາ ລະຫັດ / ແຫຼ່ງ / ຜູ້ບັນທຶກ / ຜູ້ Approve"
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

        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Approve ສາງຄຳ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead>ວັນທີ Approve/Reject</TableHead>
                <TableHead>ວັນທີສ້າງ</TableHead>
                <TableHead>ແຫຼ່ງ / ຜູ້ມອບ</TableHead>
                <TableHead>ລາຍລະອຽດ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນ (LAK)</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ຜູ້ Approve/Reject</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={12}
                isLoading={historyQuery.isLoading}
                isError={historyQuery.isError}
                error={historyQuery.error}
                isEmpty={rows.length === 0}
                emptyText={
                  hasFilters
                    ? 'ບໍ່ພົບລາຍການທີ່ຕົງກັບຕົວກອງ'
                    : 'ຍັງບໍ່ມີປະຫວັດ Approve ສາງຄຳໃນຊ່ວງວັນທີນີ້'
                }
                onRetry={() => void historyQuery.refetch()}
              />
              {rows.map((item) => (
                <TableRow key={`${item.type}:${item.id}`}>
                  <TableCell className="font-mono text-xs">
                    {item.code}
                    {item.partnerType === 'FACTORY' && (
                      <Badge variant="gold" className="ml-1.5 px-1.5 py-0 text-[10px]">FACTORY</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {MODULE_LABEL[item.type] ?? item.type}
                    </Badge>
                  </TableCell>
                  <TableCell className="num">{item.approvedAt ? formatDateTime(item.approvedAt) : '—'}</TableCell>
                  <TableCell className="num text-muted-foreground">{formatDateTime(item.createdAt)}</TableCell>
                  <TableCell>{item.partnerName ?? '—'}</TableCell>
                  <TableCell className="max-w-[240px] truncate" title={item.detailSummary}>
                    {item.detailSummary}
                  </TableCell>
                  <TableCell className="num text-right font-medium text-[var(--gold-text)]">{formatWeight(item.weightG)}</TableCell>
                  <TableCell className="num text-right">
                    {item.amountLak ? formatLak(item.amountLak) : '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{item.createdBy}</TableCell>
                  <TableCell>{item.updatedBy}</TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <span className={statusClass(item.status)}>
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
                      aria-label={`ເບິ່ງ ${item.code}`}
                      onClick={() => setViewing(item)}
                    >
                      ເບິ່ງ
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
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
        title={`ລາຍລະອຽດ ${viewing?.code ?? ''}`}
        subtitle={viewing ? MODULE_LABEL[viewing.type] : undefined}
        size="lg"
        footer={
          <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
            ປິດ
          </Button>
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

            <div className="recessed rounded-lg p-3 grid gap-1.5 text-xs sm:grid-cols-2">
              <div>
                ປະເພດ: <b className="text-fg">{MODULE_LABEL[viewing.type]}</b>
              </div>
              {viewing.type === 'STOCK_OUT' ? (
                <>
                  <div>
                    ສາງ: <b className="text-fg">{viewing.scope === 'NEW' ? 'ຄຳໃໝ່' : 'ຄຳເກົ່າ'}</b>
                  </div>
                  <div>
                    ແຫຼ່ງສົ່ງອອກ: <b className="text-fg">{viewing.partnerName ?? '—'}</b>
                  </div>
                  {viewing.cabinetName && (
                    <div>
                      ຕູ້: <b className="text-fg">{viewing.cabinetName}</b>
                    </div>
                  )}
                  {viewing.transformType && (
                    <div>
                      ແປງສະພາບ:{' '}
                      <b className="text-fg">
                        {TRANSFORM[viewing.transformType] ?? viewing.transformType}
                      </b>
                    </div>
                  )}
                  {viewing.goldPercent && (
                    <div>
                      % ຄຳ: <b className="num text-fg">{formatWeight(viewing.goldPercent)}%</b>
                    </div>
                  )}
                  {viewing.expectedReturnG && (
                    <div>
                      ຄາດວ່າຈະໄດ້ຮັບ:{' '}
                      <b className="num text-fg">{formatWeight(viewing.expectedReturnG)} g</b>
                    </div>
                  )}
                  <div>
                    ຈຳນວນລວມ: <b className="num text-fg">{viewing.totalQuantity} ຊິ້ນ</b>
                  </div>
                  <div>
                    ນ້ຳໜັກລວມ: <b className="num text-gold">{formatWeight(viewing.weightG)} g</b>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    ປະເພດຄຳ: <b className="text-fg">{viewing.goldTypeName ?? '—'}</b>
                  </div>
                  <div>
                    ຮອບທີ: <b className="num text-fg">{viewing.roundNo ?? '—'}</b>
                  </div>
                  <div>
                    ນ້ຳໜັກອອກ:{' '}
                    <b className="num text-fg">
                      {formatWeight(viewing.grossWeightG ?? viewing.weightG)} g
                    </b>
                  </div>
                  <div>
                    ນ້ຳໜັກເຂົ້າສາງ:{' '}
                    <b className="num text-gold">{formatWeight(viewing.weightG)} g</b>
                  </div>
                  {viewing.pureWeightG !== null && (
                    <div>
                      ເນື້ອລ້ວນ: <b className="num text-fg">{formatWeight(viewing.pureWeightG)} g</b>
                    </div>
                  )}
                  {viewing.glassWeightG !== null && (
                    <div>
                      ມີແກ້ວ: <b className="num text-fg">{formatWeight(viewing.glassWeightG)} g</b>
                    </div>
                  )}
                  {viewing.shortfallG !== null && Number(viewing.shortfallG) !== 0 && (
                    <div>
                      ຂາດດຸ: <b className="num text-danger">{formatWeight(viewing.shortfallG)} g</b>
                    </div>
                  )}
                  <div>
                    ຜູ້ມອບ: <b className="text-fg">{viewing.partnerName ?? '—'}</b>
                  </div>
                </>
              )}
              <div>
                ຕົ້ນທຶນ:{' '}
                <b className="num text-fg">
                  {viewing.amountLak ? `${formatLak(viewing.amountLak)} ກີບ` : '—'}
                </b>
              </div>
              <div>
                ຜູ້ບັນທຶກ: <b className="text-fg">{viewing.createdBy}</b> (
                {formatDateTime(viewing.createdAt)})
              </div>
              <div>
                ຜູ້ Approve/Reject: <b className="text-fg">{viewing.updatedBy}</b>{' '}
                {viewing.approvedAt ? `(${formatDateTime(viewing.approvedAt)})` : ''}
              </div>
              {viewing.note && (
                <div className="sm:col-span-2">
                  ໝາຍເຫດ: <b className="text-fg">{viewing.note}</b>
                </div>
              )}
              {viewing.rejectReason && (
                <div className="sm:col-span-2 text-danger">
                  ເຫດຜົນປະຕິເສດ: <b>{viewing.rejectReason}</b>
                </div>
              )}
            </div>

            {viewing.lines.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-gold">
                  {viewing.type === 'STOCK_OUT'
                    ? `ລາຍການຄຳທີ່ສົ່ງອອກ (${viewing.lines.length} ແຖວ)`
                    : `ລາຍການບິນຄຳຕົ້ມ (${viewing.lines.length} ບິນ)`}
                </div>
                <div className="recessed rounded-lg p-3 space-y-1.5 text-xs">
                  {viewing.lines.map((l) => (
                    <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {l.label}{' '}
                        <span className="num text-muted">
                          ({formatWeight(l.weightG)} g × {l.quantity}
                          {l.goldPercent ? ` · ${formatWeight(l.goldPercent)}%` : ''})
                        </span>
                      </span>
                      <span className="num font-medium text-fg">
                        {formatWeight(l.goldG)} g
                        {l.costLak ? ` · ${formatLak(l.costLak)} ກີບ` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
