'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api, ApiError, getStoredUser, type SessionUser } from '@/lib/api';
import { formatDateTime, formatByCurrency } from '@/lib/format';
import { clean, isDecimal } from '@/lib/validate';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { BankBalanceCards, type BankBalanceRow } from '@/components/bank-balance-cards';
import { BankSummaryDashboard, type BankCurrencyFilter } from '@/components/bank-summary-dashboard';
import { DateRangeFilter, useHistoryRange } from '@/components/date-range';
import { Pagination, usePagination } from '@/components/pagination';
import { Dialog } from '@/components/dialog';
import { NumberInput } from '@/components/number-input';
import { useToast } from '@/components/toast';

interface BankBalance {
  bankAccountId: string; bankCode: string; bankNameLo: string;
  currency: 'LAK' | 'THB' | 'USD';
  inflow: string; outflow: string; actual: string;
  net: string | null; variance: string | null;
}
interface Row {
  id: string; type: string; currency: string; amount: string;
  refType: string | null;
  note: string | null; createdAt: string; bankAccount: { nameLo: string };
  /** ຜູ້ລົງລາຍການ — ມາຈາກ API. */
  createdBy: string;
}

const TYPE_LABEL: Record<string, string> = {
  DEPOSIT: 'ຝາກ',
  WITHDRAW: 'ຖອນ',
  INCOME: 'ລາຍຮັບ',
  EXPENSE: 'ລາຍຈ່າຍ',
};

const CURRENCY_TABS: Array<{ value: BankCurrencyFilter; label: string }> = [
  { value: 'ALL', label: 'ທັງໝົດ' },
  { value: 'LAK', label: 'LAK' },
  { value: 'THB', label: 'THB' },
  { value: 'USD', label: 'USD' },
];

function PencilIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M16.862 4.487a2.1 2.1 0 112.97 2.97L7.5 19.79l-4 1 1-4L16.862 4.487z"
      />
    </svg>
  );
}

/**
 * TOR §3.7 — Module Bank (To Day).
 *
 * ຍອດເງິນຂາດດຸນ = ຍອດຕົວຈິງ − ຍອດສຸດທິ. A non-zero variance is the shop's
 * signal that the ledger and the bank statement have diverged, so it is
 * surfaced rather than reconciled away.
 */
