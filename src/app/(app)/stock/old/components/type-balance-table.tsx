'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import { formatGrams, formatInt, formatLak, formatWeight, gramsToBaht } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';
import {
  compareBalancesByClosingDesc,
  safeDec,
  type TypeBalance,
} from '../types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type OldBalanceSortKey =
  | 'WEIGHT_DESC'
  | 'WEIGHT_ASC'
  | 'COST_DESC'
  | 'COST_ASC'
  | 'NAME_ASC'
  | 'NAME_DESC';

interface TypeBalanceTableProps {
  balances: TypeBalance[];
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  isAdmin: boolean;
  onView: (balance: TypeBalance) => void;
  onEdit: (balance: TypeBalance) => void;
}

export function TypeBalanceTable({
  balances,
  isError,
  error,
  onRetry,
  isAdmin,
  onView,
  onEdit,
}: TypeBalanceTableProps) {
  const [search, setSearch] = useState('');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<OldBalanceSortKey>('WEIGHT_DESC');

  const inStockCount = useMemo(
    () => balances.filter((b) => safeDec(b.closingWeightG).gt(0)).length,
    [balances],
  );

  const hasFilter = Boolean(search.trim() || onlyInStock);

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = balances.filter((row) => {
      if (onlyInStock && !safeDec(row.closingWeightG).gt(0)) return false;
      if (!q) return true;
      return (
        row.goldType.nameLo.toLowerCase().includes(q) ||
        row.closingWeightG.toLowerCase().includes(q) ||
        formatGrams(row.closingWeightG).toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'WEIGHT_ASC': {
          const cmp = safeDec(a.closingWeightG).cmp(safeDec(b.closingWeightG));
          return cmp !== 0 ? cmp : a.goldType.nameLo.localeCompare(b.goldType.nameLo, 'lo');
        }
        case 'COST_DESC': {
          const cmp = safeDec(b.closingCost).cmp(safeDec(a.closingCost));
          return cmp !== 0 ? cmp : compareBalancesByClosingDesc(a, b);
        }
        case 'COST_ASC': {
          const cmp = safeDec(a.closingCost).cmp(safeDec(b.closingCost));
          return cmp !== 0 ? cmp : compareBalancesByClosingDesc(a, b);
        }
        case 'NAME_ASC':
          return a.goldType.nameLo.localeCompare(b.goldType.nameLo, 'lo');
        case 'NAME_DESC':
          return b.goldType.nameLo.localeCompare(a.goldType.nameLo, 'lo');
        case 'WEIGHT_DESC':
        default:
          return compareBalancesByClosingDesc(a, b);
      }
    });
  }, [balances, onlyInStock, search, sortBy]);

  const summary = useMemo(() => {
    let totalWeight = dec(0);
    let totalCost = dec(0);
    for (const row of filteredBalances) {
      totalWeight = totalWeight.plus(safeDec(row.closingWeightG));
      totalCost = totalCost.plus(safeDec(row.closingCost));
    }
    return { totalWeight, totalCost };
  }, [filteredBalances]);

  return (
    <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
      <div className="card-header flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="card-title">ຍອດແຍກຕາມປະເພດຄຳ</h2>
          <Badge variant="secondary" className="num text-[11px]">
            {hasFilter
              ? `${formatInt(filteredBalances.length)} / ${formatInt(balances.length)}`
              : `${formatInt(balances.length)} ປະເພດ`}
          </Badge>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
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
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              className="filter-date h-9 w-full pl-9 text-xs"
              placeholder="ຄົ້ນຫາ ປະເພດຄຳ, ນ້ຳໜັກ(g)..."
              aria-label="ຄົ້ນຫາ ປະເພດຄຳ, ນ້ຳໜັກ(g)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {hasFilter && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs text-primary hover:text-primary"
              onClick={() => {
                setSearch('');
                setOnlyInStock(false);
              }}
            >
              ລ້າງ
            </Button>
          )}
        </div>
      </div>

      <div className="filter-bar">
        <div className="seg" role="tablist" aria-label="ກັ່ນຕອງສະຖານະຍອດປະເພດຄຳ">
          <button
            type="button"
            role="tab"
            aria-selected={!onlyInStock}
            className="seg-btn cursor-pointer"
            onClick={() => setOnlyInStock(false)}
          >
            <span>ທັງໝົດ</span>
            <span className="seg-count">{formatInt(balances.length)}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={onlyInStock}
            className="seg-btn cursor-pointer"
            onClick={() => setOnlyInStock(true)}
          >
            <span>ມີຍອດເຫຼືອ</span>
            <span className="seg-count">{formatInt(inStockCount)}</span>
          </button>
        </div>

        <div className="filter-tail">
          <label htmlFor="old-balance-sort-select" className="filter-select-label text-xs">
            ຈັດລຽງ
          </label>
          <select
            id="old-balance-sort-select"
            className="filter-date h-9 text-xs"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as OldBalanceSortKey)}
          >
            <option value="WEIGHT_DESC">ນ້ຳໜັກຄົງເຫຼືອ (ຫຼາຍ→ນ້ອຍ)</option>
            <option value="WEIGHT_ASC">ນ້ຳໜັກຄົງເຫຼືອ (ນ້ອຍ→ຫຼາຍ)</option>
            <option value="COST_DESC">ຕົ້ນທຶນຄົງເຫຼືອ (ຫຼາຍ→ໜ້ອຍ)</option>
            <option value="COST_ASC">ຕົ້ນທຶນຄົງເຫຼືອ (ໜ້ອຍ→ຫຼາຍ)</option>
            <option value="NAME_ASC">ປະເພດຄຳ (ກ→ຮ)</option>
            <option value="NAME_DESC">ປະເພດຄຳ (ຮ→ກ)</option>
          </select>
        </div>
      </div>

      <div tabIndex={0} role="region" aria-label="ຍອດແຍກຕາມປະເພດຄຳ">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1 text-left transition-colors hover:text-foreground"
                  onClick={() =>
                    setSortBy((prev) =>
                      prev === 'NAME_ASC' ? 'NAME_DESC' : prev === 'NAME_DESC' ? 'WEIGHT_DESC' : 'NAME_ASC',
                    )
                  }
                  title="ກົດເພື່ອຈັດລຽງຕາມປະເພດຄຳ"
                >
                  <span>ປະເພດຄຳ</span>
                  <SortChevron
                    active={sortBy === 'NAME_ASC' || sortBy === 'NAME_DESC'}
                    desc={sortBy === 'NAME_DESC'}
                  />
                </button>
              </TableHead>
              <TableHead className="text-right">ຕົ້ນທຶນຕັ້ງຕົ້ນ</TableHead>
              <TableHead className="text-right">ນໍ້າໜັກ (g) ຕັ້ງຕົ້ນ</TableHead>
              <TableHead className="text-right">ຄຳເຂົ້າ (g)</TableHead>
              <TableHead className="text-right">ຄຳອອກ (g)</TableHead>
              <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າ</TableHead>
              <TableHead className="text-right">ຕົ້ນທຶນອອກ</TableHead>
              <TableHead className="text-right">
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center justify-end gap-1 transition-colors hover:text-foreground"
                  onClick={() =>
                    setSortBy((prev) => (prev === 'WEIGHT_DESC' ? 'WEIGHT_ASC' : 'WEIGHT_DESC'))
                  }
                  title="ກົດເພື່ອຈັດລຽງຕາມນ້ຳໜັກຄົງເຫຼືອ"
                >
                  <span>ນໍ້າໜັກ (g) ຄົງເຫຼືອ</span>
                  <SortChevron
                    active={sortBy === 'WEIGHT_DESC' || sortBy === 'WEIGHT_ASC'}
                    desc={sortBy === 'WEIGHT_DESC'}
                  />
                </button>
              </TableHead>
              <TableHead className="text-right">
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center justify-end gap-1 transition-colors hover:text-foreground"
                  onClick={() =>
                    setSortBy((prev) => (prev === 'COST_DESC' ? 'COST_ASC' : 'COST_DESC'))
                  }
                  title="ກົດເພື່ອຈັດລຽງຕາມຕົ້ນທຶນຄົງເຫຼືອ"
                >
                  <span>ຕົ້ນທຶນຄົງເຫຼືອ</span>
                  <SortChevron
                    active={sortBy === 'COST_DESC' || sortBy === 'COST_ASC'}
                    desc={sortBy === 'COST_DESC'}
                  />
                </button>
              </TableHead>
              <TableHead className="text-right">ຈັດການ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableStateRow
              colSpan={10}
              isError={isError}
              error={error}
              isEmpty={balances.length === 0}
              emptyText="ຍັງບໍ່ມີຍອດໃນມື້ນີ້"
              onRetry={onRetry}
            />
            {!isError && balances.length > 0 && filteredBalances.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={10} className="py-8 text-center text-sm text-muted-foreground">
                  <span>
                    {search.trim()
                      ? `ບໍ່ພົບປະເພດຄຳທີ່ກົງກັບ “${search.trim()}”`
                      : 'ບໍ່ພົບລາຍການຕາມເງື່ອນໄຂທີ່ເລືອກ'}
                  </span>
                  <button
                    type="button"
                    className="ml-3 cursor-pointer text-xs font-medium text-primary underline underline-offset-2"
                    onClick={() => {
                      setSearch('');
                      setOnlyInStock(false);
                    }}
                  >
                    ລ້າງການຄົ້ນຫາ
                  </button>
                </TableCell>
              </TableRow>
            )}
            {filteredBalances.map((row) => {
              const hasStock = safeDec(row.closingWeightG).gt(0);
              const hasOpening = safeDec(row.openingWeightG).gt(0) || safeDec(row.openingCost).gt(0);
              const hasIn = safeDec(row.inG).gt(0);
              const hasOut = safeDec(row.outG).gt(0);

              return (
                <TableRow key={row.id}>
                  <TableCell className={`font-medium ${hasStock ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {row.goldType.nameLo}
                  </TableCell>
                  <TableCell className={`num text-right ${hasOpening ? '' : 'text-muted-foreground'}`}>
                    {formatLak(row.openingCost)}
                  </TableCell>
                  <TableCell className={`num text-right ${hasOpening ? '' : 'text-muted-foreground'}`}>
                    {formatWeight(row.openingWeightG)}
                  </TableCell>
                  <TableCell className={`num text-right ${hasIn ? 'font-medium text-success' : 'text-muted-foreground'}`}>
                    {hasIn ? `+${formatWeight(row.inG)}` : formatWeight(row.inG)}
                  </TableCell>
                  <TableCell className={`num text-right ${hasOut ? 'font-medium text-danger' : 'text-muted-foreground'}`}>
                    {hasOut ? `-${formatWeight(row.outG)}` : formatWeight(row.outG)}
                  </TableCell>
                  <TableCell className={`num text-right ${safeDec(row.priceIn).gt(0) ? '' : 'text-muted-foreground'}`}>
                    {formatLak(row.priceIn)}
                  </TableCell>
                  <TableCell className={`num text-right ${safeDec(row.priceOut).gt(0) ? '' : 'text-muted-foreground'}`}>
                    {formatLak(row.priceOut)}
                  </TableCell>
                  <TableCell
                    className={`num text-right ${
                      hasStock ? 'font-semibold text-[var(--gold-text)]' : 'text-muted-foreground'
                    }`}
                  >
                    {formatWeight(row.closingWeightG)}
                  </TableCell>
                  <TableCell className={`num text-right ${hasStock ? 'font-semibold' : 'text-muted-foreground'}`}>
                    {formatLak(row.closingCost)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                      {/* View Button */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        title="ເບິ່ງລາຍລະອຽດຍອດປະເພດຄຳ"
                        aria-label={`View ${row.goldType.nameLo}`}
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
                      </Button>

                      {/* Edit Button */}
                      {isAdmin && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                          title="ແກ້ໄຂຍອດຕັ້ງຕົ້ນ (Opening Weight & Cost)"
                          aria-label={`Edit ${row.goldType.nameLo}`}
                          onClick={() => onEdit(row)}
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
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-secondary/30 px-5 py-3 text-xs text-muted-foreground">
        <p>
          ນໍ້າໜັກ(g) ຄົງເຫຼືອ = ຕັ້ງຕົ້ນ + GOLD(g) IN − GOLD(g) OUT · ຕົ້ນທຶນຄົງເຫຼືອ =
          ຕົ້ນທຶນຕັ້ງຕົ້ນ + PRICE (IN) − PRICE (OUT) · ມື້ໃໝ່ຄົງເຫຼືອຈະກາຍເປັນຕັ້ງຕົ້ນ
        </p>
        {filteredBalances.length > 0 && (
          <p className="num font-medium text-foreground">
            ສະແດງ {formatInt(filteredBalances.length)} ປະເພດ ·{' '}
            <span className="text-[var(--gold-text)]">{formatGrams(summary.totalWeight, 2)} g</span> (
            {gramsToBaht(summary.totalWeight)} ບາດ) · {formatLak(summary.totalCost)} LAK
          </p>
        )}
      </div>
    </Card>
  );
}

function SortChevron({ active, desc }: { active: boolean; desc: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={active ? 'text-[var(--gold)]' : 'opacity-40'}
      aria-hidden="true"
    >
      {desc ? <polyline points="6 9 12 15 18 9" /> : <polyline points="18 15 12 9 6 15" />}
    </svg>
  );
}
