'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api } from '@/lib/api';
import {
  formatByCurrency,
  formatDateTime,
  formatLak,
  formatRate,
  formatWeight,
  gramsToBaht,
} from '@/lib/format';
import { statusClass } from '@/lib/status';
import { BuybackTimeline, type BuybackAuditItem } from '@/components/buyback-timeline';
import { creditApi, creditKeys, type CreditDetail, type CreditRow } from '@/services/credit.service';

export type ApprovalCurrency = 'LAK' | 'THB' | 'USD';
export type ApprovalModule = 'BUYBACK' | 'EXCHANGE' | 'CREDIT';

export interface ApprovalHistoryLeg {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId: string | null;
  bankNameLo: string | null;
  currency: ApprovalCurrency;
  rate?: string;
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
  subType?: string | null;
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
  weightG?: string | null;
  newWeightG?: string | null;
  totalQuantity?: number;
  lineCount?: number;
  amountLak: string;
  paidAmount?: string | null;
  outstandingAmount?: string | null;
  sellPrice: string | null;
  downPayment: string | null;
  outstanding: string | null;
  createdBy: string;
  updatedBy: string;
  legs: ApprovalHistoryLeg[];
  lines: ApprovalHistoryLine[];
}

export interface PaymentLegDetail {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string | null;
  bankAccount?: { nameLo: string } | null;
  currency: ApprovalCurrency;
  rate?: string;
  amount: string;
  amountLak?: string;
  changeLak?: string;
  createdAt?: string;
}

export interface BuybackLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  goldPercent?: string | null;
  shopBuybackPrice?: string;
  deduction?: string;
  payableAmount?: string;
  branch?: string | null;
  goldType?: { nameLo: string };
  goldItem?: { nameLo: string } | null;
}

export interface PendingBuybackDetail {
  id: string;
  code: string;
  source?: 'KPV' | 'OTHER_SHOP';
  status?: string;
  weightG: string;
  quantity: number;
  goldPercent?: string | null;
  shopBuybackPrice?: string;
  deduction?: string;
  payableAmount: string;
  paidAmount?: string;
  outstandingAmount?: string;
  rejectReason?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  confirmedAt?: string | null;
  createdBy?: string;
  updatedBy?: string;
  customer: { phone: string };
  goldType: { nameLo: string };
  goldItem?: { nameLo: string } | null;
  lines?: BuybackLineDetail[];
  payments?: PaymentLegDetail[];
  audits?: BuybackAuditItem[];
}

export interface ExchangeOldLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  standardWeightG?: string;
  shopBuybackPrice?: string;
  goldType?: { nameLo: string };
  goldItem?: { nameLo: string } | null;
}

export interface ExchangeNewLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  humpFee?: string;
  barConvertFee?: string;
  patternFee?: string;
  goldSku?: { fullSkuName: string };
  cabinet?: { nameLo: string } | null;
}

export interface ExchangeRemainingLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  shopBuybackPrice?: string;
}

export interface PendingExchangeDetail {
  id: string;
  code: string;
  txnType?: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE' | string;
  shapeCondition?: 'GOOD' | 'DAMAGED';
  status?: string;
  softGoldFee?: string;
  totalPayable: string;
  paidAmount?: string;
  outstandingAmount?: string;
  rejectReason?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  createdBy?: string;
  updatedBy?: string;
  customer: { phone: string };
  oldLines?: ExchangeOldLineDetail[];
  newLines?: ExchangeNewLineDetail[];
  remainingLines?: ExchangeRemainingLineDetail[];
  payments?: PaymentLegDetail[];
  audits?: BuybackAuditItem[];
}

export const MODULE_LABEL: Record<ApprovalModule, string> = {
  BUYBACK: 'Buyback',
  EXCHANGE: 'ປ່ຽນເປັນເງິນ',
  CREDIT: 'ສິນເຊື່ອ',
};

export const SHAPE_LABEL: Record<string, string> = {
  GOOD: 'ຮູບຊົງດີ',
  DAMAGED: 'ບຸບ / ບໍ່ສົມບູນ',
};

export const EXCHANGE_TYPE_LABEL: Record<string, string> = {
  EXCHANGE_TO_CASH: 'ປ່ຽນເປັນເງິນ',
  FREE_EXCHANGE: 'ປ່ຽນຟຣີ',
};

export function statusLabelFor(type: ApprovalModule, status: string): string {
  if (status === 'PENDING') return 'ລໍຖ້າອະນຸມັດ';
  if (status === 'APPROVED') {
    return type === 'BUYBACK' ? 'ອະນຸມັດແລ້ວ — ລໍຖ້າຢືນຢັນ' : 'ອະນຸມັດແລ້ວ';
  }
  if (status === 'COMPLETED') return 'ສຳເລັດ';
  if (status === 'REJECTED') return 'ປະຕິເສດ';
  if (status === 'CANCELLED') return 'ຍົກເລີກ';
  return status;
}

export function exchangeDirectionLabel(payableNum: number): { text: string; toneClass: string } {
  if (payableNum > 0) return { text: 'ຮ້ານຈ່າຍໃຫ້ລູກຄ້າ', toneClass: 'text-gold' };
  if (payableNum < 0) return { text: 'ລູກຄ້າຈ່າຍເພີ່ມ', toneClass: 'text-success' };
  return { text: 'ບໍ່ມີສ່ວນຕ່າງເງິນ', toneClass: 'text-muted' };
}

export interface SummaryLeg {
  id: string;
  method: 'CASH' | 'BANK';
  bankNameLo?: string | null;
  bankAccount?: { nameLo: string } | null;
  currency: ApprovalCurrency;
  amount: string;
  changeLak?: string;
}

function legBankName(leg: SummaryLeg): string {
  return leg.bankNameLo ?? leg.bankAccount?.nameLo ?? '';
}

export function formatLegsSummary(legs: SummaryLeg[]): string {
  if (legs.length === 0) return '—';
  const base = legs
    .map(
      (leg) =>
        `${leg.method === 'CASH' ? 'ສົດ' : `ໂອນ ${legBankName(leg)}`.trim()} ${formatByCurrency(leg.amount, leg.currency)} ${leg.currency}`,
    )
    .join(' + ');
  const changeTotal = legs.reduce((s, l) => s + Number(l.changeLak ?? 0), 0);
  return changeTotal > 0 ? `${base} (ທອນ ${formatLak(String(changeTotal))} ກີບ)` : base;
}

