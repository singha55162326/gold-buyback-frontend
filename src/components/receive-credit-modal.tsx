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
            <button
              type="button"
              className="btn-secondary cursor-pointer"
              disabled={receiveMutation.isPending}
              onClick={onClose}
            >
              ປິດ
            </button>
            {canReceive && hasOutstanding && (
              <button
                type="button"
                className="btn-primary min-w-[190px] cursor-pointer"
                disabled={!canSubmit}
                onClick={() => receiveMutation.mutate()}
              >
                {receiveMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຮັບຄ່າງວດ'}
              </button>
            )}
          </div>
        </div>
      }
    >
      {detail && (
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          {/* ── Left Column: ລາຍລະອຽດບິນສິນເຊື່ອ ── */}
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-line">
            {detailFailed && (
              <QueryErrorNotice error={detailError} onRetry={() => void refetchDetail()} />
            )}

            {/* 4-Card Summary Strip */}
            <div className="recessed grid grid-cols-2 gap-3 rounded-xl p-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-muted">ລາຄາຂາຍລວມ</div>
                <div className="num mt-0.5 font-semibold text-fg-strong">
                  {formatLak(detail.sellPrice)} LAK
                </div>
                <div className="num text-[11px] text-muted">
                  {formatWeight(detail.weightG)} g · {detail.quantity} ຊິ້ນ
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">ເງິນວາງດາວ</div>
                <div className="num mt-0.5 font-semibold text-fg">
                  {formatLak(detail.downPayment)} LAK
                </div>
                <div className="mt-1">
                  <span className={statusClass(isSettled ? 'COMPLETED' : detail.status)}>
                    {isSettled ? 'ຊຳຣະຄົບແລ້ວ' : (STATUS_LABEL[detail.status] ?? detail.status)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">ຊຳຣະແລ້ວທັງໝົດ</div>
                <div className="num mt-0.5 font-semibold text-success">
                  {formatLak(detail.paidAmount ?? detail.downPayment)} LAK
                </div>
                {detail.settledAt && (
                  <div className="num text-[11px] text-muted">
                    ປິດຍອດ: {formatDateTime(detail.settledAt)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-muted">ຍອດຄ້າງຮັບ (AR)</div>
                <div className="num mt-0.5 text-base font-bold text-gold">
                  {formatLak(detail.outstanding)} LAK
                </div>
              </div>
            </div>

            {/* Gold Items */}
            <div>
              <h3 className="label mb-2">
                ລາຍການຄຳໃນບິນ ({detailLines.length} ລາຍການ)
              </h3>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>ລາຍການຄຳ</th>
                      <th>ຕູ້ເຄື່ອງ</th>
                      <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                      <th className="text-right">ຈຳນວນ</th>
                      <th className="text-right">ລາຄາຂາຍ (LAK)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailLines.map((l, idx) => (
                      <tr key={l.id}>
                        <td className="num text-xs text-muted">{idx + 1}</td>
                        <td className="font-medium text-fg">{l.goldItem.nameLo}</td>
                        <td className="text-muted">{l.cabinet?.nameLo ?? '—'}</td>
                        <td className="num text-right">{formatWeight(l.weightG)}</td>
                        <td className="num text-right">{l.quantity}</td>
                        <td className="num sell-price text-right">{formatLak(l.sellPrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment / Receipt History */}
            <div>
              <h3 className="label mb-2">ປະຫວັດການຮັບເງິນ (ວາງດາວ ແລະ ຄ່າງວດ)</h3>
              {detailLoading && receipts.length === 0 ? (
                <div className="text-xs text-muted">ກຳລັງໂຫຼດ...</div>
              ) : receipts.length === 0 ? (
                <div className="recessed rounded-xl px-3.5 py-2.5 text-xs text-muted">
                  ຍັງບໍ່ມີລາຍການຮັບເງິນ
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>ປະເພດ</th>
                        <th>ຊ່ອງທາງ</th>
                        <th className="text-right">ຈຳນວນ</th>
                        <th className="text-right">ທຽບເທົ່າ LAK</th>
                        <th className="text-right">ເງິນທອນ LAK</th>
                        <th>ວັນທີ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipts.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <span className={r.isDownPayment ? 'badge recessed text-[11px]' : 'status-success text-[11px]'}>
                              {r.isDownPayment ? 'ເງິນວາງດາວ' : 'ຄ່າງວດ'}
                            </span>
                          </td>
                          <td>
                            {r.method === 'CASH'
                              ? 'ເງິນສົດ'
                              : `ໂອນ${r.bankAccount?.nameLo ? ` · ${r.bankAccount.nameLo}` : ''}`}
                          </td>
                          <td className="num text-right">
                            {formatByCurrency(r.amount, r.currency)} {r.currency}
                          </td>
                          <td className="num text-right">{formatLak(r.amountLak)}</td>
                          <td className="num text-right">
                            {Number(r.changeLak) > 0 ? formatLak(r.changeLak) : '0'}
                          </td>
                          <td className="text-xs text-muted num">{formatDateTime(r.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Audit History */}
            {audits.length > 0 && (
              <div>
                <h3 className="label mb-2">ປະຫວັດການດຳເນີນງານ</h3>
                <div className="space-y-1.5 text-xs">
                  {audits.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-recessed px-3 py-2"
                    >
                      <div>
                        <span className="font-medium text-fg">{a.summary ?? a.action}</span>
                        {a.actor?.fullName && (
                          <span className="text-muted"> · {a.actor.fullName}</span>
                        )}
                      </div>
                      <span className="num text-muted">{formatDateTime(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Right Column: ຮັບຊຳຣະຄ່າງວດ ── */}
          <div className="nav-scroll flex flex-col justify-between bg-[var(--gold-tint)]/30 p-5 sm:p-6 lg:col-span-5 lg:min-h-0 lg:overflow-y-auto">
            <div className="space-y-4">
              <section className="summary-card rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between border-b border-[var(--row-line)] pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gold">
                    ຍອດໜີ້ຄ້າງຮັບ (AR Cash)
                  </span>
                  {hasOutstanding && canReceive && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-gold hover:underline cursor-pointer"
                      onClick={fillFullOutstanding}
                      disabled={receiveMutation.isPending}
                    >
                      ຊຳຣະຄົບຍອດ ({formatLak(detail.outstanding)})
                    </button>
                  )}
                </div>

                <div className="mt-3">
                  <div className="num text-3xl font-bold tracking-tight text-gold-gradient">
                    {formatLak(detail.outstanding)} LAK
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    ສາມາດຮັບບາງສ່ວນ ຫຼື ຄົບທັງໝົດໄດ້ · ຮອງຮັບເງິນສົດ / ໂອນ ຫຼາຍສະກຸນ
                  </div>
                </div>
              </section>

              {!hasOutstanding ? (
                <div className="notice status-success text-sm">
                  ບິນສິນເຊື່ອນີ້ຊຳຣະຄົບແລ້ວ (ບໍ່ມີຍອດຄ້າງຮັບ)
                </div>
              ) : !canReceive ? (
                <div className="notice status-info text-xs">
                  ບັນຊີຂອງທ່ານມີສິດເບິ່ງລາຍລະອຽດເທົ່ານັ້ນ — ບໍ່ມີສິດບັນທຶກຮັບຄ່າງວດ
                </div>
              ) : (
                <section className="space-y-3" aria-label="ຟອມຮັບຄ່າງວດ">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-fg-strong">
                      ຊ່ອງທາງຮັບຄ່າງວດ (Module Cash / Bank)
                    </h3>
                    {rates && (
                      <div className="num flex flex-wrap items-center gap-1.5 text-[10px] text-muted">
                        <span className="badge recessed">1 THB = {formatRate(rates.thbSellRate)}</span>
                        <span className="badge recessed">1 USD = {formatRate(rates.usdSellRate)}</span>
                      </div>
                    )}
                  </div>

                  {ratesFailed && (
                    <div role="alert" className="notice status-warning flex items-center justify-between gap-2 text-xs">
                      <span>ໂຫຼດອັດຕາແລກປ່ຽນບໍ່ສຳເລັດ — ຮັບ LAK ໄດ້ ແຕ່ຕ້ອງໂຫຼດອັດຕາໃໝ່ຫາກຮັບ THB/USD</span>
                      <button
                        type="button"
                        className="btn-secondary h-7 min-h-0 shrink-0 cursor-pointer px-2.5 text-[11px]"
                        onClick={() => void refetchRates()}
                      >
                        ໂຫຼດຄືນ
                      </button>
                    </div>
                  )}

                  {submitError && (
                    <div role="alert" className="notice status-danger text-xs">
                      {submitError}
                    </div>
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
                    <div className="recessed grid grid-cols-3 gap-2 rounded-xl px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="block text-[11px] text-muted">ຮັບລວມ (LAK)</span>
                        <span className="num font-semibold text-fg-strong">
                          {formatLak(receiptSummary.totalLak)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-muted">ຕັດຍອດໜີ້</span>
                        <span className="num font-semibold text-success">
                          {formatLak(receiptSummary.appliedLak)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[11px] text-muted">
                          {Number(receiptSummary.changeLak) > 0 ? 'ເງິນທອນ (LAK)' : 'ຄ້າງຫຼັງງວດນີ້'}
                        </span>
                        <span
                          className={`num font-semibold ${
                            Number(receiptSummary.remainingLak) === 0 ? 'text-success' : 'text-gold'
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
                    <div role="alert" className="notice status-danger text-xs">
                      {receiptCheck.error}
                    </div>
                  )}

                  {cashChangeError && (
                    <div role="alert" className="notice status-danger text-xs">
                      {cashChangeError}
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-muted">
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
