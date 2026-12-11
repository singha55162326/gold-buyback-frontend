'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { dec } from '@kpv/domain';
import {
  formatByCurrency,
  formatDate,
  formatInt,
  formatLak,
  formatRate,
  formatWeight,
  gramsToBaht,
} from '@/lib/format';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type {
  CurrencyAmounts,
  CurrencyCode,
  DashboardFinanceSummary,
  DashboardGoldSummary,
  PriceBoard,
  Rates,
  Wac,
} from './dashboard-types';
import { ArrowUpRightIcon, TrendDownIcon, TrendUpIcon } from './dashboard-icons';

const CURRENCIES: readonly CurrencyCode[] = ['LAK', 'THB', 'USD'];
const CURRENCY_META: Record<CurrencyCode, { symbol: string; labelLo: string }> = {
  LAK: { symbol: '₭', labelLo: 'ກີບ' },
  THB: { symbol: '฿', labelLo: 'ບາດ' },
  USD: { symbol: '$', labelLo: 'ໂດລາ' },
};

export type ZoneTone = 'amber' | 'info' | 'gold' | 'emerald';

const ZONE_TONE_STYLES: Record<
  ZoneTone,
  {
    accentBar: string;
    iconBox: string;
    badge: string;
    panelBorder: string;
  }
> = {
  amber: {
    accentBar: 'bg-primary/80',
    iconBox: 'border-primary/20 bg-primary/10 text-primary',
    badge: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]',
    panelBorder: 'border-[var(--warning-border)]',
  },
  info: {
    accentBar: 'bg-[var(--info-dot)]',
    iconBox: 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]',
    badge: 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]',
    panelBorder: 'border-[var(--info-border)]',
  },
  gold: {
    accentBar: 'bg-[var(--gold)]',
    iconBox: 'border-[var(--gold)]/30 bg-accent text-[var(--gold-text)]',
    badge: 'border-[var(--gold)]/35 bg-accent text-[var(--gold-text)]',
    panelBorder: 'border-border',
  },
  emerald: {
    accentBar: 'bg-[var(--success-dot)]',
    iconBox: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]',
    badge: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]',
    panelBorder: 'border-[var(--success-border)]',
  },
};

function isNegativeDecimal(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return dec(value).lt(0);
  } catch {
    return false;
  }
}

function isPositiveDecimal(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return dec(value).gt(0);
  } catch {
    return false;
  }
}

/* ============================================================================
 * 1. COMPACT MARKET TICKER BAR (Gold Price · THB/USD Rates · WAC)
 * ============================================================================ */

