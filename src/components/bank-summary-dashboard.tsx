'use client';

import { dec } from '@kpv/domain';
import { formatByCurrency } from '@/lib/format';
import type { BankBalanceRow } from '@/components/bank-balance-cards';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export type BankCurrencyFilter = 'ALL' | 'LAK' | 'THB' | 'USD';

const CURRENCIES: Array<{ code: 'LAK' | 'THB' | 'USD'; label: string; symbol: string }> = [
  { code: 'LAK', label: 'ກີບລາວ', symbol: '₭' },
  { code: 'THB', label: 'ບາດໄທ', symbol: '฿' },
  { code: 'USD', label: 'ໂດລາສະຫະລັດ', symbol: '$' },
];

function safeDec(value: string | null | undefined) {
  if (!value) return dec(0);
  try {
    return dec(value);
  } catch {
    return dec(0);
  }
}

/**
 * ພາບລວມຍອດລວມ Bank ແຍກຕາມສະກຸນເງິນ (LAK / THB / USD).
 *
 * ລວມຍອດທຸກທະນາຄານເຂົ້າກັນໂດຍບໍ່ປົນສະກຸນເງິນ, ພ້ອມສະແດງການເຄື່ອນໄຫວ (+ / −)
 * ແລະ ຍອດຂາດດຸນລວມ ເພື່ອໃຫ້ເຫັນຄວາມຜິດປົກກະຕິໄດ້ທັນທີ. ກົດທີ່ກາດເພື່ອກັ່ນຕອງ
 * ທັງສ່ວນຍອດ Bank ແລະ ຕາຕະລາງປະຫວັດດ້ານລຸ່ມ.
 */
