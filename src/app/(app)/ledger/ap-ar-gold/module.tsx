'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api } from '@/lib/api';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { formatLak, formatGrams, formatDate, formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { DateRangeFilter, useHistoryRange } from '@/components/date-range';
import { Pagination, usePagination } from '@/components/pagination';
import { useTimeSearchFilter } from '@/components/time-search-filter';
import {
  SupplierGoldSummaryDashboard,
  type GoldPartnerSummaryRow,
} from './supplier-summary-dashboard';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface Summary { side: 'AP' | 'AR'; startG: string; netMovementG: string; totalG: string; totalBaht: string }
type PartnerRow = GoldPartnerSummaryRow;
interface HistoryRow {
  id: string; businessDate: string; createdAt?: string; sequence?: number; side: 'AP' | 'AR'; typeLabel: string;
  goldInG: string; goldOutG: string; weightG: string;
  priceIn: string; priceOut: string; cost: string;
  note?: string | null;
  partner: { nameLo: string };
  /** ຜູ້ບັນທຶກລາຍການນີ້. */
  createdBy: string;
}

function isPositiveWeight(val: string | null | undefined): boolean {
  if (!val) return false;
  try {
    return dec(val).gt(0);
  } catch {
    return false;
  }
}

function extractTime(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const formatted = formatDateTime(value);
  if (formatted === '—') return undefined;
  return formatted.split(' ')[1];
}

const SIDE_LABEL = {
  AR: 'AR (GOLD) — ໜີ້ຕ້ອງຮັບຄຳ (FACTORY / ຊ່າງ)',
  AP: 'AP (GOLD) — ໜີ້ຕ້ອງສົ່ງຄຳ (Vendor)',
} as const;

