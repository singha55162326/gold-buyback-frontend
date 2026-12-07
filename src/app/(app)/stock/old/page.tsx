'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import { getStoredUser } from '@/lib/api';
import {
  StockMovementDialog,
  type MovementKind,
} from '@/components/stock-movement-dialog';
import { formatGrams, formatInt, formatLak, gramsToBaht } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { StatCard } from '@/components/stat-card';
import { QueryErrorNotice } from '@/components/query-state';
import { useHistoryRange } from '@/components/date-range';
import { useTimeSearchFilter } from '@/components/time-search-filter';
import {
  stockOldKeys,
  useOldStockWac,
  useOldStockBalances,
  useNewStockBalances,
  useStockMasterData,
} from '@/lib/stock-old-api';
import {
  compareBalancesByClosingDesc,
  computeOldTypeRates,
  groupOldLedgerRows,
  safeDec,
  type TypeBalance,
  type LedgerRow,
} from './types';
import { TypeBalanceTable } from './components/type-balance-table';
import { TypeBalanceViewModal } from './components/type-balance-view-modal';
import { TypeBalanceEditModal } from './components/type-balance-edit-modal';
import { HistoryTable } from './components/history-table';
import { MovementViewModal } from './components/movement-view-modal';
import { MovementEditModal } from './components/movement-edit-modal';

type OldStockTab = 'BALANCES' | 'HISTORY';