export function BankSummaryDashboard({
  rows,
  isLoading = false,
  activeCurrency = 'ALL',
  onSelectCurrency,
  showVariance = true,
}: {
  rows: BankBalanceRow[];
  isLoading?: boolean;
  activeCurrency?: BankCurrencyFilter;
  onSelectCurrency?: (currency: BankCurrencyFilter) => void;
  showVariance?: boolean;
}) {
  const bankIds = new Set(rows.map((r) => r.bankAccountId));

  const totalsByCurrency = CURRENCIES.map(({ code, label, symbol }) => {
    const matching = rows.filter((r) => r.currency === code);
    let actual = dec(0);
    let inflow = dec(0);
    let outflow = dec(0);
    let net = dec(0);
    let netCount = 0;
    let variance = dec(0);
    let varianceCount = 0;
    let issueCount = 0;

    for (const r of matching) {
      actual = actual.plus(safeDec(r.actual));
      inflow = inflow.plus(safeDec(r.inflow));
      outflow = outflow.plus(safeDec(r.outflow));
      if (r.net !== null && r.net !== undefined) {
        net = net.plus(safeDec(r.net));
        netCount += 1;
      }
      if (r.variance !== null && r.variance !== undefined) {
        const v = safeDec(r.variance);
        variance = variance.plus(v);
        varianceCount += 1;
        if (!v.isZero()) issueCount += 1;
      }
    }

    return {
      code,
      label,
      symbol,
      accountCount: matching.length,
      actual,
      inflow,
      outflow,
      net,
      netCount,
      variance,
      varianceCount,
      issueCount,
    };
  });

  const totalIssues = totalsByCurrency.reduce((sum, item) => sum + item.issueCount, 0);
  const totalNetEntries = totalsByCurrency.reduce((sum, item) => sum + item.netCount, 0);

  if (isLoading && rows.length === 0) {
    return (
      <section aria-label="ພາບລວມຍອດລວມ Bank" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-5 w-32 rounded-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="space-y-3 rounded-xl p-5">
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-4 w-full" />
            </Card>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="ພາບລວມຍອດລວມ Bank" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="section-label inline-flex items-center gap-1.5">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                d="M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18M12 3l9 5H3l9-5z"
              />
            </svg>
            ພາບລວມຍອດລວມ Bank
          </span>
          <Badge variant="secondary" className="num">{bankIds.size} ທະນາຄານ</Badge>
          <span className="live-dot">ອັບເດດອັດຕະໂນມັດ</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showVariance && rows.length > 0 && (
            totalIssues > 0 ? (
              <Badge variant="destructive" className="num">
                ພົບຍອດຂາດດຸນ {totalIssues} ລາຍການ
              </Badge>
            ) : totalNetEntries > 0 ? (
              <Badge variant="success">ຍອດສຸດທິກົງກັນ</Badge>
            ) : (
              <Badge variant="secondary">ຍັງບໍ່ມີຍອດສຸດທິ</Badge>
            )
          )}
          {onSelectCurrency && activeCurrency !== 'ALL' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onSelectCurrency('ALL')}
              className="text-primary hover:text-primary"
            >
              ສະແດງທຸກສະກຸນເງິນ
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {totalsByCurrency.map((item) => {
          const isSelected = activeCurrency === item.code;
          const isDimmed = activeCurrency !== 'ALL' && !isSelected;
          const hasIssue = item.issueCount > 0;
          const hasVariance = item.varianceCount > 0;

          const cardContent = (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-sm font-bold text-[var(--gold-text)]"
                    aria-hidden="true"
                  >
                    {item.symbol}
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">{item.code}</span>
                      <span className="text-xs text-muted-foreground">· {item.label}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground num">
                      ຍອດຕົວຈິງລວມ ({item.accountCount} ບັນຊີ)
                    </div>
                  </div>
                </div>

                {isSelected ? (
                  <Badge variant="gold">ກຳລັງກັ່ນຕອງ</Badge>
                ) : hasIssue ? (
                  <Badge variant="destructive" className="num">{item.issueCount} ຂາດດຸນ</Badge>
                ) : null}
              </div>

              <div
                title={formatByCurrency(item.actual, item.code)}
                className="num mt-3.5 truncate text-2xl font-bold tracking-tight text-foreground"
              >
                {formatByCurrency(item.actual, item.code)}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-border bg-secondary/60 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <svg className="h-3.5 w-3.5 shrink-0 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5m0 0l5 5m-5-5v12" />
                    </svg>
                    <span>ເຂົ້າ (+)</span>
                  </div>
                  <div className="num mt-0.5 truncate font-semibold text-success">
                    {formatByCurrency(item.inflow, item.code)}
                  </div>
                </div>
                <div className="min-w-0 border-l border-border pl-2.5">
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <svg className="h-3.5 w-3.5 shrink-0 text-danger" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 13l-5 5m0 0l-5-5m5 5V6" />
                    </svg>
                    <span>ອອກ (−)</span>
                  </div>
                  <div className="num mt-0.5 truncate font-semibold text-danger">
                    {formatByCurrency(item.outflow, item.code)}
                  </div>
                </div>
              </div>

              {showVariance && (
                <div className="mt-3 space-y-1.5 border-t border-border pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">ເງິນ Bank ສຸດທິລວມ</span>
                    <span className="num font-medium text-foreground">
                      {item.netCount > 0 ? formatByCurrency(item.net, item.code) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">ຍອດເງິນຂາດດຸນລວມ</span>
                    <span
                      className={cn(
                        'num inline-flex items-center gap-1',
                        !hasVariance
                          ? 'text-muted-foreground'
                          : item.variance.isZero()
                            ? 'font-medium text-success'
                            : 'font-semibold text-danger',
                      )}
                    >
                      {hasVariance && !item.variance.isZero() && (
                        <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 9v2m0 4h.01M10.29 3.86l-8.3 14.38A1 1 0 002.86 20h18.28a1 1 0 00.87-1.76l-8.3-14.38a1 1 0 00-1.72 0z"
                          />
                        </svg>
                      )}
                      {hasVariance && item.variance.isZero() && (
                        <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                      {hasVariance ? formatByCurrency(item.variance, item.code) : '—'}
                    </span>
                  </div>
                </div>
              )}
            </>
          );

          if (onSelectCurrency) {
            return (
              <button
                key={item.code}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectCurrency(isSelected ? 'ALL' : item.code)}
                className={cn(
                  'w-full cursor-pointer rounded-xl border bg-card p-5 text-left text-card-foreground shadow-xs transition-all duration-200 hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'border-[var(--gold)] ring-2 ring-[var(--gold)]/20'
                    : 'border-border',
                  isDimmed && 'opacity-70 hover:opacity-100',
                )}
              >
                {cardContent}
              </button>
            );
          }

          return (
            <Card key={item.code} data-fade className="rounded-xl p-5 shadow-xs">
              {cardContent}
            </Card>
          );
        })}
      </div>
    </section>
  );
}