export default function FcBankPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [user, setUser] = useState<SessionUser | null>(null);
  useEffect(() => {
    setUser(getStoredUser());
  }, []);
  const canEditNet = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [currencyFilter, setCurrencyFilter] = useState<BankCurrencyFilter>('ALL');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedBank, setSelectedBank] = useState<string | null>(null);

  const [editingRow, setEditingRow] = useState<BankBalanceRow | null>(null);
  const [netInput, setNetInput] = useState('');
  const [netError, setNetError] = useState<string | null>(null);

  const saveNet = useMutation({
    mutationFn: (payload: { bankAccountId: string; currency: BankBalanceRow['currency']; netAmount: string }) =>
      api.post('/cash/bank/net-balance', payload),
    onSuccess: () => {
      toast.success('ບັນທຶກຍອດເງິນສຸດທິສຳເລັດ');
      setEditingRow(null);
      setNetInput('');
      setNetError(null);
      void queryClient.invalidateQueries({ queryKey: ['cash', 'bank', 'balances'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setNetError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const openNetDialog = (row: BankBalanceRow) => {
    const decimals = row.currency === 'LAK' ? 0 : 2;
    const initial =
      row.net !== null && row.net !== undefined
        ? dec(row.net).toDecimalPlaces(decimals).toFixed()
        : '';
    setNetInput(initial);
    setNetError(null);
    setEditingRow(row);
  };

  const closeNetDialog = () => {
    if (saveNet.isPending) return;
    setEditingRow(null);
    setNetError(null);
  };

  const handleSubmitNet = (e: FormEvent) => {
    e.preventDefault();
    if (!editingRow || !isDecimal(netInput) || saveNet.isPending) return;
    saveNet.mutate({
      bankAccountId: editingRow.bankAccountId,
      currency: editingRow.currency,
      netAmount: clean(netInput),
    });
  };

  const previewVariance =
    editingRow && isDecimal(netInput) ? dec(editingRow.actual).minus(dec(clean(netInput))) : null;

  const balancesQuery = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const balances = balancesQuery.data ?? [];

  // ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້; the range is widened from the filter strip.
  const history = useHistoryRange<Row>(['cash', 'bank', 'history'], '/cash/bank/history', {
    refetchInterval: 30_000,
  });

  const filteredRows = useMemo(() => {
    return history.rows.filter((row) => {
      if (currencyFilter !== 'ALL' && row.currency !== currencyFilter) return false;
      if (selectedBank && row.bankAccount?.nameLo !== selectedBank) return false;
      return true;
    });
  }, [history.rows, currencyFilter, selectedBank]);

  const pager = usePagination(filteredRows);

  const hasFilters = currencyFilter !== 'ALL' || selectedBank !== null;

  const handleSelectCurrency = (next: BankCurrencyFilter) => {
    setCurrencyFilter(next);
    pager.reset();
  };

  const handleSelectBank = (bankNameLo: string | null) => {
    setSelectedBank(bankNameLo);
    pager.reset();
  };

  const handleClearFilters = () => {
    setCurrencyFilter('ALL');
    setSelectedBank(null);
    pager.reset();
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="Module Bank"
        subtitle="ຍອດ Bank ຕົວຈິງ ແຍກຕາມທະນາຄານ ແລະ ສະກຸນເງິນ · ຍອດເງິນຂາດດຸນ (TOR §3.7)"
      />

      {!balancesQuery.isError && (
        <BankSummaryDashboard
          rows={balances}
          isLoading={balancesQuery.isLoading}
          activeCurrency={currencyFilter}
          onSelectCurrency={handleSelectCurrency}
        />
      )}

      <div data-fade className="card">
        <div className="card-header flex-wrap gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="card-title">ຍອດ Bank (To Day)</h2>
            {selectedBank && (
              <span className="badge bg-gold-tint text-gold">
                {selectedBank}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="seg" role="tablist" aria-label="ກັ່ນຕອງຕາມສະກຸນເງິນ">
              {CURRENCY_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={currencyFilter === tab.value}
                  onClick={() => handleSelectCurrency(tab.value)}
                  className="seg-btn cursor-pointer"
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="seg" role="tablist" aria-label="ຮູບແບບການສະແດງຜົນ">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'cards'}
                aria-label="ສະແດງແບບກາດ"
                onClick={() => setViewMode('cards')}
                className="seg-btn cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.8}
                    d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z"
                  />
                </svg>
                <span className="hidden sm:inline">ກາດ</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'table'}
                aria-label="ສະແດງແບບຕາຕະລາງ"
                onClick={() => setViewMode('table')}
                className="seg-btn cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.8}
                    d="M3 10h18M3 14h18M9 4v16M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z"
                  />
                </svg>
                <span className="hidden sm:inline">ຕາຕະລາງ</span>
              </button>
            </div>
          </div>
        </div>

        {balancesQuery.isError ? (
          <QueryErrorNotice error={balancesQuery.error} onRetry={() => void balancesQuery.refetch()} />
        ) : (
          <BankBalanceCards
            rows={balances}
            currencyFilter={currencyFilter}
            viewMode={viewMode}
            selectedBank={selectedBank}
            onSelectBank={handleSelectBank}
            renderNet={(row) => {
              if (!canEditNet) return formatByCurrency(row.net, row.currency);
              if (row.net !== null) {
                return (
                  <button
                    type="button"
                    onClick={() => openNetDialog(row)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-recessed px-2 py-0.5 text-xs font-medium text-fg hover:border-[var(--border-active)] hover:text-gold cursor-pointer transition-colors"
                    title={`ແກ້ໄຂຍອດເງິນສຸດທິ (${row.bankNameLo} · ${row.currency})`}
                  >
                    <span className="num">{formatByCurrency(row.net, row.currency)}</span>
                    <PencilIcon className="h-3 w-3 shrink-0 text-gold" />
                  </button>
                );
              }
              return (
                <button
                  type="button"
                  onClick={() => openNetDialog(row)}
                  className="inline-flex items-center gap-1 rounded-md border border-dashed border-[var(--border-active)] bg-gold-tint px-2 py-0.5 text-xs font-medium text-gold hover:brightness-110 cursor-pointer transition-all"
                  title={`ປ້ອນຍອດເງິນສຸດທິ (${row.bankNameLo} · ${row.currency})`}
                >
                  <PencilIcon className="h-3 w-3 shrink-0" />
                  <span>ປ້ອນຍອດ</span>
                </button>
              );
            }}
          />
        )}
      </div>

      <div data-fade className="card">
        <div className="card-header flex-wrap gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="card-title">ປະຫວັດ Bank</h2>
            {selectedBank && (
              <span className="badge bg-gold-tint text-gold">{selectedBank}</span>
            )}
            {currencyFilter !== 'ALL' && (
              <span className="badge bg-gold-tint text-gold">{currencyFilter}</span>
            )}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="filter-clear cursor-pointer"
            >
              ລ້າງຕົວກັ່ນຕອງ
            </button>
          )}
        </div>
        <DateRangeFilter history={history} />
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດ Bank">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th>ທະນາຄານ</th>
                <th>ປະເພດ</th>
                <th>ສະກຸນເງິນ</th>
                <th className="text-right">ຈຳນວນເງິນ</th>
                <th>ອ້າງອີງ</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ບັນທຶກ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={8}
                isLoading={history.isLoading}
                isError={history.isError}
                error={history.error}
                isEmpty={filteredRows.length === 0}
                emptyText={hasFilters ? 'ບໍ່ພົບລາຍການຕາມເງື່ອນໄຂທີ່ກັ່ນຕອງ' : 'ຍັງບໍ່ມີລາຍການ'}
                onRetry={() => history.refetch()}
              />
              {pager.pageItems.map((row) => {
                const isInflow = row.type === 'DEPOSIT' || row.type === 'INCOME';
                return (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>{row.bankAccount?.nameLo ?? '—'}</td>
                    <td className="text-muted">{TYPE_LABEL[row.type] ?? row.type}</td>
                    <td>{row.currency}</td>
                    <td className={`num text-right font-medium ${isInflow ? 'text-success' : 'text-danger'}`}>
                      {isInflow ? '(+) ' : '(−) '}{formatByCurrency(row.amount, row.currency)}
                    </td>
                    <td className="text-muted">{row.refType ?? '—'}</td>
                    <td className="text-muted">{row.note ?? '—'}</td>
                    <td className="text-muted">{row.createdBy}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

      <Dialog
        open={editingRow !== null}
        onClose={closeNetDialog}
        size="md"
        title="ປ້ອນຍອດເງິນສຸດທິ"
        subtitle={
          editingRow
            ? `${editingRow.bankNameLo} (${editingRow.bankCode}) · ${editingRow.currency}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={saveNet.isPending}
              onClick={closeNetDialog}
            >
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              form="bank-net-form"
              className="btn-primary"
              disabled={!isDecimal(netInput) || saveNet.isPending}
            >
              {saveNet.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </button>
          </>
        }
      >
        {editingRow && (
          <form id="bank-net-form" onSubmit={handleSubmitNet} className="space-y-4">
            <div className="recessed rounded-xl border border-line px-4 py-3 text-sm space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ຍອດຕົວຈິງ (Ledger)</span>
                <span className="num font-semibold text-fg-strong">
                  {formatByCurrency(editingRow.actual, editingRow.currency)} {editingRow.currency}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-success">
                  (+) {formatByCurrency(editingRow.inflow, editingRow.currency)}
                </span>
                <span className="text-danger">
                  (−) {formatByCurrency(editingRow.outflow, editingRow.currency)}
                </span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="label mb-0" htmlFor="bank-net-input">
                  ຍອດເງິນສຸດທິ ({editingRow.currency})
                </label>
                {dec(editingRow.actual).gte(0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const decimals = editingRow.currency === 'LAK' ? 0 : 2;
                      setNetInput(dec(editingRow.actual).toDecimalPlaces(decimals).toFixed());
                      setNetError(null);
                    }}
                    className="text-xs font-medium text-gold hover:underline cursor-pointer"
                  >
                    ໃຊ້ຍອດຕົວຈິງ
                  </button>
                )}
              </div>
              <NumberInput
                id="bank-net-input"
                className="input num"
                decimals={editingRow.currency === 'LAK' ? 0 : 2}
                unit={editingRow.currency}
                placeholder={editingRow.currency === 'LAK' ? '0' : '0.00'}
                value={netInput}
                aria-describedby={netError ? 'bank-net-error' : undefined}
                onValueChange={(val) => {
                  setNetInput(val);
                  setNetError(null);
                }}
              />
            </div>

            {previewVariance !== null && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line px-4 py-2.5 text-sm">
                <span className="text-muted">ຍອດເງິນຂາດດຸນ (ຄາດຄະເນ)</span>
                <span
                  className={`num font-semibold ${
                    previewVariance.isZero() ? 'text-success' : 'text-danger'
                  }`}
                >
                  {formatByCurrency(previewVariance.toFixed(), editingRow.currency)}{' '}
                  {editingRow.currency}
                </span>
              </div>
            )}

            {netError && (
              <div id="bank-net-error" role="alert" className="notice status-danger">
                {netError}
              </div>
            )}
          </form>
        )}
      </Dialog>
    </div>
  );
}
