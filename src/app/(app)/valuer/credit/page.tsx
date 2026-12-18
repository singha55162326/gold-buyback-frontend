'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { Eye, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatByCurrency, formatDateTime, formatLak, formatWeight } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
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
import { useToast } from '@/components/toast';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { useHistoryRange } from '@/components/date-range';
import {
  OrderFilterBar,
  OrderFilterDropdown,
  useOrderSearchFilter,
  type OrderFilterOption,
} from '@/components/order-filter-bar';
import { Pagination, usePagination } from '@/components/pagination';
import { Dialog } from '@/components/dialog';
import {
  creditApi,
  creditKeys,
  type CreditDetail,
  type CreditRow,
  type CreditStatus,
} from '@/services/credit.service';

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

const STATUS_LABEL: Record<CreditStatus, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ' },
  REJECTED: { lo: 'ປະຕິເສດ' },
  COMPLETED: { lo: 'ສຳເລັດ' },
  CANCELLED: { lo: 'ຍົກເລີກ' },
};

type CreditStatusFilter = '' | CreditStatus;

const CREDIT_STATUS_FILTER_OPTIONS: OrderFilterOption<CreditStatusFilter>[] = [
  { value: '', labelLo: 'ທຸກສະຖານະ', dotColor: 'var(--gold)' },
  { value: 'PENDING', labelLo: STATUS_LABEL.PENDING.lo, dotColor: 'var(--warning-dot)' },
  { value: 'COMPLETED', labelLo: STATUS_LABEL.COMPLETED.lo, dotColor: 'var(--success-dot)' },
  { value: 'REJECTED', labelLo: STATUS_LABEL.REJECTED.lo, dotColor: 'var(--danger-dot)' },
  { value: 'CANCELLED', labelLo: STATUS_LABEL.CANCELLED.lo, dotColor: 'var(--muted)' },
];

const REALTIME_KEYS = ['credit', 'cash', 'notifications'] as const;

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

/**
 * TOR §5.3 — ລາຍການສິນເຊື່ອ (Gold Credit / Installment) History Page.
 *
 *   ຍອດເງິນສິນເຊື່ອຕິດໜີ້ = ລາຄາຂາຍ − ເງິນວາງດາວ
 */
