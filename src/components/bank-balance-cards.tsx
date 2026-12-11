'use client';

import type { ReactNode } from 'react';
import { formatByCurrency } from '@/lib/format';
import type { BankCurrencyFilter } from '@/components/bank-summary-dashboard';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface BankBalanceRow {
  bankAccountId: string;
  bankCode: string;
  bankNameLo: string;
  currency: 'LAK' | 'THB' | 'USD';
  inflow: string;
  outflow: string;
  actual: string;
  /**
   * Reconciliation figures. Optional because Bank (To Day) does not fetch
   * them — the cashier sees what moved, the Financial Controller reconciles.
   */
  net?: string | null;
  variance?: string | null;
}

function VarianceValue({
  variance,
  currency,
}: {
  variance: string | null | undefined;
  currency: BankBalanceRow['currency'];
}) {
  const num = variance === null || variance === undefined ? null : Number(variance);
  if (num === null) {
    return <span className="num text-muted-foreground">—</span>;
  }
  if (num === 0) {
    return (
      <span className="num inline-flex items-center gap-1 font-medium text-success">
        <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
        {formatByCurrency(variance, currency)}
      </span>
    );
  }
  return (
    <Badge variant="destructive" className="num rounded-md px-1.5 py-0.5 font-semibold">
      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 9v2m0 4h.01M10.29 3.86l-8.3 14.38A1 1 0 002.86 20h18.28a1 1 0 00.87-1.76l-8.3-14.38a1 1 0 00-1.72 0z"
        />
      </svg>
      {formatByCurrency(variance, currency)}
    </Badge>
  );
}

/**
 * ຍອດ Bank ຕົວຈິງ — one horizontal strip per bank with LAK / THB / USD
 * arranged side-by-side in columns (or a flat table when `viewMode="table"`).
 *
 * Laying currencies horizontally instead of stacking them vertically keeps
 * every bank compact and aligns the same currency down the page so balances
 * across banks can be compared at a glance.
 */
