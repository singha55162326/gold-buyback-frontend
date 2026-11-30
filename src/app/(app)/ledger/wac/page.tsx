'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { formatLak, formatGrams, gramsToBaht } from '@/lib/format';
import { TableStateRow } from '@/components/query-state';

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

      <div data-fade className="card relative min-w-0 p-5 sm:p-6">
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <span className="stat-glow" />
        </span>

        <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-gold-tint text-gold"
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
            <span className="section-label">ລາຄາຕົ້ນທຶນສະເລ່ຍ (WAC)</span>
          </div>
          <span className="badge recessed num text-[11px] text-muted">LAK · 1 ບາດ = 15 g</span>
        </div>

        <div className="relative mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-recessed px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="section-label">ລາຄາ/g</span>
              <span className="text-[11px] text-muted">LAK / g</span>
            </div>
            {isLoading && !data ? (
              <div className="mt-2.5 h-7 w-36 animate-pulse rounded-md bg-gold-tint" />
            ) : (
              <div
                title={pricePerGText}
                className={`num mt-2 whitespace-nowrap font-semibold leading-snug text-fg-strong ${priceSizeClass(pricePerGText)}`}
              >
                {pricePerGText}
                {data && <span className="ml-1.5 text-xs font-normal text-muted">LAK</span>}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-line bg-recessed px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="section-label">ລາຄາ/ບາດ</span>
              <span className="num text-[11px] text-muted">ລາຄາ/g × 15</span>
            </div>
            {isLoading && !data ? (
              <div className="mt-2.5 h-7 w-40 animate-pulse rounded-md bg-gold-tint" />
            ) : (
              <div
                title={pricePerBahtText}
                className={`num mt-2 whitespace-nowrap font-semibold leading-snug text-gold ${priceSizeClass(pricePerBahtText)}`}
              >
                {pricePerBahtText}
                {data && <span className="ml-1.5 text-xs font-normal text-muted">LAK</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div data-fade className="card">
        <div className="card-header"><h2 className="card-title">ແຍກຕາມສາງ</h2></div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ແຍກຕາມສາງ">
          <table className="table">
            <thead>
              <tr>
                <th>ສາງ</th>
                <th className="text-right">ຄຳ (g)</th>
                <th className="text-right">ບາດ</th>
                <th className="text-right">ຕົ້ນທຶນ (LAK)</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow colSpan={4} isLoading={isLoading} isError={isError} error={error} isEmpty={false} emptyText="" onRetry={() => void refetch()} />
              {data && (
                <>
                  <tr>
                    <td className="font-medium">Stock (NEW) — ສາງຄຳໃໝ່</td>
                    <td className="num text-right">{formatGrams(data.newWeightG, 2)}</td>
                    <td className="num text-right">{gramsToBaht(data.newWeightG)}</td>
                    <td className="num text-right">{formatLak(data.newCost)}</td>
                  </tr>
                  <tr>
                    <td className="font-medium">Stock (OLD) — ສາງຄຳເກົ່າ</td>
                    <td className="num text-right">{formatGrams(data.oldWeightG, 2)}</td>
                    <td className="num text-right">{gramsToBaht(data.oldWeightG)}</td>
                    <td className="num text-right">{formatLak(data.oldCost)}</td>
                  </tr>
                  <tr className="font-semibold text-fg-strong [&>td]:border-t-2 [&>td]:border-gold">
                    <td>ລວມ</td>
                    <td className="num text-right">{formatGrams(data.totalWeightG, 2)}</td>
                    <td className="num text-right">{gramsToBaht(data.totalWeightG)}</td>
                    <td className="num text-right">{formatLak(data.totalCost)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

