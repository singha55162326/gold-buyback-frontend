'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  Pencil,
  Plus,
  Printer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, ApiError, getStoredUser } from '@/lib/api';
import {
  formatByCurrency,
  formatDateTime,
  formatLak,
  formatWeight,
  gramsToBaht,
  localDateString,
} from '@/lib/format';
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
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHistoryRange } from '@/components/date-range';
import {
  MultiPayment,
  calcTotalLak,
  newPaymentLines,
  paymentPayload,
  useInsufficientFundsError,
  type PaymentLine,
  type Rates,
} from '@/components/multi-payment';
import { Pagination, usePagination } from '@/components/pagination';
import {
  OrderFilterBar,
  OrderFilterDropdown,
  useOrderSearchFilter,
  type OrderFilterOption,
} from '@/components/order-filter-bar';
import { BuybackTimeline } from '@/components/buyback-timeline';
import { Dialog } from '@/components/dialog';
import { PrintSheet } from '@/components/print-sheet';
import {
  BUYBACK_REALTIME_KEYS,
  canManageBuybackRow,
  type BuybackDetail,
  type BuybackPayment,
  type BuybackRow,
  type BuybackStatus,
} from './_components/buyback-form';

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

/** ສົດ / ໂອນ ເປັນສອງຊ່ອງທາງແຍກກັນ, ສະນັ້ນ ປະຫວັດກໍບອກແຍກ. */
const METHOD_LABEL: Record<BuybackPayment['method'], string> = {
  CASH: 'ເງິນສົດ',
  BANK: 'ໂອນ',
};

const STATUS_LABEL: Record<BuybackStatus, { lo: string }> = {
  DRAFT: { lo: 'ຮ່າງ' },
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ — ລໍຖ້າຢືນຢັນ' },
  REJECTED: { lo: 'ປະຕິເສດ' },
  COMPLETED: { lo: 'ສຳເລັດ' },
  CANCELLED: { lo: 'ຍົກເລີກ' },
};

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

type BuybackStatusFilter = '' | 'PENDING_ACTION' | BuybackStatus;

const BUYBACK_STATUS_FILTER_OPTIONS: OrderFilterOption<BuybackStatusFilter>[] = [
  { value: '', labelLo: 'ທຸກສະຖານະ (ລວມລາຍການຄ້າງ)', dotColor: 'var(--gold)' },
  { value: 'PENDING_ACTION', labelLo: 'ສະເພາະວຽກຄ້າງ (ຍັງບໍ່ສຳເລັດ)', dotColor: 'var(--warning-dot)' },
  { value: 'PENDING', labelLo: 'ລໍຖ້າອະນຸມັດ', dotColor: 'var(--warning-dot)' },
  { value: 'APPROVED', labelLo: 'ອະນຸມັດແລ້ວ', dotColor: 'var(--gold)' },
  { value: 'COMPLETED', labelLo: 'ສຳເລັດ', dotColor: 'var(--success-dot)' },
  { value: 'REJECTED', labelLo: 'ປະຕິເສດ', dotColor: 'var(--danger-dot)' },
  { value: 'CANCELLED', labelLo: 'ຍົກເລີກ', dotColor: 'var(--muted)' },
];

function isPendingBuyback(row: BuybackRow): boolean {
  if (row.status === 'REJECTED' || row.status === 'CANCELLED') return false;
  if (row.status !== 'COMPLETED') return true;
  return Number(row.outstandingAmount) > 0.0001;
}

const BUYBACK_SOURCE_FILTER_OPTIONS: OrderFilterOption<'' | 'KPV' | 'OTHER_SHOP'>[] = [
  { value: '', labelLo: 'ທຸກແຫຼ່ງຄຳ', dotColor: 'var(--gold)' },
  { value: 'KPV', labelLo: 'ຄຳຮ້ານ KPV', dotColor: 'var(--gold)' },
  { value: 'OTHER_SHOP', labelLo: 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)', dotColor: 'var(--warning-dot)' },
];

/**
 * TOR §5.1 — Buyback (ການຊື້ຄຳຄືນ) history & order management page.
 * Creation and editing live on dedicated full-page workstations (`/new`, `/[id]/edit`).
 */
