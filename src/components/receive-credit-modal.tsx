'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec, roundDownCashLak } from '@kpv/domain';
import { api, ApiError } from '@/lib/api';
import { formatByCurrency, formatDateTime, formatLak, formatRate, formatWeight } from '@/lib/format';
import { statusClass } from '@/lib/status';
import { Dialog } from './dialog';
import {
  MultiPayment,
  newPaymentLines,
  paymentPayload,
  type CashBalance,
  type PaymentLine,
  type Rates,
} from './multi-payment';
import { QueryErrorNotice } from './query-state';
import { useToast } from './toast';
import { Alert } from '@/components/ui/alert';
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
import {
  calcCreditReceiptSummary,
  CREDIT_CHANGE_LIMITS,
  creditApi,
  creditKeys,
  validateCreditReceipts,
  type CreditDetail,
  type CreditRow,
  type CreditStatus,
} from '@/services/credit.service';

const STATUS_LABEL: Record<CreditStatus, string> = {
  PENDING: 'ລໍຖ້າອະນຸມັດ',
  APPROVED: 'ອະນຸມັດແລ້ວ',
  REJECTED: 'ປະຕິເສດ',
  COMPLETED: 'ສຳເລັດ',
  CANCELLED: 'ຍົກເລີກ',
};

export interface ReceiveCreditModalProps {
  credit: CreditRow | null;
  onClose: () => void;
  canReceive?: boolean;
}

/**
 * Modal ຮັບຊຳຣະຄ່າງວດສິນເຊື່ອ (AR Cash) — ສະແດງລາຍລະອຽດບິນສິນເຊື່ອ, ລາຍການຄຳ,
 * ປະຫວັດການຮັບເງິນ (ວາງດາວ/ຄ່າງວດ) ແລະ ຟອມຮັບເງິນຫຼາຍຊ່ອງທາງເຂົ້າ Module Cash / Bank.
 */
