'use client';

import { useMemo, useState, useEffect } from 'react';
import { dec } from '@kpv/domain';
import { useQuery } from '@tanstack/react-query';
import { Pagination, usePagination } from '@/components/pagination';
import { api, getStoredUser, type SessionUser } from '@/lib/api';
import { formatDate, formatByCurrency } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { DateRangeFilter, useHistoryRange } from '@/components/date-range';
import {
  IncomeExpenseSummaryCards,
  type DailyIncomeExpenseSummary,
} from '@/components/income-expense-summary-cards';
import {
  METHOD_LABEL,
  formatTimeOnly,
  type IncomeExpenseRow,
} from './types';
import {
  ArrowDownInflowIcon,
  ArrowUpOutflowIcon,
  ClockIcon,
  CloseIcon,
  DownloadIcon,
  EditIcon,
  EyeIcon,
  PrinterIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from './components/icons';
import { RecordIncomeModal } from './components/record-income-modal';
import { RecordExpenseModal } from './components/record-expense-modal';
import { IncomeExpenseDetailModal } from './components/income-expense-detail-modal';
import { IncomeExpenseEditModal } from './components/income-expense-edit-modal';
import { IncomeExpenseDeleteModal } from './components/income-expense-delete-modal';
import { IncomeExpensePrintSheet } from './components/income-expense-print-sheet';

const csvField = (value: string) => `"${value.replace(/"/g, '""')}"`;

/** TOR §3.7 — Module ຈັດການລາຍຮັບລາຍຈ່າຍ. */
export default function IncomeExpensePage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  useEffect(() => {
    setUser(getStoredUser());
  }, []);
  const isAdmin = user?.role === 'ADMIN';

  // Separate modal states
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [viewingRow, setViewingRow] = useState<IncomeExpenseRow | null>(null);
  const [editingRow, setEditingRow] = useState<IncomeExpenseRow | null>(null);
  const [deletingRow, setDeletingRow] = useState<IncomeExpenseRow | null>(null);
  const [isPrintOpen, setIsPrintOpen] = useState(false);

  // Table filter & search state
  const [kindFilter, setKindFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | 'CASH' | 'BANK'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | 'LAK' | 'THB' | 'USD'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້; the range is widened from the filter strip.
  const history = useHistoryRange<IncomeExpenseRow>(
    ['finance', 'income-expense'],
    '/finance/income-expense',
  );
  const rows = history.rows;

  const summaryQuery = useQuery({
    queryKey: ['finance', 'income-expense', 'summary', history.from, history.to],
    queryFn: () =>
      api.get<DailyIncomeExpenseSummary>(
        `/finance/income-expense/summary?from_date=${history.from}&to_date=${history.to}`,
      ),
  });

  /* ── Filtered Rows & Aggregations ── */
  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    for (const r of rows) {
      if (r.category?.nameLo) names.add(r.category.nameLo);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (kindFilter !== 'ALL' && row.kind !== kindFilter) return false;
      if (methodFilter !== 'ALL' && row.method !== methodFilter) return false;
      if (currencyFilter !== 'ALL' && row.currency !== currencyFilter) return false;
      if (categoryFilter !== 'ALL' && row.category?.nameLo !== categoryFilter) return false;
      if (q) {
        const haystack = [
          row.code,
          row.category?.nameLo ?? '',
          row.bankAccount?.nameLo ?? '',
          row.note ?? '',
          row.createdBy ?? '',
          row.amount ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [rows, kindFilter, methodFilter, currencyFilter, categoryFilter, searchQuery]);

  const incomeCount = useMemo(() => rows.filter((r) => r.kind === 'INCOME').length, [rows]);
  const expenseCount = useMemo(() => rows.filter((r) => r.kind === 'EXPENSE').length, [rows]);
  const isFilterActive =
    kindFilter !== 'ALL' ||
    methodFilter !== 'ALL' ||
    currencyFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    searchQuery.trim() !== '';

  const filteredTotals = useMemo(() => {
    const inc: Record<string, ReturnType<typeof dec>> = {};
    const exp: Record<string, ReturnType<typeof dec>> = {};
    for (const r of filteredRows) {
      const cur = r.currency || 'LAK';
      const amt = dec(r.amount || '0');
      if (r.kind === 'INCOME') {
        inc[cur] = (inc[cur] ?? dec('0')).plus(amt);
      } else {
        exp[cur] = (exp[cur] ?? dec('0')).plus(amt);
      }
    }
    return {
      incomes: Object.entries(inc).map(([currency, sum]) => ({ currency, amount: sum.toFixed() })),
      expenses: Object.entries(exp).map(([currency, sum]) => ({ currency, amount: sum.toFixed() })),
    };
  }, [filteredRows]);

  const pager = usePagination(filteredRows);

  const handleResetFilters = () => {
    setKindFilter('ALL');
    setMethodFilter('ALL');
    setCurrencyFilter('ALL');
    setCategoryFilter('ALL');
    setSearchQuery('');
    pager.reset();
  };

  /* ── CSV Export ── */
  const exportCsv = () => {
    const header = [
      'ລ/ດ',
      'ລະຫັດລາຍການ',
      'ວັນທີ',
      'ເວລາ',
      'ໝວດ',
      'ລາຍການ',
      'ຮູບແບບຈ່າຍ',
      'ທະນາຄານ',
      'ສະກຸນເງິນ',
      'ຈຳນວນເງິນ',
      'ໝາຍເຫດ',
      'ຜູ້ບັນທຶກ',
    ]
      .map(csvField)
      .join(',');

    const body = filteredRows
      .map((row, idx) =>
        [
          String(idx + 1),
          row.code,
          formatDate(row.createdAt),
          formatTimeOnly(row.createdAt),
          row.kind === 'INCOME' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ',
          row.category.nameLo,
          METHOD_LABEL[row.method] ?? row.method,
          row.bankAccount?.nameLo ?? '—',
          row.currency,
          row.amount,
          row.note ?? '',
          row.createdBy,
        ]
          .map(csvField)
          .join(','),
      )
      .join('\n');

    const blob = new Blob([`\uFEFF${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kpv-income-expense-${history.from}_${history.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການລາຍຮັບລາຍຈ່າຍ"
        subtitle="ບັນທຶກລາຍຮັບ / ລາຍຈ່າຍ ຜ່ານ Cash ຫຼື Bank (TOR §3.7)"
        actions={
          <>
            <button
              type="button"
              className="btn-success cursor-pointer"
              onClick={() => setIsIncomeModalOpen(true)}
            >
              <ArrowDownInflowIcon className="h-4 w-4" />
              <span>ບັນທຶກລາຍຮັບ</span>
            </button>
            <button
              type="button"
              className="btn-expense cursor-pointer"
              onClick={() => setIsExpenseModalOpen(true)}
            >
              <ArrowUpOutflowIcon className="h-4 w-4" />
              <span>ບັນທຶກລາຍຈ່າຍ</span>
            </button>
          </>
        }
      />

      <IncomeExpenseSummaryCards
        summary={summaryQuery.data}
        isLoading={summaryQuery.isLoading}
        onRefresh={() => {
          void summaryQuery.refetch();
          history.refetch();
        }}
        isToday={history.isToday}
        fromDate={history.from}
        toDate={history.to}
      />

      {/* ── History Ledger Card ── */}
      <div data-fade className="card">
        <div className="card-header flex-wrap">
          <div className="flex items-center gap-2.5">
            <h2 className="card-title">ປະຫວັດລາຍຮັບ-ລາຍຈ່າຍ</h2>
            <button
              type="button"
              className="rounded-md p-1 text-muted hover:text-fg cursor-pointer transition-colors duration-200"
              title="ໂຫຼດຂໍ້ມູນໃໝ່"
              aria-label="ໂຫຼດຂໍ້ມູນໃໝ່"
              onClick={() => {
                history.refetch();
                void summaryQuery.refetch();
              }}
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${history.isFetching ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary text-xs h-9 min-h-[36px] py-0 px-3 cursor-pointer"
              onClick={exportCsv}
              disabled={filteredRows.length === 0}
              title="ສົ່ງອອກຂໍ້ມູນຕາຕະລາງເປັນ CSV (UTF-8 Excel)"
            >
              <DownloadIcon className="h-3.5 w-3.5 text-gold" />
              <span>ສົ່ງອອກ CSV</span>
            </button>
            <button
              type="button"
              className="btn-secondary text-xs h-9 min-h-[36px] py-0 px-3 cursor-pointer"
              onClick={() => setIsPrintOpen(true)}
              disabled={filteredRows.length === 0}
              title="ພິມໃບລາຍງານລາຍຮັບ-ລາຍຈ່າຍ"
            >
              <PrinterIcon className="h-3.5 w-3.5 text-gold" />
              <span>ພິມລາຍງານ</span>
            </button>
          </div>
        </div>

        <DateRangeFilter history={history} />

        {/* ── Interactive Filter & Search Bar ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-line bg-surface">
          <div className="seg flex-wrap max-w-full" role="tablist" aria-label="ກັ່ນຕອງປະເພດລາຍການ">
            <button
              type="button"
              role="tab"
              className="seg-btn whitespace-nowrap cursor-pointer"
              aria-selected={kindFilter === 'ALL'}
              onClick={() => {
                setKindFilter('ALL');
                pager.reset();
              }}
            >
              <span>ທັງໝົດ</span>
              <span className="seg-count">{rows.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn whitespace-nowrap cursor-pointer"
              aria-selected={kindFilter === 'INCOME'}
              onClick={() => {
                setKindFilter('INCOME');
                pager.reset();
              }}
            >
              <ArrowDownInflowIcon className="text-success h-3 w-3 shrink-0" />
              <span>ລາຍຮັບ (+)</span>
              <span className="seg-count">{incomeCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn whitespace-nowrap cursor-pointer"
              aria-selected={kindFilter === 'EXPENSE'}
              onClick={() => {
                setKindFilter('EXPENSE');
                pager.reset();
              }}
            >
              <ArrowUpOutflowIcon className="text-danger h-3 w-3 shrink-0" />
              <span>ລາຍຈ່າຍ (−)</span>
              <span className="seg-count">{expenseCount}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {categoryOptions.length > 0 && (
              <select
                className="filter-date cursor-pointer text-xs h-9"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  pager.reset();
                }}
                aria-label="ກັ່ນຕອງລາຍການ"
              >
                <option value="ALL">ທຸກໝວດລາຍການ</option>
                {categoryOptions.map((catName) => (
                  <option key={catName} value={catName}>
                    {catName}
                  </option>
                ))}
              </select>
            )}

            <select
              className="filter-date cursor-pointer text-xs h-9"
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value as 'ALL' | 'CASH' | 'BANK');
                pager.reset();
              }}
              aria-label="ກັ່ນຕອງຊ່ອງທາງຊຳລະ"
            >
              <option value="ALL">ທຸກຊ່ອງທາງ</option>
              <option value="CASH">ເງິນສົດ</option>
              <option value="BANK">ເງິນໂອນ</option>
            </select>

            <select
              className="filter-date cursor-pointer text-xs h-9"
              value={currencyFilter}
              onChange={(e) => {
                setCurrencyFilter(e.target.value as 'ALL' | 'LAK' | 'THB' | 'USD');
                pager.reset();
              }}
              aria-label="ເລືອກສະກຸນເງິນ"
            >
              <option value="ALL">ທຸກສະກຸນເງິນ</option>
              <option value="LAK">LAK (ກີບ)</option>
              <option value="THB">THB (ບາດ)</option>
              <option value="USD">USD (ໂດລາ)</option>
            </select>

            <div className="relative flex items-center flex-1 sm:flex-initial min-w-[200px]">
              <input
                type="text"
                className="filter-date w-full pr-8 text-xs h-9"
                placeholder="ຄົ້ນຫາ ລະຫັດ, ລາຍການ, ໝາຍເຫດ..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  pager.reset();
                }}
                aria-label="ຄົ້ນຫາລາຍການ"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    pager.reset();
                  }}
                  className="absolute right-2 text-muted hover:text-fg p-0.5 cursor-pointer"
                  aria-label="ລ້າງຄຳຄົ້ນຫາ"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span className="absolute right-2.5 text-muted pointer-events-none">
                  <SearchIcon className="h-3.5 w-3.5 opacity-60" />
                </span>
              )}
            </div>

            {isFilterActive && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="filter-clear text-xs h-9 cursor-pointer"
                title="ລ້າງຕົວກັ່ນຕອງທັງໝົດ"
              >
                ລ້າງຕົວກັ່ນຕອງ
              </button>
            )}
          </div>
        </div>

        {/* ── Filtered Totals Strip ── */}
        <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-4 px-5 py-2.5 bg-recessed border-b border-line text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted">ລາຍການທີ່ສະແດງ:</span>
            <span className="num font-semibold text-fg-strong">
              {filteredRows.length.toLocaleString('en-US')}
            </span>
            {isFilterActive && (
              <span className="text-muted text-[11px]">
                (ຈາກທັງໝົດ {rows.length.toLocaleString('en-US')})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-muted">ລາຍຮັບລວມ:</span>
              {filteredTotals.incomes.length > 0 ? (
                <span className="flex flex-wrap items-center gap-2">
                  {filteredTotals.incomes.map((inc) => (
                    <span key={inc.currency} className="num font-semibold text-success">
                      (+) {formatByCurrency(inc.amount, inc.currency)}{' '}
                      <span className="text-[10px] opacity-80">{inc.currency}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="num text-muted">0</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 border-l border-line pl-4">
              <span className="text-muted">ລາຍຈ່າຍລວມ:</span>
              {filteredTotals.expenses.length > 0 ? (
                <span className="flex flex-wrap items-center gap-2">
                  {filteredTotals.expenses.map((exp) => (
                    <span key={exp.currency} className="num font-semibold text-danger">
                      (−) {formatByCurrency(exp.amount, exp.currency)}{' '}
                      <span className="text-[10px] opacity-80">{exp.currency}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="num text-muted">0</span>
              )}
            </div>
          </div>
        </div>

        {/* ── Data Table ── */}
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດລາຍຮັບ-ລາຍຈ່າຍ">
          <table className="table">
            <thead>
              <tr>
                <th>ລະຫັດ</th>
                <th>ວັນທີ &amp; ເວລາ</th>
                <th>ປະເພດ</th>
                <th>ລາຍການ</th>
                <th>ຊ່ອງທາງ / ທະນາຄານ</th>
                <th>ສະກຸນ</th>
                <th className="text-right">ຈຳນວນເງິນ</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={10}
                isLoading={history.isLoading}
                isError={history.isError}
                error={history.error}
                isEmpty={rows.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການໃນຊ່ວງວັນທີນີ້"
                onRetry={() => history.refetch()}
              />

              {rows.length > 0 && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-muted">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <SearchIcon className="h-7 w-7 text-muted opacity-40" />
                      <span className="text-sm font-medium text-fg">ບໍ່ພົບຂໍ້ມູນທີ່ກົງກັບເງື່ອນໄຂ</span>
                      <span className="text-xs text-muted">
                        ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ປັບປ່ຽນຕົວກັ່ນຕອງ
                      </span>
                      <button
                        type="button"
                        className="btn-secondary text-xs h-8 min-h-[32px] mt-1 cursor-pointer"
                        onClick={handleResetFilters}
                      >
                        ລ້າງຕົວກັ່ນຕອງ
                      </button>
                    </div>
                  </td>
                </tr>
              )}

              {pager.pageItems.map((row) => {
                const isIncome = row.kind === 'INCOME';
                return (
                  <tr
                    key={row.id}
                    className="cursor-pointer transition-colors duration-150"
                    onClick={() => setViewingRow(row)}
                  >
                    <td className="font-mono text-xs text-fg-strong">{row.code}</td>
                    <td>
                      <div className="font-medium text-fg-strong">{formatDate(row.createdAt)}</div>
                      <div className="text-xs text-muted flex items-center gap-1 mt-0.5">
                        <ClockIcon className="h-3 w-3 opacity-60" />
                        <span>{formatTimeOnly(row.createdAt)}</span>
                      </div>
                    </td>
                    <td>
                      <span className={isIncome ? 'status-success' : 'status-danger'}>
                        {isIncome ? '+ ລາຍຮັບ' : '− ລາຍຈ່າຍ'}
                      </span>
                    </td>
                    <td className="font-medium text-fg-strong">{row.category.nameLo}</td>
                    <td>
                      <span className="badge text-xs font-normal">
                        {METHOD_LABEL[row.method] ?? row.method}
                      </span>
                      {row.bankAccount?.nameLo && (
                        <span className="block text-xs text-muted mt-0.5">
                          {row.bankAccount.nameLo}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="badge font-mono text-[11px] font-semibold">
                        {row.currency}
                      </span>
                    </td>
                    <td className={`num text-right font-semibold ${isIncome ? 'text-success' : 'text-danger'}`}>
                      {isIncome ? '(+) ' : '(−) '}
                      {formatByCurrency(row.amount, row.currency)}
                    </td>
                    <td className="text-muted max-w-[200px] truncate" title={row.note ?? ''}>
                      {row.note ?? '—'}
                    </td>
                    <td className="text-muted text-xs">{row.createdBy || '—'}</td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="btn-ghost text-xs px-2 py-1 min-h-[32px] cursor-pointer"
                          title="ເບິ່ງລາຍລະອຽດ"
                          aria-label={`ເບິ່ງລາຍລະອຽດ ${row.code}`}
                          onClick={() => setViewingRow(row)}
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn-ghost text-xs px-2 py-1 min-h-[32px] cursor-pointer"
                              title="ແກ້ໄຂ"
                              aria-label={`ແກ້ໄຂ ${row.code}`}
                              onClick={() => setEditingRow(row)}
                            >
                              <EditIcon className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost text-danger text-xs px-2 py-1 min-h-[32px] cursor-pointer"
                              title="ລຶບ"
                              aria-label={`ລຶບ ${row.code}`}
                              onClick={() => setDeletingRow(row)}
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

      {/* ── Separate Modal Components ── */}
      <RecordIncomeModal
        open={isIncomeModalOpen}
        onClose={() => setIsIncomeModalOpen(false)}
      />

      <RecordExpenseModal
        open={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />

      <IncomeExpenseDetailModal
        row={viewingRow}
        onClose={() => setViewingRow(null)}
        isAdmin={isAdmin}
        onEdit={(row) => setEditingRow(row)}
        onDelete={(row) => setDeletingRow(row)}
      />

      <IncomeExpenseEditModal
        row={editingRow}
        onClose={() => setEditingRow(null)}
      />

      <IncomeExpenseDeleteModal
        row={deletingRow}
        onClose={() => setDeletingRow(null)}
      />

      <IncomeExpensePrintSheet
        open={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        from={history.from}
        to={history.to}
        rows={filteredRows}
        totals={filteredTotals}
      />
    </div>
  );
}
