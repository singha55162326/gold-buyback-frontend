'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { formatLak, formatGrams, gramsToBaht } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface Wac {
  newWeightG: string; newCost: string;
  oldWeightG: string; oldCost: string;
  totalWeightG: string; totalCost: string;
  pricePerG: string; pricePerBaht: string;
}

/** TOR §3.7 — WAC ປັດຈຸບັນ. Always derived from the newest ledger rows. */
export default function WacPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['ledger', 'wac'],
    queryFn: () => api.get<Wac>('/ledger/wac'),
  });

  const pricePerGText = data ? formatLak(data.pricePerG) : '—';
  const pricePerBahtText = data ? formatLak(data.pricePerBaht) : '—';
  const priceSizeClass = (text: string) =>
    text.length >= 13
      ? 'text-[18px] sm:text-[20px] xl:text-[22px]'
      : 'text-[22px] sm:text-[24px] xl:text-[26px]';

  return (
    <div className="space-y-6">
      <PageHead
        title="WAC ປັດຈຸບັນ"
        subtitle="ຕົ້ນທຶນສະເລ່ຍຖ່ວງນ້ຳໜັກຂອງຄຳທັງໝົດໃນສາງ (TOR §3.7)"
      />

      <Card data-fade className="min-w-0 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--gold)]/30 bg-accent text-[var(--gold-text)]"
              aria-hidden="true"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </span>
            <span className="text-sm font-semibold text-foreground">ລາຄາຕົ້ນທຶນສະເລ່ຍ (WAC)</span>
          </div>
          <Badge variant="secondary" className="num tabular-nums text-[11px] font-normal">
            LAK · 1 ບາດ = 15 g
          </Badge>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-secondary/50 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">ລາຄາ/g</span>
              <span className="text-[11px] text-muted-foreground">LAK / g</span>
            </div>
            {isLoading && !data ? (
              <Skeleton className="mt-2.5 h-7 w-36" />
            ) : (
              <div
                title={pricePerGText}
                className={`num tabular-nums mt-2 whitespace-nowrap font-semibold leading-snug text-foreground ${priceSizeClass(pricePerGText)}`}
              >
                {pricePerGText}
                {data && <span className="ml-1.5 text-xs font-normal text-muted-foreground">LAK</span>}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--gold)]/30 bg-accent/50 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--gold-text)]">ລາຄາ/ບາດ</span>
              <span className="num tabular-nums text-[11px] text-muted-foreground">ລາຄາ/g × 15</span>
            </div>
            {isLoading && !data ? (
              <Skeleton className="mt-2.5 h-7 w-40" />
            ) : (
              <div
                title={pricePerBahtText}
                className={`num tabular-nums mt-2 whitespace-nowrap font-semibold leading-snug text-[var(--gold-text)] ${priceSizeClass(pricePerBahtText)}`}
              >
                {pricePerBahtText}
                {data && <span className="ml-1.5 text-xs font-normal text-muted-foreground">LAK</span>}
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ແຍກຕາມສາງ</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="ແຍກຕາມສາງ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ສາງ</TableHead>
                <TableHead className="text-right">ຄຳ (g)</TableHead>
                <TableHead className="text-right">ບາດ</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນ (LAK)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow colSpan={4} isLoading={isLoading} isError={isError} error={error} isEmpty={false} emptyText="" onRetry={() => void refetch()} />
              {data && (
                <>
                  <TableRow>
                    <TableCell className="font-medium">Stock (NEW) — ສາງຄຳໃໝ່</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatGrams(data.newWeightG, 2)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{gramsToBaht(data.newWeightG)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatLak(data.newCost)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium">Stock (OLD) — ສາງຄຳເກົ່າ</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatGrams(data.oldWeightG, 2)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{gramsToBaht(data.oldWeightG)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatLak(data.oldCost)}</TableCell>
                  </TableRow>
                  <TableRow className="bg-secondary/50 font-semibold text-foreground [&>td]:border-t-2 [&>td]:border-[var(--gold)]">
                    <TableCell>ລວມ</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--gold-text)]">{formatGrams(data.totalWeightG, 2)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--gold-text)]">{gramsToBaht(data.totalWeightG)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--gold-text)]">{formatLak(data.totalCost)}</TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

