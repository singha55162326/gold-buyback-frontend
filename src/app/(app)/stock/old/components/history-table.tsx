'use client';

import { useEffect } from 'react';
import { formatDate, formatDateTime, formatLak, formatWeight } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';
import { DateRangeFilter, type HistoryRangeState } from '@/components/date-range';
import { Pagination, usePagination } from '@/components/pagination';
import type { TimeSearchFilterState } from '@/components/time-search-filter';
import type { GroupedLedgerRow, LedgerRow } from '../types';

interface HistoryTableProps {
  historyRange: HistoryRangeState<LedgerRow>;
  searchFilter: TimeSearchFilterState;
  rows: GroupedLedgerRow[];
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  isAdmin: boolean;
  onView: (row: LedgerRow) => void;
  onEdit: (row: LedgerRow) => void;
  goldTypes?: Array<{ id: string; nameLo: string }>;
  selectedGoldTypeId?: string;
  onGoldTypeChange?: (id: string) => void;
}

export function HistoryTable({
  historyRange,
  searchFilter,
  rows,
  isError,
  error,
  onRetry,
  isAdmin,
  onView,
  onEdit,
  goldTypes,
  selectedGoldTypeId,
  onGoldTypeChange,
}: HistoryTableProps) {
  const pager = usePagination(rows, 50);
  const { setPage } = pager;

  useEffect(() => {
    setPage(1);
  }, [historyRange.from, historyRange.to, searchFilter.debouncedSearch, selectedGoldTypeId, setPage]);

  return (
    <div data-fade className="card">
      <div className="card-header flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="card-title">ປະຫວັດ Stock (OLD)</h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {goldTypes && goldTypes.length > 0 && onGoldTypeChange && (
            <select
              className="filter-date h-9 text-xs"
              value={selectedGoldTypeId ?? ''}
              onChange={(e) => onGoldTypeChange(e.target.value)}
              aria-label="ກອງຕາມປະເພດຄຳ"
            >
              <option value="">— ທຸກປະເພດຄຳ —</option>
              {goldTypes.map((gt) => (
                <option key={gt.id} value={gt.id}>
                  {gt.nameLo}
                </option>
              ))}
            </select>
          )}
          <div className="relative min-w-[200px] flex-1 sm:w-64">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gold-icon)]"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              className="filter-date h-9 w-full pl-9 text-xs"
              placeholder="ຄົ້ນຫາ (ແຫຼ່ງ / ປະເພດ / ລະຫັດ)..."
              aria-label="ຄົ້ນຫາ (ແຫຼ່ງ / ປະເພດ / ລະຫັດ)"
              value={searchFilter.searchTerm}
              onChange={(e) => searchFilter.setSearchTerm(e.target.value)}
            />
          </div>
          {searchFilter.searchTerm && (
            <button
              type="button"
              className="filter-clear cursor-pointer"
              onClick={searchFilter.clearSearch}
            >
              ລ້າງ
            </button>
          )}
        </div>
      </div>

      <DateRangeFilter history={historyRange} />

      <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດ Stock (OLD)">
        <table className="table">
          <thead>
            <tr>
              <th>ວັນທີ</th>
              <th>ແຫຼ່ງ</th>
              <th>ປະເພດຄຳ</th>
              <th>ປະເພດ</th>
              <th className="text-right">ຄຳເຂົ້າ (g)</th>
              <th className="text-right">ຄຳອອກ (g)</th>
              <th className="text-right">ນ້ຳໜັກ</th>
              <th className="text-right">ຕົ້ນທຶນເຂົ້າ</th>
              <th className="text-right">ຕົ້ນທຶນອອກ</th>
              <th className="text-right">ຕົ້ນທຶນ</th>
              <th>ຜູ້ບັນທຶກ</th>
              <th className="text-right">ຈັດການ</th>
            </tr>
          </thead>
          <tbody>
            <TableStateRow
              colSpan={12}
              isError={isError}
              error={error}
              isEmpty={rows.length === 0}
              emptyText="ຍັງບໍ່ມີລາຍການ"
              onRetry={onRetry}
            />
            {pager.pageItems.map((row) => {
              const isExternalSystemRow =
                !row.movementId &&
                (row.typeLabel.startsWith('Buyback') ||
                  row.typeLabel.startsWith('Exchange') ||
                  row.typeLabel.startsWith('Handover') ||
                  row.typeLabel.startsWith('ມອບຄຳ'));

              return (
                <tr key={row.movementId ?? row.id}>
                  <td>
                    <div>{formatDate(row.businessDate)}</div>
                    {row.createdAt && (
                      <div className="num text-[11px] text-muted">
                        {formatDateTime(row.createdAt).split(' ')[1]}
                      </div>
                    )}
                  </td>
                  <td>{row.partnerLabel ?? '—'}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{row.goldTypesSummary}</span>
                      {row.groupedCount > 1 && (
                        <span className="inline-flex items-center rounded-full bg-line/60 px-1.5 py-0 text-[10px] font-normal text-muted">
                          {row.groupedCount} ລາຍການ
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-muted">{row.typeLabel}</td>
                  <td className="num text-right text-success">{formatWeight(row.goldInG)}</td>
                  <td className="num text-right text-danger">{formatWeight(row.goldOutG)}</td>
                  <td className="num text-right font-medium">{formatWeight(row.weightG)}</td>
                  <td className="num text-right">{formatLak(row.priceIn)}</td>
                  <td className="num text-right">{formatLak(row.priceOut)}</td>
                  <td className="num text-right font-medium">{formatLak(row.cost)}</td>
                  <td className="text-muted">{row.createdBy}</td>
                  <td className="text-right">
                    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                      {/* View Button */}
                      <button
                        type="button"
                        className="btn-ghost flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg p-1.5 text-muted transition-colors hover:bg-line/40 hover:text-fg"
                        title={
                          row.groupedCount > 1
                            ? `ເບິ່ງລາຍລະອຽດທັງໝົດ (${row.groupedCount} ລາຍການ)`
                            : 'ເບິ່ງລາຍລະອຽດ'
                        }
                        aria-label={`View ${row.typeLabel}`}
                        onClick={() => onView(row)}
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>

                      {/* Edit Button */}
                      {isAdmin && (
                        <button
                          type="button"
                          className={`btn-ghost flex h-8 w-8 items-center justify-center rounded-lg p-1.5 transition-colors ${
                            isExternalSystemRow
                              ? 'cursor-not-allowed text-muted opacity-30'
                              : 'cursor-pointer text-[var(--gold)] hover:bg-[var(--gold)]/10'
                          }`}
                          title={
                            isExternalSystemRow
                              ? 'ລາຍການມາຈາກລະບົບຕົ້ນທາງ (Buyback/Exchange) — ບໍ່ສາມາດແກ້ໄຂຈາກໜ້ານີ້ໄດ້'
                              : 'ແກ້ໄຂລາຍການ'
                          }
                          aria-label={`Edit ${row.typeLabel}`}
                          disabled={isExternalSystemRow}
                          onClick={() => !isExternalSystemRow && onEdit(row)}
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>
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
  );
}