/** TOR §8 — AP/AR (GOLD). */
export function ApArGoldModule({ side }: { side: 'AP' | 'AR' }) {
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const timeSearch = useTimeSearchFilter();

  // One window per side (TOR §8.2, §8.3); passing ?side= ensures server-side filtering
  const {
    data: summary = [],
    isLoading: summaryLoading,
    isError: summaryFailed,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['ledger', 'ap-ar', 'gold', side],
    queryFn: () => api.get<Summary[]>(`/ledger/ap-ar/gold?side=${side}`),
  });

  const {
    data: partners = [],
    isLoading: partnersLoading,
    isError: partnersFailed,
    error: partnersError,
    refetch: refetchPartners,
  } = useQuery({
    queryKey: ['ledger', 'ap-ar', 'gold', 'partners', side],
    queryFn: () => api.get<PartnerRow[]>(`/ledger/ap-ar/gold/partners?side=${side}`),
  });

  /*
   * ປະຫວັດ: ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້ ແລະ ກວ້າງອອກໄດ້ຈາກແຖບ filter.
   * ສົ່ງ `side`, `partnerId`, ແລະ `search` ເພື່ອກອງຢູ່ server ໂດຍກົງ.
   */
  const historyRange = useHistoryRange<HistoryRow>(
    ['ledger', 'ap-ar', 'gold', 'history', side],
    '/ledger/ap-ar/gold/history',
    {
      params: {
        side,
        partnerId: selectedPartnerId || undefined,
        search: timeSearch.debouncedSearch || undefined,
      },
    },
  );
  const history = historyRange.rows;
  const historyFailed = historyRange.isError;
  const historyError = historyRange.error;
  const refetchHistory = historyRange.refetch;

  const filteredPartners = partners.filter((r) => r.side === side);

  const sortedHistory = useMemo(() => {
    const rows = history.filter((r) => r.side === side);
    return [...rows].sort((a, b) => {
      const dateCmp = (b.businessDate ?? '').localeCompare(a.businessDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.sequence ?? 0) - (a.sequence ?? 0);
    });
  }, [history, side]);

  const pager = usePagination(sortedHistory, 50);
  const { setPage } = pager;

  useEffect(() => {
    setPage(1);
  }, [historyRange.from, historyRange.to, selectedPartnerId, timeSearch.debouncedSearch, setPage]);

  return (
    <div className="space-y-6">
      <PageHead
        title={SIDE_LABEL[side]}
        subtitle={`ຕິດຕາມພັນທະຄຳກັບຄູ່ຄ້າ — EASY / FACTORY / ຊ່າງນອກ / ອື່ນໆ (TOR ${side === 'AP' ? '§8.2' : '§8.3'})`}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void refetchSummary();
              void refetchPartners();
              void refetchHistory();
            }}
          >
            ໂຫຼດຂໍ້ມູນຄືນ (Refresh)
          </Button>
        }
      />

      {/* With every gold movement booked to AP per §8.4 / §7.4, this window has
          no posting rule feeding it. Saying so is kinder than letting a row of
          zeros read as a broken report. */}
      {side === 'AR' && (
        <Alert data-fade variant="warning">
          <div>
            ຕາມທີ່ຕົກລົງກັບລູກຄ້າ — ທຸກການເໜັງຕີງຄຳລົງບັນຊີຢູ່ <strong>AP (GOLD)</strong> ໝົດ
            (TOR §8.4 ແລະ §7.4): ຮັບເຂົ້າ = AP (+), ສົ່ງອອກ = AP (−).
            ໜ້ານີ້ຈຶ່ງບໍ່ມີລາຍການ ແລະ ຍອດເປັນ 0 — ບໍ່ແມ່ນລະບົບຜິດພາດ.
            ຖ້າຕ້ອງການໃຫ້ຄຳສົ່ງອອກລົງເປັນ AR ແທນ ແກ້ໄດ້ທີ່ຕາຕະລາງກົດ AP/AR (GOLD) ໂດຍບໍ່ຕ້ອງແກ້ໂຄ້ດ.
          </div>
        </Alert>
      )}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ຍອດລວມ {side} (GOLD)</h2>
          <Badge variant="gold" className="text-[11px]">{side} Gold</Badge>
        </div>
        <div tabIndex={0} role="region" aria-label={`ຍອດລວມ ${side} (GOLD)`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ປະເພດ</TableHead>
                <TableHead className="text-right">ຍອດຕັ້ງຕົ້ນ (g)</TableHead>
                <TableHead className="text-right">ຍອດເຄື່ອນໄຫວ (g)</TableHead>
                <TableHead className="text-right">ຍອດສຸດທິ (g)</TableHead>
                <TableHead className="text-right">ບາດຄຳ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={5}
                dense
                isLoading={summaryLoading}
                isError={summaryFailed}
                error={summaryError}
                isEmpty={summary.filter((r) => r.side === side).length === 0}
                emptyText="ຍັງບໍ່ມີຂໍ້ມູນຍອດລວມ"
                onRetry={() => void refetchSummary()}
              />
              {summary.filter((r) => r.side === side).map((row) => (
                <TableRow key={row.side}>
                  <TableCell className="font-medium">{SIDE_LABEL[row.side]}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatGrams(row.startG, 2)}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatGrams(row.netMovementG, 2)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-bold text-[var(--gold-text)]">{formatGrams(row.totalG, 2)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatGrams(row.totalBaht, 2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {partnersFailed && (
        <QueryErrorNotice error={partnersError} onRetry={() => void refetchPartners()} />
      )}

      <SupplierGoldSummaryDashboard
        side={side}
        partners={filteredPartners}
        isLoading={partnersLoading}
        isError={partnersFailed}
        selectedPartnerId={selectedPartnerId}
        onSelectPartner={setSelectedPartnerId}
      />

      {/* ຕາຕະລາງ ແຍກຕາມແຫຼ່ງ (ຖືກແທນດ້ວຍ SupplierGoldSummaryDashboard ຂ້າງເທິງ)
      <div data-fade className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title">ແຍກຕາມແຫຼ່ງ</h2>
            <p className="text-xs text-muted mt-0.5">ຄລິກທີ່ແຖວຄູ່ຄ້າເພື່ອເລືອກກອງສະເພາະປະຫວັດຂອງແຫຼ່ງນັ້ນ</p>
          </div>
          {selectedPartnerId && (
            <button
              type="button"
              className="btn-ghost btn-sm text-xs h-7 py-0"
              onClick={() => setSelectedPartnerId('')}
            >
              ສະແດງທຸກແຫຼ່ງ
            </button>
          )}
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={`ແຍກຕາມແຫຼ່ງ`}>
          <table className="table">
            <thead>
              <tr>
                <th>ແຫຼ່ງ</th>
                <th>ດ້ານ</th>
                <th className="text-right">ຍອດຍົກມາ (g)</th>
                <th className="text-right">(+) g</th>
                <th className="text-right">(−) g</th>
                <th className="text-right">ຍອດປັດຈຸບັນ (g)</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={6}
                dense
                isLoading={partnersLoading}
                isError={partnersFailed}
                error={partnersError}
                isEmpty={filteredPartners.length === 0}
                emptyText="ຍັງບໍ່ມີຂໍ້ມູນ"
                onRetry={() => void refetchPartners()}
              />
              {filteredPartners.map((row) => {
                const isSelected = selectedPartnerId === row.partnerId;
                return (
                  <tr
                    key={`${row.partnerId}-${row.side}`}
                    className={`cursor-pointer transition-colors hover:bg-recessed/50 ${
                      isSelected ? 'bg-recessed font-medium' : ''
                    }`}
                    onClick={() =>
                      setSelectedPartnerId((curr) => (curr === row.partnerId ? '' : row.partnerId))
                    }
                    title="ຄລິກເພື່ອເລືອກກອງປະຫວັດຕາມແຫຼ່ງນີ້"
                  >
                    <td className="font-medium">
                      <div className="flex items-center gap-2">
                        <span>{row.partnerNameLo}</span>
                        {isSelected && (
                          <span className="badge recessed text-gold border-[var(--gold)] text-[10px]">ເລືອກຢູ່</span>
                        )}
                      </div>
                    </td>
                    <td><span className={row.side === 'AP' ? 'status-danger' : 'status-success'}>{row.side}</span></td>
                    <td className="num text-right">{formatWeight(row.broughtForwardG)}</td>
                    <td className="num text-right text-success">{formatWeight(row.increasesG)}</td>
                    <td className="num text-right text-danger">{formatWeight(row.decreasesG)}</td>
                    <td className="num text-right font-semibold">{formatWeight(row.currentG)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      */}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-sm font-semibold text-foreground">ປະຫວັດ AP-AR (GOLD)</h2>
          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <label htmlFor="partner-filter" className="text-xs font-medium text-muted-foreground">
              ແຫຼ່ງ/ຄູ່ຄ້າ:
            </label>
            <select
              id="partner-filter"
              className="filter-date h-9 text-xs"
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
            >
              <option value="">ທຸກແຫຼ່ງ ({filteredPartners.length})</option>
              {filteredPartners.map((p) => (
                <option key={p.partnerId} value={p.partnerId}>
                  {p.partnerNameLo}
                </option>
              ))}
            </select>
            {selectedPartnerId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-primary"
                onClick={() => setSelectedPartnerId('')}
                title="ລ້າງການເລືອກແຫຼ່ງ"
              >
                ລ້າງ
              </Button>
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
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <Input
                type="search"
                className="h-9 w-full pl-9 text-xs"
                placeholder="ຄົ້ນຫາ ແຫຼ່ງ / ປະເພດ / ໝາຍເຫດ..."
                aria-label="ຄົ້ນຫາ ແຫຼ່ງ / ປະເພດ / ໝາຍເຫດ"
                value={timeSearch.searchTerm}
                onChange={(e) => timeSearch.setSearchTerm(e.target.value)}
              />
            </div>
            {timeSearch.searchTerm && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-primary"
                onClick={timeSearch.clearSearch}
              >
                ລ້າງ
              </Button>
            )}
          </div>
        </div>
        <DateRangeFilter history={historyRange} />
        <div tabIndex={0} role="region" aria-label={`ປະຫວັດ AP-AR (GOLD)`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ແຫຼ່ງ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead className="text-right">ຄຳເຂົ້າ (g)</TableHead>
                <TableHead className="text-right">ຄຳອອກ (g)</TableHead>
                <TableHead className="text-right" title="ຍອດສະສົມຄຳຂອງຄູ່ຄ້ານີ້">ຍອດສະສົມ (g)</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າ</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນອອກ</TableHead>
                <TableHead className="text-right" title="ຕົ້ນທຶນສະສົມຂອງຄູ່ຄ້ານີ້">ຕົ້ນທຶນສະສົມ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={10}
                dense
                isLoading={historyRange.isLoading}
                isError={historyFailed}
                error={historyError}
                isEmpty={sortedHistory.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => void refetchHistory()}
              />
              {pager.pageItems.map((row) => {
                const createdTime = extractTime(row.createdAt);
                const hasIn = isPositiveWeight(row.goldInG);
                const hasOut = isPositiveWeight(row.goldOutG);

                return (
                  <TableRow key={row.id}>
                    <TableCell className="align-top">
                      <div className="flex flex-col leading-tight">
                        <span className="num tabular-nums font-medium text-foreground">
                          {formatDate(row.businessDate)}
                        </span>
                        {createdTime && (
                          <span className="num tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                            {createdTime}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="align-top font-medium text-foreground">{row.partner.nameLo}</TableCell>
                    <TableCell className="align-top text-muted-foreground">
                      <div>{row.typeLabel}</div>
                      {row.note && (
                        <div
                          className="mt-0.5 max-w-[260px] truncate text-xs italic text-muted-foreground/80"
                          title={row.note}
                        >
                          {row.note}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className={`align-top num tabular-nums text-right ${hasIn ? 'font-medium text-[var(--success)]' : 'text-muted-foreground'}`}>
                      {formatGrams(row.goldInG, 2)}
                    </TableCell>
                    <TableCell className={`align-top num tabular-nums text-right ${hasOut ? 'font-medium text-[var(--danger)]' : 'text-muted-foreground'}`}>
                      {formatGrams(row.goldOutG, 2)}
                    </TableCell>
                    <TableCell className="align-top num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                      {formatGrams(row.weightG, 2)}
                    </TableCell>
                    <TableCell className="align-top num tabular-nums text-right">{formatLak(row.priceIn)}</TableCell>
                    <TableCell className="align-top num tabular-nums text-right">{formatLak(row.priceOut)}</TableCell>
                    <TableCell className="align-top num tabular-nums text-right font-semibold text-foreground">
                      {formatLak(row.cost)}
                    </TableCell>
                    <TableCell className="align-top text-muted-foreground">{row.createdBy}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}
