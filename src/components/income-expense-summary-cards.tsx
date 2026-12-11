'use client';

import { useState } from 'react';
import { formatByCurrency } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface CurrencySummary {
  currency: 'LAK' | 'THB' | 'USD';
  income: string;
  expense: string;
  net: string;
  incomeCount: number;
  expenseCount: number;
}

export interface MethodCurrencySummary {
  currency: 'LAK' | 'THB' | 'USD';
  income: string;
  expense: string;
  net: string;
  incomeCount: number;
  expenseCount: number;
}

export interface MethodSummary {
  method: 'CASH' | 'BANK';
  currencies: MethodCurrencySummary[];
}

export interface DailyIncomeExpenseSummary {
  date?: string;
  fromDate: string;
  toDate: string;
  totalTransactions: number;
  totalIncomeCount: number;
  totalExpenseCount: number;
  currencies: CurrencySummary[];
  byCurrency: Record<'LAK' | 'THB' | 'USD', CurrencySummary>;
  byMethod: MethodSummary[];
}

export function IncomeExpenseSummaryCards({
  summary,
  isLoading,
  onRefresh,
  isToday,
  fromDate,
  toDate,
}: {
  summary?: DailyIncomeExpenseSummary;
  isLoading?: boolean;
  onRefresh?: () => void;
  isToday?: boolean;
  fromDate?: string;
  toDate?: string;
}) {
  const [activeCurrency, setActiveCurrency] = useState<'LAK' | 'THB' | 'USD'>('LAK');

  if (isLoading && !summary) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="space-y-3 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-12" />
            </div>
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-full" />
          </Card>
        ))}
      </div>
    );
  }

  const currentSummary = summary?.byCurrency?.[activeCurrency] ?? {
    currency: activeCurrency,
    income: '0',
    expense: '0',
    net: '0',
    incomeCount: 0,
    expenseCount: 0,
  };

  const cashData = summary?.byMethod
    ?.find((m) => m.method === 'CASH')
    ?.currencies.find((c) => c.currency === activeCurrency);
  const bankData = summary?.byMethod
    ?.find((m) => m.method === 'BANK')
    ?.currencies.find((c) => c.currency === activeCurrency);

  const lakData = summary?.byCurrency?.['LAK'] ?? { income: '0', expense: '0', net: '0' };
  const thbData = summary?.byCurrency?.['THB'] ?? { income: '0', expense: '0', net: '0' };
  const usdData = summary?.byCurrency?.['USD'] ?? { income: '0', expense: '0', net: '0' };

  const netNumber = Number(currentSummary.net || 0);

  const displayDate =
    fromDate && toDate
      ? fromDate === toDate
        ? isToday
          ? `ມື້ນີ້ (${fromDate})`
          : `ວັນທີ ${fromDate}`
        : `${fromDate} ຫາ ${toDate}`
      : 'ປະຈຳວັນ';

  return (
    <div className="space-y-3">
      {/* Top control bar: Label & Currency Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            ພາບລວມລາຍຮັບ-ລາຍຈ່າຍ ({displayDate})
          </span>
          {onRefresh && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onRefresh}
              title="ໂຫຼດຂໍ້ມູນໃໝ່"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
            >
              <svg
                className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            </Button>
          )}
        </div>

        {/* Currency Switcher Tabs */}
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-secondary p-0.5 text-xs font-medium">
          {(['LAK', 'THB', 'USD'] as const).map((curr) => (
            <button
              key={curr}
              type="button"
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 transition-colors duration-150',
                activeCurrency === curr
                  ? 'bg-card font-semibold text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setActiveCurrency(curr)}
            >
              {curr}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Summary Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Total Income */}
        <Card
          data-fade
          className="rounded-xl border-l-[3px] border-l-[var(--success-dot)] p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--success-border)] bg-[var(--success-bg)] text-success">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 11l5-5m0 0l5 5m-5-5v12"
                  />
                </svg>
              </span>
              <span className="section-label">ຍອດລວມລາຍຮັບ</span>
            </div>
            <Badge variant="success" className="num text-[11px]">
              {summary?.totalIncomeCount ?? 0} ລາຍການ
            </Badge>
          </div>

          <div className="mt-3">
            <div className="text-[11px] text-muted-foreground">
              ສະກຸນເງິນ {activeCurrency}
            </div>
            <div className="num mt-0.5 text-2xl font-bold tracking-tight text-success">
              {formatByCurrency(currentSummary.income, activeCurrency)}
            </div>
          </div>

          {/* Sub currencies breakdown */}
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
            {activeCurrency !== 'LAK' ? (
              <div>
                <span className="text-muted-foreground">LAK: </span>
                <span className="num font-semibold text-foreground">
                  {formatByCurrency(lakData.income, 'LAK')}
                </span>
              </div>
            ) : (
              <div>
                <span className="text-muted-foreground">THB: </span>
                <span className="num font-semibold text-foreground">
                  {formatByCurrency(thbData.income, 'THB')}
                </span>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">
                {activeCurrency === 'USD' ? 'THB: ' : 'USD: '}
              </span>
              <span className="num font-semibold text-foreground">
                {formatByCurrency(
                  activeCurrency === 'USD' ? thbData.income : usdData.income,
                  activeCurrency === 'USD' ? 'THB' : 'USD',
                )}
              </span>
            </div>
          </div>

          {/* Method breakdown */}
          <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
            <span>
              ເງິນສົດ:{' '}
              <span className="num font-medium text-foreground">
                {formatByCurrency(cashData?.income ?? '0', activeCurrency)}
              </span>
            </span>
            <span>
              ເງິນໂອນ:{' '}
              <span className="num font-medium text-foreground">
                {formatByCurrency(bankData?.income ?? '0', activeCurrency)}
              </span>
            </span>
          </div>
        </Card>

        {/* Card 2: Total Expense */}
        <Card
          data-fade
          className="rounded-xl border-l-[3px] border-l-[var(--danger-dot)] p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17 13l-5 5m0 0l-5-5m5 5V6"
                  />
                </svg>
              </span>
              <span className="section-label">ຍອດລວມລາຍຈ່າຍ</span>
            </div>
            <Badge variant="destructive" className="num text-[11px]">
              {summary?.totalExpenseCount ?? 0} ລາຍການ
            </Badge>
          </div>

          <div className="mt-3">
            <div className="text-[11px] text-muted-foreground">
              ສະກຸນເງິນ {activeCurrency}
            </div>
            <div className="num mt-0.5 text-2xl font-bold tracking-tight text-danger">
              {formatByCurrency(currentSummary.expense, activeCurrency)}
            </div>
          </div>

          {/* Sub currencies breakdown */}
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
            {activeCurrency !== 'LAK' ? (
              <div>
                <span className="text-muted-foreground">LAK: </span>
                <span className="num font-semibold text-foreground">
                  {formatByCurrency(lakData.expense, 'LAK')}
                </span>
              </div>
            ) : (
              <div>
                <span className="text-muted-foreground">THB: </span>
                <span className="num font-semibold text-foreground">
                  {formatByCurrency(thbData.expense, 'THB')}
                </span>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">
                {activeCurrency === 'USD' ? 'THB: ' : 'USD: '}
              </span>
              <span className="num font-semibold text-foreground">
                {formatByCurrency(
                  activeCurrency === 'USD' ? thbData.expense : usdData.expense,
                  activeCurrency === 'USD' ? 'THB' : 'USD',
                )}
              </span>
            </div>
          </div>

          {/* Method breakdown */}
          <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
            <span>
              ເງິນສົດ:{' '}
              <span className="num font-medium text-foreground">
                {formatByCurrency(cashData?.expense ?? '0', activeCurrency)}
              </span>
            </span>
            <span>
              ເງິນໂອນ:{' '}
              <span className="num font-medium text-foreground">
                {formatByCurrency(bankData?.expense ?? '0', activeCurrency)}
              </span>
            </span>
          </div>
        </Card>

        {/* Card 3: Net Balance */}
        <Card
          data-fade
          className="rounded-xl border-l-[3px] border-l-[var(--gold)] p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-accent text-[var(--gold-text)]">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </span>
              <span className="section-label">ຍອດເງິນສຸດທິ (Net)</span>
            </div>
            <Badge
              variant={netNumber > 0 ? 'success' : netNumber < 0 ? 'destructive' : 'secondary'}
              className="text-[11px]"
            >
              {netNumber > 0 ? '+ ເງິນເຂົ້າຫຼາຍກວ່າ' : netNumber < 0 ? '− ລາຍຈ່າຍຫຼາຍກວ່າ' : 'ສົມດຸນ'}
            </Badge>
          </div>

          <div className="mt-3">
            <div className="text-[11px] text-muted-foreground">
              ສະກຸນເງິນ {activeCurrency} (ຮັບ − ຈ່າຍ)
            </div>
            <div
              className={cn(
                'num mt-0.5 text-2xl font-bold tracking-tight',
                netNumber > 0
                  ? 'text-success'
                  : netNumber < 0
                    ? 'text-danger'
                    : 'text-foreground',
              )}
            >
              {netNumber > 0 ? '+' : ''}
              {formatByCurrency(currentSummary.net, activeCurrency)}
            </div>
          </div>

          {/* Sub currencies breakdown */}
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
            {activeCurrency !== 'LAK' ? (
              <div>
                <span className="text-muted-foreground">LAK: </span>
                <span
                  className={cn(
                    'num font-semibold',
                    Number(lakData.net) > 0
                      ? 'text-success'
                      : Number(lakData.net) < 0
                        ? 'text-danger'
                        : 'text-foreground',
                  )}
                >
                  {Number(lakData.net) > 0 ? '+' : ''}
                  {formatByCurrency(lakData.net, 'LAK')}
                </span>
              </div>
            ) : (
              <div>
                <span className="text-muted-foreground">THB: </span>
                <span
                  className={cn(
                    'num font-semibold',
                    Number(thbData.net) > 0
                      ? 'text-success'
                      : Number(thbData.net) < 0
                        ? 'text-danger'
                        : 'text-foreground',
                  )}
                >
                  {Number(thbData.net) > 0 ? '+' : ''}
                  {formatByCurrency(thbData.net, 'THB')}
                </span>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">
                {activeCurrency === 'USD' ? 'THB: ' : 'USD: '}
              </span>
              <span
                className={cn(
                  'num font-semibold',
                  Number(activeCurrency === 'USD' ? thbData.net : usdData.net) > 0
                    ? 'text-success'
                    : Number(activeCurrency === 'USD' ? thbData.net : usdData.net) < 0
                      ? 'text-danger'
                      : 'text-foreground',
                )}
              >
                {Number(activeCurrency === 'USD' ? thbData.net : usdData.net) > 0 ? '+' : ''}
                {formatByCurrency(
                  activeCurrency === 'USD' ? thbData.net : usdData.net,
                  activeCurrency === 'USD' ? 'THB' : 'USD',
                )}
              </span>
            </div>
          </div>

          {/* Overall summary footer */}
          <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
            <span>
              ທຸລະກຳລວມ:{' '}
              <span className="num font-medium text-foreground">
                {summary?.totalTransactions ?? 0} ລາຍການ
              </span>
            </span>
            <span className="num">
              ຮັບ: {summary?.totalIncomeCount ?? 0} | ຈ່າຍ: {summary?.totalExpenseCount ?? 0}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}