export function PaymentLegsCell({ legs }: { legs: SummaryLeg[] }) {
  const totalChangeLak = legs.reduce((s, l) => s + Number(l.changeLak ?? 0), 0);
  return (
    <td className="max-w-[240px] text-xs" title={formatLegsSummary(legs)}>
      {legs.length === 0 ? (
        <span className="text-muted">—</span>
      ) : (
        <div className="flex flex-col gap-0.5">
          {legs.slice(0, 2).map((leg) => (
            <span key={leg.id} className="num truncate">
              <span className="font-medium text-fg">
                {leg.method === 'CASH' ? 'ສົດ' : `ໂອນ ${legBankName(leg)}`.trim()}
              </span>{' '}
              {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
            </span>
          ))}
          {legs.length > 2 && (
            <span className="text-[11px] text-gold">+{legs.length - 2} ຊ່ອງທາງ</span>
          )}
          {totalChangeLak > 0 && (
            <span className="num text-[11px] text-muted">
              ທອນ {formatLak(String(totalChangeLak))} ກີບ
            </span>
          )}
        </div>
      )}
    </td>
  );
}

function sumWeightQty(lines: Array<{ weightG: string; quantity: number }> | undefined) {
  if (!lines || lines.length === 0) return { weight: dec(0), qty: 0 };
  return lines.reduce(
    (acc, l) => ({
      weight: acc.weight.plus(dec(l.weightG || 0).mul(l.quantity || 1)),
      qty: acc.qty + (l.quantity || 1),
    }),
    { weight: dec(0), qty: 0 },
  );
}

function SectionCard({
  icon,
  title,
  meta,
  children,
}: {
  icon: ReactNode;
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-gold">
          <span className="text-[var(--gold-icon)] shrink-0" aria-hidden="true">
            {icon}
          </span>
          <h3>{title}</h3>
        </div>
        {meta && <div className="num text-xs text-muted">{meta}</div>}
      </div>
      {children}
    </section>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'default' | 'gold' | 'success' | 'danger' | 'warning';
}) {
  const containerTone =
    tone === 'gold'
      ? 'border-[var(--border-active)] bg-[var(--gold-tint)]'
      : 'border-line bg-recessed/60';
  const valueTone =
    tone === 'gold'
      ? 'text-gold'
      : tone === 'success'
        ? 'text-success'
        : tone === 'danger'
          ? 'text-danger'
          : tone === 'warning'
            ? 'text-warning'
            : 'text-fg-strong';

  return (
    <div className={`rounded-xl border p-3.5 ${containerTone}`}>
      <div className="text-[11px] font-medium text-muted">{label}</div>
      <div className={`num mt-1 text-base font-bold sm:text-lg ${valueTone}`}>{value}</div>
      {sub && <div className="num mt-0.5 text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

function HeaderMetaStrip({
  moduleType,
  subBadges,
  status,
  customerPhone,
  weightPrimary,
  weightSub,
  createdBy,
  createdAt,
  approvedBy,
  approvedAt,
  confirmedAt,
  settledAt,
  rejectReason,
  isRefreshing,
}: {
  moduleType: ApprovalModule;
  subBadges?: ReactNode;
  status: string;
  customerPhone: string;
  weightPrimary: string;
  weightSub?: string;
  createdBy?: string | null;
  createdAt: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  confirmedAt?: string | null;
  settledAt?: string | null;
  rejectReason?: string | null;
  isRefreshing?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-recessed p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="badge bg-[var(--gold-tint)] border-[var(--border-active)] text-gold font-semibold">
              {MODULE_LABEL[moduleType]}
            </span>
            {subBadges}
            {isRefreshing && (
              <span className="text-[11px] text-muted">ກຳລັງໂຫຼດຂໍ້ມູນລະອຽດ...</span>
            )}
          </div>
          <span className={statusClass(status)}>{statusLabelFor(moduleType, status)}</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-muted">ເບີໂທລູກຄ້າ</div>
            <div className="num mt-0.5 text-sm font-semibold text-fg-strong">{customerPhone}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted">ນ້ຳໜັກ / ຈຳນວນ</div>
            <div className="num mt-0.5 text-sm font-semibold text-fg-strong">{weightPrimary}</div>
            {weightSub && <div className="num text-[11px] text-muted">{weightSub}</div>}
          </div>
          <div>
            <div className="text-[11px] text-muted">ຜູ້ສ້າງລາຍການ</div>
            <div className="mt-0.5 text-xs font-semibold text-fg-strong">{createdBy || '—'}</div>
            <div className="num text-[11px] text-muted">{formatDateTime(createdAt)}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted">
              {status === 'REJECTED' ? 'ຜູ້ປະຕິເສດ' : 'ຜູ້ Approve'}
            </div>
            <div className="mt-0.5 text-xs font-semibold text-fg-strong">
              {status === 'PENDING' ? 'ລໍຖ້າອະນຸມັດ' : approvedBy || '—'}
            </div>
            <div className="num text-[11px] text-muted">
              {approvedAt ? formatDateTime(approvedAt) : status === 'PENDING' ? 'ຍັງບໍ່ທັນກວດ' : '—'}
            </div>
            {confirmedAt && (
              <div className="num text-[11px] text-success">
                ຢືນຢັນ: {formatDateTime(confirmedAt)}
              </div>
            )}
            {settledAt && (
              <div className="num text-[11px] text-success">
                ຊຳລະຄົບ: {formatDateTime(settledAt)}
              </div>
            )}
          </div>
        </div>
      </div>

      {rejectReason && (
        <div role="alert" className="notice status-danger text-xs">
          ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{rejectReason}</b>
        </div>
      )}
    </div>
  );
}

interface NormalizedLeg {
  id: string;
  label?: string;
  method: 'CASH' | 'BANK';
  bankName?: string | null;
  currency: ApprovalCurrency;
  rate?: string;
  amount: string;
  amountLak?: string;
  changeLak?: string;
  createdAt?: string;
}

function PaymentLegsTable({
  title,
  legs,
  showKind = false,
  emptyText = 'ບໍ່ມີຂໍ້ມູນຊ່ອງທາງການຊຳລະ',
}: {
  title: string;
  legs: NormalizedLeg[];
  showKind?: boolean;
  emptyText?: string;
}) {
  const showRate = legs.some((l) => Boolean(l.rate && Number(l.rate) !== 1 && l.currency !== 'LAK'));
  const showDate = legs.some((l) => Boolean(l.createdAt));

  const totalLak = legs.reduce((sum, l) => sum.plus(dec(l.amountLak ?? 0)), dec(0));
  const totalChangeLak = legs.reduce((sum, l) => sum.plus(dec(l.changeLak ?? 0)), dec(0));

  return (
    <SectionCard
      title={title}
      meta={`${legs.length} ຊ່ອງທາງ`}
      icon={
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      }
    >
      <div className="table-wrap rounded-lg border border-line bg-surface">
        <table className="table text-xs">
          <thead>
            <tr>
              <th className="w-9">#</th>
              {showKind && <th>ປະເພດ</th>}
              <th>ຮູບແບບ / ທະນາຄານ</th>
              <th>ສະກຸນ</th>
              <th className="text-right">ຈຳນວນ</th>
              {showRate && <th className="text-right">ອັດຕາ (Rate)</th>}
              <th className="text-right">= LAK</th>
              <th className="text-right">ເງິນທອນ (LAK)</th>
              {showDate && <th>ວັນທີ</th>}
            </tr>
          </thead>
          <tbody>
            {legs.length === 0 ? (
              <tr>
                <td colSpan={6 + (showKind ? 1 : 0) + (showRate ? 1 : 0) + (showDate ? 1 : 0)} className="py-4 text-center text-muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              legs.map((leg, idx) => (
                <tr key={leg.id}>
                  <td className="num text-muted">{idx + 1}</td>
                  {showKind && <td className="font-medium text-fg">{leg.label ?? '—'}</td>}
                  <td>
                    <span className="font-medium text-fg-strong">
                      {leg.method === 'CASH' ? 'ເງິນສົດ' : 'ໂອນຜ່ານທະນາຄານ'}
                    </span>
                    {leg.method === 'BANK' && leg.bankName && (
                      <span className="text-muted"> — {leg.bankName}</span>
                    )}
                  </td>
                  <td>
                    <span className="inline-flex rounded border border-line bg-recessed px-2 py-0.5 text-[11px] font-semibold text-fg">
                      {leg.currency}
                    </span>
                  </td>
                  <td className="num text-right font-medium text-fg-strong">
                    {formatByCurrency(leg.amount, leg.currency)}
                  </td>
                  {showRate && (
                    <td className="num text-right text-muted">
                      {leg.currency === 'LAK' || !leg.rate ? '1' : formatRate(leg.rate)}
                    </td>
                  )}
                  <td className="num text-right font-medium text-fg-strong">
                    {leg.amountLak ? formatLak(leg.amountLak) : leg.currency === 'LAK' ? formatLak(leg.amount) : '—'}
                  </td>
                  <td className="num text-right">
                    {Number(leg.changeLak ?? 0) > 0 ? (
                      <span className="text-warning font-medium">{formatLak(leg.changeLak)}</span>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>
                  {showDate && (
                    <td className="num text-muted whitespace-nowrap">
                      {leg.createdAt ? formatDateTime(leg.createdAt) : '—'}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
          {legs.length > 0 && (
            <tfoot>
              <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                <td colSpan={4 + (showKind ? 1 : 0) + (showRate ? 1 : 0)} className="border-b-0">
                  ລວມທັງໝົດ
                </td>
                <td className="num border-b-0 text-right">{formatLak(totalLak)} LAK</td>
                <td className="num border-b-0 text-right">{formatLak(totalChangeLak)} LAK</td>
                {showDate && <td className="border-b-0" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </SectionCard>
  );
}

const GoldSectionIcon = (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 3h12l4 6-10 13L2 9z" />
    <path d="M2 9h20" />
  </svg>
);

const BoxSectionIcon = (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </svg>
);

const RemainingSectionIcon = (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);

export type ApprovalDetailSource =
  | { kind: 'buyback'; id: string; historyItem?: ApprovalHistoryItem; pendingRow?: PendingBuybackDetail }
  | { kind: 'exchange'; id: string; historyItem?: ApprovalHistoryItem; pendingRow?: PendingExchangeDetail }
  | { kind: 'credit'; id: string; historyItem?: ApprovalHistoryItem; pendingRow?: CreditRow };

/**
 * ລາຍລະອຽດລາຍການແບບຄົບຊຸດສຳລັບໜ້າ Payment Approvals
 * ໃຊ້ຮ່ວມກັນທັງແຖບ "ລໍຖ້າ Approve" (View / Confirm) ແລະ ແຖບ "ປະຫວັດ Approve".
 */
function validDetail<T extends { id?: unknown }>(data: T | undefined): T | undefined {
  if (!data || Array.isArray(data) || typeof data !== 'object' || !data.id) return undefined;
  return data;
}

export function PaymentApprovalDetail({
  source,
  showTimeline = true,
  fetchFull = true,
}: {
  source: ApprovalDetailSource;
  showTimeline?: boolean;
  fetchFull?: boolean;
}) {
  const buybackQuery = useQuery({
    queryKey: ['buyback', 'detail', source.id],
    queryFn: () => api.get<PendingBuybackDetail>(`/buyback/${source.id}`),
    enabled: fetchFull && source.kind === 'buyback' && Boolean(source.id),
    retry: false,
    staleTime: 10_000,
  });

  const exchangeQuery = useQuery({
    queryKey: ['exchange', 'detail', source.id],
    queryFn: () => api.get<PendingExchangeDetail>(`/exchange/${source.id}`),
    enabled: fetchFull && source.kind === 'exchange' && Boolean(source.id),
    retry: false,
    staleTime: 10_000,
  });

  const creditQuery = useQuery<CreditDetail>({
    queryKey: creditKeys.detail(source.id),
    queryFn: () => creditApi.getOne(source.id),
    enabled: fetchFull && source.kind === 'credit' && Boolean(source.id),
    retry: false,
    staleTime: 10_000,
  });

  if (source.kind === 'buyback') {
    const detail = validDetail(buybackQuery.data);
    const pending = source.pendingRow;
    const hist = source.historyItem;

    const status = detail?.status ?? pending?.status ?? hist?.status ?? 'PENDING';
    const customerPhone = detail?.customer?.phone ?? pending?.customer?.phone ?? hist?.customerPhone ?? '—';
    const weightG = detail?.weightG ?? pending?.weightG ?? hist?.weightG ?? '0';
    const qty = detail?.quantity ?? pending?.quantity ?? hist?.totalQuantity ?? 1;
    const goldPercent = detail?.goldPercent ?? pending?.goldPercent ?? null;
    const goldSource = detail?.source ?? pending?.source ?? (hist?.subType as 'KPV' | 'OTHER_SHOP' | undefined);
    const createdAt = detail?.createdAt ?? pending?.createdAt ?? hist?.createdAt ?? '';
    const createdBy = detail?.createdBy ?? pending?.createdBy ?? hist?.createdBy ?? '—';
    const approvedBy = detail?.updatedBy ?? pending?.updatedBy ?? hist?.updatedBy ?? null;
    const approvedAt = detail?.approvedAt ?? pending?.approvedAt ?? hist?.approvedAt ?? null;
    const confirmedAt = detail?.confirmedAt ?? pending?.confirmedAt ?? hist?.confirmedAt ?? null;
    const rejectReason = detail?.rejectReason ?? pending?.rejectReason ?? hist?.rejectReason ?? null;

    const payableStr = detail?.payableAmount ?? pending?.payableAmount ?? hist?.amountLak ?? '0';
    const payableDec = dec(payableStr || 0);
    const isOtherShop = goldSource === 'OTHER_SHOP';
    const shopBuybackPrice = detail?.shopBuybackPrice ?? pending?.shopBuybackPrice;
    const deductionStr = detail?.deduction ?? pending?.deduction ?? '0';
    const outstandingStr =
      detail?.outstandingAmount ?? pending?.outstandingAmount ?? hist?.outstandingAmount ?? '0';
    const outstandingDec = dec(outstandingStr || 0);
    const paidDec =
      detail?.paidAmount !== undefined
        ? dec(detail.paidAmount)
        : pending?.paidAmount !== undefined
          ? dec(pending.paidAmount)
          : hist?.paidAmount != null
            ? dec(hist.paidAmount)
            : payableDec.minus(outstandingDec);

    const richLines = detail?.lines ?? pending?.lines ?? [];
    const totalDeductionDec =
      richLines.length > 0
        ? richLines.reduce(
            (sum, l) => sum.plus(dec(l.deduction ?? 0).mul(l.quantity || 1)),
            dec(0),
          )
        : dec(deductionStr || 0).mul(qty);
    const totalGrossShopPriceDec =
      !isOtherShop && richLines.length > 0 && richLines.every((l) => Boolean(l.shopBuybackPrice))
        ? richLines.reduce(
            (sum, l) => sum.plus(dec(l.shopBuybackPrice ?? 0).mul(l.quantity || 1)),
            dec(0),
          )
        : !isOtherShop && shopBuybackPrice
          ? dec(shopBuybackPrice).mul(qty)
          : null;
    const fallbackLines =
      richLines.length > 0
        ? richLines
        : hist?.lines && hist.lines.length > 0
          ? hist.lines.map((l) => ({
              id: l.id,
              weightG: l.weightG,
              quantity: l.quantity,
              goldPercent: null,
              shopBuybackPrice: undefined,
              deduction: undefined,
              payableAmount: l.amountLak ?? undefined,
              branch: null,
              goldType: { nameLo: l.label },
              goldItem: null,
            }))
          : [
              {
                id: source.id,
                weightG: qty > 1 ? dec(weightG || 0).div(qty).toFixed() : weightG,
                quantity: qty,
                goldPercent,
                shopBuybackPrice,
                deduction: deductionStr,
                payableAmount: payableStr,
                branch: null,
                goldType: { nameLo: detail?.goldType?.nameLo ?? pending?.goldType?.nameLo ?? 'ຄຳເກົ່າ' },
                goldItem: detail?.goldItem ?? pending?.goldItem ?? null,
              },
            ];

    const rawPayments = detail?.payments ?? pending?.payments;
    const normalizedLegs: NormalizedLeg[] = rawPayments
      ? rawPayments.map((leg) => ({
          id: leg.id,
          method: leg.method,
          bankName: leg.bankAccount?.nameLo ?? null,
          currency: leg.currency,
          rate: leg.rate,
          amount: leg.amount,
          amountLak: leg.amountLak,
          changeLak: leg.changeLak,
          createdAt: leg.createdAt,
        }))
      : (hist?.legs ?? []).map((leg) => ({
          id: leg.id,
          method: leg.method,
          bankName: leg.bankNameLo,
          currency: leg.currency,
          rate: leg.rate,
          amount: leg.amount,
          amountLak: leg.amountLak,
          changeLak: leg.changeLak,
        }));

    return (
      <div className="space-y-4 text-sm">
        <HeaderMetaStrip
          moduleType="BUYBACK"
          status={status}
          customerPhone={customerPhone}
          weightPrimary={`${formatWeight(weightG)} g`}
          weightSub={`${gramsToBaht(weightG)} ບາດ · ${qty} ຊິ້ນ`}
          createdBy={createdBy}
          createdAt={createdAt}
          approvedBy={approvedBy}
          approvedAt={approvedAt}
          confirmedAt={confirmedAt}
          rejectReason={rejectReason}
          isRefreshing={fetchFull && !detail && buybackQuery.isFetching}
          subBadges={
            <>
              {goldSource && (
                <span
                  className={`badge ${
                    goldSource === 'OTHER_SHOP'
                      ? 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning'
                      : 'recessed text-fg'
                  }`}
                >
                  {goldSource === 'OTHER_SHOP' ? 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)' : 'ຄຳຮ້ານ KPV'}
                </span>
              )}
              {goldPercent && Number(goldPercent) > 0 && (
                <span className="badge recessed num text-fg">{formatWeight(goldPercent)}%</span>
              )}
            </>
          }
        />

        <div className={`grid grid-cols-1 gap-3 ${totalDeductionDec.gt(0) ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <KpiCard
            label="ລວມເງິນທີ່ຕ້ອງຈ່າຍ"
            value={`${formatLak(payableStr)} LAK`}
            sub={
              isOtherShop && shopBuybackPrice
                ? `ລາຄາອ້າງອີງ (1 ບາດ) ${formatLak(shopBuybackPrice)} ກີບ`
                : totalGrossShopPriceDec
                  ? `ລາຄາໜ້າຮ້ານລວມ ${formatLak(totalGrossShopPriceDec)} ກີບ`
                  : undefined
            }
            tone="gold"
          />
          <KpiCard
            label={status === 'PENDING' ? 'ຍອດກຽມຈ່າຍ' : 'ຈ່າຍແລ້ວ'}
            value={`${formatLak(paidDec)} LAK`}
            tone={paidDec.gt(0) ? 'success' : 'default'}
          />
          <KpiCard
            label="ຍອດຄ້າງຈ່າຍ"
            value={`${formatLak(outstandingDec)} LAK`}
            tone={outstandingDec.gt(0) ? 'danger' : 'default'}
          />
          {totalDeductionDec.gt(0) && (
            <KpiCard
              label="ຄ່າຫັກ / ຄ່າອ່ອນ"
              value={`−${formatLak(totalDeductionDec)} LAK`}
              tone="warning"
            />
          )}
        </div>

        <SectionCard
          title="ລາຍການຄຳໃນບິນ"
          meta={`${fallbackLines.length} ແຖວ · ${formatWeight(weightG)} g`}
          icon={GoldSectionIcon}
        >
          <div className="table-wrap rounded-lg border border-line bg-surface">
            <table className="table text-xs">
              <thead>
                <tr>
                  <th className="w-9">#</th>
                  <th>ປະເພດ / ລາຍການຄຳ</th>
                  <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                  <th className="text-right">ຈຳນວນ</th>
                  <th className="text-right">ລວມ (g)</th>
                  <th className="text-right">% ຄຳ</th>
                  <th className="text-right">
                    {isOtherShop ? 'ລາຄາອ້າງອີງ (1 ບາດ)' : 'ລາຄາໜ້າຮ້ານ/ຊິ້ນ'}
                  </th>
                  <th className="text-right">ຄ່າຫັກລວມ</th>
                  <th className="text-right">ຕ້ອງຈ່າຍ (LAK)</th>
                  <th>ສູດ</th>
                </tr>
              </thead>
              <tbody>
                {fallbackLines.map((line, idx) => {
                  const rowQty = line.quantity || 1;
                  const rowWeightTotal = dec(line.weightG).mul(rowQty);
                  const rowDeductionTotal = dec(line.deduction ?? 0).mul(rowQty);
                  return (
                    <tr key={line.id}>
                      <td className="num text-muted">{idx + 1}</td>
                      <td>
                        <div className="font-medium text-fg-strong">
                          {line.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                        </div>
                        {line.goldItem?.nameLo && (
                          <div className="text-[11px] text-muted">{line.goldItem.nameLo}</div>
                        )}
                      </td>
                      <td className="num text-right">{formatWeight(line.weightG)}</td>
                      <td className="num text-right">{rowQty}</td>
                      <td className="num text-right font-medium text-fg-strong">
                        {formatWeight(rowWeightTotal)}
                      </td>
                      <td className="num text-right">
                        {line.goldPercent ? `${formatWeight(line.goldPercent)}%` : '—'}
                      </td>
                      <td className="num text-right">
                        {line.shopBuybackPrice ? formatLak(line.shopBuybackPrice) : '—'}
                      </td>
                      <td className="num text-right">
                        {rowDeductionTotal.gt(0) ? (
                          <span className="text-danger">−{formatLak(rowDeductionTotal)}</span>
                        ) : (
                          <span className="text-muted">0</span>
                        )}
                      </td>
                      <td className="num text-right font-semibold text-fg-strong">
                        {line.payableAmount ? formatLak(line.payableAmount) : '—'}
                      </td>
                      <td className="text-muted">{line.branch ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                  <td colSpan={3} className="border-b-0">ລວມທັງໝົດ</td>
                  <td className="num border-b-0 text-right">{qty}</td>
                  <td className="num border-b-0 text-right">{formatWeight(weightG)} g</td>
                  <td className="border-b-0 text-right">—</td>
                  <td className="border-b-0 text-right">—</td>
                  <td className="num border-b-0 text-right">
                    {totalDeductionDec.gt(0) ? `−${formatLak(totalDeductionDec)}` : '0'}
                  </td>
                  <td className="num border-b-0 text-right text-gold">{formatLak(payableStr)}</td>
                  <td className="border-b-0" />
                </tr>
              </tfoot>
            </table>
          </div>
        </SectionCard>

        <PaymentLegsTable title="ຊ່ອງທາງຈ່າຍເງິນ" legs={normalizedLegs} />

        {showTimeline && (
          <BuybackTimeline
            mode="BUYBACK"
            status={status}
            createdAt={createdAt}
            createdBy={createdBy}
            updatedBy={approvedBy}
            approvedAt={approvedAt}
            confirmedAt={confirmedAt}
            rejectReason={rejectReason}
            audits={detail?.audits ?? []}
            isLoadingAudits={fetchFull && buybackQuery.isFetching}
          />
        )}
      </div>
    );
  }

  if (source.kind === 'exchange') {
    const detail = validDetail(exchangeQuery.data);
    const pending = source.pendingRow;
    const hist = source.historyItem;

    const status = detail?.status ?? pending?.status ?? hist?.status ?? 'PENDING';
    const customerPhone = detail?.customer?.phone ?? pending?.customer?.phone ?? hist?.customerPhone ?? '—';
    const txnType = detail?.txnType ?? pending?.txnType ?? hist?.subType ?? undefined;
    const shapeCondition = detail?.shapeCondition ?? pending?.shapeCondition;
    const createdAt = detail?.createdAt ?? pending?.createdAt ?? hist?.createdAt ?? '';
    const createdBy = detail?.createdBy ?? pending?.createdBy ?? hist?.createdBy ?? '—';
    const approvedBy = detail?.updatedBy ?? pending?.updatedBy ?? hist?.updatedBy ?? null;
    const approvedAt = detail?.approvedAt ?? pending?.approvedAt ?? hist?.approvedAt ?? null;
    const rejectReason = detail?.rejectReason ?? pending?.rejectReason ?? hist?.rejectReason ?? null;

    const oldLines = detail?.oldLines ?? pending?.oldLines ?? [];
    const newLines = detail?.newLines ?? pending?.newLines ?? [];
    const remainingLines = detail?.remainingLines ?? pending?.remainingLines ?? [];

    const oldSum = sumWeightQty(oldLines);
    const newSum = sumWeightQty(newLines);
    const remSum = sumWeightQty(remainingLines);

    const oldWeightDisplay = oldLines.length > 0 ? oldSum.weight.toFixed() : (hist?.weightG ?? '0');
    const newWeightDisplay = newLines.length > 0 ? newSum.weight.toFixed() : (hist?.newWeightG ?? '0');
    const oldStdTotal = oldLines.reduce(
      (s, l) => s.plus(dec(l.standardWeightG ?? l.weightG).mul(l.quantity || 1)),
      dec(0),
    );

    const softFee = dec(detail?.softGoldFee ?? pending?.softGoldFee ?? 0);
    const humpTotal = newLines.reduce(
      (s, l) => s.plus(dec(l.humpFee ?? 0).mul(l.quantity || 1)),
      dec(0),
    );
    const barTotal = newLines.reduce(
      (s, l) => s.plus(dec(l.barConvertFee ?? 0).mul(l.quantity || 1)),
      dec(0),
    );
    const patternTotal = newLines.reduce(
      (s, l) => s.plus(dec(l.patternFee ?? 0).mul(l.quantity || 1)),
      dec(0),
    );
    const feesTotal = softFee.plus(humpTotal).plus(barTotal).plus(patternTotal);
    const remValueTotal = remainingLines.reduce(
      (s, l) => s.plus(dec(l.shopBuybackPrice ?? 0)),
      dec(0),
    );

    const payableStr = detail?.totalPayable ?? pending?.totalPayable ?? hist?.amountLak ?? '0';
    const payableNum = Number(payableStr);
    const dir = exchangeDirectionLabel(payableNum);
    const outstandingStr =
      detail?.outstandingAmount ?? pending?.outstandingAmount ?? hist?.outstandingAmount ?? '0';
    const outstandingDec = dec(outstandingStr || 0);
    const paidStr =
      detail?.paidAmount ??
      pending?.paidAmount ??
      hist?.paidAmount ??
      dec(Math.abs(payableNum)).minus(outstandingDec).toFixed();

    const rawPayments = detail?.payments ?? pending?.payments;
    const normalizedLegs: NormalizedLeg[] = rawPayments
      ? rawPayments.map((leg) => ({
          id: leg.id,
          method: leg.method,
          bankName: leg.bankAccount?.nameLo ?? null,
          currency: leg.currency,
          rate: leg.rate,
          amount: leg.amount,
          amountLak: leg.amountLak,
          changeLak: leg.changeLak,
          createdAt: leg.createdAt,
        }))
      : (hist?.legs ?? []).map((leg) => ({
          id: leg.id,
          method: leg.method,
          bankName: leg.bankNameLo,
          currency: leg.currency,
          rate: leg.rate,
          amount: leg.amount,
          amountLak: leg.amountLak,
          changeLak: leg.changeLak,
        }));

    return (
      <div className="space-y-4 text-sm">
        <HeaderMetaStrip
          moduleType="EXCHANGE"
          status={status}
          customerPhone={customerPhone}
          weightPrimary={`${formatWeight(oldWeightDisplay)} → ${formatWeight(newWeightDisplay)} g`}
          weightSub={
            remSum.weight.gt(0)
              ? `ຄຳເກົ່າຄົງເຫຼືອ: ${formatWeight(remSum.weight)} g (${remSum.qty} ຊິ້ນ)`
              : oldStdTotal.gt(0)
                ? `ເກນ standard ຄຳເກົ່າ: ${formatWeight(oldStdTotal)} g`
                : undefined
          }
          createdBy={createdBy}
          createdAt={createdAt}
          approvedBy={approvedBy}
          approvedAt={approvedAt}
          rejectReason={rejectReason}
          isRefreshing={fetchFull && !detail && exchangeQuery.isFetching}
          subBadges={
            <>
              {txnType && (
                <span className="badge recessed text-fg">
                  {EXCHANGE_TYPE_LABEL[txnType] ?? txnType}
                </span>
              )}
              {shapeCondition && (
                <span
                  className={`badge ${
                    shapeCondition === 'DAMAGED'
                      ? 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning'
                      : 'recessed text-muted'
                  }`}
                >
                  {SHAPE_LABEL[shapeCondition] ?? shapeCondition}
                </span>
              )}
            </>
          }
        />

        <div className={`grid grid-cols-1 gap-3 ${feesTotal.gt(0) ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <KpiCard
            label={dir.text}
            value={`${formatLak(String(Math.abs(payableNum)))} LAK`}
            sub={remValueTotal.gt(0) ? `ມູນຄ່າຄຳເກົ່າຄົງເຫຼືອ ${formatLak(remValueTotal)} LAK` : undefined}
            tone="gold"
          />
          <KpiCard
            label={
              status === 'PENDING'
                ? payableNum < 0
                  ? 'ຍອດກຽມຮັບ'
                  : 'ຍອດກຽມຈ່າຍ'
                : payableNum < 0
                  ? 'ຮັບຊຳລະແລ້ວ'
                  : 'ຈ່າຍແລ້ວ'
            }
            value={`${formatLak(paidStr)} LAK`}
            tone={Number(paidStr) > 0 ? 'success' : 'default'}
          />
          <KpiCard
            label="ຍອດຄ້າງຊຳລະ"
            value={`${formatLak(outstandingDec)} LAK`}
            tone={outstandingDec.gt(0) ? 'danger' : 'default'}
          />
          {feesTotal.gt(0) && (
            <KpiCard
              label="ລວມຄ່າທຳນຽມທັງໝົດ"
              value={`${formatLak(feesTotal)} LAK`}
              tone="warning"
            />
          )}
        </div>

        {feesTotal.gt(0) && (
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-recessed/50 p-3 text-xs sm:grid-cols-5">
            <div>
              <span className="block text-[11px] text-muted">ຄ່າອ່ອນ</span>
              <strong className="num mt-0.5 block font-semibold text-fg-strong">
                {formatLak(softFee)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted">ຄ່າຫຍຸບ</span>
              <strong className="num mt-0.5 block font-semibold text-fg-strong">
                {formatLak(humpTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted">ຄ່າປ່ຽນຄຳແທ່ງ</span>
              <strong className="num mt-0.5 block font-semibold text-fg-strong">
                {formatLak(barTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted">ຄ່າລາຍ</span>
              <strong className="num mt-0.5 block font-semibold text-fg-strong">
                {formatLak(patternTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted">ມູນຄ່າຄຳເກົ່າຄົງເຫຼືອ</span>
              <strong className="num mt-0.5 block font-semibold text-gold">
                {formatLak(remValueTotal)} LAK
              </strong>
            </div>
          </div>
        )}

        {oldLines.length > 0 ? (
          <SectionCard
            title="ຄຳເກົ່າທີ່ນຳມາປ່ຽນ"
            meta={`${oldLines.length} ແຖວ · ຈິງ ${formatWeight(oldSum.weight)} g`}
            icon={GoldSectionIcon}
          >
            <div className="table-wrap rounded-lg border border-line bg-surface">
              <table className="table text-xs">
                <thead>
                  <tr>
                    <th className="w-9">#</th>
                    <th>ປະເພດຄຳ</th>
                    <th>ລາຍການຄຳ</th>
                    <th className="text-right">ນ້ຳໜັກຈິງ (g)</th>
                    <th className="text-right">ເກນ standard (g)</th>
                    <th className="text-right">ຈຳນວນ</th>
                    <th className="text-right">ລວມຈິງ (g)</th>
                    <th className="text-right">ລວມ standard (g)</th>
                  </tr>
                </thead>
                <tbody>
                  {oldLines.map((l, idx) => {
                    const stdW = l.standardWeightG ?? l.weightG;
                    const rowActual = dec(l.weightG).mul(l.quantity || 1);
                    const rowStd = dec(stdW).mul(l.quantity || 1);
                    return (
                      <tr key={l.id}>
                        <td className="num text-muted">{idx + 1}</td>
                        <td className="font-medium text-fg-strong">{l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}</td>
                        <td>{l.goldItem?.nameLo ?? '—'}</td>
                        <td className="num text-right">{formatWeight(l.weightG)}</td>
                        <td className="num text-right">{formatWeight(stdW)}</td>
                        <td className="num text-right">{l.quantity}</td>
                        <td className="num text-right font-medium text-fg-strong">{formatWeight(rowActual)}</td>
                        <td className="num text-right font-medium text-fg-strong">{formatWeight(rowStd)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                    <td colSpan={5} className="border-b-0">ລວມຄຳເກົ່າ</td>
                    <td className="num border-b-0 text-right">{oldSum.qty}</td>
                    <td className="num border-b-0 text-right">{formatWeight(oldSum.weight)} g</td>
                    <td className="num border-b-0 text-right">{formatWeight(oldStdTotal)} g</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionCard>
        ) : (
          hist?.lines &&
          hist.lines.length > 0 && (
            <SectionCard
              title="ລາຍການຄຳໃນບິນ"
              meta={`${hist.lines.length} ແຖວ`}
              icon={GoldSectionIcon}
            >
              <div className="recessed rounded-lg p-3 space-y-1.5 text-xs">
                {hist.lines.map((l) => (
                  <div key={l.id} className="flex justify-between gap-2">
                    <span>
                      {l.label}{' '}
                      <span className="num text-muted">
                        ({formatWeight(l.weightG)} g × {l.quantity})
                      </span>
                    </span>
                    {l.amountLak !== null && (
                      <span className="num font-medium">{formatLak(l.amountLak)} LAK</span>
                    )}
                  </div>
                ))}
              </div>
            </SectionCard>
          )
        )}

        {(newLines.length > 0 || detail || pending) && (
          <SectionCard
            title="ຄຳໃໝ່ທີ່ລູກຄ້າຮັບ"
            meta={`${newLines.length} ແຖວ · ${formatWeight(newSum.weight)} g`}
            icon={BoxSectionIcon}
          >
            <div className="table-wrap rounded-lg border border-line bg-surface">
              <table className="table text-xs">
                <thead>
                  <tr>
                    <th className="w-9">#</th>
                    <th>ລາຍການ (SKU)</th>
                    <th>ຕູ້ເຄື່ອງ</th>
                    <th className="text-right">ນ້ຳໜັກ (g)</th>
                    <th className="text-right">ຈຳນວນ</th>
                    <th className="text-right">ລວມ (g)</th>
                    <th className="text-right">ຄ່າຫຍຸບ</th>
                    <th className="text-right">ຄ່າປ່ຽນແທ່ງ</th>
                    <th className="text-right">ຄ່າລາຍ</th>
                    <th className="text-right">ລວມຄ່າປ່ຽນ</th>
                  </tr>
                </thead>
                <tbody>
                  {newLines.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-4 text-center text-muted">
                        ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)
                      </td>
                    </tr>
                  ) : (
                    newLines.map((l, idx) => {
                      const rowW = dec(l.weightG).mul(l.quantity || 1);
                      const rHump = dec(l.humpFee ?? 0).mul(l.quantity || 1);
                      const rBar = dec(l.barConvertFee ?? 0).mul(l.quantity || 1);
                      const rPattern = dec(l.patternFee ?? 0).mul(l.quantity || 1);
                      const rTotal = rHump.plus(rBar).plus(rPattern);
                      return (
                        <tr key={l.id}>
                          <td className="num text-muted">{idx + 1}</td>
                          <td className="font-medium text-fg-strong">
                            {l.goldSku?.fullSkuName ?? 'ຄຳໃໝ່'}
                          </td>
                          <td>{l.cabinet?.nameLo ?? '—'}</td>
                          <td className="num text-right">{formatWeight(l.weightG)}</td>
                          <td className="num text-right">{l.quantity}</td>
                          <td className="num text-right font-medium text-fg-strong">{formatWeight(rowW)}</td>
                          <td className="num text-right">{formatLak(rHump)}</td>
                          <td className="num text-right">{formatLak(rBar)}</td>
                          <td className="num text-right">{formatLak(rPattern)}</td>
                          <td className="num text-right font-medium text-fg-strong">{formatLak(rTotal)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {newLines.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                      <td colSpan={4} className="border-b-0">ລວມຄຳໃໝ່</td>
                      <td className="num border-b-0 text-right">{newSum.qty}</td>
                      <td className="num border-b-0 text-right">{formatWeight(newSum.weight)} g</td>
                      <td className="num border-b-0 text-right">{formatLak(humpTotal)}</td>
                      <td className="num border-b-0 text-right">{formatLak(barTotal)}</td>
                      <td className="num border-b-0 text-right">{formatLak(patternTotal)}</td>
                      <td className="num border-b-0 text-right">
                        {formatLak(humpTotal.plus(barTotal).plus(patternTotal))} LAK
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </SectionCard>
        )}

        {remainingLines.length > 0 && (
          <SectionCard
            title="ຄຳເກົ່າຄົງເຫຼືອ"
            meta={`${remainingLines.length} ແຖວ · ${formatWeight(remSum.weight)} g`}
            icon={RemainingSectionIcon}
          >
            <div className="table-wrap rounded-lg border border-line bg-surface">
              <table className="table text-xs">
                <thead>
                  <tr>
                    <th className="w-9">#</th>
                    <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                    <th className="text-right">ຈຳນວນ</th>
                    <th className="text-right">ນ້ຳໜັກລວມ (g)</th>
                    <th className="text-right">ມູນຄ່າຊື້ຄືນ (LAK)</th>
                  </tr>
                </thead>
                <tbody>
                  {remainingLines.map((l, idx) => (
                    <tr key={l.id}>
                      <td className="num text-muted">{idx + 1}</td>
                      <td className="num text-right">{formatWeight(l.weightG)}</td>
                      <td className="num text-right">{l.quantity}</td>
                      <td className="num text-right font-medium text-fg-strong">
                        {formatWeight(dec(l.weightG).mul(l.quantity || 1))}
                      </td>
                      <td className="num text-right font-medium text-gold">
                        {l.shopBuybackPrice ? formatLak(l.shopBuybackPrice) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                    <td colSpan={2} className="border-b-0">ລວມຄຳເກົ່າຄົງເຫຼືອ</td>
                    <td className="num border-b-0 text-right">{remSum.qty}</td>
                    <td className="num border-b-0 text-right">{formatWeight(remSum.weight)} g</td>
                    <td className="num border-b-0 text-right text-gold">{formatLak(remValueTotal)} LAK</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionCard>
        )}

        <PaymentLegsTable
          title={payableNum < 0 ? 'ຊ່ອງທາງຮັບເງິນຈາກລູກຄ້າ' : 'ຊ່ອງທາງຈ່າຍ / ຮັບເງິນ'}
          legs={normalizedLegs}
        />

        {showTimeline && (
          <BuybackTimeline
            mode="EXCHANGE"
            status={status}
            createdAt={createdAt}
            createdBy={createdBy}
            updatedBy={approvedBy}
            approvedAt={approvedAt}
            rejectReason={rejectReason}
            audits={detail?.audits ?? []}
            isLoadingAudits={fetchFull && exchangeQuery.isFetching}
          />
        )}
      </div>
    );
  }

  // CREDIT
  const detail = validDetail(creditQuery.data);
  const pending = source.pendingRow;
  const hist = source.historyItem;

  const status = detail?.status ?? pending?.status ?? hist?.status ?? 'PENDING';
  const customerPhone = detail?.customer?.phone ?? pending?.customer?.phone ?? hist?.customerPhone ?? '—';
  const weightG = detail?.weightG ?? pending?.weightG ?? hist?.weightG ?? '0';
  const qty = detail?.quantity ?? pending?.quantity ?? hist?.totalQuantity ?? 1;
  const sellPrice = detail?.sellPrice ?? pending?.sellPrice ?? hist?.sellPrice ?? hist?.amountLak ?? '0';
  const downPayment = detail?.downPayment ?? pending?.downPayment ?? hist?.downPayment ?? '0';
  const outstanding = detail?.outstanding ?? pending?.outstanding ?? hist?.outstanding ?? '0';
  const patternFee = detail?.patternFee ?? pending?.patternFee ?? '0';
  const paidAmount =
    detail?.paidAmount ?? pending?.paidAmount ?? hist?.paidAmount ?? downPayment;

  const createdAt = detail?.createdAt ?? pending?.createdAt ?? hist?.createdAt ?? '';
  const createdBy = detail?.createdBy ?? pending?.createdBy ?? hist?.createdBy ?? '—';
  const approvedBy = detail?.updatedBy ?? pending?.updatedBy ?? hist?.updatedBy ?? null;
  const approvedAt = detail?.approvedAt ?? pending?.approvedAt ?? hist?.approvedAt ?? null;
  const settledAt = detail?.settledAt ?? pending?.settledAt ?? hist?.settledAt ?? null;
  const rejectReason = detail?.rejectReason ?? pending?.rejectReason ?? hist?.rejectReason ?? null;

  const richLines = detail?.lines ?? pending?.lines ?? [];
  const creditLines =
    richLines.length > 0
      ? richLines.map((l) => ({
          id: l.id,
          name: l.goldItem.nameLo,
          cabinet: l.cabinet?.nameLo ?? null,
          weightG: l.weightG,
          quantity: l.quantity,
          patternFee: l.patternFee ?? '0',
          sellPrice: l.sellPrice,
        }))
      : hist?.lines && hist.lines.length > 0
        ? hist.lines.map((l) => ({
            id: l.id,
            name: l.label,
            cabinet: null,
            weightG: l.weightG,
            quantity: l.quantity,
            patternFee: '0',
            sellPrice: l.amountLak ?? sellPrice,
          }))
        : [
            {
              id: source.id,
              name: detail?.goldItem?.nameLo ?? pending?.goldItem?.nameLo ?? 'ຄຳສິນເຊື່ອ',
              cabinet: detail?.cabinet?.nameLo ?? pending?.cabinet?.nameLo ?? null,
              weightG: qty > 1 ? dec(weightG || 0).div(qty).toFixed() : weightG,
              quantity: qty,
              patternFee: qty > 1 ? dec(patternFee || 0).div(qty).toFixed() : patternFee,
              sellPrice,
            },
          ];

  const rawReceipts = detail?.receipts ?? pending?.receipts;
  const plannedCreditPaidDec = rawReceipts
    ? rawReceipts.reduce(
        (sum, rc) => sum.plus(dec(rc.amountLak).minus(dec(rc.changeLak ?? 0))),
        dec(0),
      )
    : dec(downPayment || 0);
  const displayPaidDec = status === 'PENDING' ? plannedCreditPaidDec : dec(paidAmount || 0);

  const normalizedLegs: NormalizedLeg[] = rawReceipts
    ? rawReceipts.map((rc) => ({
        id: rc.id,
        label: rc.isDownPayment ? 'ເງິນວາງດາວ' : 'ຄ່າງວດ',
        method: rc.method,
        bankName: rc.bankAccount?.nameLo ?? null,
        currency: rc.currency as ApprovalCurrency,
        rate: rc.rate,
        amount: rc.amount,
        amountLak: rc.amountLak,
        changeLak: rc.changeLak,
        createdAt: rc.createdAt,
      }))
    : (hist?.legs ?? []).map((leg) => ({
        id: leg.id,
        method: leg.method,
        bankName: leg.bankNameLo,
        currency: leg.currency,
        rate: leg.rate,
        amount: leg.amount,
        amountLak: leg.amountLak,
        changeLak: leg.changeLak,
      }));

  const outstandingDec = dec(outstanding || 0);

  return (
    <div className="space-y-4 text-sm">
      <HeaderMetaStrip
        moduleType="CREDIT"
        status={status}
        customerPhone={customerPhone}
        weightPrimary={`${formatWeight(weightG)} g`}
        weightSub={`${gramsToBaht(weightG)} ບາດ · ${qty} ຊິ້ນ`}
        createdBy={createdBy}
        createdAt={createdAt}
        approvedBy={approvedBy}
        approvedAt={approvedAt}
        settledAt={settledAt}
        rejectReason={rejectReason}
        isRefreshing={fetchFull && !detail && creditQuery.isFetching}
        subBadges={
          settledAt || (status === 'COMPLETED' && outstandingDec.lte(0)) ? (
            <span className="status-success">ຊຳລະຄົບແລ້ວ</span>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <KpiCard
          label="ລາຄາຂາຍລວມ"
          value={`${formatLak(sellPrice)} LAK`}
          sub={Number(patternFee) > 0 ? `ລວມຄ່າລາຍ ${formatLak(patternFee)} LAK` : undefined}
        />
        <KpiCard label="ເງິນວາງດາວ" value={`${formatLak(downPayment)} LAK`} />
        <KpiCard
          label={status === 'PENDING' ? 'ຍອດກຽມຮັບ (ວາງດາວ)' : 'ຮັບແລ້ວທັງໝົດ'}
          value={`${formatLak(displayPaidDec)} LAK`}
          tone={displayPaidDec.gt(0) ? 'success' : 'default'}
        />
        <KpiCard
          label="ຍອດຕິດໜີ້ຄົງເຫຼືອ"
          value={`${formatLak(outstanding)} LAK`}
          tone={outstandingDec.gt(0) ? 'gold' : 'success'}
        />
      </div>

      <SectionCard
        title="ລາຍການຄຳສິນເຊື່ອ"
        meta={`${creditLines.length} ແຖວ · ${formatWeight(weightG)} g`}
        icon={GoldSectionIcon}
      >
        <div className="table-wrap rounded-lg border border-line bg-surface">
          <table className="table text-xs">
            <thead>
              <tr>
                <th className="w-9">#</th>
                <th>ລາຍການຄຳ</th>
                <th>ຕູ້ເຄື່ອງ</th>
                <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                <th className="text-right">ຈຳນວນ</th>
                <th className="text-right">ນ້ຳໜັກລວມ (g)</th>
                <th className="text-right">ຄ່າລາຍລວມ (LAK)</th>
                <th className="text-right">ລາຄາຂາຍ (LAK)</th>
              </tr>
            </thead>
            <tbody>
              {creditLines.map((l, idx) => {
                const rowQty = l.quantity || 1;
                const rowWeightTotal = dec(l.weightG).mul(rowQty);
                const rowPatternTotal = dec(l.patternFee).mul(rowQty);
                return (
                  <tr key={l.id}>
                    <td className="num text-muted">{idx + 1}</td>
                    <td className="font-medium text-fg-strong">{l.name}</td>
                    <td>{l.cabinet ?? '—'}</td>
                    <td className="num text-right">{formatWeight(l.weightG)}</td>
                    <td className="num text-right">{rowQty}</td>
                    <td className="num text-right font-medium text-fg-strong">
                      {formatWeight(rowWeightTotal)}
                    </td>
                    <td className="num text-right">
                      {rowPatternTotal.gt(0) ? formatLak(rowPatternTotal) : '0'}
                    </td>
                    <td className="num sell-price text-right font-semibold">{formatLak(l.sellPrice)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                <td colSpan={4} className="border-b-0">ລວມທັງໝົດ</td>
                <td className="num border-b-0 text-right">{qty}</td>
                <td className="num border-b-0 text-right">{formatWeight(weightG)} g</td>
                <td className="num border-b-0 text-right">{formatLak(patternFee)}</td>
                <td className="num sell-price border-b-0 text-right">{formatLak(sellPrice)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </SectionCard>

      <PaymentLegsTable
        title="ປະຫວັດການຮັບເງິນ (ວາງດາວ ແລະ ຄ່າງວດ)"
        legs={normalizedLegs}
        showKind={Boolean(rawReceipts)}
        emptyText="ຍັງບໍ່ມີຂໍ້ມູນການຮັບເງິນ"
      />

      {showTimeline && (
        <BuybackTimeline
          mode="CREDIT"
          status={status}
          createdAt={createdAt}
          createdBy={createdBy}
          updatedBy={approvedBy}
          approvedAt={approvedAt}
          settledAt={settledAt}
          isSettled={status === 'COMPLETED' && outstandingDec.lte(0)}
          rejectReason={rejectReason}
          audits={detail?.audits ?? []}
          isLoadingAudits={fetchFull && creditQuery.isFetching}
        />
      )}
    </div>
  );
}
