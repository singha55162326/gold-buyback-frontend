'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import { formatByCurrency } from '@/lib/format';
import { TableStateRow } from './query-state';
import type { ApArPartnerRow } from './settle-ap-ar-cash-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const CURRENCIES = ['LAK', 'THB', 'USD'] as const;
type CurrencyCode = (typeof CURRENCIES)[number];

const CURRENCY_META: Record<CurrencyCode, { label: string; symbol: string }> = {
  LAK: { label: 'ກີບລາວ', symbol: '₭' },
  THB: { label: 'ບາດໄທ', symbol: '฿' },
  USD: { label: 'ໂດລາ', symbol: '$' },
};

function safeDec(value: string | number | null | undefined) {
  try {
    return dec(value ?? 0);
  } catch {
    return dec(0);
  }
}

interface GroupedSupplier {
  partnerId: string;
  partnerCode: string;
  partnerNameLo: string;
  isActive: boolean;
  hadActivity: boolean;
  rowsByCurrency: Partial<Record<CurrencyCode, ApArPartnerRow>>;
  currentByCurrency: Record<CurrencyCode, string>;
}

export interface SupplierCashSummaryDashboardProps {
  side: 'AP' | 'AR';
  partnerRows: ApArPartnerRow[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  selectedPartnerId: string;
  onSelectPartner: (partnerId: string) => void;
  onSettle: (row: ApArPartnerRow) => void;
}

/**
 * Dashboard ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier ຍອດປັດຈຸບັນ (LAK, THB, USD) ແບບ Module COH.
 *
 * - ພາບລວມ (Summary): ສະແດງ 1 ແຖວຕໍ່ແຫຼ່ງ Supplier ພ້ອມຍອດປັດຈຸບັນທັງ 3 ສະກຸນ (LAK / THB / USD) ແລະ ແຖວລວມ.
 * - ລາຍລະອຽດ (Detailed): ສະແດງຍອດຍົກມາ, (+), (−), ຍອດປັດຈຸບັນ ແຍກຕາມສະກຸນເງິນ.
 */
export function SupplierCashSummaryDashboard({
  side,
  partnerRows,
  isLoading,
  isError,
  error,
  onRetry,
  selectedPartnerId,
  onSelectPartner,
  onSettle,
}: SupplierCashSummaryDashboardProps) {
  const [viewMode, setViewMode] = useState<'summary' | 'detailed'>('summary');

  const partnerHeading = side === 'AP' ? 'ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier / ຊ່າງ' : 'ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier / ຄູ່ຄ້າ';
  const partnerColLabel = side === 'AP' ? 'Supplier / ຊ່າງ' : 'ແຫຼ່ງ / ຄູ່ຄ້າ';

  const suppliers = useMemo<GroupedSupplier[]>(() => {
    const map = new Map<string, GroupedSupplier>();
    for (const row of partnerRows) {
      let group = map.get(row.partnerId);
      if (!group) {
        group = {
          partnerId: row.partnerId,
          partnerCode: row.partnerCode,
          partnerNameLo: row.partnerNameLo,
          isActive: row.isActive !== false,
          hadActivity: false,
          rowsByCurrency: {},
          currentByCurrency: { LAK: '0', THB: '0', USD: '0' },
        };
        map.set(row.partnerId, group);
      }
      group.rowsByCurrency[row.currency] = row;
      group.currentByCurrency[row.currency] = row.current;
      if (
        safeDec(row.broughtForward).gt(0) ||
        safeDec(row.increases).gt(0) ||
        safeDec(row.decreases).gt(0)
      ) {
        group.hadActivity = true;
      }
    }
    return Array.from(map.values());
  }, [partnerRows]);

  const totalsByCurrency = useMemo(() => {
    const sums: Record<CurrencyCode, ReturnType<typeof dec>> = {
      LAK: dec(0),
      THB: dec(0),
      USD: dec(0),
    };
    for (const row of partnerRows) {
      sums[row.currency] = sums[row.currency].plus(safeDec(row.current));
    }
    return {
      LAK: sums.LAK.toFixed(),
      THB: sums.THB.toFixed(),
      USD: sums.USD.toFixed(),
    };
  }, [partnerRows]);

  const colSpan = viewMode === 'summary' ? 5 : 7;

  return (
    <Card
      aria-label={`${partnerHeading} — ຍອດປັດຈຸບັນ LAK, THB, USD`}
      data-fade
      className="overflow-hidden rounded-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <svg
                  className="h-4 w-4 shrink-0 text-[var(--gold)]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 21h18M4 21V7a1 1 0 011-1h5v15M14 21V11a1 1 0 011-1h4a1 1 0 011 1v10M7.5 10h.01M7.5 14h.01M17 14h.01"
                  />
                </svg>
                <span>{partnerHeading} (LAK · THB · USD)</span>
              </span>
              <Badge variant="secondary" className="tabular-nums font-normal">
                {suppliers.length} ແຫຼ່ງ
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              ຄລິກທີ່ແຖວເພື່ອກອງປະຫວັດສະເພາະແຫຼ່ງ Supplier ນັ້ນ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedPartnerId && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-primary"
              onClick={() => onSelectPartner('')}
            >
              ສະແດງທຸກແຫຼ່ງ
            </Button>
          )}