export function MarketTickerBar({
  board,
  rates,
  wac,
  seesGold,
}: {
  board?: PriceBoard;
  rates?: Rates;
  wac?: Wac;
  seesGold: boolean;
}) {
  return (
    <Card
      data-fade
      className="flex flex-col divide-y divide-border overflow-hidden rounded-xl lg:flex-row lg:items-stretch lg:divide-x lg:divide-y-0"
      aria-label="ລາຄາຄຳ ແລະ ອັດຕາແລກປ່ຽນປະຈຸບັນ"
    >
      {/* 1. Gold 1 Baht Sell Price */}
      <Link
        href="/admin/products"
        className="group flex flex-1 cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-secondary/60"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
            <span>ລາຄາຂາຍ 1 ບາດ</span>
          </div>
          <div className="num mt-0.5 text-base font-bold tabular-nums text-[var(--gold-text)]">
            {board ? `${formatLak(board.price1Baht)} ₭` : '—'}
          </div>
        </div>
        <span className="num shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {board ? formatDate(board.effectiveAt) : 'ຍັງບໍ່ໄດ້ຕັ້ງ'}
        </span>
      </Link>

      {/* 2. THB Rate */}
      <Link
        href="/admin/rates"
        className="flex flex-1 cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-secondary/60"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-muted-foreground">THB (Sell / Buyback)</div>
          <div className="num mt-0.5 text-sm font-semibold tabular-nums text-foreground">
            {rates ? (
              <>
                <span>{formatRate(rates.thbSellRate)}</span>
                <span className="mx-1.5 text-muted-foreground">/</span>
                <span className="text-muted-foreground">{formatRate(rates.thbBuybackRate)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>
        <Badge variant="secondary" className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium">
          THB
        </Badge>
      </Link>

      {/* 3. USD Rate */}
      <Link
        href="/admin/rates"
        className="flex flex-1 cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-secondary/60"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-muted-foreground">USD (Sell / Buyback)</div>
          <div className="num mt-0.5 text-sm font-semibold tabular-nums text-foreground">
            {rates ? (
              <>
                <span>{formatRate(rates.usdSellRate)}</span>
                <span className="mx-1.5 text-muted-foreground">/</span>
                <span className="text-muted-foreground">{formatRate(rates.usdBuybackRate)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>
        <Badge variant="secondary" className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium">
          USD
        </Badge>
      </Link>

      {/* 4. WAC or Buyback 1 Baht */}
      {seesGold ? (
        <Link
          href="/ledger/wac"
          className="flex flex-1 cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-secondary/60"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground">WAC ລາຄາ/ບາດ</div>
            <div className="num mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {wac ? `${formatLak(wac.pricePerBaht)} ₭` : '—'}
            </div>
          </div>
          {wac && (
            <span className="num shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {formatWeight(wac.totalWeightG)} g
            </span>
          )}
        </Link>
      ) : (
        <div className="flex flex-1 items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground">ຮູບປະພັນ 1 ບາດ ຊື້ຄືນ</div>
            <div className="num mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {board ? `${formatLak(board.lines[0]?.buybackPrice ?? '0')} ₭` : '—'}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ============================================================================
 * 2. COLOR-CODED ZONE CONTAINER PANEL
 * ============================================================================ */

export function DashboardZonePanel({
  tone,
  flowType,
  icon,
  title,
  subtitle,
  metaBadge,
  children,
}: {
  tone: ZoneTone;
  flowType: 'FLOW' | 'BALANCE' | 'MIXED';
  icon: ReactNode;
  title: string;
  subtitle?: string;
  metaBadge?: string;
  children: ReactNode;
}) {
  const s = ZONE_TONE_STYLES[tone];
  const flowLabel =
    flowType === 'FLOW'
      ? 'ຍອດປະຈຳວັນ · FLOW'
      : flowType === 'BALANCE'
        ? 'ຍອດຄົງເຫຼືອ · BALANCE'
        : 'ສະພາບຄ່ອງ · BALANCE & FLOW';

  return (
    <section
      className="relative space-y-4 overflow-hidden rounded-2xl border border-border bg-secondary/50 p-4 sm:p-5"
      aria-label={title}
    >
      {/* Distinct top semantic bar so every zone is recognizable at a glance */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] ${s.accentBar}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${s.iconBox}`}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-snug text-foreground">{title}</h2>
            {subtitle && <p className="text-xs leading-snug text-muted-foreground">{subtitle}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide ${s.badge}`}
          >
            {flowLabel}
          </span>
          {metaBadge && (
            <Badge variant="outline" className="num bg-card text-[11px] font-medium tabular-nums text-muted-foreground">
              {metaBadge}
            </Badge>
          )}
        </div>
      </div>

      {children}
    </section>
  );
}

/* ============================================================================
 * 3. ZONE 1: COUNTER OPERATION STATEMENT CARD (*Buyback, *ປ່ຽນເປັນເງິນ, *ສິນເຊື່ອ)
 *    Clean horizontal Key-Value rows so big LAK figures NEVER truncate!
 * ============================================================================ */

export function CounterStatementCard({
  title,
  href,
  icon,
  headlineLabel,
  headlineValueLak,
  billCount,
  rows,
  formulaHint,
}: {
  title: string;
  href: string;
  icon: ReactNode;
  headlineLabel: string;
  headlineValueLak: string;
  billCount: number;
  rows: Array<{
    label: string;
    value: string;
    unit?: string;
    emphasis?: 'gold' | 'warning' | 'default';
  }>;
  formulaHint?: string;
}) {
  const negative = isNegativeDecimal(headlineValueLak);
  const formattedHeadline = formatLak(headlineValueLak);

  return (
    <Link
      href={href}
      data-fade
      className="group relative flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-colors duration-150 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Left Crimson/Amber accent bar */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-primary/75"
      />

      <div className="space-y-4">
        {/* Card header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">{title}</div>
              <div className="text-[11px] text-muted-foreground">{headlineLabel}</div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="warning" className="num font-semibold tabular-nums">
              {formatInt(billCount)} ບິນ
            </Badge>
            <ArrowUpRightIcon className="h-4 w-4 text-muted-foreground transition-colors duration-150 group-hover:text-primary" />
          </div>
        </div>

        {/* Big Headline LAK Figure — full width, never truncated */}
        <div className="rounded-xl border border-border bg-secondary/60 px-3.5 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span
              title={`${formattedHeadline} LAK`}
              className={`num text-2xl font-bold tracking-tight tabular-nums ${
                negative ? 'text-[var(--danger)]' : 'text-foreground'
              }`}
            >
              {formattedHeadline}
            </span>
            <span className="text-xs font-semibold text-primary">LAK</span>
          </div>
        </div>

        {/* Clean full-width Key-Value breakdown rows */}
        <div className="divide-y divide-[var(--row-line)]">
          {rows.map((r) => {
            const valTone =
              r.emphasis === 'gold'
                ? 'text-[var(--gold-text)] font-bold'
                : r.emphasis === 'warning'
                  ? 'text-[var(--warning)] font-bold'
                  : 'text-foreground font-semibold';
            return (
              <div
                key={r.label}
                className="flex items-baseline justify-between gap-3 py-2 text-xs"
              >
                <span className="shrink-0 text-muted-foreground">{r.label}</span>
                <span
                  className={`num text-right text-[13.5px] tabular-nums ${valTone}`}
                  title={r.unit ? `${r.value} ${r.unit}` : r.value}
                >
                  {r.value}
                  {r.unit && (
                    <span className="ml-1 text-[11px] font-normal text-muted-foreground">{r.unit}</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {formulaHint && (
        <p className="mt-3 border-t border-[var(--row-line)] pt-2.5 text-[11px] leading-snug text-muted-foreground">
          {formulaHint}
        </p>
      )}
    </Link>
  );
}

/* ============================================================================
 * 4. ZONE 2: HYBRID LIQUIDITY HERO + 3-CURRENCY LEDGER MATRIX
 *    - Wide COH Cash Hero + Daily Income/Expense Flow Card
 *    - Full-width aligned LAK | THB | USD Liquidity Matrix
 * ============================================================================ */

export function CohCashHeroCard({
  cohCash,
  totalCashAndBank,
  icon,
}: {
  cohCash: CurrencyAmounts;
  totalCashAndBank: CurrencyAmounts;
  icon: ReactNode;
}) {
  const lakNeg = isNegativeDecimal(cohCash.LAK);

  return (
    <Link
      href="/ledger/coh"
      data-fade
      className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[var(--info-border)] bg-card p-5 text-card-foreground shadow-sm transition-colors duration-150 hover:border-[var(--info)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--info-dot)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-foreground">COH Cash (ຍອດເງິນສຸດທິ)</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Cash + Bank − AP + AR − Advance
              </div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-[var(--info)]" />
        </div>

        {/* Big LAK Hero Readout */}
        <div className="rounded-xl border border-border bg-secondary/60 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="info" className="rounded-md px-2 py-0.5 text-[11px] font-semibold">
              LAK ₭
            </Badge>
            <span className="text-[11px] text-muted-foreground">
              Cash+Bank: <span className="num font-medium tabular-nums text-foreground">{formatLak(totalCashAndBank.LAK)}</span>
            </span>
          </div>
          <div
            className={`num mt-1.5 text-2xl font-bold tracking-tight tabular-nums sm:text-[26px] ${
              lakNeg ? 'text-[var(--danger)]' : 'text-[var(--info)]'
            }`}
          >
            {formatLak(cohCash.LAK)} <span className="text-sm font-medium text-muted-foreground">LAK</span>
          </div>
        </div>

        {/* THB & USD spacious side-by-side */}
        <div className="grid grid-cols-2 gap-3">
          {(['THB', 'USD'] as const).map((cur) => {
            const val = cohCash[cur] ?? '0';
            const neg = isNegativeDecimal(val);
            return (
              <div key={cur} className="rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                  <span className="font-semibold text-[var(--info)]">{cur}</span>
                  <span>{CURRENCY_META[cur].symbol}</span>
                </div>
                <div
                  className={`num mt-1 text-lg font-bold tabular-nums ${
                    neg ? 'text-[var(--danger)]' : 'text-foreground'
                  }`}
                >
                  {formatByCurrency(val, cur)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Link>
  );
}

/** #4 Daily Income vs Expense Flow card with spacious aligned LAK / THB / USD columns. */
export function DailyIncomeExpenseCard({
  income,
  expense,
  incomeCount,
  expenseCount,
  dateLabel,
}: {
  income: CurrencyAmounts;
  expense: CurrencyAmounts;
  incomeCount: number;
  expenseCount: number;
  dateLabel: string;
}) {
  return (
    <Link
      href="/fc/income-expense"
      data-fade
      className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-colors duration-150 hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                ລວມລາຍຮັບ / ລວມລາຍຈ່າຍ
              </span>
              <Badge variant="warning" className="px-2 py-0 text-[10px] font-semibold">
                FLOW · {dateLabel}
              </Badge>
            </div>
            <div className="text-[11px] text-muted-foreground">
              ລາຍຮັບ {formatInt(incomeCount)} ລາຍການ · ລາຍຈ່າຍ {formatInt(expenseCount)} ລາຍການ
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-primary" />
        </div>

        {/* Clean 2-column comparison inside wide card (LAK, THB, USD) */}
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Income */}
          <div className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                <TrendUpIcon className="h-3.5 w-3.5" />
                TOTAL ລວມລາຍຮັບ
              </span>
              <span className="num text-[11px] tabular-nums text-muted-foreground">{formatInt(incomeCount)}</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => (
                <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">{cur}</span>
                  <span className="num text-right text-sm font-bold tabular-nums text-[var(--success)]">
                    {formatByCurrency(income[cur] ?? '0', cur)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Expense */}
          <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--danger)]">
                <TrendDownIcon className="h-3.5 w-3.5" />
                TOTAL ລວມລາຍຈ່າຍ
              </span>
              <span className="num text-[11px] tabular-nums text-muted-foreground">{formatInt(expenseCount)}</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => (
                <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">{cur}</span>
                  <span className="num text-right text-sm font-bold tabular-nums text-[var(--danger)]">
                    {formatByCurrency(expense[cur] ?? '0', cur)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

interface MatrixRowDef {
  key: string;
  label: string;
  sub: string;
  href: string;
  sign: '+' | '−' | '=';
  tone: 'info' | 'subtotal' | 'danger' | 'success' | 'warning' | 'final';
  amounts: CurrencyAmounts;
}

/**
 * Unified 3-Currency Financial Liquidity Matrix:
 *   TOTAL CASH (+)
 *   TOTAL BANK (+)
 *   = TOTAL CASH + BANK
 *   TOTAL AP Cash (−)
 *   TOTAL AR Cash (+)
 *   TOTAL Advance (−)
 *   = COH Cash
 */
export function LiquidityLedgerMatrix({ finance }: { finance: DashboardFinanceSummary }) {
  const rows: MatrixRowDef[] = [
    {
      key: 'cash',
      label: 'TOTAL CASH',
      sub: 'ເງິນສົດໃນຮ້ານ + ກະເປົ໋າເປີດກະ',
      href: '/fc/cash',
      sign: '+',
      tone: 'info',
      amounts: finance.totalCash,
    },
    {
      key: 'bank',
      label: 'TOTAL BANK',
      sub: `ລວມເງິນທຸກທະນາຄານ (${finance.bankCount} ບັນຊີ)`,
      href: '/fc/bank',
      sign: '+',
      tone: 'info',
      amounts: finance.totalBank,
    },
    {
      key: 'cash_bank',
      label: 'TOTAL CASH + BANK',
      sub: 'ລວມເງິນສົດ ແລະ ທະນາຄານທັງໝົດ',
      href: '/ledger/coh',
      sign: '=',
      tone: 'subtotal',
      amounts: finance.totalCashAndBank,
    },
    {
      key: 'ap_cash',
      label: 'TOTAL AP (Cash)',
      sub: 'ໜີ້ຕ້ອງສົ່ງເງິນສົດ',
      href: '/ledger/ap-cash',
      sign: '−',
      tone: 'danger',
      amounts: finance.apCash,
    },
    {
      key: 'ar_cash',
      label: 'TOTAL AR (Cash)',
      sub: 'ໜີ້ຕ້ອງຮັບເງິນສົດ',
      href: '/ledger/ar-cash',
      sign: '+',
      tone: 'success',
      amounts: finance.arCash,
    },
    {
      key: 'advance',
      label: 'TOTAL Advance',
      sub: 'ເງິນມັດຈຳ Order ຄົງຄ້າງ',
      href: '/fc/advance',
      sign: '−',
      tone: 'warning',
      amounts: finance.advance,
    },
    {
      key: 'coh_cash',
      label: 'COH Cash',
      sub: 'Cash + Bank − AP + AR − Advance',
      href: '/ledger/coh',
      sign: '=',
      tone: 'final',
      amounts: finance.cohCash,
    },
  ];

  const signPillClass = (tone: MatrixRowDef['tone']) => {
    switch (tone) {
      case 'info':
        return 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]';
      case 'subtotal':
        return 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]';
      case 'danger':
        return 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]';
      case 'success':
        return 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]';
      case 'warning':
        return 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]';
      case 'final':
        return 'border-[var(--gold)]/35 bg-accent text-[var(--gold-text)]';
    }
  };

  const amountClass = (tone: MatrixRowDef['tone'], raw: string) => {
    if (isNegativeDecimal(raw)) return 'text-[var(--danger)]';
    switch (tone) {
      case 'danger':
        return 'text-[var(--danger)]';
      case 'success':
        return 'text-[var(--success)]';
      case 'warning':
        return 'text-[var(--warning)]';
      case 'subtotal':
        return 'text-[var(--info)] font-bold';
      case 'final':
        return 'text-[var(--gold-text)] font-bold';
      default:
        return 'text-foreground';
    }
  };

  return (
    <Card data-fade className="h-full overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h3 className="text-xs font-semibold text-[var(--info)]">
            ຕາຕະລາງແຈກແຈງສະພາບຄ່ອງ 3 ສະກຸນເງິນ (Liquidity Breakdown Matrix)
          </h3>
          <p className="text-[11px] text-muted-foreground">
            ຄລິກແຕ່ລະແຖວເພື່ອເປີດເບິ່ງລາຍລະອຽດຂອງ Module ນັ້ນ · ຕົວເລກຈັດຖັນຕົງກັນທັງ LAK, THB, USD
          </p>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0 text-primary hover:text-primary">
          <Link href="/ledger/coh">ເປີດໜ້າ COH →</Link>
        </Button>
      </div>

      <div tabIndex={0} role="region" aria-label="ຕາຕະລາງແຈກແຈງສະພາບຄ່ອງ 3 ສະກຸນເງິນ">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[210px]">ລາຍການ</TableHead>
              <TableHead className="min-w-[160px] text-right">LAK (₭)</TableHead>
              <TableHead className="min-w-[130px] text-right">THB (฿)</TableHead>
              <TableHead className="min-w-[120px] text-right">USD ($)</TableHead>
              <TableHead className="w-10 text-right">
                <span className="sr-only">ລິ້ງ</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const isSubtotal = row.tone === 'subtotal';
              const isFinal = row.tone === 'final';
              const rowBg = isFinal
                ? 'bg-accent/70 hover:bg-accent'
                : isSubtotal
                  ? 'bg-[var(--info-bg)]/70'
                  : '';

              return (
                <TableRow key={row.key} className={rowBg}>
                  <TableCell>
                    <Link
                      href={row.href}
                      className="group/row flex cursor-pointer items-center gap-2.5"
                    >
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${signPillClass(row.tone)}`}
                        aria-hidden="true"
                      >
                        {row.sign}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm leading-snug group-hover/row:underline ${
                            isFinal
                              ? 'font-bold text-[var(--gold-text)]'
                              : isSubtotal
                                ? 'font-bold text-[var(--info)]'
                                : 'font-semibold text-foreground'
                          }`}
                        >
                          {row.label}
                        </div>
                        <div className="text-[11px] leading-snug text-muted-foreground">{row.sub}</div>
                      </div>
                    </Link>
                  </TableCell>

                  {CURRENCIES.map((cur) => {
                    const raw = row.amounts[cur] ?? '0';
                    const formatted = formatByCurrency(raw, cur);
                    return (
                      <TableCell
                        key={cur}
                        className={`num whitespace-nowrap text-right tabular-nums ${
                          isFinal || isSubtotal ? 'text-[15px]' : 'text-sm font-medium'
                        } ${amountClass(row.tone, raw)}`}
                      >
                        {formatted}
                      </TableCell>
                    );
                  })}

                  <TableCell className="text-right">
                    <Link
                      href={row.href}
                      aria-label={`ໄປທີ່ ${row.label}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-[var(--gold-text)]"
                    >
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

/* ============================================================================
 * 5. ZONE 3: GOLD POSITION EQUATION CARD + SPACIOUS WEALTH CARD
 * ============================================================================ */

export function GoldPositionEquationCard({
  gold,
  cohGold,
}: {
  gold: DashboardGoldSummary;
  cohGold: { weightG: string; baht: string } | null;
}) {
  const items: Array<{
    key: string;
    sign: '+' | '−' | '=';
    label: string;
    sub: string;
    href: string;
    grams: string;
    baht: string;
    tone: 'gold' | 'danger' | 'success' | 'final';
  }> = [
    {
      key: 'stock_new',
      sign: '+',
      label: 'Stock (NEW)',
      sub: 'GOLD (g) NEW ໃນສາງ',
      href: '/stock/new',
      grams: gold.stockNewG,
      baht: gold.stockNewBaht,
      tone: 'gold',
    },
    {
      key: 'stock_old',
      sign: '+',
      label: 'Stock (OLD)',
      sub: 'GOLD (g) OLD ໃນສາງ',
      href: '/stock/old',
      grams: gold.stockOldG,
      baht: gold.stockOldBaht,
      tone: 'gold',
    },
    {
      key: 'ap_gold',
      sign: '−',
      label: 'AP (GOLD)',
      sub: 'ໜີ້ຕ້ອງສົ່ງຄຳ (ຍອດສຸດທິ)',
      href: '/ledger/ap-gold',
      grams: gold.apGold.netG,
      baht: gold.apGold.baht,
      tone: 'danger',
    },
    {
      key: 'ar_gold',
      sign: '+',
      label: 'AR (GOLD)',
      sub: 'ໜີ້ຕ້ອງຮັບຄຳ (ຍອດສຸດທິ)',
      href: '/ledger/ar-gold',
      grams: gold.arGold.netG,
      baht: gold.arGold.baht,
      tone: 'success',
    },
    ...(cohGold
      ? [
          {
            key: 'coh_gold',
            sign: '=' as const,
            label: 'COH Gold',
            sub: 'Stock NEW + OLD − AP + AR',
            href: '/ledger/coh',
            grams: cohGold.weightG,
            baht: cohGold.baht,
            tone: 'final' as const,
          },
        ]
      : []),
  ];

  const badgeStyle = (tone: (typeof items)[number]['tone']) => {
    if (tone === 'danger') return 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]';
    if (tone === 'success') return 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]';
    return 'border-[var(--gold)]/35 bg-accent text-[var(--gold-text)]';
  };

  const valStyle = (tone: (typeof items)[number]['tone'], raw: string) => {
    if (isNegativeDecimal(raw)) return 'text-[var(--danger)]';
    if (tone === 'danger') return 'text-[var(--danger)]';
    if (tone === 'success') return 'text-[var(--success)]';
    if (tone === 'final') return 'text-[var(--gold-text)] font-bold';
    return 'text-foreground';
  };

  return (
    <Card data-fade className="h-full overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h3 className="text-xs font-semibold text-[var(--gold-text)]">
            ສົມຜົນຄັງຄຳ (Gold Position & AP/AR Gold)
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Stock (NEW) + Stock (OLD) − AP (GOLD) + AR (GOLD){cohGold ? ' = COH Gold' : ''}
          </p>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0 text-primary hover:text-primary">
          <Link href="/stock/new">ເປີດສາງຄຳ →</Link>
        </Button>
      </div>

      <div tabIndex={0} role="region" aria-label="ສົມຜົນຄັງຄຳ">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ລາຍການຄຳ</TableHead>
              <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
              <TableHead className="text-right">ບາດຄຳ</TableHead>
              <TableHead className="w-9 text-right">
                <span className="sr-only">ລິ້ງ</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const isFinal = item.tone === 'final';
              return (
                <TableRow key={item.key} className={isFinal ? 'bg-accent/70 hover:bg-accent' : ''}>
                  <TableCell>
                    <Link
                      href={item.href}
                      className="group/row flex cursor-pointer items-center gap-2.5"
                    >
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${badgeStyle(item.tone)}`}
                        aria-hidden="true"
                      >
                        {item.sign}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm leading-snug group-hover/row:underline ${
                            isFinal ? 'font-bold text-[var(--gold-text)]' : 'font-semibold text-foreground'
                          }`}
                        >
                          {item.label}
                        </div>
                        <div className="text-[11px] leading-snug text-muted-foreground">{item.sub}</div>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell
                    className={`num whitespace-nowrap text-right tabular-nums ${
                      isFinal ? 'text-[15px]' : 'text-sm font-semibold'
                    } ${valStyle(item.tone, item.grams)}`}
                  >
                    {formatWeight(item.grams)}{' '}
                    <span className="text-[11px] font-normal text-muted-foreground">g</span>
                  </TableCell>
                  <TableCell
                    className={`num whitespace-nowrap text-right tabular-nums ${
                      isFinal ? 'text-[15px]' : 'text-sm font-medium'
                    } ${valStyle(item.tone, item.baht)}`}
                  >
                    {formatWeight(item.baht)}{' '}
                    <span className="text-[11px] font-normal text-muted-foreground">ບາດ</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={item.href}
                      aria-label={`ໄປທີ່ ${item.label}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-[var(--gold-text)]"
                    >
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

/** #13 Spacious Wealth Showcase Card (ຍອດຄຳຍົກມາ, ຍອດຄຳປະຈຸບັນ, ສ່ວນຕ່າງ = ຍົກມາ - ປະຈຸບັນ). */
export function WealthShowcaseCard({
  href,
  icon,
  broughtForwardG,
  currentG,
  differenceG,
}: {
  href: string;
  icon: ReactNode;
  broughtForwardG: string;
  currentG: string;
  differenceG: string;
}) {
  const diffNeg = isNegativeDecimal(differenceG);
  const diffPos = isPositiveDecimal(differenceG);
  const formattedDiff = formatWeight(differenceG);
  const diffTone = diffNeg ? 'text-[var(--danger)]' : diffPos ? 'text-[var(--success)]' : 'text-foreground';
  const diffBoxTone = diffNeg
    ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
    : diffPos
      ? 'border-[var(--success-border)] bg-[var(--success-bg)]'
      : 'border-border bg-secondary/60';

  return (
    <Link
      href={href}
      data-fade
      className="group relative flex h-full cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-colors duration-150 hover:border-[var(--gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--gold)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--gold)]/30 bg-accent text-[var(--gold-text)]">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground">Wealth (ຍອດຄຳລາຍວັນ)</div>
              <div className="text-[11px] text-muted-foreground">ສາງຄຳໃໝ່ + ສາງຄຳເກົ່າ</div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-[var(--gold-text)]" />
        </div>

        {/* Prominent Difference Box */}
        <div className={`rounded-xl border px-4 py-3.5 ${diffBoxTone}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">ສ່ວນຕ່າງ (g)</span>
            <span className="text-[11px] text-muted-foreground">ຍົກມາ − ປະຈຸບັນ</span>
          </div>
          <div className={`num mt-1 flex items-center gap-2 text-2xl font-bold tabular-nums sm:text-[26px] ${diffTone}`}>
            {diffPos && <TrendUpIcon className="h-5 w-5 shrink-0" />}
            {diffNeg && <TrendDownIcon className="h-5 w-5 shrink-0" />}
            <span>
              {diffPos ? `+${formattedDiff}` : formattedDiff}{' '}
              <span className="text-sm font-medium">g</span>
            </span>
          </div>
          <div className="num mt-0.5 text-xs tabular-nums text-muted-foreground">
            ≈ {gramsToBaht(differenceG)} ບາດຄຳ
          </div>
        </div>

        {/* Key-Value Comparison Rows (Brought Forward vs Current) */}
        <div className="divide-y divide-[var(--row-line)] rounded-xl border border-border bg-secondary/60 px-4 py-1">
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <div>
              <div className="text-xs font-medium text-foreground">ຍອດຄຳຍົກມາ (g)</div>
              <div className="text-[11px] text-muted-foreground">ຍອດຕົ້ນມື້</div>
            </div>
            <div className="text-right">
              <div className="num text-base font-semibold tabular-nums text-foreground">
                {formatWeight(broughtForwardG)}{' '}
                <span className="text-xs font-normal text-muted-foreground">g</span>
              </div>
              <div className="num text-[11px] tabular-nums text-muted-foreground">
                {gramsToBaht(broughtForwardG)} ບາດຄຳ
              </div>
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <div>
              <div className="text-xs font-medium text-[var(--gold-text)]">ຍອດຄຳປະຈຸບັນ (g)</div>
              <div className="text-[11px] text-muted-foreground">ຍອດສຸດທິປັດຈຸບັນ</div>
            </div>
            <div className="text-right">
              <div className="num text-base font-bold tabular-nums text-[var(--gold-text)]">
                {formatWeight(currentG)}{' '}
                <span className="text-xs font-normal text-muted-foreground">g</span>
              </div>
              <div className="num text-[11px] tabular-nums text-muted-foreground">
                {gramsToBaht(currentG)} ບາດຄຳ
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-4 border-t border-[var(--row-line)] pt-2.5 text-[11px] text-muted-foreground">
        ສ່ວນຕ່າງ (g) = ຍອດຄຳຍົກມາ (g) − ຍອດຄຳປະຈຸບັນ (g)
      </p>
    </Link>
  );
}

/* ============================================================================
 * 6. ZONE 4: CUSTOMER ACTIVE OBLIGATIONS (AMBER — Order & Advance, ຝາກສິນຄ້າ)
 * ============================================================================ */

export function WideOrderAdvanceCard({
  orders,
  advance,
  icon,
}: {
  orders: { totalWeightG: string; billCount: number };
  advance: CurrencyAmounts;
  icon: ReactNode;
}) {
  return (
    <Card
      data-fade
      className="relative flex flex-col justify-between overflow-hidden rounded-xl p-5"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--warning-dot)]"
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground">TOTAL Order & Advance</div>
              <div className="text-[11px] text-muted-foreground">
                Order ທີ່ກຳລັງດຳເນີນການ ແລະ ຍອດມັດຈຳລູກຄ້າຄົງຄ້າງ
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium">
            <Link
              href="/fc/orders"
              className="inline-flex cursor-pointer items-center gap-0.5 text-primary hover:underline"
            >
              Order
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </Link>
            <span className="text-muted-foreground">·</span>
            <Link
              href="/fc/advance"
              className="inline-flex cursor-pointer items-center gap-0.5 text-primary hover:underline"
            >
              Advance
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          {/* Order summary */}
          <Link
            href="/fc/orders"
            className="flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-secondary/60 p-3.5 transition-colors duration-150 hover:border-[var(--warning-border)] sm:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">TOTAL Order</span>
              <Badge variant="warning" className="num px-2 py-0 text-[11px] font-semibold tabular-nums">
                {formatInt(orders.billCount)} ບິນ
              </Badge>
            </div>
            <div className="mt-3">
              <div className="text-[11px] text-muted-foreground">ລວມນໍ້າໜັກ (g)</div>
              <div className="num mt-0.5 text-2xl font-bold tabular-nums text-foreground">
                {formatWeight(orders.totalWeightG)}{' '}
                <span className="text-xs font-normal text-muted-foreground">g</span>
              </div>
              <div className="num mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                ≈ {gramsToBaht(orders.totalWeightG)} ບາດຄຳ
              </div>
            </div>
          </Link>

          {/* Advance 3 currencies */}
          <Link
            href="/fc/advance"
            className="cursor-pointer rounded-xl border border-border bg-secondary/60 p-3.5 transition-colors duration-150 hover:border-[var(--warning-border)] sm:col-span-7"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">TOTAL Advance</span>
              <span className="text-[11px] text-muted-foreground">LAK · THB · USD</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => {
                const raw = advance[cur] ?? '0';
                const neg = isNegativeDecimal(raw);
                return (
                  <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                    <span className="text-[11px] font-semibold text-muted-foreground">{cur}</span>
                    <span
                      className={`num text-right text-sm font-bold tabular-nums ${
                        neg ? 'text-[var(--danger)]' : 'text-[var(--warning)]'
                      }`}
                    >
                      {formatByCurrency(raw, cur)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Link>
        </div>
      </div>
    </Card>
  );
}

export function WideConsignmentCard({
  consignments,
  href,
  icon,
}: {
  consignments: { totalWeightG: string; billCount: number };
  href: string;
  icon: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-fade
      className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-colors duration-150 hover:border-[var(--warning-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--warning-dot)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground">TOTAL ຝາກສິນຄ້າ</div>
              <div className="text-[11px] text-muted-foreground">
                ຄຳທີ່ລູກຄ້າຝາກໄວ້ໃນຮ້ານ (HELD · ບໍ່ນັບເຂົ້າ Stock / COH)
              </div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-primary" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
            <div className="text-[11px] text-muted-foreground">ລວມນໍ້າໜັກ (g)</div>
            <div className="num mt-1 text-2xl font-bold tabular-nums text-foreground">
              {formatWeight(consignments.totalWeightG)}{' '}
              <span className="text-xs font-normal text-muted-foreground">g</span>
            </div>
            <div className="num mt-0.5 text-[11px] tabular-nums text-muted-foreground">
              ≈ {gramsToBaht(consignments.totalWeightG)} ບາດຄຳ
            </div>
          </div>

          <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
            <div className="text-[11px] text-muted-foreground">ຈໍານວນ ບິນ</div>
            <div className="num mt-1 text-2xl font-bold tabular-nums text-[var(--warning)]">
              {formatInt(consignments.billCount)}{' '}
              <span className="text-xs font-normal text-muted-foreground">ບິນ</span>
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">ຍັງບໍ່ທັນສົ່ງມອບຄືນ</div>
          </div>
        </div>
      </div>
    </Link>
  );
}

/* ============================================================================
 * 7. LOADING SKELETON
 * ============================================================================ */

export function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="space-y-3 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
            <div className="space-y-2 pt-1">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </Card>
        ))}
      </div>
      <Card className="space-y-3 rounded-xl p-5">
        <Skeleton className="h-5 w-64" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </Card>
    </div>
  );
}