export function BankBalanceCards({
  rows,
  renderNet,
  showVariance = true,
  currencyFilter = 'ALL',
  viewMode = 'cards',
  selectedBank = null,
  onSelectBank,
}: {
  rows: BankBalanceRow[];
  renderNet?: (row: BankBalanceRow) => ReactNode;
  showVariance?: boolean;
  currencyFilter?: BankCurrencyFilter;
  viewMode?: 'cards' | 'table';
  selectedBank?: string | null;
  onSelectBank?: (bankNameLo: string | null) => void;
}) {
  const filteredRows =
    currencyFilter === 'ALL' ? rows : rows.filter((r) => r.currency === currencyFilter);

  // Preserve the API's order (sortOrder) rather than sorting by name.
  const banks: { id: string; nameLo: string; code: string; rows: BankBalanceRow[] }[] = [];
  for (const row of filteredRows) {
    let bank = banks.find((b) => b.id === row.bankAccountId);
    if (!bank) {
      bank = { id: row.bankAccountId, nameLo: row.bankNameLo, code: row.bankCode, rows: [] };
      banks.push(bank);
    }
    bank.rows.push(row);
  }

  if (banks.length === 0) {
    return <p className="px-5 py-8 text-center text-sm text-muted-foreground">ຍັງບໍ່ມີບັນຊີທະນາຄານ</p>;
  }

  if (viewMode === 'table') {
    return (
      <div tabIndex={0} role="region" aria-label="ຕາຕະລາງຍອດ Bank">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>ທະນາຄານ</TableHead>
              <TableHead>ສະກຸນເງິນ</TableHead>
              <TableHead className="text-right">ຍອດຕົວຈິງ</TableHead>
              <TableHead className="text-right">(+) ເຂົ້າ</TableHead>
              <TableHead className="text-right">(−) ອອກ</TableHead>
              {renderNet && <TableHead className="text-right">ເງິນ Bank ສຸດທິ</TableHead>}
              {showVariance && <TableHead className="text-right">ຍອດເງິນຂາດດຸນ</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.map((row) => {
              const isSelected = selectedBank === row.bankNameLo;
              return (
                <TableRow
                  key={`${row.bankAccountId}-${row.currency}`}
                  data-state={isSelected ? 'selected' : undefined}
                >
                  <TableCell>
                    {onSelectBank ? (
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelectBank(isSelected ? null : row.bankNameLo)}
                        className="inline-flex cursor-pointer items-center gap-2 text-left font-medium text-foreground transition-colors duration-150 hover:text-primary"
                        title="ກົດເພື່ອກັ່ນຕອງປະຫວັດຕາມທະນາຄານນີ້"
                      >
                        <span>{row.bankNameLo}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">{row.bankCode}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-2 font-medium text-foreground">
                        <span>{row.bankNameLo}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">{row.bankCode}</span>
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="gold">{row.currency}</Badge>
                  </TableCell>
                  <TableCell className="num text-right font-semibold text-foreground">
                    {formatByCurrency(row.actual, row.currency)}
                  </TableCell>
                  <TableCell className="num text-right text-success">
                    (+) {formatByCurrency(row.inflow, row.currency)}
                  </TableCell>
                  <TableCell className="num text-right text-danger">
                    (−) {formatByCurrency(row.outflow, row.currency)}
                  </TableCell>
                  {renderNet && <TableCell className="num text-right">{renderNet(row)}</TableCell>}
                  {showVariance && (
                    <TableCell className="text-right">
                      <VarianceValue variance={row.variance} currency={row.currency} />
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-4 sm:p-5">
      {banks.map((bank) => {
        const isSelected = selectedBank === bank.nameLo;
        const issueCount = showVariance
          ? bank.rows.filter(
              (r) => r.variance !== null && r.variance !== undefined && Number(r.variance) !== 0,
            ).length
          : 0;
        const colsClass =
          bank.rows.length === 1
            ? 'grid-cols-1'
            : bank.rows.length === 2
              ? 'grid-cols-1 md:grid-cols-2 md:divide-x md:divide-y-0'
              : 'grid-cols-1 md:grid-cols-3 md:divide-x md:divide-y-0';

        return (
          <section
            key={bank.id}
            className={cn(
              'overflow-hidden rounded-xl border bg-card shadow-xs transition-colors duration-200',
              isSelected
                ? 'border-[var(--gold)] ring-2 ring-[var(--gold)]/20'
                : 'border-border',
            )}
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-2.5">
              {onSelectBank ? (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectBank(isSelected ? null : bank.nameLo)}
                  className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title={isSelected ? 'ກົດເພື່ອຍົກເລີກການກັ່ນຕອງ' : 'ກົດເພື່ອກັ່ນຕອງປະຫວັດ Bank ດ້ານລຸ່ມ'}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-[var(--gold-text)]"
                    aria-hidden="true"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.8}
                        d="M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18M12 3l9 5H3l9-5z"
                      />
                    </svg>
                  </span>
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h3 className="truncate font-semibold text-foreground transition-colors duration-150 group-hover:text-primary">
                      {bank.nameLo}
                    </h3>
                    <span className="font-mono text-[11px] text-muted-foreground">{bank.code}</span>
                    {isSelected && (
                      <span className="text-[11px] font-medium text-[var(--gold-text)]">· ກຳລັງກັ່ນຕອງປະຫວັດ</span>
                    )}
                  </div>
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-[var(--gold-text)]"
                    aria-hidden="true"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.8}
                        d="M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18M12 3l9 5H3l9-5z"
                      />
                    </svg>
                  </span>
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h3 className="truncate font-semibold text-foreground">{bank.nameLo}</h3>
                    <span className="font-mono text-[11px] text-muted-foreground">{bank.code}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                {issueCount > 0 && (
                  <Badge variant="destructive" className="shrink-0 num">ຂາດດຸນ {issueCount}</Badge>
                )}
                {onSelectBank && (
                  <span className="hidden text-[11px] text-muted-foreground sm:inline">
                    {isSelected ? 'ກົດອີກຄັ້ງເພື່ອຍົກເລີກ' : 'ກົດຊື່ທະນາຄານເພື່ອກັ່ນຕອງ'}
                  </span>
                )}
              </div>
            </header>

            <dl className={cn('grid divide-y divide-border', colsClass)}>
              {bank.rows.map((row) => (
                <div key={row.currency} className="px-4 py-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt>
                      <Badge variant="gold">{row.currency}</Badge>
                    </dt>
                    <dd className="num text-base font-bold text-foreground sm:text-lg">
                      {formatByCurrency(row.actual, row.currency)}
                    </dd>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="num inline-flex items-center gap-1 text-success">
                      <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5m0 0l5 5m-5-5v12" />
                      </svg>
                      {formatByCurrency(row.inflow, row.currency)}
                    </span>
                    <span className="num inline-flex items-center gap-1 text-danger">
                      <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 13l-5 5m0 0l-5-5m5 5V6" />
                      </svg>
                      {formatByCurrency(row.outflow, row.currency)}
                    </span>
                  </div>

                  {(renderNet || showVariance) && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/80 pt-2.5 text-xs">
                      {renderNet && (
                        <div className="inline-flex items-center gap-1">
                          <span className="text-muted-foreground" title="ເງິນ Bank ສຸດທິ">ສຸດທິ:</span>
                          <span className="num font-medium text-foreground">{renderNet(row)}</span>
                        </div>
                      )}

                      {showVariance && (
                        <div className="inline-flex items-center gap-1">
                          <span className="text-muted-foreground" title="ຍອດເງິນຂາດດຸນ">ຂາດດຸນ:</span>
                          <VarianceValue variance={row.variance} currency={row.currency} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