export function ReceiveCreditModal({
  credit,
  onClose,
  canReceive = true,
}: ReceiveCreditModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const open = Boolean(credit);

  const [payments, setPayments] = useState<PaymentLine[]>(newPaymentLines());
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setPayments(newPaymentLines());
    setSubmitError(null);
  }, [credit?.id]);

  const {
    data: viewedDetail,
    isFetching: detailLoading,
    isError: detailFailed,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: creditKeys.detail(credit?.id),
    queryFn: () => creditApi.getOne(credit!.id),
    enabled: open && Boolean(credit?.id),
    retry: false,
  });

  const {
    data: rates,
    isError: ratesFailed,
    refetch: refetchRates,
  } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    enabled: open,
    retry: false,
  });

  const detail: CreditDetail | CreditRow | null = viewedDetail ?? credit;
  const outstandingLak = detail?.outstanding ?? '0';
  const hasOutstanding = useMemo(() => {
    try {
      return dec(outstandingLak).gt(0);
    } catch {
      return false;
    }
  }, [outstandingLak]);

  const receiptLinesPayload = useMemo(() => paymentPayload(payments), [payments]);

  const receiptCheck = useMemo(() => {
    if (!detail || !hasOutstanding) return { ok: false, error: null };
    return validateCreditReceipts(payments, outstandingLak, rates, {
      requireCoverOwed: false,
    });
  }, [detail, hasOutstanding, payments, outstandingLak, rates]);

  const receiptSummary = useMemo(() => {
    if (!detail || !hasOutstanding) return null;
    return calcCreditReceiptSummary(payments, outstandingLak, rates);
  }, [detail, hasOutstanding, payments, outstandingLak, rates]);

  const changeLakNum = Number(receiptSummary?.changeLak ?? '0') || 0;
  const { data: cashBalances = [] } = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<CashBalance[]>('/cash/balances'),
    enabled: open && changeLakNum > 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const cashChangeError = useMemo(() => {
    if (!open || changeLakNum <= 0) return null;
    const lakBal = cashBalances.find((c) => c.currency === 'LAK');
    if (!lakBal && cashBalances.length === 0) return null;
    const avail = Number(lakBal?.balance ?? 0);
    if (changeLakNum > avail + 0.0001) {
      return `ເງິນສົດ LAK ໃນຮ້ານ (Module Cash) ບໍ່ພໍສຳລັບເງິນທອນ (ມີເຫຼືອ ${formatLak(avail)} LAK, ຕ້ອງທອນ ${formatLak(changeLakNum)} LAK)`;
    }
    return null;
  }, [open, changeLakNum, cashBalances]);

  const receiveMutation = useMutation({
    mutationFn: () => {
      if (!detail) throw new Error('No credit selected');
      return creditApi.addReceipt(detail.id, receiptLinesPayload);
    },
    onSuccess: (updated) => {
      const appliedText = receiptSummary ? `${formatLak(receiptSummary.appliedLak)} LAK` : '';
      toast.success(
        'ຮັບຊຳຣະຄ່າງວດສຳເລັດ',
        `${updated.code}${appliedText ? ` · ${appliedText}` : ''}`,
      );
      void queryClient.invalidateQueries({ queryKey: ['finance', 'ap-ar', 'AR'] });
      void queryClient.invalidateQueries({ queryKey: creditKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      onClose();
    },
    onError: (e) => {
      const msg = e instanceof ApiError ? e.message : 'ຮັບຊຳຣະຄ່າງວດບໍ່ສຳເລັດ';
      setSubmitError(msg);
      toast.error('ບໍ່ສຳເລັດ', msg);
    },
  });

  const canSubmit =
    Boolean(detail) &&
    canReceive &&
    hasOutstanding &&
    receiptLinesPayload.length > 0 &&
    receiptCheck.ok &&
    !cashChangeError &&
    !receiveMutation.isPending;

  const fillFullOutstanding = () => {
    if (!detail || !hasOutstanding) return;
    const first = payments[0] ?? { method: 'CASH' as const, currency: 'LAK' as const, amount: '' };
    const rawOut = dec(detail.outstanding);
    const amount =
      first.method === 'CASH'
        ? roundDownCashLak(rawOut).toFixed(0)
        : rawOut.toFixed(0);
    setPayments([
      {
        method: first.method,
        ...(first.method === 'BANK' && first.bankAccountId ? { bankAccountId: first.bankAccountId } : {}),
        currency: 'LAK',
        amount,
      },
    ]);
  };

  const detailLines =
    detail && detail.lines && detail.lines.length > 0
      ? detail.lines
      : detail
        ? [
            {
              id: detail.id,
              goldItemId: detail.goldItemId ?? '',
              cabinetId: detail.cabinetId,
              weightG: detail.weightG,
              quantity: detail.quantity,
              sellPrice: detail.sellPrice,
              sortOrder: 0,
              goldItem: detail.goldItem,
              cabinet: detail.cabinet,
            },
          ]
        : [];

  const receipts = detail?.receipts ?? [];
  const audits = viewedDetail?.audits ?? [];
  const isSettled = detail ? !hasOutstanding : false;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!receiveMutation.isPending) onClose();
      }}
      title={detail ? `ຮັບຄ່າງວດສິນເຊື່ອ — ${detail.code}` : 'ຮັບຄ່າງວດສິນເຊື່ອ'}
      subtitle={
        detail
          ? `ເບີໂທລູກຄ້າ: ${detail.customer.phone} · ສ້າງເມື່ອ ${formatDateTime(detail.createdAt)}`
          : undefined
      }
      size="2xl"
      flushBody
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-muted">
            {detail && (
              <>
                ຜູ້ບັນທຶກ: <span className="font-medium text-fg">{detail.createdBy ?? '—'}</span>
                {detail.approvedAt && (
                  <>
                    {' · '}ອະນຸມັດ: <span className="num font-medium text-fg">{formatDateTime(detail.approvedAt)}</span>
                  </>
                )}
                {detail.updatedBy && detail.updatedBy !== detail.createdBy && (
                  <>
                    {' · '}ຜູ້ອະນຸມັດ/ແກ້ໄຂ: <span className="font-medium text-fg">{detail.updatedBy}</span>
                  </>
                )}
              </>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={receiveMutation.isPending}
              onClick={onClose}
            >
              ປິດ
            </Button>
            {canReceive && hasOutstanding && (
              <Button
                type="button"
                variant="default"
                className="min-w-[190px]"
                disabled={!canSubmit}
                onClick={() => receiveMutation.mutate()}
              >
                {receiveMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຮັບຄ່າງວດ'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {detail && (
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          {/* ── Left Column: ລາຍລະອຽດບິນສິນເຊື່ອ ── */}
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-border">
            {detailFailed && (
              <QueryErrorNotice error={detailError} onRetry={() => void refetchDetail()} />
            )}

            {/* 4-Card Summary Strip */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/60 p-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-muted-foreground">ລາຄາຂາຍລວມ</div>
                <div className="num tabular-nums mt-0.5 font-semibold text-foreground">
                  {formatLak(detail.sellPrice)} LAK
                </div>
                <div className="num tabular-nums text-[11px] text-muted-foreground">
                  {formatWeight(detail.weightG)} g · {detail.quantity} ຊິ້ນ
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ເງິນວາງດາວ</div>
                <div className="num tabular-nums mt-0.5 font-semibold text-foreground">
                  {formatLak(detail.downPayment)} LAK
                </div>
                <div className="mt-1">
                  <span className={statusClass(isSettled ? 'COMPLETED' : detail.status)}>
                    {isSettled ? 'ຊຳຣະຄົບແລ້ວ' : (STATUS_LABEL[detail.status] ?? detail.status)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຊຳຣະແລ້ວທັງໝົດ</div>
                <div className="num tabular-nums mt-0.5 font-semibold text-[var(--success)]">
                  {formatLak(detail.paidAmount ?? detail.downPayment)} LAK
                </div>
                {detail.settledAt && (
                  <div className="num tabular-nums text-[11px] text-muted-foreground">
                    ປິດຍອດ: {formatDateTime(detail.settledAt)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຍອດຄ້າງຮັບ (AR)</div>
                <div className="num tabular-nums mt-0.5 text-base font-bold text-[var(--gold-text)]">
                  {formatLak(detail.outstanding)} LAK
                </div>
              </div>
            </div>

            {/* Gold Items */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                ລາຍການຄຳໃນບິນ ({detailLines.length} ລາຍການ)
              </h3>
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>ລາຍການຄຳ</TableHead>
                      <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                      <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                      <TableHead className="text-right">ຈຳນວນ</TableHead>
                      <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailLines.map((l, idx) => (
                      <TableRow key={l.id}>
                        <TableCell className="num tabular-nums text-xs text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="font-medium text-foreground">{l.goldItem.nameLo}</TableCell>
                        <TableCell className="text-muted-foreground">{l.cabinet?.nameLo ?? '—'}</TableCell>
                        <TableCell className="num tabular-nums text-right">{formatWeight(l.weightG)}</TableCell>
                        <TableCell className="num tabular-nums text-right">{l.quantity}</TableCell>
                        <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatLak(l.sellPrice)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Payment / Receipt History */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                ປະຫວັດການຮັບເງິນ (ວາງດາວ ແລະ ຄ່າງວດ)
              </h3>
              {detailLoading && receipts.length === 0 ? (
                <div className="text-xs text-muted-foreground">ກຳລັງໂຫຼດ...</div>
              ) : receipts.length === 0 ? (
                <div className="rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-xs text-muted-foreground">
                  ຍັງບໍ່ມີລາຍການຮັບເງິນ
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>ປະເພດ</TableHead>
                        <TableHead>ຊ່ອງທາງ</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">ທຽບເທົ່າ LAK</TableHead>
                        <TableHead className="text-right">ເງິນທອນ LAK</TableHead>
                        <TableHead>ວັນທີ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receipts.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>
                            <Badge variant={r.isDownPayment ? 'secondary' : 'success'} className="text-[11px]">
                              {r.isDownPayment ? 'ເງິນວາງດາວ' : 'ຄ່າງວດ'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {r.method === 'CASH'
                              ? 'ເງິນສົດ'
                              : `ໂອນ${r.bankAccount?.nameLo ? ` · ${r.bankAccount.nameLo}` : ''}`}
                          </TableCell>
                          <TableCell className="num tabular-nums text-right">
                            {formatByCurrency(r.amount, r.currency)} {r.currency}
                          </TableCell>
                          <TableCell className="num tabular-nums text-right">{formatLak(r.amountLak)}</TableCell>
                          <TableCell className="num tabular-nums text-right">
                            {Number(r.changeLak) > 0 ? formatLak(r.changeLak) : '0'}
                          </TableCell>
                          <TableCell className="num tabular-nums text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {/* Audit History */}
            {audits.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  ປະຫວັດການດຳເນີນງານ
                </h3>
                <div className="space-y-1.5 text-xs">
                  {audits.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2"
                    >
                      <div>
                        <span className="font-medium text-foreground">{a.summary ?? a.action}</span>
                        {a.actor?.fullName && (
                          <span className="text-muted-foreground"> · {a.actor.fullName}</span>
                        )}
                      </div>
                      <span className="num tabular-nums text-muted-foreground">{formatDateTime(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Right Column: ຮັບຊຳຣະຄ່າງວດ ── */}
          <div className="flex flex-col justify-between bg-secondary/35 p-5 sm:p-6 lg:col-span-5 lg:min-h-0 lg:overflow-y-auto">
            <div className="space-y-4">
              <Card className="rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                    ຍອດໜີ້ຄ້າງຮັບ (AR Cash)
                  </span>
                  {hasOutstanding && canReceive && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs font-semibold"
                      onClick={fillFullOutstanding}
                      disabled={receiveMutation.isPending}
                    >
                      ຊຳຣະຄົບຍອດ ({formatLak(detail.outstanding)})
                    </Button>
                  )}
                </div>

                <div className="mt-3">
                  <div className="num tabular-nums text-3xl font-bold tracking-tight text-[var(--gold-text)]">
                    {formatLak(detail.outstanding)} LAK
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    ສາມາດຮັບບາງສ່ວນ ຫຼື ຄົບທັງໝົດໄດ້ · ຮອງຮັບເງິນສົດ / ໂອນ ຫຼາຍສະກຸນ
                  </div>
                </div>
              </Card>

              {!hasOutstanding ? (
                <Alert variant="success" className="text-sm">
                  ບິນສິນເຊື່ອນີ້ຊຳຣະຄົບແລ້ວ (ບໍ່ມີຍອດຄ້າງຮັບ)
                </Alert>
              ) : !canReceive ? (
                <Alert variant="info" className="text-xs">
                  ບັນຊີຂອງທ່ານມີສິດເບິ່ງລາຍລະອຽດເທົ່ານັ້ນ — ບໍ່ມີສິດບັນທຶກຮັບຄ່າງວດ
                </Alert>
              ) : (
                <section className="space-y-3" aria-label="ຟອມຮັບຄ່າງວດ">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      ຊ່ອງທາງຮັບຄ່າງວດ (Module Cash / Bank)
                    </h3>
                    {rates && (
                      <div className="num tabular-nums flex flex-wrap items-center gap-1.5 text-[10px]">
                        <Badge variant="secondary" className="font-normal">1 THB = {formatRate(rates.thbSellRate)}</Badge>
                        <Badge variant="secondary" className="font-normal">1 USD = {formatRate(rates.usdSellRate)}</Badge>
                      </div>
                    )}
                  </div>

                  {ratesFailed && (
                    <Alert variant="warning" className="flex items-center justify-between gap-2 text-xs">
                      <span>ໂຫຼດອັດຕາແລກປ່ຽນບໍ່ສຳເລັດ — ຮັບ LAK ໄດ້ ແຕ່ຕ້ອງໂຫຼດອັດຕາໃໝ່ຫາກຮັບ THB/USD</span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-7 shrink-0 px-2.5 text-[11px]"
                        onClick={() => void refetchRates()}
                      >
                        ໂຫຼດຄືນ
                      </Button>
                    </Alert>
                  )}

                  {submitError && (
                    <Alert variant="destructive" className="text-xs">
                      {submitError}
                    </Alert>
                  )}

                  <MultiPayment
                    compact
                    lines={payments}
                    onChange={(next) => {
                      setPayments(next);
                      if (submitError) setSubmitError(null);
                    }}
                    owedLak={detail.outstanding}
                    direction="in"
                    cashSource="cash"
                    partialAllowed
                    disallowLakOverpay
                    changeLimits={CREDIT_CHANGE_LIMITS}
                    labelLo="ຊ່ອງທາງຮັບເງິນ (Price Rate Sell)"
                  />

                  {receiptSummary && Number(receiptSummary.totalLak) > 0 && (
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="block text-[11px] text-muted-foreground">ຮັບລວມ (LAK)</span>
                        <span className="num tabular-nums font-semibold text-foreground">
                          {formatLak(receiptSummary.totalLak)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-muted-foreground">ຕັດຍອດໜີ້</span>
                        <span className="num tabular-nums font-semibold text-[var(--success)]">
                          {formatLak(receiptSummary.appliedLak)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[11px] text-muted-foreground">
                          {Number(receiptSummary.changeLak) > 0 ? 'ເງິນທອນ (LAK)' : 'ຄ້າງຫຼັງງວດນີ້'}
                        </span>
                        <span
                          className={`num tabular-nums font-semibold ${
                            Number(receiptSummary.remainingLak) === 0 ? 'text-[var(--success)]' : 'text-[var(--gold-text)]'
                          }`}
                        >
                          {Number(receiptSummary.changeLak) > 0
                            ? `${formatLak(receiptSummary.changeLak)} LAK`
                            : Number(receiptSummary.remainingLak) === 0
                              ? 'ປິດຍອດຄົບ'
                              : `${formatLak(receiptSummary.remainingLak)} LAK`}
                        </span>
                      </div>
                    </div>
                  )}

                  {receiptCheck.error && (
                    <Alert variant="destructive" className="text-xs">
                      {receiptCheck.error}
                    </Alert>
                  )}

                  {cashChangeError && (
                    <Alert variant="destructive" className="text-xs">
                      {cashChangeError}
                    </Alert>
                  )}

                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    ຮັບເງິນສົດເຂົ້າ Module Cash ຫຼື ໂອນເຂົ້າ Module Bank · ຫ້າມປ້ອນ LAK ເກີນຍອດຄ້າງ · ເງິນທອນ THB ≤ 1,000 THB, USD ≤ 100 USD
                  </p>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