          {/* COH-style View Mode Toggle */}
          <Tabs
            value={viewMode}
            onValueChange={(v) => setViewMode(v as 'summary' | 'detailed')}
          >
            <TabsList aria-label="ມຸມມອງ ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier">
              <TabsTrigger value="summary" className="text-xs">
                ພາບລວມ (Summary)
              </TabsTrigger>
              <TabsTrigger value="detailed" className="text-xs">
                ລາຍລະອຽດ (Detailed)
                {partnerRows.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[10px] tabular-nums">
                    {partnerRows.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* COH-style 3-Currency Summary Strip for Supplier Balances */}
      {!isError && (
        <div className="grid grid-cols-1 gap-3 border-b border-border bg-secondary/50 px-5 py-3.5 sm:grid-cols-3">
          {CURRENCIES.map((cur) => {
            const total = safeDec(totalsByCurrency[cur]);
            const tone = total.gt(0)
              ? 'text-[var(--gold-text)]'
              : total.lt(0)
                ? 'text-[var(--danger)]'
                : 'text-foreground';
            return (
              <div
                key={cur}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--gold)]/30 bg-accent text-xs font-bold text-[var(--gold-text)]"
                    aria-hidden="true"
                  >
                    {CURRENCY_META[cur].symbol}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">{cur}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      ລວມຍອດປັດຈຸບັນ ({CURRENCY_META[cur].label})
                    </div>
                  </div>
                </div>
                <div className={`num tabular-nums text-right text-base font-bold tracking-tight ${tone}`}>
                  {isLoading ? '…' : formatByCurrency(totalsByCurrency[cur], cur)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div tabIndex={0} role="region" aria-label={partnerHeading}>
        <Table>
          <TableHeader>
            {viewMode === 'summary' ? (
              <TableRow>
                <TableHead>{partnerColLabel}</TableHead>
                <TableHead className="text-right">ຍອດປັດຈຸບັນ (LAK)</TableHead>
                <TableHead className="text-right">ຍອດປັດຈຸບັນ (THB)</TableHead>
                <TableHead className="text-right">ຍອດປັດຈຸບັນ (USD)</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            ) : (
              <TableRow>
                <TableHead>{partnerColLabel}</TableHead>
                <TableHead>ສະກຸນເງິນ</TableHead>
                <TableHead className="text-right">ຍອດຍົກມາ</TableHead>
                <TableHead className="text-right">(+)</TableHead>
                <TableHead className="text-right">(−)</TableHead>
                <TableHead className="text-right">ຍອດປັດຈຸບັນ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            )}
          </TableHeader>
          <TableBody>
            <TableStateRow
              colSpan={colSpan}
              isLoading={isLoading}
              isError={isError}
              error={error}
              isEmpty={viewMode === 'summary' ? suppliers.length === 0 : partnerRows.length === 0}
              emptyText="ຍັງບໍ່ມີຍອດຄ້າງ"
              onRetry={onRetry}
            />

            {viewMode === 'summary'
              ? suppliers.map((sup) => {
                  const isSelected = selectedPartnerId === sup.partnerId;
                  const settleableRows = CURRENCIES.map((cur) => sup.rowsByCurrency[cur]).filter(
                    (r): r is ApArPartnerRow => (r ? safeDec(r.current).gt(0) : false),
                  );

                  return (
                    <TableRow
                      key={sup.partnerId}
                      data-state={isSelected ? 'selected' : undefined}
                      className={`cursor-pointer ${isSelected ? 'font-medium' : ''}`}
                      onClick={() =>
                        onSelectPartner(isSelected ? '' : sup.partnerId)
                      }
                    >
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-foreground">{sup.partnerNameLo}</span>
                          {sup.isActive === false && (
                            <Badge variant="secondary" className="text-[10px]">ປິດນຳໃຊ້</Badge>
                          )}
                          {isSelected && (
                            <Badge variant="info" className="text-[10px]">ເລືອກຢູ່</Badge>
                          )}
                        </div>
                      </TableCell>
                      {CURRENCIES.map((cur) => {
                        const val = safeDec(sup.currentByCurrency[cur]);
                        const valClass = val.gt(0)
                          ? 'font-semibold text-[var(--gold-text)]'
                          : val.lt(0)
                            ? 'font-semibold text-[var(--danger)]'
                            : 'text-muted-foreground';
                        return (
                          <TableCell key={cur} className={`num tabular-nums text-right ${valClass}`}>
                            {formatByCurrency(sup.currentByCurrency[cur], cur)}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        {settleableRows.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            {sup.hadActivity ? 'ຊຳຣະຄົບແລ້ວ' : 'ບໍ່ມີຍອດຄ້າງ'}
                          </span>
                        ) : settleableRows.length === 1 ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-haspopup="dialog"
                            onClick={() => onSettle(settleableRows[0]!)}
                          >
                            {side === 'AR' ? 'ຮັບເງິນ' : 'Payment'}
                          </Button>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {settleableRows.map((r) => (
                              <Button
                                key={r.currency}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                aria-haspopup="dialog"
                                onClick={() => onSettle(r)}
                              >
                                {side === 'AR' ? 'ຮັບ' : 'ຈ່າຍ'} {r.currency}
                              </Button>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              : partnerRows.map((row) => {
                  const isSelected = selectedPartnerId === row.partnerId;
                  const hasOutstanding = safeDec(row.current).gt(0);
                  const hadActivity =
                    safeDec(row.broughtForward).gt(0) ||
                    safeDec(row.increases).gt(0) ||
                    safeDec(row.decreases).gt(0);

                  return (
                    <TableRow
                      key={`${row.partnerId}-${row.currency}`}
                      data-state={isSelected ? 'selected' : undefined}
                      className={`cursor-pointer ${isSelected ? 'font-medium' : ''}`}
                      onClick={() =>
                        onSelectPartner(isSelected ? '' : row.partnerId)
                      }
                    >
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-foreground">{row.partnerNameLo}</span>
                          {row.isActive === false && (
                            <Badge variant="secondary" className="text-[10px]">ປິດນຳໃຊ້</Badge>
                          )}
                          {isSelected && (
                            <Badge variant="info" className="text-[10px]">ເລືອກຢູ່</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">{row.currency}</Badge>
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {formatByCurrency(row.broughtForward, row.currency)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right text-[var(--success)]">
                        {formatByCurrency(row.increases, row.currency)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right text-[var(--danger)]">
                        {formatByCurrency(row.decreases, row.currency)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatByCurrency(row.current, row.currency)}
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        {hasOutstanding ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-haspopup="dialog"
                            onClick={() => onSettle(row)}
                          >
                            {side === 'AR' ? 'ຮັບເງິນ' : 'Payment'}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {hadActivity ? 'ຊຳຣະຄົບແລ້ວ' : 'ບໍ່ມີຍອດຄ້າງ'}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
          </TableBody>

          {viewMode === 'summary' && suppliers.length > 0 && !isLoading && !isError && (
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold text-foreground">
                  ລວມແຫຼ່ງ Supplier ({suppliers.length})
                </TableCell>
                {CURRENCIES.map((cur) => (
                  <TableCell key={cur} className="num tabular-nums text-right font-bold text-[var(--gold-text)]">
                    {formatByCurrency(totalsByCurrency[cur], cur)}
                  </TableCell>
                ))}
                <TableCell />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
        {viewMode === 'summary'
          ? 'ສະຫຼຸບຍອດປັດຈຸບັນຕາມແຫຼ່ງ Supplier (LAK · THB · USD) = ຍອດຍົກມາ + (+) − (−) ຕາມແຕ່ລະສະກຸນເງິນ'
          : 'ສະແດງລາຍລະອຽດການເຄື່ອນໄຫວແຍກຕາມແຫຼ່ງ Supplier ແລະ ສະກຸນເງິນ'}
      </p>
    </Card>
  );
}
