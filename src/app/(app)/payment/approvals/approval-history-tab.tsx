'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, Search, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime, formatLak } from '@/lib/format';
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
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  EXCHANGE_TYPE_LABEL,
  MODULE_LABEL,
  PaymentApprovalDetail,
  PaymentLegsCell,
  exchangeDirectionLabel,
  statusBadgeVariant,
  statusLabelFor,
  type ApprovalHistoryItem,
  type ApprovalModule,
} from './payment-approval-detail';

type TypeFilter = '' | ApprovalModule;
type StatusFilter = '' | 'DECISION_APPROVED' | 'APPROVED' | 'COMPLETED' | 'REJECTED';

const FILTER_SELECT_CLS =
  'h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground shadow-sm transition-colors hover:border-[var(--border-hover)] focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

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
      <Card data-fade className="overflow-hidden rounded-xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
          <div className="space-y-0.5">
            <CardTitle>ປະຫວັດ Approve</CardTitle>
            <CardDescription className="text-xs">
              ລາຍການ Buyback, ປ່ຽນເປັນເງິນ ແລະ ສິນເຊື່ອ ທີ່ຜ່ານການ Approve ຫຼື Reject ແລ້ວ (ກອງຕາມວັນທີ Approve/Reject)
            </CardDescription>
          </div>
          <span className="num tabular-nums text-xs text-muted-foreground">
            {historyQuery.isFetching ? 'ກຳລັງໂຫຼດ...' : `${total.toLocaleString('en-US')} ລາຍການ`}
          </span>
        </CardHeader>

        {/* Filter bar: ວັນທີ + ປະເພດ + ສະຖານະ + ຄົ້ນຫາ */}
        <div className="space-y-2.5 border-b border-border bg-secondary/50 px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
              {allowDates ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">ວັນທີ</span>
                  <input
                    className="filter-date h-9 text-xs"
                    type="date"
                    value={draftFrom}
                    max={draftTo || undefined}
                    onChange={(e) => setDraftFrom(e.target.value)}
                    aria-label="ຈາກວັນທີ"
                  />
                  <span className="text-xs text-muted-foreground" aria-hidden="true">–</span>
                  <input
                    className="filter-date h-9 text-xs"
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 text-xs text-primary"
                      onClick={resetDates}
                    >
                      ລ້າງວັນທີ
                    </Button>
                  )}
                </div>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">
                  ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້
                </span>
              )}

              <span className="hidden h-6 w-px bg-border sm:inline-block" aria-hidden="true" />

              <label className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">ປະເພດ</span>
                <select
                  className={FILTER_SELECT_CLS}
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
                <span className="text-xs font-medium text-muted-foreground">ສະຖານະ</span>
                <select
                  className={FILTER_SELECT_CLS}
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
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gold-icon)]"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  className="h-9 w-full pl-9 pr-3 text-xs"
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 shrink-0 text-xs text-primary"
                  onClick={clearFilters}
                >
                  <X className="h-3.5 w-3.5" />
                  ລ້າງ
                </Button>
              )}
            </div>
          </div>

          {problem && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-[var(--warning)]">{problem}</span>
            </div>
          )}
        </div>

        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Approve">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead>ວັນທີ Approve/Reject</TableHead>
                <TableHead>ວັນທີສ້າງ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead>ລາຍລະອຽດ</TableHead>
                <TableHead className="text-right">ມູນຄ່າ (LAK)</TableHead>
                <TableHead>ຊ່ອງທາງ</TableHead>
                <TableHead>ຜູ້ສ້າງ</TableHead>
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
                    : 'ຍັງບໍ່ມີປະຫວັດ Approve ໃນຊ່ວງວັນທີນີ້'
                }
                onRetry={() => void historyQuery.refetch()}
              />
              {rows.map((item) => {
                const subBadge =
                  item.type === 'BUYBACK' && item.subType
                    ? item.subType === 'OTHER_SHOP'
                      ? 'ຮ້ານອື່ນ'
                      : 'ຮ້ານ KPV'
                    : item.type === 'EXCHANGE' && item.subType
                      ? EXCHANGE_TYPE_LABEL[item.subType] ?? item.subType
                      : null;
                const amountNum = Number(item.amountLak);
                const exchDir = item.type === 'EXCHANGE' ? exchangeDirectionLabel(amountNum) : null;

                return (
                  <TableRow key={`${item.type}:${item.id}`}>
                    <TableCell>
                      <div className="font-mono text-xs font-medium text-foreground">{item.code}</div>
                      {(subBadge || (item.lineCount ?? 0) > 1) && (
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                          {subBadge && <span>{subBadge}</span>}
                          {(item.lineCount ?? 0) > 1 && <span>· {item.lineCount} ແຖວ</span>}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {MODULE_LABEL[item.type] ?? item.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {item.approvedAt ? formatDateTime(item.approvedAt) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </TableCell>
                    <TableCell className="num tabular-nums">{item.customerPhone}</TableCell>
                    <TableCell className="max-w-[260px] truncate" title={item.detailSummary}>
                      {item.detailSummary}
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">
                      <div className="font-medium text-foreground">
                        {item.type === 'EXCHANGE'
                          ? formatLak(String(Math.abs(amountNum)))
                          : formatLak(item.amountLak)}
                      </div>
                      {exchDir && (
                        <div className={`text-[11px] ${exchDir.toneClass}`}>{exchDir.text}</div>
                      )}
                      {item.type === 'BUYBACK' && Number(item.outstandingAmount ?? 0) > 0 && (
                        <div className="text-[11px] text-[var(--danger)]">
                          ຄ້າງ {formatLak(item.outstandingAmount)}
                        </div>
                      )}
                      {item.type === 'CREDIT' && (
                        <div className="text-[11px] text-muted-foreground">
                          ດາວ {formatLak(item.downPayment)} · ຄ້າງ {formatLak(item.outstanding)}
                        </div>
                      )}
                    </TableCell>
                    <PaymentLegsCell legs={item.legs} />
                    <TableCell className="text-muted-foreground">{item.createdBy}</TableCell>
                    <TableCell>{item.updatedBy}</TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant={statusBadgeVariant(item.status)}>
                          {statusLabelFor(item.type, item.status)}
                        </Badge>
                        {item.confirmedAt && (
                          <span className="num tabular-nums text-[11px] text-muted-foreground">
                            ຢືນຢັນ {formatDateTime(item.confirmedAt)}
                          </span>
                        )}
                        {item.settledAt && (
                          <span className="num tabular-nums text-[11px] text-[var(--success)]">
                            ຊຳລະຄົບ {formatDateTime(item.settledAt)}
                          </span>
                        )}
                        {item.status === 'REJECTED' && item.rejectReason && (
                          <span
                            className="max-w-[200px] truncate text-xs text-[var(--danger)]"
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
                        <Eye className="h-3.5 w-3.5" />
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
        title={`ລາຍລະອຽດ ${viewing?.code ?? ''}`}
        subtitle={viewing ? `${MODULE_LABEL[viewing.type]} · ປະຫວັດ Approve` : undefined}
        size="xl"
        footer={
          <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
            ປິດ
          </Button>
        }
      >
        {viewing && (
          <PaymentApprovalDetail
            source={
              viewing.type === 'BUYBACK'
                ? { kind: 'buyback', id: viewing.id, historyItem: viewing }
                : viewing.type === 'EXCHANGE'
                  ? { kind: 'exchange', id: viewing.id, historyItem: viewing }
                  : { kind: 'credit', id: viewing.id, historyItem: viewing }
            }
          />
        )}
      </Dialog>
    </>
  );
}
