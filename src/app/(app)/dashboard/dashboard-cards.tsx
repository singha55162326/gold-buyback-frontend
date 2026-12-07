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
    accentBar: 'bg-[var(--warning-dot)]',
    iconBox: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning',
    badge: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning',
    panelBorder: 'border-[var(--warning-border)]',
  },
  info: {
    accentBar: 'bg-[var(--info-dot)]',
    iconBox: 'border-[var(--info-border)] bg-[var(--info-bg)] text-info',
    badge: 'border-[var(--info-border)] bg-[var(--info-bg)] text-info',
    panelBorder: 'border-[var(--info-border)]',
  },
  gold: {
    accentBar: 'bg-[var(--gold)]',
    iconBox: 'border-line bg-gold-tint text-gold',
    badge: 'border-line bg-gold-tint text-gold',
    panelBorder: 'border-line',
  },
  emerald: {
    accentBar: 'bg-[var(--success-dot)]',
    iconBox: 'border-[var(--success-border)] bg-[var(--success-bg)] text-success',
    badge: 'border-[var(--success-border)] bg-[var(--success-bg)] text-success',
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
    <div
      data-fade
      className="card flex flex-col divide-y divide-[var(--row-line)] lg:flex-row lg:items-stretch lg:divide-x lg:divide-y-0"
      aria-label="ລາຄາຄຳ ແລະ ອັດຕາແລກປ່ຽນປະຈຸບັນ"
    >
      {/* 1. Gold 1 Baht Sell Price */}
      <Link
        href="/admin/products"
        className="group flex flex-1 items-center justify-between gap-3 px-4 py-3 transition-colors duration-200 hover:bg-[var(--row-hover)] cursor-pointer first:rounded-t-[17px] lg:first:rounded-l-[17px] lg:first:rounded-tr-none"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
            <span>ລາຄາຂາຍ 1 ບາດ</span>
          </div>
          <div className="num mt-0.5 text-base font-bold text-gold">
            {board ? `${formatLak(board.price1Baht)} ₭` : '—'}
          </div>
        </div>
        <span className="num shrink-0 text-[11px] text-muted">
          {board ? formatDate(board.effectiveAt) : 'ຍັງບໍ່ໄດ້ຕັ້ງ'}
        </span>
      </Link>

      {/* 2. THB Rate */}
      <Link
        href="/admin/rates"
        className="flex flex-1 items-center justify-between gap-3 px-4 py-3 transition-colors duration-200 hover:bg-[var(--row-hover)] cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-muted">THB (Sell / Buyback)</div>
          <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
            {rates ? (
              <>
                <span>{formatRate(rates.thbSellRate)}</span>
                <span className="mx-1.5 text-muted">/</span>
                <span className="text-muted">{formatRate(rates.thbBuybackRate)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>
        <span className="rounded-md border border-line bg-recessed px-1.5 py-0.5 text-[10.5px] font-medium text-muted">
          THB
        </span>
      </Link>

      {/* 3. USD Rate */}
      <Link
        href="/admin/rates"
        className="flex flex-1 items-center justify-between gap-3 px-4 py-3 transition-colors duration-200 hover:bg-[var(--row-hover)] cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-muted">USD (Sell / Buyback)</div>
          <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
            {rates ? (
              <>
                <span>{formatRate(rates.usdSellRate)}</span>
                <span className="mx-1.5 text-muted">/</span>
                <span className="text-muted">{formatRate(rates.usdBuybackRate)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>
        <span className="rounded-md border border-line bg-recessed px-1.5 py-0.5 text-[10.5px] font-medium text-muted">
          USD
        </span>
      </Link>

      {/* 4. WAC or Buyback 1 Baht */}
      {seesGold ? (
        <Link
          href="/ledger/wac"
          className="flex flex-1 items-center justify-between gap-3 px-4 py-3 transition-colors duration-200 hover:bg-[var(--row-hover)] cursor-pointer last:rounded-b-[17px] lg:last:rounded-r-[17px] lg:last:rounded-bl-none"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted">WAC ລາຄາ/ບາດ</div>
            <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
              {wac ? `${formatLak(wac.pricePerBaht)} ₭` : '—'}
            </div>
          </div>
          {wac && (
            <span className="num shrink-0 text-[11px] text-muted">
              {formatWeight(wac.totalWeightG)} g
            </span>
          )}
        </Link>
      ) : (
        <div className="flex flex-1 items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted">ຮູບປະພັນ 1 ບາດ ຊື້ຄືນ</div>
            <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
              {board ? `${formatLak(board.lines[0]?.buybackPrice ?? '0')} ₭` : '—'}
            </div>
          </div>
        </div>
      )}
    </div>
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
      className="recessed relative overflow-hidden rounded-[22px] p-4 sm:p-5 space-y-4"
      aria-label={title}
    >
      {/* Distinct top semantic bar so every zone is recognizable at a glance */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] ${s.accentBar}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${s.iconBox}`}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-fg-strong leading-snug">{title}</h2>
            {subtitle && <p className="text-xs text-muted leading-snug">{subtitle}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide ${s.badge}`}
          >
            {flowLabel}
          </span>
          {metaBadge && (
            <span className="num inline-flex items-center rounded-full border border-line bg-[var(--surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-muted">
              {metaBadge}
            </span>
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
      className="card group relative flex min-w-0 flex-col justify-between overflow-hidden p-5 transition-colors duration-200 hover:border-[var(--warning-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] cursor-pointer"
    >
      {/* Left Amber indicator bar */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--warning-dot)]"
      />

      <div className="space-y-4">
        {/* Card header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-fg-strong">{title}</div>
              <div className="text-[11px] text-muted">{headlineLabel}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="num inline-flex items-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-0.5 text-xs font-semibold text-warning">
              {formatInt(billCount)} ບິນ
            </span>
            <ArrowUpRightIcon className="h-4 w-4 text-muted transition-colors duration-200 group-hover:text-warning" />
          </div>
        </div>

        {/* Big Headline LAK Figure — full width, never truncated */}
        <div className="recessed rounded-xl px-3.5 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span
              title={`${formattedHeadline} LAK`}
              className={`num text-2xl font-bold tracking-tight ${
                negative ? 'text-danger' : 'text-fg-strong'
              }`}
            >
              {formattedHeadline}
            </span>
            <span className="text-xs font-semibold text-warning">LAK</span>
          </div>
        </div>

        {/* Clean full-width Key-Value breakdown rows */}
        <div className="divide-y divide-[var(--row-line)]">
          {rows.map((r) => {
            const valTone =
              r.emphasis === 'gold'
                ? 'text-gold font-bold'
                : r.emphasis === 'warning'
                  ? 'text-warning font-bold'
                  : 'text-fg-strong font-semibold';
            return (
              <div
                key={r.label}
                className="flex items-baseline justify-between gap-3 py-2 text-xs"
              >
                <span className="text-muted shrink-0">{r.label}</span>
                <span
                  className={`num text-right text-[13.5px] ${valTone}`}
                  title={r.unit ? `${r.value} ${r.unit}` : r.value}
                >
                  {r.value}
                  {r.unit && (
                    <span className="ml-1 text-[11px] font-normal text-muted">{r.unit}</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {formulaHint && (
        <p className="mt-3 border-t border-[var(--row-line)] pt-2.5 text-[11px] text-muted leading-snug">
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
      className="card group relative flex flex-col justify-between overflow-hidden p-5 border-[var(--info-border)] transition-colors duration-200 hover:border-[var(--info)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--info)] cursor-pointer"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--info-dot)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] text-info">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-fg-strong">COH Cash (ຍອດເງິນສຸດທິ)</span>
              </div>
              <div className="text-[11px] text-muted">
                Cash + Bank − AP + AR − Advance
              </div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted transition-colors duration-200 group-hover:text-info" />
        </div>

        {/* Big LAK Hero Readout */}
        <div className="recessed rounded-xl px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] px-2 py-0.5 text-[11px] font-semibold text-info">
              LAK ₭
            </span>
            <span className="text-[11px] text-muted">
              Cash+Bank: <span className="num font-medium text-fg">{formatLak(totalCashAndBank.LAK)}</span>
            </span>
          </div>
          <div
            className={`num mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight ${
              lakNeg ? 'text-danger' : 'text-info'
            }`}
          >
            {formatLak(cohCash.LAK)} <span className="text-sm font-medium text-muted">LAK</span>
          </div>
        </div>

        {/* THB & USD spacious side-by-side */}
        <div className="grid grid-cols-2 gap-3">
          {(['THB', 'USD'] as const).map((cur) => {
            const val = cohCash[cur] ?? '0';
            const neg = isNegativeDecimal(val);
            return (
              <div key={cur} className="recessed rounded-xl px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="font-semibold text-info">{cur}</span>
                  <span>{CURRENCY_META[cur].symbol}</span>
                </div>
                <div
                  className={`num mt-1 text-lg font-bold ${
                    neg ? 'text-danger' : 'text-fg-strong'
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
      className="card group relative flex flex-col justify-between overflow-hidden p-5 transition-colors duration-200 hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] cursor-pointer"
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-fg-strong">
                ລວມລາຍຮັບ / ລວມລາຍຈ່າຍ
              </span>
              <span className="rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[10px] font-semibold text-warning">
                FLOW · {dateLabel}
              </span>
            </div>
            <div className="text-[11px] text-muted">
              ລາຍຮັບ {formatInt(incomeCount)} ລາຍການ · ລາຍຈ່າຍ {formatInt(expenseCount)} ລາຍການ
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted transition-colors duration-200 group-hover:text-gold" />
        </div>

        {/* Clean 2-column comparison inside wide card (LAK, THB, USD) */}
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Income */}
          <div className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                <TrendUpIcon className="h-3.5 w-3.5" />
                TOTAL ລວມລາຍຮັບ
              </span>
              <span className="num text-[11px] text-muted">{formatInt(incomeCount)}</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => (
                <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span className="text-[11px] font-semibold text-muted">{cur}</span>
                  <span className="num text-right text-sm font-bold text-success">
                    {formatByCurrency(income[cur] ?? '0', cur)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Expense */}
          <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
                <TrendDownIcon className="h-3.5 w-3.5" />
                TOTAL ລວມລາຍຈ່າຍ
              </span>
              <span className="num text-[11px] text-muted">{formatInt(expenseCount)}</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => (
                <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span className="text-[11px] font-semibold text-muted">{cur}</span>
                  <span className="num text-right text-sm font-bold text-danger">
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
        return 'border-[var(--info-border)] bg-[var(--info-bg)] text-info';
      case 'subtotal':
        return 'border-[var(--info-border)] bg-[var(--info-bg)] text-info';
      case 'danger':
        return 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger';
      case 'success':
        return 'border-[var(--success-border)] bg-[var(--success-bg)] text-success';
      case 'warning':
        return 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning';
      case 'final':
        return 'border-line bg-gold-tint text-gold';
    }
  };

  const amountClass = (tone: MatrixRowDef['tone'], raw: string) => {
    if (isNegativeDecimal(raw)) return 'text-danger';
    switch (tone) {
      case 'danger':
        return 'text-danger';
      case 'success':
        return 'text-success';
      case 'warning':
        return 'text-warning';
      case 'subtotal':
        return 'text-info font-bold';
      case 'final':
        return 'text-gold font-bold';
      default:
        return 'text-fg-strong';
    }
  };

  return (
    <div data-fade className="card h-full overflow-hidden">
      <div className="card-header">
        <div>
          <h3 className="text-xs font-semibold text-info">
            ຕາຕະລາງແຈກແຈງສະພາບຄ່ອງ 3 ສະກຸນເງິນ (Liquidity Breakdown Matrix)
          </h3>
          <p className="text-[11px] text-muted">
            ຄລິກແຕ່ລະແຖວເພື່ອເປີດເບິ່ງລາຍລະອຽດຂອງ Module ນັ້ນ · ຕົວເລກຈັດຖັນຕົງກັນທັງ LAK, THB, USD
          </p>
        </div>
        <Link
          href="/ledger/coh"
          className="btn-ghost text-xs cursor-pointer shrink-0"
        >
          ເປີດໜ້າ COH →
        </Link>
      </div>

      <div
        className="table-wrap"
        tabIndex={0}
        role="region"
        aria-label="ຕາຕະລາງແຈກແຈງສະພາບຄ່ອງ 3 ສະກຸນເງິນ"
      >
        <table className="table">
          <thead>
            <tr>
              <th className="min-w-[210px]">ລາຍການ</th>
              <th className="text-right min-w-[160px]">LAK (₭)</th>
              <th className="text-right min-w-[130px]">THB (฿)</th>
              <th className="text-right min-w-[120px]">USD ($)</th>
              <th className="w-10 text-right">
                <span className="sr-only">ລິ້ງ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isSubtotal = row.tone === 'subtotal';
              const isFinal = row.tone === 'final';
              const rowBg = isFinal
                ? 'bg-gold-tint'
                : isSubtotal
                  ? 'bg-[var(--info-bg)]'
                  : '';

              return (
                <tr key={row.key} className={rowBg}>
                  <td>
                    <Link
                      href={row.href}
                      className="group/row flex items-center gap-2.5 cursor-pointer"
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
                              ? 'font-bold text-gold'
                              : isSubtotal
                                ? 'font-bold text-info'
                                : 'font-semibold text-fg-strong'
                          }`}
                        >
                          {row.label}
                        </div>
                        <div className="text-[11px] text-muted leading-snug">{row.sub}</div>
                      </div>
                    </Link>
                  </td>

                  {CURRENCIES.map((cur) => {
                    const raw = row.amounts[cur] ?? '0';
                    const formatted = formatByCurrency(raw, cur);
                    return (
                      <td
                        key={cur}
                        className={`num text-right whitespace-nowrap ${
                          isFinal || isSubtotal ? 'text-[15px]' : 'text-sm font-medium'
                        } ${amountClass(row.tone, raw)}`}
                      >
                        {formatted}
                      </td>
                    );
                  })}

                  <td className="text-right">
                    <Link
                      href={row.href}
                      aria-label={`ໄປທີ່ ${row.label}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors duration-200 hover:bg-gold-tint hover:text-gold cursor-pointer"
                    >
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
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
    if (tone === 'danger') return 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger';
    if (tone === 'success') return 'border-[var(--success-border)] bg-[var(--success-bg)] text-success';
    return 'border-line bg-gold-tint text-gold';
  };

  const valStyle = (tone: (typeof items)[number]['tone'], raw: string) => {
    if (isNegativeDecimal(raw)) return 'text-danger';
    if (tone === 'danger') return 'text-danger';
    if (tone === 'success') return 'text-success';
    if (tone === 'final') return 'text-gold font-bold';
    return 'text-fg-strong';
  };

  return (
    <div data-fade className="card h-full overflow-hidden">
      <div className="card-header">
        <div>
          <h3 className="text-xs font-semibold text-gold">
            ສົມຜົນຄັງຄຳ (Gold Position & AP/AR Gold)
          </h3>
          <p className="text-[11px] text-muted">
            Stock (NEW) + Stock (OLD) − AP (GOLD) + AR (GOLD){cohGold ? ' = COH Gold' : ''}
          </p>
        </div>
        <Link href="/stock/new" className="btn-ghost text-xs cursor-pointer shrink-0">
          ເປີດສາງຄຳ →
        </Link>
      </div>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="ສົມຜົນຄັງຄຳ">
        <table className="table">
          <thead>
            <tr>
              <th>ລາຍການຄຳ</th>
              <th className="text-right">ນ້ຳໜັກ (g)</th>
              <th className="text-right">ບາດຄຳ</th>
              <th className="w-9 text-right">
                <span className="sr-only">ລິ້ງ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isFinal = item.tone === 'final';
              return (
                <tr key={item.key} className={isFinal ? 'bg-gold-tint' : ''}>
                  <td>
                    <Link
                      href={item.href}
                      className="group/row flex items-center gap-2.5 cursor-pointer"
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
                            isFinal ? 'font-bold text-gold' : 'font-semibold text-fg-strong'
                          }`}
                        >
                          {item.label}
                        </div>
                        <div className="text-[11px] text-muted leading-snug">{item.sub}</div>
                      </div>
                    </Link>
                  </td>
                  <td
                    className={`num text-right whitespace-nowrap ${
                      isFinal ? 'text-[15px]' : 'text-sm font-semibold'
                    } ${valStyle(item.tone, item.grams)}`}
                  >
                    {formatWeight(item.grams)} <span className="text-[11px] font-normal text-muted">g</span>
                  </td>
                  <td
                    className={`num text-right whitespace-nowrap ${
                      isFinal ? 'text-[15px]' : 'text-sm font-medium'
                    } ${valStyle(item.tone, item.baht)}`}
                  >
                    {formatWeight(item.baht)}{' '}
                    <span className="text-[11px] font-normal text-muted">ບາດ</span>
                  </td>
                  <td className="text-right">
                    <Link
                      href={item.href}
                      aria-label={`ໄປທີ່ ${item.label}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors duration-200 hover:bg-gold-tint hover:text-gold cursor-pointer"
                    >
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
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
  const diffTone = diffNeg ? 'text-danger' : diffPos ? 'text-success' : 'text-fg-strong';
  const diffBoxTone = diffNeg
    ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
    : diffPos
      ? 'border-[var(--success-border)] bg-[var(--success-bg)]'
      : 'border-line bg-recessed';

  return (
    <Link
      href={href}
      data-fade
      className="card group relative flex h-full flex-col justify-between overflow-hidden p-5 border-[var(--border-hover)] transition-colors duration-200 hover:border-[var(--gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] cursor-pointer"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--gold)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-gold-tint text-gold">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg-strong">Wealth (ຍອດຄຳລາຍວັນ)</div>
              <div className="text-[11px] text-muted">ສາງຄຳໃໝ່ + ສາງຄຳເກົ່າ</div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted transition-colors duration-200 group-hover:text-gold" />
        </div>

        {/* Prominent Difference Box */}
        <div className={`rounded-xl border px-4 py-3.5 ${diffBoxTone}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted">ສ່ວນຕ່າງ (g)</span>
            <span className="text-[11px] text-muted">ຍົກມາ − ປະຈຸບັນ</span>
          </div>
          <div className={`num mt-1 flex items-center gap-2 text-2xl sm:text-[26px] font-bold ${diffTone}`}>
            {diffPos && <TrendUpIcon className="h-5 w-5 shrink-0" />}
            {diffNeg && <TrendDownIcon className="h-5 w-5 shrink-0" />}
            <span>
              {diffPos ? `+${formattedDiff}` : formattedDiff}{' '}
              <span className="text-sm font-medium">g</span>
            </span>
          </div>
          <div className="num mt-0.5 text-xs text-muted">
            ≈ {gramsToBaht(differenceG)} ບາດຄຳ
          </div>
        </div>

        {/* Key-Value Comparison Rows (Brought Forward vs Current) */}
        <div className="divide-y divide-[var(--row-line)] rounded-xl border border-line bg-recessed px-4 py-1">
          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <div>
              <div className="text-xs font-medium text-fg">ຍອດຄຳຍົກມາ (g)</div>
              <div className="text-[11px] text-muted">ຍອດຕົ້ນມື້</div>
            </div>
            <div className="text-right">
              <div className="num text-base font-semibold text-fg-strong">
                {formatWeight(broughtForwardG)}{' '}
                <span className="text-xs font-normal text-muted">g</span>
              </div>
              <div className="num text-[11px] text-muted">
                {gramsToBaht(broughtForwardG)} ບາດຄຳ
              </div>
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-3 py-2.5">
            <div>
              <div className="text-xs font-medium text-gold">ຍອດຄຳປະຈຸບັນ (g)</div>
              <div className="text-[11px] text-muted">ຍອດສຸດທິປັດຈຸບັນ</div>
            </div>
            <div className="text-right">
              <div className="num text-base font-bold text-gold">
                {formatWeight(currentG)}{' '}
                <span className="text-xs font-normal text-muted">g</span>
              </div>
              <div className="num text-[11px] text-muted">
                {gramsToBaht(currentG)} ບາດຄຳ
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-4 border-t border-[var(--row-line)] pt-2.5 text-[11px] text-muted">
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
    <div
      data-fade
      className="card relative flex flex-col justify-between overflow-hidden p-5"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--warning-dot)]"
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg-strong">TOTAL Order & Advance</div>
              <div className="text-[11px] text-muted">
                Order ທີ່ກຳລັງດຳເນີນການ ແລະ ຍອດມັດຈຳລູກຄ້າຄົງຄ້າງ
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium">
            <Link
              href="/fc/orders"
              className="inline-flex items-center gap-0.5 text-warning hover:underline cursor-pointer"
            >
              Order
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </Link>
            <span className="text-muted">·</span>
            <Link
              href="/fc/advance"
              className="inline-flex items-center gap-0.5 text-warning hover:underline cursor-pointer"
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
            className="recessed sm:col-span-5 flex flex-col justify-between rounded-xl p-3.5 transition-colors duration-200 hover:border-[var(--warning-border)] cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-fg-strong">TOTAL Order</span>
              <span className="num rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-warning">
                {formatInt(orders.billCount)} ບິນ
              </span>
            </div>
            <div className="mt-3">
              <div className="text-[11px] text-muted">ລວມນໍ້າໜັກ (g)</div>
              <div className="num mt-0.5 text-2xl font-bold text-fg-strong">
                {formatWeight(orders.totalWeightG)}{' '}
                <span className="text-xs font-normal text-muted">g</span>
              </div>
              <div className="num mt-0.5 text-[11px] text-muted">
                ≈ {gramsToBaht(orders.totalWeightG)} ບາດຄຳ
              </div>
            </div>
          </Link>

          {/* Advance 3 currencies */}
          <Link
            href="/fc/advance"
            className="recessed sm:col-span-7 rounded-xl p-3.5 transition-colors duration-200 hover:border-[var(--warning-border)] cursor-pointer"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-fg-strong">TOTAL Advance</span>
              <span className="text-[11px] text-muted">LAK · THB · USD</span>
            </div>
            <div className="divide-y divide-[var(--row-line)]">
              {CURRENCIES.map((cur) => {
                const raw = advance[cur] ?? '0';
                const neg = isNegativeDecimal(raw);
                return (
                  <div key={cur} className="flex items-baseline justify-between gap-2 py-1.5">
                    <span className="text-[11px] font-semibold text-muted">{cur}</span>
                    <span
                      className={`num text-right text-sm font-bold ${
                        neg ? 'text-danger' : 'text-warning'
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
    </div>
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
      className="card group relative flex flex-col justify-between overflow-hidden p-5 transition-colors duration-200 hover:border-[var(--warning-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] cursor-pointer"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-[var(--warning-dot)]"
      />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-warning">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg-strong">TOTAL ຝາກສິນຄ້າ</div>
              <div className="text-[11px] text-muted">
                ຄຳທີ່ລູກຄ້າຝາກໄວ້ໃນຮ້ານ (HELD · ບໍ່ນັບເຂົ້າ Stock / COH)
              </div>
            </div>
          </div>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted transition-colors duration-200 group-hover:text-warning" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="recessed rounded-xl p-3.5">
            <div className="text-[11px] text-muted">ລວມນໍ້າໜັກ (g)</div>
            <div className="num mt-1 text-2xl font-bold text-fg-strong">
              {formatWeight(consignments.totalWeightG)}{' '}
              <span className="text-xs font-normal text-muted">g</span>
            </div>
            <div className="num mt-0.5 text-[11px] text-muted">
              ≈ {gramsToBaht(consignments.totalWeightG)} ບາດຄຳ
            </div>
          </div>

          <div className="recessed rounded-xl p-3.5">
            <div className="text-[11px] text-muted">ຈໍານວນ ບິນ</div>
            <div className="num mt-1 text-2xl font-bold text-warning">
              {formatInt(consignments.billCount)}{' '}
              <span className="text-xs font-normal text-muted">ບິນ</span>
            </div>
            <div className="mt-0.5 text-[11px] text-muted">ຍັງບໍ່ທັນສົ່ງມອບຄືນ</div>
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
          <div key={i} className="card p-5 animate-pulse space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-5 w-32 rounded bg-line" />
              <div className="h-5 w-14 rounded-full bg-line" />
            </div>
            <div className="h-12 w-full rounded-xl bg-line" />
            <div className="space-y-2 pt-1">
              <div className="h-4 w-full rounded bg-line" />
              <div className="h-4 w-full rounded bg-line" />
              <div className="h-4 w-4/5 rounded bg-line" />
            </div>
          </div>
        ))}
      </div>
      <div className="card p-5 animate-pulse space-y-3">
        <div className="h-5 w-64 rounded bg-line" />
        <div className="h-8 w-full rounded bg-line" />
        <div className="h-8 w-full rounded bg-line" />
        <div className="h-8 w-full rounded bg-line" />
      </div>
    </div>
  );
}
