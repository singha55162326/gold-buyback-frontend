'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Coins, CreditCard, Gem, Package, Plus } from 'lucide-react';
import { dec, truncateWeight2 } from '@kpv/domain';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { useToast } from '@/components/toast';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHistoryRange } from '@/components/date-range';
import {
  MultiPayment,
  newPaymentLines,
  paymentPayload,
  useInsufficientFundsError,
} from '@/components/multi-payment';
import type { PaymentLine } from '@/components/multi-payment';
import {
  OrderFilterBar,
  OrderFilterDropdown,
  useOrderSearchFilter,
  type OrderFilterOption,
} from '@/components/order-filter-bar';
import { Pagination, usePagination } from '@/components/pagination';
import { Dialog } from '@/components/dialog';
import {
  canManageExchangeRow,
  EXCHANGE_STATUS_LABEL,
  type ExchangeDetail,
  type ExchangeRow,
  type ExchangeStatus,
} from './_components/exchange-form';

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

type ExchangeStatusFilter = '' | ExchangeStatus;
type ExchangeTxnTypeFilter = '' | 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE';

const EXCHANGE_STATUS_FILTER_OPTIONS: OrderFilterOption<ExchangeStatusFilter>[] = [
  { value: '', labelLo: 'ທຸກສະຖານະ', dotColor: 'var(--gold)' },
  { value: 'PENDING', labelLo: EXCHANGE_STATUS_LABEL.PENDING.lo, dotColor: 'var(--warning-dot)' },
  {
    value: 'COMPLETED',
    labelLo: EXCHANGE_STATUS_LABEL.COMPLETED.lo,
    dotColor: 'var(--success-dot)',
  },
  { value: 'REJECTED', labelLo: EXCHANGE_STATUS_LABEL.REJECTED.lo, dotColor: 'var(--danger-dot)' },
  { value: 'CANCELLED', labelLo: EXCHANGE_STATUS_LABEL.CANCELLED.lo, dotColor: 'var(--muted)' },
];

const EXCHANGE_TXN_TYPE_FILTER_OPTIONS: OrderFilterOption<ExchangeTxnTypeFilter>[] = [
  { value: '', labelLo: 'ທຸກທຸລະກຳ', dotColor: 'var(--gold)' },
  { value: 'EXCHANGE_TO_CASH', labelLo: 'ປ່ຽນເປັນເງິນ', dotColor: 'var(--gold)' },
  { value: 'FREE_EXCHANGE', labelLo: 'ປ່ຽນຟຣີ', dotColor: 'var(--info-dot)' },
];

function statusBadgeVariant(status: string): BadgeProps['variant'] {
  switch (status) {
    case 'PENDING':
      return 'warning';
    case 'APPROVED':
      return 'gold';
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
      return 'destructive';
    default:
      return 'secondary';
  }
}

const AUDIT_ACTION_LABEL: Record<string, string> = {
  CREATE: 'ສ້າງລາຍການ',
  UPDATE: 'ອັບເດດ',
  APPROVE: 'ອະນຸມັດ',
  COMPLETE: 'ສຳເລັດ',
  REJECT: 'ປະຕິເສດ',
  DELETE: 'ລຶບ',
};

const REALTIME_KEYS = ['exchange', 'cash', 'notifications'] as const;

/**
 * TOR §5.2 — ລາຍການປ່ຽນເປັນເງິນ (Gold Exchange & Trade-in) History Page.
 */
