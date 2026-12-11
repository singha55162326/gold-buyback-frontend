'use client';

import { useQuery } from '@tanstack/react-query';
import { Pagination, usePagination } from '@/components/pagination';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { TableStateRow } from '@/components/query-state';
import { formatMoney, formatDate, formatByCurrency } from '@/lib/format';
import type { PagedResult } from '@/components/date-range';
import { DateRangeFilter, useHistoryRange } from '@/components/date-range';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ApArRow {
  side: 'AP' | 'AR';
  currency: 'LAK' | 'THB' | 'USD';
  opening: string; increases: string; decreases: string; net: string;
}

interface HistoryRow {
  id: string; side: 'AP' | 'AR'; refType: string; businessDate: string;
  currency: string; amountIn: string; amountOut: string; balance: string; note: string | null;
}

const SIDE_LABEL = {
  AP: 'AP (Cash) — ໜີ້ຕ້ອງສົ່ງ / ມັດຈໍາຮັບລ່ວງໜ້າ',
  AR: 'AR (Cash) — ໜີ້ຕ້ອງຮັບ',
} as const;

/** TOR §9 — AP/AR (Cash). */
export default function ApArCashPage() {
  const { data = [], isError: summaryFailed, error: summaryError, refetch: refetchSummary } = useQuery({
    queryKey: ['ledger', 'ap-ar', 'cash'],
    queryFn: () => api.get<ApArRow[]>('/ledger/ap-ar/cash'),
  });

  // ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້; the range is widened from the filter strip.
  const historyRange = useHistoryRange<HistoryRow>(['ledger', 'ap-ar', 'cash', 'history'], '/ledger/ap-ar/cash/history');
  const history = historyRange.rows;
  const historyFailed = historyRange.isError;
  const historyError = historyRange.error;
  const refetchHistory = historyRange.refetch;

  const pager = usePagination(history);


  return (
    <div className="space-y-6">
      <PageHead
        title="AP-AR (Cash)"
        subtitle="ໜີ້ຕ້ອງສົ່ງ / ໜີ້ຕ້ອງຮັບ ເປັນເງິນສົດ ແຍກຕາມສະກຸນເງິນ (TOR §9)"
      />

      {(['AP', 'AR'] as const).map((side) => (
        <Card key={side} data-fade className="overflow-hidden rounded-xl">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">{SIDE_LABEL[side]}</h2>
            <Badge variant={side === 'AP' ? 'destructive' : 'success'} className="text-[11px]">{side} Cash</Badge>
          </div>
          <div tabIndex={0} role="region" aria-label={SIDE_LABEL[side]}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ສະກຸນເງິນ</TableHead>
                  <TableHead className="text-right">ຍອດຕັ້ງຕົ້ນ</TableHead>
                  <TableHead className="text-right">ຍອດເພີ່ມ (+)</TableHead>
                  <TableHead className="text-right">ຍອດຫຼຸດ (−)</TableHead>
                  <TableHead className="text-right">ຍອດສຸດທິ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableStateRow colSpan={5} isError={summaryFailed} error={summaryError} isEmpty={false} emptyText="" onRetry={() => void refetchSummary()} />
                {data.filter((r) => r.side === side).map((row) => (
                  <TableRow key={row.currency}>
                    <TableCell className="font-semibold">
                      <Badge variant="outline" className="font-mono text-xs">{row.currency}</Badge>
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">{formatByCurrency(row.opening, row.currency)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--success)]">{formatByCurrency(row.increases, row.currency)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--danger)]">{formatByCurrency(row.decreases, row.currency)}</TableCell>
                    <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatByCurrency(row.net, row.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      ))}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ປະຫວັດ AP-AR (Cash)</h2>
        </div>
        <DateRangeFilter history={historyRange} />
        <div tabIndex={0} role="region" aria-label="ປະຫວັດ AP-AR (Cash)">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ດ້ານ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead>ສະກຸນເງິນ</TableHead>
                <TableHead className="text-right">ເພີ່ມ (+)</TableHead>
                <TableHead className="text-right">ຫຼຸດ (−)</TableHead>
                <TableHead className="text-right">ຍອດສະສົມ</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow dense colSpan={8} isError={historyFailed} error={historyError} isEmpty={history.length === 0} emptyText="ຍັງບໍ່ມີລາຍການ" onRetry={() => void refetchHistory()} />
              {pager.pageItems.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="num tabular-nums">{formatDate(row.businessDate)}</TableCell>
                  <TableCell>
                    <Badge variant={row.side === 'AP' ? 'destructive' : 'success'} className="text-[11px]">{row.side}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.refType}</TableCell>
                  <TableCell className="font-medium">{row.currency}</TableCell>
                  <TableCell className="num tabular-nums text-right text-[var(--success)]">{formatByCurrency(row.amountIn, row.currency)}</TableCell>
                  <TableCell className="num tabular-nums text-right text-[var(--danger)]">{formatByCurrency(row.amountOut, row.currency)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold">{formatByCurrency(row.balance, row.currency)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.note ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}