export default function BuybackPage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(BUYBACK_REALTIME_KEYS);

  const toast = useToast();
  const user = getStoredUser();
  const canConfirm = user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [viewingRow, setViewingRow] = useState<BuybackRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  // History filters
  const [statusFilter, setStatusFilter] = useState<BuybackStatusFilter>('');
  const [sourceFilter, setSourceFilter] = useState<string>('');
  const searchFilter = useOrderSearchFilter();

  // Action dialogs
  const [confirmingRow, setConfirmingRow] = useState<BuybackRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<BuybackRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deletingRow, setDeletingRow] = useState<BuybackRow | null>(null);
  const [settlingRow, setSettlingRow] = useState<BuybackRow | null>(null);
  const [settlePayments, setSettlePayments] = useState<PaymentLine[]>(newPaymentLines);
  const [printingRow, setPrintingRow] = useState<BuybackRow | null>(null);

  const { data: shift } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  const { data: rates } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
  });

  const serverStatusParam =
    statusFilter && statusFilter !== 'PENDING_ACTION' ? statusFilter : undefined;

  const historyParams = useMemo(
    () => ({
      ...(serverStatusParam ? { status: serverStatusParam } : {}),
      ...(sourceFilter ? { source: sourceFilter } : {}),
      ...(searchFilter.debouncedSearch ? { search: searchFilter.debouncedSearch } : {}),
    }),
    [serverStatusParam, sourceFilter, searchFilter.debouncedSearch],
  );

  // ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້ (ລວມລາຍການທີ່ຍັງຄ້າງຂ້າມມື້); the range is widened from the filter strip.
  const history = useHistoryRange<BuybackRow>(['buyback'], '/buyback', { params: historyParams });
  const rows = history.rows;
  const rowsFailed = history.isError;
  const rowsError = history.error;
  const refetchRows = history.refetch;

  const carryOverCount = useMemo(
    () =>
      rows.filter((row) => {
        const createdDay = localDateString(row.createdAt);
        return Boolean(createdDay && history.from && createdDay < history.from && isPendingBuyback(row));
      }).length,
    [rows, history.from],
  );

  const { data: viewedDetail, isFetching: detailLoading } = useQuery({
    queryKey: ['buyback', 'detail', viewingRow?.id],
    queryFn: () => api.get<BuybackDetail>(`/buyback/${viewingRow!.id}`),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter === 'PENDING_ACTION') {
        if (!isPendingBuyback(row)) return false;
      } else if (statusFilter && row.status !== statusFilter) {
        return false;
      }
      if (sourceFilter && row.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.customer.phone.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, sourceFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const invalidateAfterMutation = (includeLedgerAndCash = false) => {
    void queryClient.invalidateQueries({ queryKey: ['buyback'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedgerAndCash) {
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
    }
  };

  const confirmMutation = useMutation({
    mutationFn: (id: string) => api.post(`/buyback/${id}/confirm`),
    onSuccess: () => {
      setConfirmingRow(null);
      setError(null);
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidateAfterMutation(true);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຢືນຢັນບໍ່ສຳເລັດ';
      setConfirmingRow(null);
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.post(`/buyback/${id}/cancel`, { reason: reason?.trim() || undefined }),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidateAfterMutation(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/buyback/${id}`),
    onSuccess: () => {
      setDeletingRow(null);
      setError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidateAfterMutation(false);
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
      api.post(`/buyback/${id}/payments`, { payments: paymentPayload(settlePayments) }),
    onSuccess: () => {
      setSettlingRow(null);
      setSettlePayments(newPaymentLines());
      setError(null);
      toast.success('ຊຳລະຍອດຄ້າງຈ່າຍສຳເລັດ');
      invalidateAfterMutation(true);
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
  const settleInsufficientError = useInsufficientFundsError(
    settlePayments,
    Boolean(settlingRow && settlingRow.status === 'COMPLETED'),
    'ຊຳລະຄ້າງ Buyback',
    'wallet',
  );

  const settleTotalLak = calcTotalLak(settlePayments, rates, 'out');
  const settleLakTotal = settlePaymentLines
    .filter((l) => l.currency === 'LAK')
    .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const settleForeignLak = settleTotalLak - settleLakTotal;
  const settleExceedsOutstanding = Boolean(
    settlingRow &&
      (settleTotalLak > Number(settlingRow.outstandingAmount) + 0.0001 ||
        (settleLakTotal > 0 && settleForeignLak >= Number(settlingRow.outstandingAmount) - 0.0001)),
  );

  const canManageRow = (row: BuybackRow) => canManageBuybackRow(row, user);

  const viewingDetail: BuybackDetail | null = viewingRow
    ? viewedDetail && viewedDetail.id === viewingRow.id
      ? viewedDetail
      : viewingRow
    : null;

  return (
    <div className="space-y-6">
      <PageHead
        title="Buyback — ການຊື້ຄຳຄືນ"
        subtitle="ຄຳຮ້ານ KPV ແລະ ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ) — ສ້າງລາຍການສົ່ງໃຫ້ payment ອະນຸມັດ (TOR §5.1)"
        actions={
          <Button asChild>
            <Link href="/valuer/buyback/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              ສ້າງລາຍການ Buyback
            </Link>
          </Button>
        }
      />

      {error && (
        <Alert id="buyback-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle className="font-serif text-base font-semibold text-foreground">ປະຫວັດ Buyback</CardTitle>
            {carryOverCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'PENDING_ACTION' ? '' : 'PENDING_ACTION'))
                }
                className="cursor-pointer transition-opacity hover:opacity-90"
                title="ກົດເພື່ອກອງສະເພາະລາຍການຄ້າງຂ້າມມື້"
              >
                <Badge variant="warning" className="num">
                  ວຽກຄ້າງຂ້າມມື້ {carryOverCount} ບິນ
                </Badge>
              </button>
            )}
          </div>
          <span className="num text-xs text-muted-foreground">
            {filteredRows.length === rows.length
              ? `${rows.length} ລາຍການ`
              : `${filteredRows.length} / ${rows.length} ລາຍການ`}
          </span>
        </CardHeader>
        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາ ລະຫັດລາຍການ (BB-...) / ເບີໂທລູກຄ້າ..."
          statusSlot={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <OrderFilterDropdown
                id="buyback-status-filter"
                label="ສະຖານະ"
                value={statusFilter}
                options={BUYBACK_STATUS_FILTER_OPTIONS}
                onChange={setStatusFilter}
                minWidthClass="min-w-[215px]"
              />
              <OrderFilterDropdown
                id="buyback-source-filter"
                label="ແຫຼ່ງຄຳ"
                value={sourceFilter}
                options={BUYBACK_SOURCE_FILTER_OPTIONS}
                onChange={setSourceFilter}
                minWidthClass="min-w-[185px]"
              />
              {(statusFilter || sourceFilter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('');
                    setSourceFilter('');
                  }}
                >
                  ລ້າງຕົວກອງ
                </Button>
              )}
            </div>
          }
        />
        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Buyback">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead>ແຫຼ່ງຄຳ / ປະເພດຄຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g) / ຈຳນວນ</TableHead>
                <TableHead className="text-right">ຍອດຕ້ອງຈ່າຍ (LAK)</TableHead>
                <TableHead className="text-right">ຄ້າງຈ່າຍ (LAK)</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={10}
                isLoading={history.isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={filteredRows.length === 0}
                emptyText={
                  searchFilter.hasActiveFilter || statusFilter || sourceFilter
                    ? 'ບໍ່ພົບລາຍການທີ່ກອງ'
                    : 'ຍັງບໍ່ມີລາຍການ'
                }
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const canAct = canManageRow(row);
                const hasOutstanding = Number(row.outstandingAmount) > 0;
                const extraLineCount = (row.lines?.length ?? 0) > 1 ? row.lines!.length - 1 : 0;
                const showUpdatedBy = Boolean(row.updatedBy && row.updatedBy !== row.createdBy);
                const rowCreatedDay = localDateString(row.createdAt);
                const isCarryOver = Boolean(
                  rowCreatedDay && history.from && rowCreatedDay < history.from && isPendingBuyback(row),
                );

                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-foreground">{row.code}</span>
                        {extraLineCount > 0 && (
                          <Badge variant="secondary" className="num px-1.5 py-0 text-[10px]">
                            {row.lines!.length} ລາຍການ
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="num font-medium text-foreground">{row.customer.phone}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={row.source === 'KPV' ? 'gold' : 'warning'}
                          className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                        >
                          {row.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ'}
                        </Badge>
                        {row.goldPercent && (
                          <Badge variant="secondary" className="num rounded px-1.5 py-0 text-[10px]">
                            {Number(row.goldPercent)}%
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-foreground">
                        <span className="font-medium">{row.goldType.nameLo}</span>
                        {extraLineCount > 0 && (
                          <span className="text-[11px] text-muted-foreground">+{extraLineCount} ອື່ນໆ</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="num font-semibold text-foreground">{formatWeight(row.weightG)} g</div>
                      <div className="num mt-0.5 text-[11px] text-muted-foreground">
                        {row.quantity} ຊິ້ນ
                      </div>
                    </TableCell>
                    <TableCell className="num text-right font-semibold text-foreground">
                      {formatLak(row.payableAmount)}
                    </TableCell>
                    <TableCell className="text-right">
                      {hasOutstanding ? (
                        <Badge variant="destructive" className="num rounded-md font-semibold">
                          {formatLak(row.outstandingAmount)}
                        </Badge>
                      ) : (
                        <span className="num text-xs text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {STATUS_LABEL[row.status]?.lo ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-foreground">{row.createdBy ?? '—'}</div>
                      {showUpdatedBy && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">ແກ້ໄຂ: {row.updatedBy}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="num whitespace-nowrap text-xs font-medium text-foreground">{formatDateTime(row.createdAt)}</span>
                        {isCarryOver && (
                          <Badge variant="warning" className="px-1.5 py-0 text-[10px]" title="ລາຍການຄ້າງຈາກມື້ກ່ອນໜ້າ">
                            ຄ້າງຂ້າມມື້
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                        {row.status === 'APPROVED' && canConfirm && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setConfirmingRow(row)}
                            disabled={confirmMutation.isPending || !hasOpenShift}
                          >
                            ຢືນຢັນ
                          </Button>
                        )}
                        {(row.status === 'APPROVED' || row.status === 'COMPLETED') && hasOutstanding && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSettlingRow(row);
                              setSettlePayments(newPaymentLines());
                            }}
                          >
                            ຈ່າຍຄ້າງ
                          </Button>
                        )}
                        <div className="ml-0.5 flex items-center gap-0.5 border-l border-border pl-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            title="ເບິ່ງລາຍລະອຽດ"
                            aria-label={`View ${row.code}`}
                            onClick={() => setViewingRow(row)}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {row.status !== 'CANCELLED' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              title="ພິມໃບບິນ"
                              aria-label={`ພິມ ${row.code}`}
                              onClick={() => setPrintingRow(row)}
                            >
                              <Printer className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                          {row.status === 'PENDING' && canAct && (
                            <Button
                              asChild
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                              title="ແກ້ໄຂລາຍການ"
                              aria-label={`ແກ້ໄຂ ${row.code}`}
                            >
                              <Link href={`/valuer/buyback/${row.id}/edit`}>
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            </Button>
                          )}
                          {(row.status === 'PENDING' || row.status === 'APPROVED') && canAct && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                              title="ຍົກເລີກລາຍການ"
                              aria-label={`ຍົກເລີກ ${row.code}`}
                              onClick={() => {
                                setCancellingRow(row);
                                setCancelReason('');
                              }}
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                          {(row.status === 'PENDING' || row.status === 'REJECTED' || row.status === 'CANCELLED') && canAct && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                              title="ລຶບລາຍການ"
                              aria-label={`ລຶບ ${row.code}`}
                              onClick={() => setDeletingRow(row)}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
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

      {/* ── Dialog ລາຍລະອຽດ Buyback (View Detail) ── */}
      <Dialog
        open={Boolean(viewingDetail)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດ Buyback — ${viewingDetail?.code ?? ''}`}
        subtitle={
          viewingDetail
            ? `${viewingDetail.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)'} · ເບີໂທ ${viewingDetail.customer.phone}`
            : undefined
        }
        size="lg"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {viewingDetail && (
                <>
                  ສ້າງເມື່ອ: <span className="num font-medium text-foreground">{formatDateTime(viewingDetail.createdAt)}</span>
                  {' · '}ບັນທຶກໂດຍ: <span className="font-medium text-foreground">{viewingDetail.createdBy ?? '—'}</span>
                  {viewingDetail.updatedBy && viewingDetail.updatedBy !== viewingDetail.createdBy && (
                    <> · ແກ້ໄຂ: <span className="font-medium text-foreground">{viewingDetail.updatedBy}</span></>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {viewingDetail && viewingDetail.status === 'PENDING' && canManageRow(viewingDetail) && (
                <Button asChild variant="outline">
                  <Link
                    href={`/valuer/buyback/${viewingDetail.id}/edit`}
                    onClick={() => setViewingRow(null)}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    ແກ້ໄຂ
                  </Link>
                </Button>
              )}
              {viewingDetail && viewingDetail.status !== 'CANCELLED' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPrintingRow(viewingDetail)}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  ພິມໃບບິນ
                </Button>
              )}
              <Button
                type="button"
                onClick={() => setViewingRow(null)}
              >
                ປິດ
              </Button>
            </div>
          </div>
        }
      >
        {viewingDetail && (() => {
          const detailLines = viewingDetail.lines ?? [];
          const detailPayments = viewingDetail.payments ?? [];
          const payableNum = Number(viewingDetail.payableAmount) || 0;
          const outstandingNum = Number(viewingDetail.outstandingAmount) || 0;
          const paidVal = viewingDetail.paidAmount ?? String(Math.max(0, payableNum - outstandingNum));
          const detailHasOutstanding = outstandingNum > 0;
          const detailBaht = gramsToBaht(viewingDetail.weightG);

          return (
            <div className="space-y-4">
              {viewingDetail.rejectReason && (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">
                    ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{viewingDetail.rejectReason}</b>
                  </AlertDescription>
                </Alert>
              )}

              {/* 1. ຂໍ້ມູນທົ່ວໄປ */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/60 p-3.5 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-muted-foreground">ເບີໂທລູກຄ້າ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-foreground">{viewingDetail.customer.phone}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ແຫຼ່ງຄຳ</div>
                  <div className="mt-1">
                    <Badge
                      variant={viewingDetail.source === 'KPV' ? 'gold' : 'warning'}
                      className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    >
                      {viewingDetail.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ'}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ນ້ຳໜັກ / ຈຳນວນລວມ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-foreground">
                    {formatWeight(viewingDetail.weightG)} g
                  </div>
                  <div className="num text-[11px] text-muted-foreground">
                    {detailBaht} ບາດ · {viewingDetail.quantity} ຊິ້ນ
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ສະຖານະ</div>
                  <div className="mt-1">
                    <Badge variant={statusBadgeVariant(viewingDetail.status)}>
                      {STATUS_LABEL[viewingDetail.status]?.lo ?? viewingDetail.status}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* 2. ສະຫຼຸບຍອດເງິນ */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ລວມເງິນທີ່ຕ້ອງຈ່າຍ</div>
                  <div className="num mt-1 font-serif text-lg font-bold text-foreground">
                    {formatLak(viewingDetail.payableAmount)} LAK
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ຈ່າຍແລ້ວ</div>
                  <div className="num mt-1 font-serif text-lg font-bold text-success">
                    {formatLak(paidVal)} LAK
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ຍອດຄ້າງຈ່າຍ</div>
                  <div className={`num mt-1 font-serif text-lg font-bold ${detailHasOutstanding ? 'text-danger' : 'text-foreground'}`}>
                    {formatLak(viewingDetail.outstandingAmount)} LAK
                  </div>
                </div>
              </div>

              {/* 3. ລາຍການຄຳໃນບິນ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[var(--gold-text)]">ລາຍການຄຳໃນບິນ</div>
                  <span className="num text-xs text-muted-foreground">
                    {Math.max(1, detailLines.length)} ລາຍການ
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ປະເພດຄຳ</TableHead>
                        <TableHead>ລາຍການຄຳ</TableHead>
                        <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">%ຄຳ</TableHead>
                        <TableHead className="text-right">ລາຄາທີ່ຕ້ອງຈ່າຍ</TableHead>
                        <TableHead>ສູດທີ່ໃຊ້</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailLines.length === 0 ? (
                        <TableRow>
                          {/* ບິນເກົ່າກ່ອນມີຕາຕະລາງແຖວ — ສະແດງຈາກຫົວບິນ. */}
                          <TableCell>{viewingDetail.goldType.nameLo}</TableCell>
                          <TableCell>{viewingDetail.goldItem?.nameLo ?? '—'}</TableCell>
                          <TableCell className="num text-right">{formatWeight(viewingDetail.weightG)}</TableCell>
                          <TableCell className="num text-right">{viewingDetail.quantity}</TableCell>
                          <TableCell className="num text-right">
                            {viewingDetail.goldPercent ? `${Number(viewingDetail.goldPercent)}%` : '—'}
                          </TableCell>
                          <TableCell className="num text-right font-medium">{formatLak(viewingDetail.payableAmount)}</TableCell>
                          <TableCell className="text-muted-foreground">—</TableCell>
                        </TableRow>
                      ) : (
                        detailLines.map((line) => (
                          <TableRow key={line.id}>
                            <TableCell>{line.goldType.nameLo}</TableCell>
                            <TableCell>{line.goldItem?.nameLo ?? '—'}</TableCell>
                            <TableCell className="num text-right">{formatWeight(line.weightG)}</TableCell>
                            <TableCell className="num text-right">{line.quantity}</TableCell>
                            <TableCell className="num text-right">
                              {line.goldPercent ? `${Number(line.goldPercent)}%` : '—'}
                            </TableCell>
                            <TableCell className="num text-right font-medium">{formatLak(line.payableAmount)}</TableCell>
                            <TableCell className="text-muted-foreground">{line.branch ?? '—'}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* 4. ລາຍລະອຽດ payment */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[var(--gold-text)]">ລາຍລະອຽດ payment</div>
                  <span className="num text-xs text-muted-foreground">{detailPayments.length} ຊ່ອງທາງ</span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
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
                          <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">
                            ຍັງບໍ່ມີຂໍ້ມູນການຊຳລະ
                          </TableCell>
                        </TableRow>
                      ) : (
                        detailPayments.map((pmt) => (
                          <TableRow key={pmt.id}>
                            <TableCell>
                              {METHOD_LABEL[pmt.method] ?? pmt.method}
                              {pmt.method === 'BANK' && (
                                <span className="text-muted-foreground"> — {pmt.bankAccount?.nameLo ?? '—'}</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="rounded px-2 py-0.5 text-[11px] font-semibold">
                                {pmt.currency}
                              </Badge>
                            </TableCell>
                            <TableCell className="num text-right font-medium">{formatByCurrency(pmt.amount, pmt.currency)}</TableCell>
                            <TableCell className="num text-right">{formatLak(pmt.amountLak)}</TableCell>
                            <TableCell className="num text-right">{formatLak(pmt.changeLak)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* 5. ປະຫວັດການດຳເນີນການ (Timeline) */}
              <BuybackTimeline
                status={viewingDetail.status}
                createdAt={viewingDetail.createdAt}
                createdBy={viewingDetail.createdBy}
                updatedBy={viewingDetail.updatedBy}
                approvedAt={viewingDetail.approvedAt}
                confirmedAt={viewingDetail.confirmedAt}
                rejectReason={viewingDetail.rejectReason}
                audits={viewingDetail.audits}
                isLoadingAudits={detailLoading}
              />
            </div>
          );
        })()}
      </Dialog>

      {/* ── Dialog ຢືນຢັນ Buyback (COMPLETED) ── */}
      <Dialog
        open={Boolean(confirmingRow)}
        onClose={() => setConfirmingRow(null)}
        title={`ຢືນຢັນລາຍການ Buyback ${confirmingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              disabled={confirmMutation.isPending || !hasOpenShift}
              onClick={() => confirmingRow && confirmMutation.mutate(confirmingRow.id)}
            >
              {confirmMutation.isPending ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນການຈ່າຍ ແລະ ຮັບຄຳ'}
            </Button>
          </div>
        }
      >
        {confirmingRow && (
          <div className="space-y-3 text-sm">
            {!hasOpenShift && (
              <Alert variant="warning">
                <AlertDescription className="text-xs">
                  ຕ້ອງເປີດກະກ່ອນຈຶ່ງຈະຢືນຢັນລາຍການໄດ້
                </AlertDescription>
              </Alert>
            )}
            <p className="text-foreground">
              ການຢືນຢັນຈະຕັດຍອດເງິນອອກຈາກລະບົບ ແລະ ສົ່ງຄຳເຂົ້າໜ້າຄຳເກົ່າ (Payment) ເພື່ອລໍຖ້າມອບເຂົ້າ Stock (OLD):
            </p>
            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3 text-xs">
              <div>ເບີໂທລູກຄ້າ: <b className="num">{confirmingRow.customer.phone}</b></div>
              <div>ນ້ຳໜັກລວມ: <b className="num">{formatWeight(confirmingRow.weightG)} g</b></div>
              <div>ລວມເງິນທີ່ຕ້ອງຈ່າຍ: <b className="num">{formatLak(confirmingRow.payableAmount)} LAK</b></div>
            </div>
          </div>
        )}
      </Dialog>

      {/* ── Dialog ຍົກເລີກ Buyback ── */}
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
                cancellingRow && cancelMutation.mutate({ id: cancellingRow.id, reason: cancelReason })
              }
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="cancel-reason">ເຫດຜົນການຍົກເລີກ (ຖ້ามี)</Label>
          <Input
            id="cancel-reason"
            maxLength={300}
            placeholder="ເຊັ່ນ: ປ້ອນນ້ຳໜັກຜິດ ຫຼື ລູກຄ້າປ່ຽນໃຈ"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </div>
      </Dialog>

      {/* ── Dialog ລຶບ Buyback ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => setDeletingRow(null)}
        title={`ລຶບລາຍການ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeletingRow(null)}>
              ປິດ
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
        <p className="text-sm text-foreground">
          ທ່ານຕ້ອງການລຶບລາຍການ <b className="font-mono">{deletingRow?.code}</b> ຫຼື ບໍ່? (ສາມາດກວດຄືນໄດ້ໃນ Deleted List)
        </p>
      </Dialog>

      {/* ── Dialog ຊຳລະຍອດຄ້າງຈ່າຍ ── */}
      <Dialog
        open={Boolean(settlingRow)}
        onClose={() => setSettlingRow(null)}
        size="lg"
        title={`ຊຳລະຍອດຄ້າງຈ່າຍ — ${settlingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSettlingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              disabled={
                settleMutation.isPending ||
                !hasOpenShift ||
                settlePaymentLines.length === 0 ||
                !settleBankReady ||
                settleExceedsOutstanding ||
                Boolean(settleInsufficientError)
              }
              onClick={() => settlingRow && settleMutation.mutate(settlingRow.id)}
            >
              {settleMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການຊຳລະ'}
            </Button>
          </div>
        }
      >
        {settlingRow && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/60 p-3 text-sm">
              ຍອດຄ້າງຈ່າຍ: <b className="num text-foreground">{formatLak(settlingRow.outstandingAmount)} LAK</b>
            </div>
            <MultiPayment
              lines={settlePayments}
              onChange={setSettlePayments}
              owedLak={settlingRow.outstandingAmount}
              direction="out"
              preventOverpay
              settlementMode="always-500"
              cashSource="wallet"
              cashIntegerOnly
              labelLo="ຊຳລະເພີ່ມ — ສົດ / ໂອນ"
            />
          </div>
        )}
      </Dialog>

      {/* ── ຕົວຢ່າງໃບພິມ Buyback ── */}
      <PrintSheet open={Boolean(printingRow)} onClose={() => setPrintingRow(null)}>
        {printingRow && (
          <div className="space-y-4">
            <div className="sheet-head">
              <div>
                <h2>ໃບຮັບຊື້ຄຳຄືນ (Buyback)</h2>
                <div className="text-xs">ຮ້ານຄຳພູວົງ · KHAMPHOUVONG</div>
              </div>
              <div className="text-right text-xs">
                ລະຫັດ: <b className="font-mono">{printingRow.code}</b>
                <br />
                ວັນທີ: <b>{formatDateTime(printingRow.createdAt)}</b>
                <br />
                ເບີໂທລູກຄ້າ: <b className="num">{printingRow.customer.phone}</b>
              </div>
            </div>

            <div className="text-xs">
              ປະເພດທຸລະກຳ: <b>{printingRow.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)'}</b> ·
              ສະຖານະ: <b>{STATUS_LABEL[printingRow.status]?.lo ?? printingRow.status}</b>
            </div>

            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>ປະເພດຄຳ</th>
                  <th>ລາຍການຄຳ</th>
                  <th className="text-right">ນ້ຳໜັກ (g)</th>
                  <th className="text-right">ຈຳນວນ</th>
                  <th className="text-right">%ຄຳ</th>
                  <th className="text-right">ລາຄາທີ່ຕ້ອງຈ່າຍ (LAK)</th>
                </tr>
              </thead>
              <tbody>
                {(printingRow.lines ?? []).length === 0 ? (
                  <tr>
                    <td>1</td>
                    <td>{printingRow.goldType.nameLo}</td>
                    <td>{printingRow.goldItem?.nameLo ?? '—'}</td>
                    <td className="num text-right">{formatWeight(printingRow.weightG)}</td>
                    <td className="num text-right">{printingRow.quantity}</td>
                    <td className="num text-right">
                      {printingRow.goldPercent ? `${Number(printingRow.goldPercent)}%` : '—'}
                    </td>
                    <td className="num text-right">{formatLak(printingRow.payableAmount)}</td>
                  </tr>
                ) : (
                  (printingRow.lines ?? []).map((l, idx) => (
                    <tr key={l.id}>
                      <td>{idx + 1}</td>
                      <td>{l.goldType.nameLo}</td>
                      <td>{l.goldItem?.nameLo ?? '—'}</td>
                      <td className="num text-right">{formatWeight(l.weightG)}</td>
                      <td className="num text-right">{l.quantity}</td>
                      <td className="num text-right">
                        {l.goldPercent ? `${Number(l.goldPercent)}%` : '—'}
                      </td>
                      <td className="num text-right">{formatLak(l.payableAmount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className="font-medium">ລວມທັງໝົດ</td>
                  <td className="num text-right font-medium">{formatWeight(printingRow.weightG)}</td>
                  <td className="num text-right font-medium">{printingRow.quantity}</td>
                  <td className="text-right">—</td>
                  <td className="num text-right font-medium">{formatLak(printingRow.payableAmount)}</td>
                </tr>
              </tfoot>
            </table>

            <div className="text-xs">
              ການຊຳລະ: {(printingRow.payments ?? []).map((p) =>
                `${METHOD_LABEL[p.method] ?? p.method}${p.bankAccount ? ` (${p.bankAccount.nameLo})` : ''}: ${formatByCurrency(p.amount, p.currency)} ${p.currency}`
              ).join(' · ') || '—'}
            </div>

            <div className="sheet-sign">
              <div>ຜູ້ປະເມີນ ({printingRow.createdBy ?? '—'})</div>
              <div>ຜູ້ອະນຸມັດ ({printingRow.updatedBy})</div>
              <div>ລູກຄ້າ ({printingRow.customer.phone})</div>
            </div>
          </div>
        )}
      </PrintSheet>
    </div>
  );
}