export default function ExchangePage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const user = getStoredUser();

  const [error, setError] = useState<string | null>(null);

  // History filters & dialogs
  const [statusFilter, setStatusFilter] = useState<ExchangeStatusFilter>('');
  const [txnTypeFilter, setTxnTypeFilter] = useState<ExchangeTxnTypeFilter>('');
  const searchFilter = useOrderSearchFilter();
  const [viewingRow, setViewingRow] = useState<ExchangeRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<ExchangeRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deletingRow, setDeletingRow] = useState<ExchangeRow | null>(null);
  const [settlingRow, setSettlingRow] = useState<ExchangeRow | null>(null);
  const [settlePayments, setSettlePayments] = useState<PaymentLine[]>(newPaymentLines);

  const { data: shift } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  const historyParams = useMemo(
    () => ({
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(txnTypeFilter ? { txnType: txnTypeFilter } : {}),
      ...(searchFilter.debouncedSearch ? { search: searchFilter.debouncedSearch } : {}),
    }),
    [statusFilter, txnTypeFilter, searchFilter.debouncedSearch],
  );

  const history = useHistoryRange<ExchangeRow>(['exchange'], '/exchange', {
    params: historyParams,
  });
  const rows = history.rows;
  const rowsFailed = history.isError;
  const rowsError = history.error;
  const refetchRows = history.refetch;

  const { data: viewedDetail, isFetching: detailLoading } = useQuery({
    queryKey: ['exchange', 'detail', viewingRow?.id],
    queryFn: () => api.get<ExchangeDetail>(`/exchange/${viewingRow!.id}`),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (txnTypeFilter && row.txnType !== txnTypeFilter) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.customer.phone.toLowerCase().includes(q);
    });
  }, [rows, statusFilter, txnTypeFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const invalidateExchangeQueries = (includeLedger = false) => {
    void queryClient.invalidateQueries({ queryKey: ['exchange'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedger) {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    }
  };

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.post(`/exchange/${id}/cancel`, { reason: reason?.trim() || undefined }),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidateExchangeQueries(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/exchange/${id}`),
    onSuccess: () => {
      setDeletingRow(null);
      setError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidateExchangeQueries(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      setDeletingRow(null);
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const settleMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/exchange/${id}/payments`, { payments: paymentPayload(settlePayments) }),
    onSuccess: () => {
      setSettlingRow(null);
      setSettlePayments(newPaymentLines());
      setError(null);
      toast.success('ຊຳລະຍອດຄ້າງສຳເລັດ');
      invalidateExchangeQueries(true);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຊຳລະບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const settlePaymentLines = paymentPayload(settlePayments);
  const settleBankReady = settlePaymentLines.every(
    (l) => l.method !== 'BANK' || Boolean(l.bankAccountId),
  );
  const settleIsIncoming = settlingRow ? Number(settlingRow.totalPayable) < 0 : false;
  const settleInsufficientError = useInsufficientFundsError(
    settlePayments,
    Boolean(settlingRow && !settleIsIncoming),
    'ຊຳລະຄ້າງປ່ຽນເປັນເງິນ',
    'wallet',
  );

  const canManageRow = (row: ExchangeRow) => canManageExchangeRow(row, user);

  const viewingDetail: ExchangeDetail | null = viewingRow
    ? viewedDetail && viewedDetail.id === viewingRow.id
      ? viewedDetail
      : viewingRow
    : null;

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການປ່ຽນເປັນເງິນ"
        subtitle="Gold Exchange & Trade-in — ນ້ຳໜັກຕ້ອງສົມດຸນພໍດີຈຶ່ງບັນທຶກໄດ້ (TOR §5.2)"
        actions={
          <Button asChild className="cursor-pointer transition-colors duration-150">
            <Link href="/valuer/exchange/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              ສ້າງລາຍການປ່ຽນເປັນເງິນ
            </Link>
          </Button>
        }
      />

      {error && (
        <Alert id="exchange-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* ── History Table ── */}
      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <CardTitle className="font-serif text-base font-semibold text-foreground">
            History ປ່ຽນເປັນເງິນ
          </CardTitle>
          <span className="num text-xs text-muted-foreground">
            {filteredRows.length === rows.length
              ? `${rows.length} ລາຍການ`
              : `${filteredRows.length} / ${rows.length} ລາຍການ`}
          </span>
        </CardHeader>
        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາ ລະຫັດ (EX-...) / ເບີໂທລູກຄ້າ..."
          statusSlot={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <OrderFilterDropdown
                id="exchange-status-filter"
                label="ສະຖານະ"
                value={statusFilter}
                options={EXCHANGE_STATUS_FILTER_OPTIONS}
                onChange={setStatusFilter}
                minWidthClass="min-w-[185px]"
              />
              <OrderFilterDropdown
                id="exchange-txn-type-filter"
                label="ທຸລະກຳ"
                value={txnTypeFilter}
                options={EXCHANGE_TXN_TYPE_FILTER_OPTIONS}
                onChange={setTxnTypeFilter}
                minWidthClass="min-w-[175px]"
              />
              {(statusFilter || txnTypeFilter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('');
                    setTxnTypeFilter('');
                  }}
                >
                  ລ້າງຕົວກອງ
                </Button>
              )}
            </div>
          }
        />
        <div tabIndex={0} role="region" aria-label="History ປ່ຽນເປັນເງິນ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead>ທຸລະກຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກເກົ່າ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກໃໝ່</TableHead>
                <TableHead className="text-right">ລວມເງິນທີ່ຕ້ອງຈ່າຍ</TableHead>
                <TableHead className="text-right">ຍອດຄ້າງຈ່າຍ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={11}
                isLoading={history.isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={filteredRows.length === 0}
                emptyText={
                  searchFilter.hasActiveFilter || statusFilter || txnTypeFilter
                    ? 'ບໍ່ພົບລາຍການທີ່ກອງ'
                    : 'ຍັງບໍ່ມີລາຍການ'
                }
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const oldG = row.oldLines.reduce((s, l) => s + Number(l.weightG) * l.quantity, 0);
                const newG = row.newLines.reduce((s, l) => s + Number(l.weightG) * l.quantity, 0);
                const canAct = canManageRow(row);
                const hasOutstanding = Number(row.outstandingAmount) > 0;
                const showUpdated = Boolean(row.updatedBy && row.updatedBy !== row.createdBy);

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-semibold text-foreground">
                      {row.code}
                    </TableCell>
                    <TableCell className="num whitespace-nowrap text-xs">
                      {formatDateTime(row.createdAt)}
                    </TableCell>
                    <TableCell className="num">{row.customer.phone}</TableCell>
                    <TableCell>
                      <Badge
                        variant={row.txnType === 'FREE_EXCHANGE' ? 'secondary' : 'gold'}
                        className="rounded-md text-[11px]"
                      >
                        {row.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                      </Badge>
                    </TableCell>
                    <TableCell className="num text-right">{formatWeight(String(oldG))}</TableCell>
                    <TableCell className="num text-right">{formatWeight(String(newG))}</TableCell>
                    <TableCell className="num text-right font-semibold text-foreground">
                      {formatLak(row.totalPayable)}
                    </TableCell>
                    <TableCell className="num text-right">
                      {hasOutstanding ? (
                        <Badge variant="destructive" className="num rounded-md font-semibold">
                          {formatLak(row.outstandingAmount)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {formatLak(row.outstandingAmount)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {EXCHANGE_STATUS_LABEL[row.status]?.lo ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-foreground">
                        {row.createdBy ?? '—'}
                      </div>
                      {showUpdated && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          ແກ້ໄຂ: {row.updatedBy}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                        {(row.status === 'APPROVED' || row.status === 'COMPLETED') &&
                          hasOutstanding && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSettlingRow(row);
                                setSettlePayments(newPaymentLines());
                              }}
                            >
                              ຊຳລະຄ້າງ
                            </Button>
                          )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => setViewingRow(row)}
                        >
                          ເບິ່ງ
                        </Button>
                        {row.status === 'PENDING' && canAct && (
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                          >
                            <Link href={`/valuer/exchange/${row.id}/edit`}>ແກ້ໄຂ</Link>
                          </Button>
                        )}
                        {row.status === 'PENDING' && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            onClick={() => {
                              setCancellingRow(row);
                              setCancelReason('');
                            }}
                          >
                            ຍົກເລີກ
                          </Button>
                        )}
                        {(row.status === 'PENDING' ||
                          row.status === 'REJECTED' ||
                          row.status === 'CANCELLED') &&
                          canAct && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                              onClick={() => setDeletingRow(row)}
                            >
                              ລຶບ
                            </Button>
                          )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      {/* ── View Detail Dialog ── */}
      <Dialog
        open={Boolean(viewingDetail)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດປ່ຽນເປັນເງິນ — ${viewingDetail?.code ?? ''}`}
        subtitle={
          viewingDetail
            ? `${viewingDetail.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'} · ເບີໂທ ${viewingDetail.customer.phone}`
            : undefined
        }
        size="xl"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {viewingDetail && (
                <>
                  ສ້າງເມື່ອ:{' '}
                  <span className="num font-medium text-foreground">
                    {formatDateTime(viewingDetail.createdAt)}
                  </span>
                  {' · '}ຜູ້ບັນທຶກ:{' '}
                  <span className="font-medium text-foreground">
                    {viewingDetail.createdBy ?? '—'}
                  </span>
                  {viewingDetail.updatedBy &&
                    viewingDetail.updatedBy !== viewingDetail.createdBy && (
                      <>
                        {' · '}ອະນຸມັດ/ແກ້ໄຂ:{' '}
                        <span className="font-medium text-foreground">
                          {viewingDetail.updatedBy}
                        </span>
                      </>
                    )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {viewingDetail &&
                (viewingDetail.status === 'APPROVED' || viewingDetail.status === 'COMPLETED') &&
                Number(viewingDetail.outstandingAmount) > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = viewingDetail;
                      setViewingRow(null);
                      setSettlingRow(target);
                      setSettlePayments(newPaymentLines());
                    }}
                  >
                    ຊຳລະຄ້າງ
                  </Button>
                )}
              {viewingDetail &&
                viewingDetail.status === 'PENDING' &&
                canManageRow(viewingDetail) && (
                  <Button asChild variant="outline">
                    <Link
                      href={`/valuer/exchange/${viewingDetail.id}/edit`}
                      onClick={() => setViewingRow(null)}
                    >
                      ແກ້ໄຂ
                    </Link>
                  </Button>
                )}
              <Button type="button" onClick={() => setViewingRow(null)}>
                ປິດ
              </Button>
            </div>
          </div>
        }
      >
        {viewingDetail &&
          (() => {
            const oldQtyTotal = viewingDetail.oldLines.reduce((s, l) => s + l.quantity, 0);
            const oldActualTotalDec = viewingDetail.oldLines.reduce(
              (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
              dec(0),
            );
            const oldStdTotalDec = viewingDetail.oldLines.reduce(
              (s, l) => s.plus(dec(l.standardWeightG ?? l.weightG).mul(l.quantity)),
              dec(0),
            );

            const newQtyTotal = viewingDetail.newLines.reduce((s, l) => s + l.quantity, 0);
            const newWeightTotalDec = viewingDetail.newLines.reduce(
              (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
              dec(0),
            );
            const newStdTotalDec = viewingDetail.newLines.reduce(
              (s, l) => s.plus(dec(l.standardWeightG ?? l.weightG).mul(l.quantity)),
              dec(0),
            );
            const newHumpTotalDec = viewingDetail.newLines.reduce(
              (s, l) => s.plus(dec(l.humpFee ?? 0).mul(l.quantity)),
              dec(0),
            );
            const newBarFeeTotalDec = viewingDetail.newLines.reduce(
              (s, l) => s.plus(dec(l.barConvertFee ?? 0).mul(l.quantity)),
              dec(0),
            );
            const newPatternTotalDec = viewingDetail.newLines.reduce(
              (s, l) => s.plus(dec(l.patternFee ?? 0).mul(l.quantity)),
              dec(0),
            );
            const newFeeGrandTotalDec = newHumpTotalDec
              .plus(newBarFeeTotalDec)
              .plus(newPatternTotalDec);

            const remLines = viewingDetail.remainingLines ?? [];
            const remQtyTotal = remLines.reduce((s, l) => s + l.quantity, 0);
            const remWeightTotalDec = remLines.reduce(
              (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
              dec(0),
            );
            const remBuybackTotalDec = remLines.reduce(
              (s, l) => s.plus(dec(l.shopBuybackPrice)),
              dec(0),
            );

            const detailPayments = viewingDetail.payments ?? [];
            const paymentLakTotalDec = detailPayments.reduce(
              (s, p) => s.plus(dec(p.amountLak)),
              dec(0),
            );
            const paymentChangeTotalDec = detailPayments.reduce(
              (s, p) => s.plus(dec(p.changeLak)),
              dec(0),
            );

            const payableDec = dec(viewingDetail.totalPayable);
            const isIncoming = payableDec.lt(0);
            const paidVal = viewingDetail.paidAmount ?? '0';
            const hasOutstanding = Number(viewingDetail.outstandingAmount) > 0;
            const audits = [...(viewingDetail.audits ?? [])].sort(
              (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
            );

            return (
              <div className="space-y-4 text-sm">
                {detailLoading && (
                  <p className="text-xs text-muted-foreground">ກຳລັງໂຫຼດລາຍລະອຽດ...</p>
                )}
                {viewingDetail.rejectReason && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{viewingDetail.rejectReason}</b>
                    </AlertDescription>
                  </Alert>
                )}

                {/* 1. ຂໍ້ມູນທົ່ວໄປ */}
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-secondary/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-muted-foreground">ລະຫັດ / ວັນທີສ້າງ</div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-foreground">
                      {viewingDetail.code}
                    </div>
                    <div className="num mt-0.5 text-xs text-muted-foreground">
                      {formatDateTime(viewingDetail.createdAt)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-muted-foreground">ລູກຄ້າ &amp; ທຸລະກຳ</div>
                    <div className="num mt-0.5 text-sm font-semibold text-foreground">
                      {viewingDetail.customer.phone}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge
                        variant="outline"
                        className="rounded bg-card px-2 py-0 text-[11px] font-medium"
                      >
                        {viewingDetail.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                      </Badge>
                      {viewingDetail.shapeCondition && (
                        <Badge variant="secondary" className="rounded px-2 py-0 text-[11px]">
                          ຮູບປະພັນ: {viewingDetail.shapeCondition === 'DAMAGED' ? 'ເສຍ' : 'ດີ'}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-muted-foreground">ສະຫຼຸບນ້ຳໜັກ</div>
                    <div className="num mt-0.5 text-xs text-foreground">
                      ເກົ່າຈິງ: <strong>{formatWeight(oldActualTotalDec)} g</strong>
                      <span className="text-muted-foreground">
                        {' '}
                        (std {formatWeight(oldStdTotalDec)} g)
                      </span>
                    </div>
                    <div className="num mt-0.5 text-xs text-foreground">
                      ໃໝ່: <strong>{formatWeight(newWeightTotalDec)} g</strong>
                      {' · '}ຄົງເຫຼືອ: <strong>{formatWeight(remWeightTotalDec)} g</strong>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-muted-foreground">ສະຖານະ</div>
                    <div className="mt-1">
                      <Badge variant={statusBadgeVariant(viewingDetail.status)}>
                        {EXCHANGE_STATUS_LABEL[viewingDetail.status]?.lo ?? viewingDetail.status}
                      </Badge>
                    </div>
                    {viewingDetail.approvedAt && (
                      <div className="num mt-1 text-[11px] text-muted-foreground">
                        ອະນຸມັດ: {formatDateTime(viewingDetail.approvedAt)}
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. ສະຫຼຸບຍອດເງິນ & ຄ່າທຳນຽມ */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                      <div className="text-xs text-muted-foreground">
                        {isIncoming ? 'ລູກຄ້າຈ່າຍເພີ່ມໃຫ້ຮ້ານ' : 'ລວມເງິນຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'}
                      </div>
                      <div className="num mt-1 font-serif text-lg font-bold text-[var(--gold-text)]">
                        {formatLak(payableDec.abs())} LAK
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                      <div className="text-xs text-muted-foreground">
                        {isIncoming ? 'ຮັບແລ້ວ' : 'ຈ່າຍແລ້ວ'}
                      </div>
                      <div className="num mt-1 font-serif text-lg font-bold text-success">
                        {formatLak(paidVal)} LAK
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                      <div className="text-xs text-muted-foreground">ຍອດຄ້າງຈ່າຍ</div>
                      <div
                        className={`num mt-1 font-serif text-lg font-bold ${
                          hasOutstanding ? 'text-danger' : 'text-foreground'
                        }`}
                      >
                        {formatLak(viewingDetail.outstandingAmount)} LAK
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-3 text-xs sm:grid-cols-5">
                    <div>
                      <span className="block text-[11px] text-muted-foreground">
                        ລາຄາຊື້ຄືນຄົງເຫຼືອ
                      </span>
                      <strong className="num mt-0.5 block font-semibold text-foreground">
                        {formatLak(remBuybackTotalDec)} LAK
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-muted-foreground">ຄ່າອ່ອນ</span>
                      <strong className="num mt-0.5 block font-semibold text-foreground">
                        {formatLak(viewingDetail.softGoldFee ?? '0')} LAK
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-muted-foreground">ຄ່າຫຍຸບ</span>
                      <strong className="num mt-0.5 block font-semibold text-foreground">
                        {formatLak(newHumpTotalDec)} LAK
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-muted-foreground">
                        ຄ່າປ່ຽນຄຳແທ່ງ
                      </span>
                      <strong className="num mt-0.5 block font-semibold text-foreground">
                        {formatLak(newBarFeeTotalDec)} LAK
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-muted-foreground">ຄ່າລາຍ</span>
                      <strong className="num mt-0.5 block font-semibold text-foreground">
                        {formatLak(newPatternTotalDec)} LAK
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 3. ຕາຕະລາງ ລາຍການຄຳເກົ່າ */}
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                      <Gem
                        className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
                        aria-hidden="true"
                      />
                      ລາຍການຄຳເກົ່າ
                    </div>
                    <span className="num text-xs text-muted-foreground">
                      {viewingDetail.oldLines.length} ລາຍການ · {formatWeight(oldActualTotalDec)} g
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10">#</TableHead>
                          <TableHead>ປະເພດຄຳ</TableHead>
                          <TableHead>ລາຍການຄຳ</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກຈິງ (g)</TableHead>
                          <TableHead className="text-right">ເກນ standard (g)</TableHead>
                          <TableHead className="text-right">ຈຳນວນ</TableHead>
                          <TableHead className="text-right">ລວມຈິງ (g)</TableHead>
                          <TableHead className="text-right">ລວມ standard (g)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {viewingDetail.oldLines.map((l, idx) => {
                          const stdW = l.standardWeightG ?? l.weightG;
                          const rowActual = dec(l.weightG).mul(l.quantity);
                          const rowStd = dec(stdW).mul(l.quantity);
                          return (
                            <TableRow key={l.id}>
                              <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                              <TableCell className="font-medium text-foreground">
                                {l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                              </TableCell>
                              <TableCell>{l.goldItem?.nameLo ?? '—'}</TableCell>
                              <TableCell className="num text-right">
                                {formatWeight(l.weightG)}
                              </TableCell>
                              <TableCell className="num text-right">
                                {formatWeight(stdW)}
                              </TableCell>
                              <TableCell className="num text-right">{l.quantity}</TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatWeight(rowActual)}
                              </TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatWeight(rowStd)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="font-semibold text-foreground hover:bg-transparent">
                          <TableCell colSpan={5}>ລວມຄຳເກົ່າທັງໝົດ</TableCell>
                          <TableCell className="num text-right">{oldQtyTotal}</TableCell>
                          <TableCell className="num text-right">
                            {formatWeight(oldActualTotalDec)} g
                          </TableCell>
                          <TableCell className="num text-right">
                            {formatWeight(oldStdTotalDec)} g
                          </TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                </div>

                {/* 4. ຕາຕະລາງ ລາຍການຄຳໃໝ່ */}
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                      <Package
                        className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
                        aria-hidden="true"
                      />
                      ລາຍການຄຳໃໝ່
                    </div>
                    <span className="num text-xs text-muted-foreground">
                      {viewingDetail.newLines.length} ລາຍການ · {formatWeight(newWeightTotalDec)} g
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10">#</TableHead>
                          <TableHead>ລາຍການ (SKU)</TableHead>
                          <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                          <TableHead className="text-right">ເກນ standard (g)</TableHead>
                          <TableHead className="text-right">ຈຳນວນ</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                          <TableHead className="text-right">ຄ່າຫຍຸບ</TableHead>
                          <TableHead className="text-right">ຄ່າປ່ຽນແທ່ງ</TableHead>
                          <TableHead className="text-right">ຄ່າລາຍ</TableHead>
                          <TableHead className="text-right">ລວມຄ່າປ່ຽນ (LAK)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {viewingDetail.newLines.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={11}
                              className="py-4 text-center text-muted-foreground"
                            >
                              ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)
                            </TableCell>
                          </TableRow>
                        ) : (
                          viewingDetail.newLines.map((l, idx) => {
                            const stdW = l.standardWeightG ?? l.weightG;
                            const rowWeight = dec(stdW).mul(l.quantity);
                            const rowHump = dec(l.humpFee ?? 0).mul(l.quantity);
                            const rowBar = dec(l.barConvertFee ?? 0).mul(l.quantity);
                            const rowPattern = dec(l.patternFee ?? 0).mul(l.quantity);
                            const rowFeeTotal = rowHump.plus(rowBar).plus(rowPattern);
                            return (
                              <TableRow key={l.id}>
                                <TableCell className="num text-muted-foreground">
                                  {idx + 1}
                                </TableCell>
                                <TableCell className="font-medium text-foreground">
                                  {l.goldSku?.fullSkuName ?? 'SKU'}
                                </TableCell>
                                <TableCell>{l.cabinet?.nameLo ?? '—'}</TableCell>
                                <TableCell className="num text-right">
                                  {formatWeight(truncateWeight2(l.weightG))}
                                </TableCell>
                                <TableCell className="num text-right">
                                  {formatWeight(stdW)}
                                </TableCell>
                                <TableCell className="num text-right">{l.quantity}</TableCell>
                                <TableCell className="num text-right font-medium text-foreground">
                                  {formatWeight(rowWeight)}
                                </TableCell>
                                <TableCell className="num text-right">
                                  {formatLak(rowHump)}
                                </TableCell>
                                <TableCell className="num text-right">
                                  {formatLak(rowBar)}
                                </TableCell>
                                <TableCell className="num text-right">
                                  {formatLak(rowPattern)}
                                </TableCell>
                                <TableCell className="num text-right font-medium text-foreground">
                                  {formatLak(rowFeeTotal)}
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                      {viewingDetail.newLines.length > 0 && (
                        <TableFooter>
                          <TableRow className="font-semibold text-foreground hover:bg-transparent">
                            <TableCell colSpan={5}>ລວມຄຳໃໝ່ທັງໝົດ</TableCell>
                            <TableCell className="num text-right">{newQtyTotal}</TableCell>
                            <TableCell className="num text-right">
                              {formatWeight(newStdTotalDec)} g
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(newHumpTotalDec)}
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(newBarFeeTotalDec)}
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(newPatternTotalDec)}
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(newFeeGrandTotalDec)} LAK
                            </TableCell>
                          </TableRow>
                        </TableFooter>
                      )}
                    </Table>
                  </div>
                </div>

                {/* 5. ຕາຕະລາງ ຄຳເກົ່າຄົງເຫຼືອ */}
                {remLines.length > 0 && (
                  <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                        <Coins
                          className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
                          aria-hidden="true"
                        />
                        ຄຳເກົ່າຄົງເຫຼືອ
                      </div>
                      <span className="num text-xs text-muted-foreground">
                        {remLines.length} ລາຍການ · {formatWeight(remWeightTotalDec)} g
                      </span>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-border bg-card">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-10">#</TableHead>
                            <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                            <TableHead className="text-right">ຈຳນວນ</TableHead>
                            <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                            <TableHead className="text-right">ລາຄາຊື້ຄືນ (LAK)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {remLines.map((l, idx) => (
                            <TableRow key={l.id}>
                              <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                              <TableCell className="num text-right">
                                {formatWeight(l.weightG)}
                              </TableCell>
                              <TableCell className="num text-right">{l.quantity}</TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatWeight(dec(l.weightG).mul(l.quantity))}
                              </TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatLak(l.shopBuybackPrice)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                        <TableFooter>
                          <TableRow className="font-semibold text-foreground hover:bg-transparent">
                            <TableCell colSpan={2}>ລວມຄຳເກົ່າຄົງເຫຼືອ</TableCell>
                            <TableCell className="num text-right">{remQtyTotal}</TableCell>
                            <TableCell className="num text-right">
                              {formatWeight(remWeightTotalDec)} g
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(remBuybackTotalDec)} LAK
                            </TableCell>
                          </TableRow>
                        </TableFooter>
                      </Table>
                    </div>
                  </div>
                )}

                {/* 6. ຕາຕະລາງ ລາຍລະອຽດການຈ່າຍເງິນ */}
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                      <CreditCard
                        className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
                        aria-hidden="true"
                      />
                      ລາຍລະອຽດການຈ່າຍເງິນ
                    </div>
                    <span className="num text-xs text-muted-foreground">
                      {detailPayments.length} ຊ່ອງທາງ
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10">#</TableHead>
                          <TableHead>ຮູບແບບຈ່າຍ</TableHead>
                          <TableHead>ສະກຸນເງິນ</TableHead>
                          <TableHead className="text-right">ຈຳນວນ</TableHead>
                          <TableHead className="text-right">= LAK</TableHead>
                          <TableHead className="text-right">ເງິນທອນ (LAK)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detailPayments.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={6}
                              className="py-4 text-center text-muted-foreground"
                            >
                              ບໍ່ມີຂໍ້ມູນການຈ່າຍເງິນ
                            </TableCell>
                          </TableRow>
                        ) : (
                          detailPayments.map((p, idx) => (
                            <TableRow key={p.id}>
                              <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                              <TableCell>
                                {p.method === 'BANK' ? 'ໂອນຜ່ານທະນາຄານ' : 'ເງິນສົດ'}
                                {p.method === 'BANK' && (
                                  <span className="text-muted-foreground">
                                    {' '}
                                    — {p.bankAccount?.nameLo ?? '—'}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="secondary"
                                  className="rounded px-2 py-0.5 text-[11px] font-semibold"
                                >
                                  {p.currency}
                                </Badge>
                              </TableCell>
                              <TableCell className="num text-right font-medium">
                                {formatByCurrency(p.amount, p.currency)}
                              </TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatLak(p.amountLak)}
                              </TableCell>
                              <TableCell className="num text-right">
                                {formatLak(p.changeLak)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                      {detailPayments.length > 0 && (
                        <TableFooter>
                          <TableRow className="font-semibold text-foreground hover:bg-transparent">
                            <TableCell colSpan={4}>ລວມການຊຳລະ</TableCell>
                            <TableCell className="num text-right">
                              {formatLak(paymentLakTotalDec)} LAK
                            </TableCell>
                            <TableCell className="num text-right">
                              {formatLak(paymentChangeTotalDec)} LAK
                            </TableCell>
                          </TableRow>
                        </TableFooter>
                      )}
                    </Table>
                  </div>
                </div>

                {/* 7. ຕາຕະລາງ ປະຫວັດການດຳເນີນການ */}
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                      <Clock
                        className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
                        aria-hidden="true"
                      />
                      ປະຫວັດການດຳເນີນການ
                    </div>
                    <span className="num text-xs text-muted-foreground">
                      {detailLoading ? 'ກຳລັງໂຫຼດ...' : `${audits.length} ລາຍການ`}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>ວັນທີ / ເວລາ</TableHead>
                          <TableHead>ເຫດການ</TableHead>
                          <TableHead>ຜູ້ດຳເນີນການ</TableHead>
                          <TableHead>ລາຍລະອຽດ</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detailLoading && audits.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={4}
                              className="py-4 text-center text-muted-foreground"
                            >
                              ກຳລັງໂຫຼດປະຫວັດ...
                            </TableCell>
                          </TableRow>
                        ) : audits.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={4}
                              className="py-4 text-center text-muted-foreground"
                            >
                              ຍັງບໍ່ມີປະຫວັດການດຳເນີນການ
                            </TableCell>
                          </TableRow>
                        ) : (
                          audits.map((a) => (
                            <TableRow key={a.id}>
                              <TableCell className="num text-muted-foreground">
                                {formatDateTime(a.createdAt)}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="secondary"
                                  className="rounded px-2 py-0.5 text-[11px] font-medium"
                                >
                                  {AUDIT_ACTION_LABEL[a.action] ?? a.action}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-medium text-foreground">
                                {a.actor?.fullName ?? '—'}
                              </TableCell>
                              <TableCell className="whitespace-normal text-foreground">
                                {a.summary ?? '—'}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>
            );
          })()}
      </Dialog>

      {/* ── Cancel Dialog ── */}
      <Dialog
        open={Boolean(cancellingRow)}
        onClose={() => setCancellingRow(null)}
        title={`ຍົກເລີກລາຍການ ${cancellingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancellingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() =>
                cancellingRow &&
                cancelMutation.mutate({ id: cancellingRow.id, reason: cancelReason })
              }
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            ຕ້ອງການຍົກເລີກລາຍການ <b className="font-mono text-foreground">{cancellingRow?.code}</b>{' '}
            ແທ້ບໍ່?
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="exchange-cancel-reason">ເຫດຜົນ (ທາງເລືອກ)</Label>
            <Input
              id="exchange-cancel-reason"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </div>
      </Dialog>

      {/* ── Delete Dialog ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => setDeletingRow(null)}
        title={`ລຶບລາຍການ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeletingRow(null)}>
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          ຕ້ອງການລຶບລາຍການ <b className="font-mono text-foreground">{deletingRow?.code}</b> ແທ້ບໍ່?
        </p>
      </Dialog>

      {/* ── Settle Outstanding Dialog ── */}
      <Dialog
        open={Boolean(settlingRow)}
        onClose={() => setSettlingRow(null)}
        title={`ຊຳລະຍອດຄ້າງ — ${settlingRow?.code ?? ''}`}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSettlingRow(null)}>
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              disabled={
                settleMutation.isPending ||
                !hasOpenShift ||
                settlePaymentLines.length === 0 ||
                !settleBankReady ||
                (!settleIsIncoming && Boolean(settleInsufficientError))
              }
              onClick={() => settlingRow && settleMutation.mutate(settlingRow.id)}
            >
              {settleMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຊຳລະ'}
            </Button>
          </div>
        }
      >
        {settlingRow && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/60 p-3 text-sm">
              ຍອດຄ້າງຊຳລະ:{' '}
              <strong className="num text-foreground">
                {formatLak(settlingRow.outstandingAmount)} LAK
              </strong>
            </div>
            <MultiPayment
              lines={settlePayments}
              onChange={setSettlePayments}
              owedLak={settlingRow.outstandingAmount}
              direction={settleIsIncoming ? 'in' : 'out'}
              cashSource="wallet"
              cashIntegerOnly
              settlementMode="waive-sub-500"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}