/** TOR §7.3 — Stock (OLD), ສາງຄຳເກົ່າ. */
export default function StockOldPage() {
  const [dialog, setDialog] = useState<MovementKind | null>(null);
  const [activeTab, setActiveTab] = useState<OldStockTab>('BALANCES');
  const user = getStoredUser();
  const canMove =
    user?.role === 'WAREHOUSE' || user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const isAdmin = user?.role === 'ADMIN';

  // Modal states for TypeBalance (ຍອດແຍກຕາມປະເພດຄຳ)
  const [viewingBalance, setViewingBalance] = useState<TypeBalance | null>(null);
  const [editingBalance, setEditingBalance] = useState<TypeBalance | null>(null);

  // Modal states for LedgerRow (ປະຫວັດ Stock (OLD))
  const [viewingRow, setViewingRow] = useState<LedgerRow | null>(null);
  const [editingRow, setEditingRow] = useState<LedgerRow | null>(null);

  // Queries
  const {
    data: wac,
    isError: wacFailed,
    error: wacError,
    refetch: refetchWac,
  } = useOldStockWac();

  const {
    data: rawBalances = [],
    isError: balancesFailed,
    error: balancesError,
    refetch: refetchBalances,
  } = useOldStockBalances();

  const balances = useMemo(
    () => rawBalances.filter((b) => b.goldType?.isStockType !== false),
    [rawBalances],
  );

  const { data: newBalances = [] } = useNewStockBalances(Boolean(editingRow));
  const masterData = useStockMasterData(true);

  // Search & goldType filter state (time filter removed)
  const [selectedGoldTypeId, setSelectedGoldTypeId] = useState<string>('');
  const timeSearch = useTimeSearchFilter();

  // Ledger history with date range, search & goldType filter
  const historyRange = useHistoryRange<LedgerRow>(
    stockOldKeys.history(selectedGoldTypeId),
    '/stock/old/history',
    {
      params: {
        ...(selectedGoldTypeId ? { goldTypeId: selectedGoldTypeId } : {}),
        search: timeSearch.debouncedSearch || undefined,
      },
    },
  );
  const history = historyRange.rows;
  const historyFailed = historyRange.isError;
  const historyError = historyRange.error;
  const refetchHistory = historyRange.refetch;

  const sortedDashboardBalances = useMemo(
    () => [...balances].sort(compareBalancesByClosingDesc),
    [balances],
  );

  const balanceStats = useMemo(() => {
    let inStockCount = 0;
    let totalWeight = dec(0);
    for (const b of balances) {
      const w = safeDec(b.closingWeightG);
      if (w.gt(0)) inStockCount += 1;
      totalWeight = totalWeight.plus(w);
    }
    return { inStockCount, totalWeight };
  }, [balances]);

  const groupedHistory = useMemo(() => groupOldLedgerRows(history), [history]);

  return (
    <div className="space-y-6">
      <PageHead
        title="Stock (OLD) — ສາງຄຳເກົ່າ"
        subtitle="ຍອດຄຳເກົ່າແຍກຕາມປະເພດຄຳ · ນ້ຳໜັກ ແລະ ຕົ້ນທຶນສະສົມ (TOR §7.3)"
        actions={
          canMove ? (
            <>
              <button className="btn-primary" onClick={() => setDialog('IN')}>
                IN
              </button>
              <button className="btn-secondary" onClick={() => setDialog('OUT')}>
                OUT
              </button>
              <button className="btn-secondary" onClick={() => setDialog('TRANSFER')}>
                Transfer (OLD) ເປັນ (NEW)
              </button>
            </>
          ) : undefined
        }
      />

      {dialog && (
        <StockMovementDialog
          kind={dialog}
          scope="OLD"
          onClose={() => setDialog(null)}
          initialBalances={balances}
        />
      )}

      {wacFailed && (
        <QueryErrorNotice error={wacError} onRetry={() => void refetchWac()} />
      )}

      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            label="GOLD (g) OLD"
            value={wac ? `${formatGrams(wac.oldWeightG, 2)} g` : '—'}
            sub={wac ? `${gramsToBaht(wac.oldWeightG)} ບາດ` : undefined}
          />
          <StatCard
            label="ຕົ້ນທຶນຄຳ OLD"
            value={wac ? formatLak(wac.oldCost) : '—'}
            sub="LAK"
          />
        </div>

        {sortedDashboardBalances.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {sortedDashboardBalances.map((b) => {
              const { pricePerG, pricePerBaht } = computeOldTypeRates(
                b.closingWeightG,
                b.closingCost,
              );
              const closingCostText = formatLak(b.closingCost);
              const hasClosingCost = closingCostText !== '—';
              const hasPositiveCost = safeDec(b.closingCost).gt(0);
              const isLongCost = closingCostText.length >= 13;
              const perGText = pricePerG ? formatLak(pricePerG.toFixed()) : '—';
              const perBahtText = pricePerBaht ? formatLak(pricePerBaht.toFixed()) : '—';
              return (
                <div key={b.id} data-fade className="card relative min-w-0 p-5">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                  >
                    <span className="stat-glow" />
                  </span>
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="section-label">{b.goldType.nameLo}</span>
                    <span className="badge recessed num text-[11px] text-muted">
                      {formatGrams(b.closingWeightG, 2)} g
                    </span>
                  </div>
                  <div className="relative mt-3 space-y-2 border-t border-line/60 pt-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="shrink-0 text-xs text-muted">ຕົ້ນທຶນຄົງເຫຼືອ</span>
                      <span
                        className={`num whitespace-nowrap font-semibold ${
                          isLongCost ? 'text-sm' : 'text-base'
                        } ${hasPositiveCost ? 'text-fg-strong' : 'text-muted'}`}
                        title={closingCostText}
                      >
                        {closingCostText}{' '}
                        {hasClosingCost && (
                          <span className="text-[11px] font-normal text-muted">LAK</span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="shrink-0 text-xs text-muted">ລາຄາ/g</span>
                      <span className="num whitespace-nowrap text-base font-semibold text-gold" title={perGText}>
                        {perGText}{' '}
                        {pricePerG && <span className="text-[11px] font-normal text-muted">LAK</span>}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="shrink-0 text-xs text-muted">ລາຄາ/ບາດ</span>
                      <span className="num whitespace-nowrap text-base font-semibold text-gold" title={perBahtText}>
                        {perBahtText}{' '}
                        {pricePerBaht && <span className="text-[11px] font-normal text-muted">LAK</span>}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tab switcher: jump directly between type balances and Stock (OLD) history without scrolling */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="seg"
          role="tablist"
          aria-label="ມຸມມອງ Stock (OLD)"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              setActiveTab((prev) => (prev === 'BALANCES' ? 'HISTORY' : 'BALANCES'));
            }
          }}
        >
          <button
            id="tab-old-balances"
            type="button"
            role="tab"
            aria-selected={activeTab === 'BALANCES'}
            aria-controls="panel-old-balances"
            className="seg-btn cursor-pointer"
            onClick={() => setActiveTab('BALANCES')}
          >
            <span>ຍອດແຍກຕາມປະເພດຄຳ</span>
            <span className="seg-count">{formatInt(balances.length)}</span>
          </button>
          <button
            id="tab-old-history"
            type="button"
            role="tab"
            aria-selected={activeTab === 'HISTORY'}
            aria-controls="panel-old-history"
            className="seg-btn cursor-pointer"
            onClick={() => setActiveTab('HISTORY')}
          >
            <span>ປະຫວັດ Stock (OLD)</span>
            <span className="seg-count">{formatInt(groupedHistory.length)}</span>
          </button>
        </div>

        {activeTab === 'BALANCES' && balances.length > 0 && (
          <div className="num flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>
              ມີຍອດເຫຼືອ{' '}
              <strong className="font-semibold text-fg-strong">
                {formatInt(balanceStats.inStockCount)}
              </strong>{' '}
              / {formatInt(balances.length)} ປະເພດ
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ລວມ{' '}
              <strong className="font-semibold text-[var(--gold)]">
                {formatGrams(balanceStats.totalWeight, 2)} g
              </strong>
            </span>
          </div>
        )}
      </div>

      {activeTab === 'BALANCES' ? (
        <div
          id="panel-old-balances"
          role="tabpanel"
          aria-labelledby="tab-old-balances"
        >
          {/* ຍອດແຍກຕາມປະເພດຄຳ */}
          <TypeBalanceTable
            balances={balances}
            isError={balancesFailed}
            error={balancesError}
            onRetry={() => void refetchBalances()}
            isAdmin={isAdmin}
            onView={setViewingBalance}
            onEdit={setEditingBalance}
          />
        </div>
      ) : (
        <div
          id="panel-old-history"
          role="tabpanel"
          aria-labelledby="tab-old-history"
        >
          {/* ປະຫວັດ Stock (OLD) */}
          <HistoryTable
            historyRange={historyRange}
            searchFilter={timeSearch}
            rows={groupedHistory}
            isError={historyFailed}
            error={historyError}
            onRetry={() => void refetchHistory()}
            isAdmin={isAdmin}
            onView={setViewingRow}
            onEdit={setEditingRow}
            goldTypes={masterData.goldTypes}
            selectedGoldTypeId={selectedGoldTypeId}
            onGoldTypeChange={setSelectedGoldTypeId}
          />
        </div>
      )}

      {/* ─── Modals ─── */}
      <TypeBalanceViewModal
        balance={viewingBalance}
        onClose={() => setViewingBalance(null)}
      />

      {isAdmin && (
        <TypeBalanceEditModal
          balance={editingBalance}
          onClose={() => setEditingBalance(null)}
        />
      )}

      <MovementViewModal
        row={viewingRow}
        onClose={() => setViewingRow(null)}
      />

      {isAdmin && (
        <MovementEditModal
          row={editingRow}
          onClose={() => setEditingRow(null)}
          balances={balances}
          newBalances={newBalances}
          masterData={masterData}
          wac={wac}
        />
      )}
    </div>
  );
}
