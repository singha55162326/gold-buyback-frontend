'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import { formatByCurrency } from '@/lib/format';
import { TableStateRow } from './query-state';
import type { ApArPartnerRow } from './settle-ap-ar-cash-modal';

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
    <section
      aria-label={`${partnerHeading} — ຍອດປັດຈຸບັນ LAK, THB, USD`}
      data-fade
      className="card"
    >
      <div className="card-header flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 card-title">
                <svg
                  className="h-4 w-4 text-[var(--gold-icon)] shrink-0"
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
              <span className="badge recessed text-muted">{suppliers.length} ແຫຼ່ງ</span>
            </div>
            <p className="text-xs text-muted mt-0.5">
              ຄລິກທີ່ແຖວເພື່ອກອງປະຫວັດສະເພາະແຫຼ່ງ Supplier ນັ້ນ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedPartnerId && (
            <button
              type="button"
              className="filter-clear cursor-pointer"
              onClick={() => onSelectPartner('')}
            >
              ສະແດງທຸກແຫຼ່ງ
            </button>
          )}

          {/* COH-style View Mode Toggle */}
          <div className="seg" role="tablist" aria-label="ມຸມມອງ ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier">
            <button
              type="button"
              role="tab"
              className="seg-btn cursor-pointer"
              aria-selected={viewMode === 'summary'}
              onClick={() => setViewMode('summary')}
            >
              ພາບລວມ (Summary)
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn cursor-pointer"
              aria-selected={viewMode === 'detailed'}
              onClick={() => setViewMode('detailed')}
            >
              ລາຍລະອຽດ (Detailed)
              {partnerRows.length > 0 && <span className="seg-count">{partnerRows.length}</span>}
            </button>
          </div>
        </div>
      </div>

      {/* COH-style 3-Currency Summary Strip for Supplier Balances */}
      {!isError && (
        <div className="grid grid-cols-1 gap-3 border-b border-line bg-recessed px-5 py-3.5 sm:grid-cols-3">
          {CURRENCIES.map((cur) => {
            const total = safeDec(totalsByCurrency[cur]);
            const tone = total.gt(0)
              ? 'text-gold'
              : total.lt(0)
                ? 'text-danger'
                : 'text-fg-strong';
            return (
              <div
                key={cur}
                className="summary-card flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-gold-tint text-xs font-bold text-gold"
                    aria-hidden="true"
                  >
                    {CURRENCY_META[cur].symbol}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-fg-strong">{cur}</div>
                    <div className="text-[11px] text-muted truncate">
                      ລວມຍອດປັດຈຸບັນ ({CURRENCY_META[cur].label})
                    </div>
                  </div>
                </div>
                <div className={`num text-base font-bold tracking-tight text-right ${tone}`}>
                  {isLoading ? '…' : formatByCurrency(totalsByCurrency[cur], cur)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="table-wrap" tabIndex={0} role="region" aria-label={partnerHeading}>
        <table className="table">
          <thead>
            {viewMode === 'summary' ? (
              <tr>
                <th>{partnerColLabel}</th>
                <th className="text-right">ຍອດປັດຈຸບັນ (LAK)</th>
                <th className="text-right">ຍອດປັດຈຸບັນ (THB)</th>
                <th className="text-right">ຍອດປັດຈຸບັນ (USD)</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            ) : (
              <tr>
                <th>{partnerColLabel}</th>
                <th>ສະກຸນເງິນ</th>
                <th className="text-right">ຍອດຍົກມາ</th>
                <th className="text-right">(+)</th>
                <th className="text-right">(−)</th>
                <th className="text-right">ຍອດປັດຈຸບັນ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            )}
          </thead>
          <tbody>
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
                    <tr
                      key={sup.partnerId}
                      className={`cursor-pointer transition-colors hover:bg-recessed ${
                        isSelected ? 'bg-gold-tint font-medium' : ''
                      }`}
                      onClick={() =>
                        onSelectPartner(isSelected ? '' : sup.partnerId)
                      }
                    >
                      <td className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-fg-strong">{sup.partnerNameLo}</span>
                          {sup.isActive === false && (
                            <span className="badge recessed text-[10px]">ປິດນຳໃຊ້</span>
                          )}
                          {isSelected && (
                            <span className="badge status-info text-[10px]">ເລືອກຢູ່</span>
                          )}
                        </div>
                      </td>
                      {CURRENCIES.map((cur) => {
                        const val = safeDec(sup.currentByCurrency[cur]);
                        const valClass = val.gt(0)
                          ? 'font-semibold text-gold'
                          : val.lt(0)
                            ? 'font-semibold text-danger'
                            : 'text-muted';
                        return (
                          <td key={cur} className={`num text-right ${valClass}`}>
                            {formatByCurrency(sup.currentByCurrency[cur], cur)}
                          </td>
                        );
                      })}
                      <td className="text-right" onClick={(e) => e.stopPropagation()}>
                        {settleableRows.length === 0 ? (
                          <span className="text-xs text-muted">
                            {sup.hadActivity ? 'ຊຳຣະຄົບແລ້ວ' : 'ບໍ່ມີຍອດຄ້າງ'}
                          </span>
                        ) : settleableRows.length === 1 ? (
                          <button
                            type="button"
                            className="btn-ghost cursor-pointer"
                            aria-haspopup="dialog"
                            onClick={() => onSettle(settleableRows[0]!)}
                          >
                            {side === 'AR' ? 'ຮັບເງິນ' : 'Payment'}
                          </button>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {settleableRows.map((r) => (
                              <button
                                key={r.currency}
                                type="button"
                                className="btn-ghost btn-sm h-7 min-h-0 px-2 text-[11px] cursor-pointer"
                                aria-haspopup="dialog"
                                onClick={() => onSettle(r)}
                              >
                                {side === 'AR' ? 'ຮັບ' : 'ຈ່າຍ'} {r.currency}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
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
                    <tr
                      key={`${row.partnerId}-${row.currency}`}
                      className={`cursor-pointer transition-colors hover:bg-recessed ${
                        isSelected ? 'bg-gold-tint font-medium' : ''
                      }`}
                      onClick={() =>
                        onSelectPartner(isSelected ? '' : row.partnerId)
                      }
                    >
                      <td className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-fg-strong">{row.partnerNameLo}</span>
                          {row.isActive === false && (
                            <span className="badge recessed text-[10px]">ປິດນຳໃຊ້</span>
                          )}
                          {isSelected && (
                            <span className="badge status-info text-[10px]">ເລືອກຢູ່</span>
                          )}
                        </div>
                      </td>
                      <td>{row.currency}</td>
                      <td className="num text-right">
                        {formatByCurrency(row.broughtForward, row.currency)}
                      </td>
                      <td className="num text-right text-success">
                        {formatByCurrency(row.increases, row.currency)}
                      </td>
                      <td className="num text-right text-danger">
                        {formatByCurrency(row.decreases, row.currency)}
                      </td>
                      <td className="num text-right font-semibold">
                        {formatByCurrency(row.current, row.currency)}
                      </td>
                      <td className="text-right" onClick={(e) => e.stopPropagation()}>
                        {hasOutstanding ? (
                          <button
                            type="button"
                            className="btn-ghost cursor-pointer"
                            aria-haspopup="dialog"
                            onClick={() => onSettle(row)}
                          >
                            {side === 'AR' ? 'ຮັບເງິນ' : 'Payment'}
                          </button>
                        ) : (
                          <span className="text-xs text-muted">
                            {hadActivity ? 'ຊຳຣະຄົບແລ້ວ' : 'ບໍ່ມີຍອດຄ້າງ'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
          </tbody>

          {viewMode === 'summary' && suppliers.length > 0 && !isLoading && !isError && (
            <tfoot>
              <tr className="border-t border-line bg-recessed font-semibold">
                <td className="text-fg-strong">ລວມແຫຼ່ງ Supplier ({suppliers.length})</td>
                {CURRENCIES.map((cur) => (
                  <td key={cur} className="num text-right text-gold font-bold">
                    {formatByCurrency(totalsByCurrency[cur], cur)}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <p className="border-t border-line px-5 py-3 text-xs text-muted">
        {viewMode === 'summary'
          ? 'ສະຫຼຸບຍອດປັດຈຸບັນຕາມແຫຼ່ງ Supplier (LAK · THB · USD) = ຍອດຍົກມາ + (+) − (−) ຕາມແຕ່ລະສະກຸນເງິນ'
          : 'ສະແດງລາຍລະອຽດການເຄື່ອນໄຫວແຍກຕາມແຫຼ່ງ Supplier ແລະ ສະກຸນເງິນ'}
      </p>
    </section>
  );
}