export default function CreditPage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const user = getStoredUser();

  const canCreate = user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canCancelAsPayment =
    user?.role === 'PAYMENT' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  // History filters & action dialogs
  const [statusFilter, setStatusFilter] = useState<CreditStatusFilter>('');
  const searchFilter = useOrderSearchFilter();
  const [viewingRow, setViewingRow] = useState<CreditRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<CreditRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deletingRow, setDeletingRow] = useState<CreditRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const {
    data: shift,
    isError: shiftFailed,
    error: shiftError,
    refetch: refetchShift,
  } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  // Load full range (`all=true`) once and filter client-side for instant status/search response.
  const history = useHistoryRange<CreditRow>(creditKeys.all, '/credit');
  const credits = history.rows;
  const creditsFailed = history.isError;
  const creditsError = history.error;
  const refetchCredits = history.refetch;

  const {
    data: viewedDetail,
    isFetching: detailLoading,
    isError: detailFailed,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: creditKeys.detail(viewingRow?.id),
    queryFn: () => creditApi.getOne(viewingRow!.id),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return credits.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.customer.phone.toLowerCase().includes(q);
    });
  }, [credits, statusFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const canManageRow = (row: CreditRow) =>
    row.createdById === user?.id || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const invalidate = (includeLedgerAndCash = false) => {
    void queryClient.invalidateQueries({ queryKey: creditKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedgerAndCash) {
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
    }
  };

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => creditApi.cancel(id, reason),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setCancelError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidate(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setCancelError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => creditApi.remove(id),
    onSuccess: () => {
      setDeletingRow(null);
      setDeleteError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidate(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      setDeleteError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate(false);
    },
  });

  const detailRow: CreditDetail | CreditRow | null = viewedDetail ?? viewingRow;

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການສິນເຊື່ອ"
        subtitle="ຂາຍຄຳແບບວາງດາວ — ຍອດຕິດໜີ້ບັນທຶກເປັນ AR (Cash) ຫຼັງ payment ອະນຸມັດ (TOR §5.3)"
        actions={
          canCreate ? (
            <Button asChild className="cursor-pointer transition-colors duration-150">
              <Link href="/valuer/credit/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                ສ້າງລາຍການສິນເຊື່ອ
              </Link>
            </Button>
          ) : undefined
        }
      />

      {shiftFailed && <QueryErrorNotice error={shiftError} onRetry={() => void refetchShift()} />}
      {!shiftFailed && !hasOpenShift && (
        <Alert role="status" variant="warning">
          <AlertDescription>
            ກະຍັງບໍ່ໄດ້ເປີດ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນສ້າງລາຍການສິນເຊື່ອ
          </AlertDescription>
        </Alert>
      )}

      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <CardTitle className="font-serif text-base font-semibold text-foreground">
            History ສິນເຊື່ອ
          </CardTitle>
          <span className="num text-xs text-muted-foreground">{filteredRows.length} ລາຍການ</span>
        </CardHeader>

        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາລະຫັດ (CR-...) ຫຼື ເບີໂທ..."
          statusSlot={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <OrderFilterDropdown
                id="credit-status-filter"
                label="ສະຖານະ"
                value={statusFilter}
                options={CREDIT_STATUS_FILTER_OPTIONS}
                onChange={setStatusFilter}
                minWidthClass="min-w-[185px]"
              />
              {statusFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setStatusFilter('')}
                >
                  ລ້າງຕົວກອງ
                </Button>
              )}
            </div>
          }
        />

        <div tabIndex={0} role="region" aria-label="History ສິນເຊື່ອ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ຈຳນວນ</TableHead>
                <TableHead className="text-right">ລາຄາຂາຍ</TableHead>
                <TableHead className="text-right">ເງິນວາງດາວ</TableHead>
                <TableHead className="text-right">ຍອດຕິດໜີ້ / ຄ້າງຮັບ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={12}
                isError={creditsFailed}
                error={creditsError}
                isEmpty={filteredRows.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => void refetchCredits()}
              />
              {pager.pageItems.map((row) => {
                const canAct = canManageRow(row);

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-semibold text-foreground">
                      {row.code}
                    </TableCell>
                    <TableCell className="num whitespace-nowrap text-xs">
                      {formatDateTime(row.createdAt)}
                    </TableCell>
                    <TableCell className="num">{row.customer.phone}</TableCell>
                    <TableCell className="num text-right">{formatWeight(row.weightG)}</TableCell>
                    <TableCell className="num text-right">{row.quantity}</TableCell>
                    <TableCell className="num sell-price text-right">
                      {formatLak(row.sellPrice)}
                    </TableCell>
                    <TableCell className="num text-right">{formatLak(row.downPayment)}</TableCell>
                    <TableCell className="num text-right font-semibold text-foreground">
                      {formatLak(row.outstanding)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {STATUS_LABEL[row.status]?.lo ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.createdBy ?? '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.updatedBy ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 cursor-pointer text-muted-foreground hover:text-foreground"
                            title="ເບິ່ງລາຍລະອຽດ"
                            aria-label={`View ${row.code}`}
                            onClick={() => setViewingRow(row)}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {row.status === 'PENDING' && canCreate && canAct && (
                            <Button
                              asChild
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 cursor-pointer text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                            >
                              <Link
                                href={`/valuer/credit/${row.id}/edit`}
                                title="ແກ້ໄຂລາຍການ"
                                aria-label={`ແກ້ໄຂ ${row.code}`}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            </Button>
                          )}
                          {row.status === 'PENDING' && (canAct || canCancelAsPayment) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 cursor-pointer text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                              title="ຍົກເລີກລາຍການ"
                              aria-label={`ຍົກເລີກ ${row.code}`}
                              onClick={() => {
                                setCancellingRow(row);
                                setCancelReason('');
                                setCancelError(null);
                              }}
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                          {(row.status === 'PENDING' ||
                            row.status === 'REJECTED' ||
                            row.status === 'CANCELLED') &&
                            canCreate &&
                            canAct && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 cursor-pointer text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                                title="ລຶບລາຍການ"
                                aria-label={`ລຶບ ${row.code}`}
                                onClick={() => {
                                  setDeletingRow(row);
                                  setDeleteError(null);
                                }}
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

      {/* ── Dialog ລາຍລະອຽດສິນເຊື່ອ (Pop-up Modal) ── */}
      <Dialog
        open={Boolean(detailRow)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດສິນເຊື່ອ — ${detailRow?.code ?? ''}`}
        subtitle={detailRow ? `ເບີໂທ ${detailRow.customer.phone}` : undefined}
        size="lg"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {detailRow && (
                <>
                  ສ້າງເມື່ອ:{' '}
                  <span className="num font-medium text-foreground">
                    {formatDateTime(detailRow.createdAt)}
                  </span>
                  {' · '}ຜູ້ບັນທຶກ:{' '}
                  <span className="font-medium text-foreground">
                    {detailRow.createdBy ?? '—'}
                  </span>
                  {detailRow.updatedBy && detailRow.updatedBy !== detailRow.createdBy && (
                    <>
                      {' '}
                      · ແກ້ໄຂ/ອະນຸມັດ:{' '}
                      <span className="font-medium text-foreground">{detailRow.updatedBy}</span>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {detailRow &&
                detailRow.status === 'PENDING' &&
                canCreate &&
                canManageRow(detailRow) && (
                  <Button asChild variant="outline" className="cursor-pointer">
                    <Link
                      href={`/valuer/credit/${detailRow.id}/edit`}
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
        {detailRow && (
          <div className="space-y-4 text-sm">
            {detailFailed && (
              <QueryErrorNotice error={detailError} onRetry={() => void refetchDetail()} />
            )}

            <div className="grid gap-3 rounded-xl border border-border bg-secondary/60 p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">ລາຄາຂາຍ / ວາງດາວ</div>
                <div className="num font-semibold text-foreground">
                  {formatLak(detailRow.sellPrice)} LAK
                </div>
                {Number(detailRow.patternFee ?? 0) > 0 && (
                  <div className="num text-xs text-[var(--gold-text)]">
                    ຄ່າລາຍລວມ {formatLak(detailRow.patternFee!)} LAK
                  </div>
                )}
                <div className="num text-xs text-muted-foreground">
                  ວາງດາວ {formatLak(detailRow.downPayment)} LAK
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຮັບແລ້ວ / ຄ້າງຮັບ</div>
                <div className="num font-medium text-foreground">
                  {formatLak(detailRow.paidAmount ?? '0')} LAK
                </div>
                <div className="num text-xs font-semibold text-foreground">
                  ຄ້າງ {formatLak(detailRow.outstanding)} LAK
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ສະຖານະ</div>
                <div className="mt-1">
                  <Badge variant={statusBadgeVariant(detailRow.status)}>
                    {STATUS_LABEL[detailRow.status]?.lo ?? detailRow.status}
                  </Badge>
                </div>
                {detailRow.approvedAt && (
                  <div className="num mt-1 text-[11px] text-muted-foreground">
                    ອະນຸມັດ: {formatDateTime(detailRow.approvedAt)}
                  </div>
                )}
                {detailRow.settledAt && (
                  <div className="num text-[11px] text-muted-foreground">
                    ຊຳຣະຄົບ: {formatDateTime(detailRow.settledAt)}
                  </div>
                )}
              </div>
            </div>

            {detailRow.rejectReason && (
              <Alert variant="destructive">
                <AlertDescription className="text-xs">
                  ເຫດຜົນ: {detailRow.rejectReason}
                </AlertDescription>
              </Alert>
            )}

            {/* Gold Items List */}
            <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
              <h3 className="text-xs font-semibold text-[var(--gold-text)]">
                ລາຍການຄຳໃນບິນ ({(detailRow.lines?.length ?? 0) || 1} ລາຍການ)
              </h3>
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>#</TableHead>
                      <TableHead>ລາຍການຄຳ</TableHead>
                      <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                      <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                      <TableHead className="text-right">ຈຳນວນ</TableHead>
                      <TableHead className="text-right">ຄ່າລາຍ (LAK)</TableHead>
                      <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(detailRow.lines && detailRow.lines.length > 0
                      ? detailRow.lines
                      : [
                          {
                            id: detailRow.id,
                            goldItemId: detailRow.goldItemId ?? '',
                            cabinetId: detailRow.cabinetId,
                            weightG: detailRow.weightG,
                            quantity: detailRow.quantity,
                            patternFee:
                              detailRow.patternFee && detailRow.quantity > 0
                                ? dec(detailRow.patternFee).div(detailRow.quantity).toFixed()
                                : '0',
                            sellPrice: detailRow.sellPrice,
                            sortOrder: 0,
                            goldItem: detailRow.goldItem,
                            cabinet: detailRow.cabinet,
                          },
                        ]
                    ).map((l, idx) => (
                      <TableRow key={l.id}>
                        <TableCell className="num text-xs text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-medium text-foreground">
                          {l.goldItem.nameLo}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {l.cabinet?.nameLo ?? '—'}
                        </TableCell>
                        <TableCell className="num text-right">{formatWeight(l.weightG)}</TableCell>
                        <TableCell className="num text-right">{l.quantity}</TableCell>
                        <TableCell className="num text-right">
                          {formatLak(l.patternFee ?? '0')}
                        </TableCell>
                        <TableCell className="num sell-price text-right">
                          {formatLak(l.sellPrice)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold text-foreground hover:bg-transparent">
                      <TableCell colSpan={3}>ລວມທັງໝົດ</TableCell>
                      <TableCell className="num text-right">
                        {formatWeight(detailRow.weightG)} g
                      </TableCell>
                      <TableCell className="num text-right">{detailRow.quantity}</TableCell>
                      <TableCell className="num text-right">
                        {formatLak(detailRow.patternFee ?? '0')}
                      </TableCell>
                      <TableCell className="num sell-price text-right">
                        {formatLak(detailRow.sellPrice)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
              <h3 className="text-xs font-semibold text-[var(--gold-text)]">
                ປະຫວັດການຮັບເງິນ (ວາງດາວ ແລະ ຄ່າງວດ)
              </h3>
              {detailLoading && !(detailRow.receipts?.length) ? (
                <div className="text-xs text-muted-foreground">ກຳລັງໂຫຼດ...</div>
              ) : (detailRow.receipts ?? []).length === 0 ? (
                <div className="text-xs text-muted-foreground">ບໍ່ມີລາຍການຮັບເງິນ</div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ປະເພດ</TableHead>
                        <TableHead>ຊ່ອງທາງ</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">ທຽບເທົ່າ LAK</TableHead>
                        <TableHead className="text-right">ເງິນທອນ LAK</TableHead>
                        <TableHead>ວັນທີ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(detailRow.receipts ?? []).map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{r.isDownPayment ? 'ເງິນວາງດາວ' : 'ຄ່າງວດ'}</TableCell>
                          <TableCell>
                            {r.method === 'CASH'
                              ? 'ເງິນສົດ'
                              : `ໂອນ${r.bankAccount?.nameLo ? ` · ${r.bankAccount.nameLo}` : ''}`}
                          </TableCell>
                          <TableCell className="num text-right">
                            {formatByCurrency(r.amount, r.currency)} {r.currency}
                          </TableCell>
                          <TableCell className="num text-right">{formatLak(r.amountLak)}</TableCell>
                          <TableCell className="num text-right">
                            {Number(r.changeLak) > 0 ? formatLak(r.changeLak) : '0'}
                          </TableCell>
                          <TableCell className="num text-xs text-muted-foreground">
                            {formatDateTime(r.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {viewedDetail?.audits && viewedDetail.audits.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[var(--gold-text)]">
                  ປະຫວັດການດຳເນີນງານ
                </h3>
                <div className="space-y-1.5 text-xs">
                  {viewedDetail.audits.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/60 px-3 py-2"
                    >
                      <div>
                        <span className="font-medium text-foreground">
                          {a.summary ?? a.action}
                        </span>
                        {a.actor?.fullName && (
                          <span className="text-muted-foreground"> · {a.actor.fullName}</span>
                        )}
                      </div>
                      <span className="num text-muted-foreground">
                        {formatDateTime(a.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* ── Dialog ຍົກເລີກ ── */}
      <Dialog
        open={Boolean(cancellingRow)}
        onClose={() => {
          if (cancelMutation.isPending) return;
          setCancellingRow(null);
          setCancelError(null);
        }}
        title={`ຍົກເລີກລາຍການ ${cancellingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={cancelMutation.isPending}
              onClick={() => {
                setCancellingRow(null);
                setCancelError(null);
              }}
            >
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
          {cancelError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{cancelError}</AlertDescription>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">ເຫດຜົນ (ຖ້າມີ)</Label>
            <Input
              id="cancel-reason"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="ລະບຸເຫດຜົນ..."
            />
          </div>
        </div>
      </Dialog>

      {/* ── Dialog ລຶບ ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeletingRow(null);
          setDeleteError(null);
        }}
        title={`ຢືນຢັນລຶບ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => {
                setDeletingRow(null);
                setDeleteError(null);
              }}
            >
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ລຶບລາຍການ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{deleteError}</AlertDescription>
            </Alert>
          )}
          <p className="text-sm text-foreground">
            ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການ <b className="font-mono">{deletingRow?.code}</b>?
          </p>
        </div>
      </Dialog>
    </div>
  );
}
