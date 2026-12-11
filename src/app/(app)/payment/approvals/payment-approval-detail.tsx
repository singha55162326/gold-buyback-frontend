'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { AlertCircle, CreditCard, Gem, Package, PlusCircle } from 'lucide-react';
import { api } from '@/lib/api';
import {
  formatByCurrency,
  formatDateTime,
  formatLak,
  formatRate,
  formatWeight,
  gramsToBaht,
} from '@/lib/format';
import { BuybackTimeline, type BuybackAuditItem } from '@/components/buyback-timeline';
import { creditApi, creditKeys, type CreditDetail, type CreditRow } from '@/services/credit.service';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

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

export function statusBadgeVariant(status: string): BadgeProps['variant'] {
  switch (status) {
    case 'PENDING':
      return 'warning';
    case 'APPROVED':
    case 'AWAITING_PICKUP':
      return 'gold';
    case 'COMPLETED':
    case 'DONE':
    case 'PAID':
    case 'RETURNED':
      return 'success';
    case 'REJECTED':
    case 'FAILED':
      return 'destructive';
    default:
      return 'secondary';
  }
}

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
  if (payableNum > 0) return { text: 'ຮ້ານຈ່າຍໃຫ້ລູກຄ້າ', toneClass: 'text-[var(--gold-text)]' };
  if (payableNum < 0) return { text: 'ລູກຄ້າຈ່າຍເພີ່ມ', toneClass: 'text-[var(--success)]' };
  return { text: 'ບໍ່ມີສ່ວນຕ່າງເງິນ', toneClass: 'text-muted-foreground' };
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
    <TableCell className="max-w-[240px] text-xs" title={formatLegsSummary(legs)}>
      {legs.length === 0 ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <div className="flex flex-col gap-0.5">
          {legs.slice(0, 2).map((leg) => (
            <span key={leg.id} className="num tabular-nums truncate">
              <span className="font-medium text-foreground">
                {leg.method === 'CASH' ? 'ສົດ' : `ໂອນ ${legBankName(leg)}`.trim()}
              </span>{' '}
              {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
            </span>
          ))}
          {legs.length > 2 && (
            <span className="text-[11px] font-medium text-[var(--gold-text)]">
              +{legs.length - 2} ຊ່ອງທາງ
            </span>
          )}
          {totalChangeLak > 0 && (
            <span className="num tabular-nums text-[11px] text-muted-foreground">
              ທອນ {formatLak(String(totalChangeLak))} ກີບ
            </span>
          )}
        </div>
      )}
    </TableCell>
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
    <section className="space-y-2.5 rounded-xl border border-border bg-secondary/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
          <span className="shrink-0 text-[var(--gold-icon)]" aria-hidden="true">
            {icon}
          </span>
          <h3>{title}</h3>
        </div>
        {meta && <div className="num tabular-nums text-xs text-muted-foreground">{meta}</div>}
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
      ? 'border-[var(--gold)]/40 bg-accent/60'
      : 'border-border bg-card';
  const valueTone =
    tone === 'gold'
      ? 'text-[var(--gold-text)]'
      : tone === 'success'
        ? 'text-[var(--success)]'
        : tone === 'danger'
          ? 'text-[var(--danger)]'
          : tone === 'warning'
            ? 'text-[var(--warning)]'
            : 'text-foreground';

  return (
    <div className={`rounded-xl border p-3.5 shadow-sm ${containerTone}`}>
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <div className={`num tabular-nums mt-1 text-base font-bold sm:text-lg ${valueTone}`}>{value}</div>
      {sub && <div className="num tabular-nums mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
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
      <div className="rounded-xl border border-border bg-secondary/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="gold" className="font-semibold">
              {MODULE_LABEL[moduleType]}
            </Badge>
            {subBadges}
            {isRefreshing && (
              <span className="text-[11px] text-muted-foreground">ກຳລັງໂຫຼດຂໍ້ມູນລະອຽດ...</span>
            )}
          </div>
          <Badge variant={statusBadgeVariant(status)}>{statusLabelFor(moduleType, status)}</Badge>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-muted-foreground">ເບີໂທລູກຄ້າ</div>
            <div className="num tabular-nums mt-0.5 text-sm font-semibold text-foreground">{customerPhone}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">ນ້ຳໜັກ / ຈຳນວນ</div>
            <div className="num tabular-nums mt-0.5 text-sm font-semibold text-foreground">{weightPrimary}</div>
            {weightSub && <div className="num tabular-nums text-[11px] text-muted-foreground">{weightSub}</div>}
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">ຜູ້ສ້າງລາຍການ</div>
            <div className="mt-0.5 text-xs font-semibold text-foreground">{createdBy || '—'}</div>
            <div className="num tabular-nums text-[11px] text-muted-foreground">{formatDateTime(createdAt)}</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">
              {status === 'REJECTED' ? 'ຜູ້ປະຕິເສດ' : 'ຜູ້ Approve'}
            </div>
            <div className="mt-0.5 text-xs font-semibold text-foreground">
              {status === 'PENDING' ? 'ລໍຖ້າອະນຸມັດ' : approvedBy || '—'}
            </div>
            <div className="num tabular-nums text-[11px] text-muted-foreground">
              {approvedAt ? formatDateTime(approvedAt) : status === 'PENDING' ? 'ຍັງບໍ່ທັນກວດ' : '—'}
            </div>
            {confirmedAt && (
              <div className="num tabular-nums text-[11px] text-[var(--success)]">
                ຢືນຢັນ: {formatDateTime(confirmedAt)}
              </div>
            )}
            {settledAt && (
              <div className="num tabular-nums text-[11px] text-[var(--success)]">
                ຊຳລະຄົບ: {formatDateTime(settledAt)}
              </div>
            )}
          </div>
        </div>
      </div>

      {rejectReason && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">
            ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{rejectReason}</b>
          </AlertDescription>
        </Alert>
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
      icon={<CreditCard className="h-4 w-4" />}
    >
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table className="text-xs">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-9">#</TableHead>
              {showKind && <TableHead>ປະເພດ</TableHead>}
              <TableHead>ຮູບແບບ / ທະນາຄານ</TableHead>
              <TableHead>ສະກຸນ</TableHead>
              <TableHead className="text-right">ຈຳນວນ</TableHead>
              {showRate && <TableHead className="text-right">ອັດຕາ (Rate)</TableHead>}
              <TableHead className="text-right">= LAK</TableHead>
              <TableHead className="text-right">ເງິນທອນ (LAK)</TableHead>
              {showDate && <TableHead>ວັນທີ</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {legs.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6 + (showKind ? 1 : 0) + (showRate ? 1 : 0) + (showDate ? 1 : 0)}
                  className="py-4 text-center text-muted-foreground"
                >
                  {emptyText}
                </TableCell>
              </TableRow>
            ) : (
              legs.map((leg, idx) => (
                <TableRow key={leg.id}>
                  <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                  {showKind && <TableCell className="font-medium text-foreground">{leg.label ?? '—'}</TableCell>}
                  <TableCell>
                    <span className="font-medium text-foreground">
                      {leg.method === 'CASH' ? 'ເງິນສົດ' : 'ໂອນຜ່ານທະນາຄານ'}
                    </span>
                    {leg.method === 'BANK' && leg.bankName && (
                      <span className="text-muted-foreground"> — {leg.bankName}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      {leg.currency}
                    </Badge>
                  </TableCell>
                  <TableCell className="num tabular-nums text-right font-medium text-foreground">
                    {formatByCurrency(leg.amount, leg.currency)}
                  </TableCell>
                  {showRate && (
                    <TableCell className="num tabular-nums text-right text-muted-foreground">
                      {leg.currency === 'LAK' || !leg.rate ? '1' : formatRate(leg.rate)}
                    </TableCell>
                  )}
                  <TableCell className="num tabular-nums text-right font-medium text-foreground">
                    {leg.amountLak ? formatLak(leg.amountLak) : leg.currency === 'LAK' ? formatLak(leg.amount) : '—'}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right">
                    {Number(leg.changeLak ?? 0) > 0 ? (
                      <span className="font-medium text-[var(--warning)]">{formatLak(leg.changeLak)}</span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </TableCell>
                  {showDate && (
                    <TableCell className="num tabular-nums whitespace-nowrap text-muted-foreground">
                      {leg.createdAt ? formatDateTime(leg.createdAt) : '—'}
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
          {legs.length > 0 && (
            <TableFooter>
              <TableRow className="font-semibold text-foreground hover:bg-transparent">
                <TableCell colSpan={4 + (showKind ? 1 : 0) + (showRate ? 1 : 0)}>
                  ລວມທັງໝົດ
                </TableCell>
                <TableCell className="num tabular-nums text-right">{formatLak(totalLak)} LAK</TableCell>
                <TableCell className="num tabular-nums text-right">{formatLak(totalChangeLak)} LAK</TableCell>
                {showDate && <TableCell />}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </SectionCard>
  );
}

const GoldSectionIcon = <Gem className="h-4 w-4" />;
const BoxSectionIcon = <Package className="h-4 w-4" />;
const RemainingSectionIcon = <PlusCircle className="h-4 w-4" />;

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
                <Badge variant={goldSource === 'OTHER_SHOP' ? 'warning' : 'secondary'}>
                  {goldSource === 'OTHER_SHOP' ? 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)' : 'ຄຳຮ້ານ KPV'}
                </Badge>
              )}
              {goldPercent && Number(goldPercent) > 0 && (
                <Badge variant="secondary" className="num tabular-nums">
                  {formatWeight(goldPercent)}%
                </Badge>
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
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table className="text-xs">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-9">#</TableHead>
                  <TableHead>ປະເພດ / ລາຍການຄຳ</TableHead>
                  <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                  <TableHead className="text-right">ຈຳນວນ</TableHead>
                  <TableHead className="text-right">ລວມ (g)</TableHead>
                  <TableHead className="text-right">% ຄຳ</TableHead>
                  <TableHead className="text-right">
                    {isOtherShop ? 'ລາຄາອ້າງອີງ (1 ບາດ)' : 'ລາຄາໜ້າຮ້ານ/ຊິ້ນ'}
                  </TableHead>
                  <TableHead className="text-right">ຄ່າຫັກລວມ</TableHead>
                  <TableHead className="text-right">ຕ້ອງຈ່າຍ (LAK)</TableHead>
                  <TableHead>ສູດ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fallbackLines.map((line, idx) => {
                  const rowQty = line.quantity || 1;
                  const rowWeightTotal = dec(line.weightG).mul(rowQty);
                  const rowDeductionTotal = dec(line.deduction ?? 0).mul(rowQty);
                  return (
                    <TableRow key={line.id}>
                      <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">
                          {line.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                        </div>
                        {line.goldItem?.nameLo && (
                          <div className="text-[11px] text-muted-foreground">{line.goldItem.nameLo}</div>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(line.weightG)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{rowQty}</TableCell>
                      <TableCell className="num tabular-nums text-right font-medium text-foreground">
                        {formatWeight(rowWeightTotal)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {line.goldPercent ? `${formatWeight(line.goldPercent)}%` : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {line.shopBuybackPrice ? formatLak(line.shopBuybackPrice) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {rowDeductionTotal.gt(0) ? (
                          <span className="text-[var(--danger)]">−{formatLak(rowDeductionTotal)}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold text-foreground">
                        {line.payableAmount ? formatLak(line.payableAmount) : '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{line.branch ?? '—'}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter>
                <TableRow className="font-semibold text-foreground hover:bg-transparent">
                  <TableCell colSpan={3}>ລວມທັງໝົດ</TableCell>
                  <TableCell className="num tabular-nums text-right">{qty}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatWeight(weightG)} g</TableCell>
                  <TableCell className="text-right">—</TableCell>
                  <TableCell className="text-right">—</TableCell>
                  <TableCell className="num tabular-nums text-right">
                    {totalDeductionDec.gt(0) ? `−${formatLak(totalDeductionDec)}` : '0'}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right text-[var(--gold-text)]">
                    {formatLak(payableStr)}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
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
                <Badge variant="secondary">
                  {EXCHANGE_TYPE_LABEL[txnType] ?? txnType}
                </Badge>
              )}
              {shapeCondition && (
                <Badge variant={shapeCondition === 'DAMAGED' ? 'warning' : 'outline'}>
                  {SHAPE_LABEL[shapeCondition] ?? shapeCondition}
                </Badge>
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
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-secondary/60 p-3 text-xs sm:grid-cols-5">
            <div>
              <span className="block text-[11px] text-muted-foreground">ຄ່າອ່ອນ</span>
              <strong className="num tabular-nums mt-0.5 block font-semibold text-foreground">
                {formatLak(softFee)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted-foreground">ຄ່າຫຍຸບ</span>
              <strong className="num tabular-nums mt-0.5 block font-semibold text-foreground">
                {formatLak(humpTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted-foreground">ຄ່າປ່ຽນຄຳແທ່ງ</span>
              <strong className="num tabular-nums mt-0.5 block font-semibold text-foreground">
                {formatLak(barTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted-foreground">ຄ່າລາຍ</span>
              <strong className="num tabular-nums mt-0.5 block font-semibold text-foreground">
                {formatLak(patternTotal)} LAK
              </strong>
            </div>
            <div>
              <span className="block text-[11px] text-muted-foreground">ມູນຄ່າຄຳເກົ່າຄົງເຫຼືອ</span>
              <strong className="num tabular-nums mt-0.5 block font-semibold text-[var(--gold-text)]">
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
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-9">#</TableHead>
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
                  {oldLines.map((l, idx) => {
                    const stdW = l.standardWeightG ?? l.weightG;
                    const rowActual = dec(l.weightG).mul(l.quantity || 1);
                    const rowStd = dec(stdW).mul(l.quantity || 1);
                    return (
                      <TableRow key={l.id}>
                        <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="font-medium text-foreground">
                          {l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                        </TableCell>
                        <TableCell>{l.goldItem?.nameLo ?? '—'}</TableCell>
                        <TableCell className="num tabular-nums text-right">{formatWeight(l.weightG)}</TableCell>
                        <TableCell className="num tabular-nums text-right">{formatWeight(stdW)}</TableCell>
                        <TableCell className="num tabular-nums text-right">{l.quantity}</TableCell>
                        <TableCell className="num tabular-nums text-right font-medium text-foreground">
                          {formatWeight(rowActual)}
                        </TableCell>
                        <TableCell className="num tabular-nums text-right font-medium text-foreground">
                          {formatWeight(rowStd)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
                <TableFooter>
                  <TableRow className="font-semibold text-foreground hover:bg-transparent">
                    <TableCell colSpan={5}>ລວມຄຳເກົ່າ</TableCell>
                    <TableCell className="num tabular-nums text-right">{oldSum.qty}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatWeight(oldSum.weight)} g</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatWeight(oldStdTotal)} g</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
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
              <div className="space-y-1.5 rounded-lg border border-border bg-secondary/60 p-3 text-xs">
                {hist.lines.map((l) => (
                  <div key={l.id} className="flex justify-between gap-2">
                    <span>
                      {l.label}{' '}
                      <span className="num tabular-nums text-muted-foreground">
                        ({formatWeight(l.weightG)} g × {l.quantity})
                      </span>
                    </span>
                    {l.amountLak !== null && (
                      <span className="num tabular-nums font-medium">{formatLak(l.amountLak)} LAK</span>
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
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-9">#</TableHead>
                    <TableHead>ລາຍການ (SKU)</TableHead>
                    <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                    <TableHead className="text-right">ຈຳນວນ</TableHead>
                    <TableHead className="text-right">ລວມ (g)</TableHead>
                    <TableHead className="text-right">ຄ່າຫຍຸບ</TableHead>
                    <TableHead className="text-right">ຄ່າປ່ຽນແທ່ງ</TableHead>
                    <TableHead className="text-right">ຄ່າລາຍ</TableHead>
                    <TableHead className="text-right">ລວມຄ່າປ່ຽນ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {newLines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="py-4 text-center text-muted-foreground">
                        ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)
                      </TableCell>
                    </TableRow>
                  ) : (
                    newLines.map((l, idx) => {
                      const rowW = dec(l.weightG).mul(l.quantity || 1);
                      const rHump = dec(l.humpFee ?? 0).mul(l.quantity || 1);
                      const rBar = dec(l.barConvertFee ?? 0).mul(l.quantity || 1);
                      const rPattern = dec(l.patternFee ?? 0).mul(l.quantity || 1);
                      const rTotal = rHump.plus(rBar).plus(rPattern);
                      return (
                        <TableRow key={l.id}>
                          <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                          <TableCell className="font-medium text-foreground">
                            {l.goldSku?.fullSkuName ?? 'ຄຳໃໝ່'}
                          </TableCell>
                          <TableCell>{l.cabinet?.nameLo ?? '—'}</TableCell>
                          <TableCell className="num tabular-nums text-right">{formatWeight(l.weightG)}</TableCell>
                          <TableCell className="num tabular-nums text-right">{l.quantity}</TableCell>
                          <TableCell className="num tabular-nums text-right font-medium text-foreground">
                            {formatWeight(rowW)}
                          </TableCell>
                          <TableCell className="num tabular-nums text-right">{formatLak(rHump)}</TableCell>
                          <TableCell className="num tabular-nums text-right">{formatLak(rBar)}</TableCell>
                          <TableCell className="num tabular-nums text-right">{formatLak(rPattern)}</TableCell>
                          <TableCell className="num tabular-nums text-right font-medium text-foreground">
                            {formatLak(rTotal)}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
                {newLines.length > 0 && (
                  <TableFooter>
                    <TableRow className="font-semibold text-foreground hover:bg-transparent">
                      <TableCell colSpan={4}>ລວມຄຳໃໝ່</TableCell>
                      <TableCell className="num tabular-nums text-right">{newSum.qty}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(newSum.weight)} g</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(humpTotal)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(barTotal)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(patternTotal)}</TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {formatLak(humpTotal.plus(barTotal).plus(patternTotal))} LAK
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          </SectionCard>
        )}

        {remainingLines.length > 0 && (
          <SectionCard
            title="ຄຳເກົ່າຄົງເຫຼືອ"
            meta={`${remainingLines.length} ແຖວ · ${formatWeight(remSum.weight)} g`}
            icon={RemainingSectionIcon}
          >
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-9">#</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                    <TableHead className="text-right">ຈຳນວນ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                    <TableHead className="text-right">ມູນຄ່າຊື້ຄືນ (LAK)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {remainingLines.map((l, idx) => (
                    <TableRow key={l.id}>
                      <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(l.weightG)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{l.quantity}</TableCell>
                      <TableCell className="num tabular-nums text-right font-medium text-foreground">
                        {formatWeight(dec(l.weightG).mul(l.quantity || 1))}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-medium text-[var(--gold-text)]">
                        {l.shopBuybackPrice ? formatLak(l.shopBuybackPrice) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="font-semibold text-foreground hover:bg-transparent">
                    <TableCell colSpan={2}>ລວມຄຳເກົ່າຄົງເຫຼືອ</TableCell>
                    <TableCell className="num tabular-nums text-right">{remSum.qty}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatWeight(remSum.weight)} g</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--gold-text)]">
                      {formatLak(remValueTotal)} LAK
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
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
            <Badge variant="success">ຊຳລະຄົບແລ້ວ</Badge>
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
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-9">#</TableHead>
                <TableHead>ລາຍການຄຳ</TableHead>
                <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                <TableHead className="text-right">ຈຳນວນ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                <TableHead className="text-right">ຄ່າລາຍລວມ (LAK)</TableHead>
                <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {creditLines.map((l, idx) => {
                const rowQty = l.quantity || 1;
                const rowWeightTotal = dec(l.weightG).mul(rowQty);
                const rowPatternTotal = dec(l.patternFee).mul(rowQty);
                return (
                  <TableRow key={l.id}>
                    <TableCell className="num tabular-nums text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="font-medium text-foreground">{l.name}</TableCell>
                    <TableCell>{l.cabinet ?? '—'}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatWeight(l.weightG)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{rowQty}</TableCell>
                    <TableCell className="num tabular-nums text-right font-medium text-foreground">
                      {formatWeight(rowWeightTotal)}
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">
                      {rowPatternTotal.gt(0) ? formatLak(rowPatternTotal) : '0'}
                    </TableCell>
                    <TableCell className="num tabular-nums sell-price text-right font-semibold">
                      {formatLak(l.sellPrice)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="font-semibold text-foreground hover:bg-transparent">
                <TableCell colSpan={4}>ລວມທັງໝົດ</TableCell>
                <TableCell className="num tabular-nums text-right">{qty}</TableCell>
                <TableCell className="num tabular-nums text-right">{formatWeight(weightG)} g</TableCell>
                <TableCell className="num tabular-nums text-right">{formatLak(patternFee)}</TableCell>
                <TableCell className="num tabular-nums sell-price text-right">{formatLak(sellPrice)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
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
