'use client';

import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api, ApiError } from '@/lib/api';
import { formatLak, formatMoney, formatRate, formatWeight, formatDate } from '@/lib/format';
import { StatCard } from '@/components/stat-card';
import { TableStateRow } from '@/components/query-state';
import { canPickDates, today } from '@/components/date-range';

interface WealthChannel {
  key: string;
  labelLo: string;
  lak: string;
  thb: string;
  usd: string;
  totalInLak: string;
}

interface WealthBank {
  bankAccountId: string;
  bankCode: string;
  bankNameLo: string;
  lak: string;
  thb: string;
  usd: string;
  totalInLak: string;
}

interface Wealth {
  asOf?: string | null;
  totalLak: string;
  totalThb: string;
  totalUsd: string;
  thbSellRate: string;
  usdSellRate: string;
  thbBuybackRate?: string;
  usdBuybackRate?: string;
  /** Converted server-side in Decimal — never multiplied in the browser. */
  thbInLak: string;
  usdInLak: string;
  price1Baht: string;
  grandTotalLak: string;
  cashBaht: string;
  cashWeightG: string;
  newGoldG: string;
  oldGoldG: string;
  stockGoldG: string;
  weightG: string;
  baht: string;
  channels?: WealthChannel[];
  banks?: WealthBank[];
}

/** ໜຶ່ງແຖວຕໍ່ມື້ການຄ້າ — ຕົວເລກລ້ວນມາຈາກ server. */
interface WealthDay {
  businessDayId: string;
  date: string;
  broughtForwardG: string;
  netG: string;
  differenceG: string;
}

/**
 * TOR §3.7 — Module Wealth.
 *
 * 1. ລວມຍອດເງິນສົດ + ທະນາຄານ (ສົດ, BCEL, LDB, ທະນາຄານອື່ນ) ແປງເປັນ LAK ດ້ວຍອັດຕາຂາຍ
 * 2. ແປງ LAK ລວມເປັນນ້ຳໜັກຄຳດ້ວຍ ລາຄາຂາຍ/ບາດຮູບປະພັນ (× 15 g)
 * 3. ບວກນ້ຳໜັກຄຳໃນສາງ (ຄຳໃໝ່ + ຄຳເກົ່າ) = Wealth ລວມທັງໝົດ (g)
 * 4. ຕາຕະລາງປະຫວັດຍອດຄຳຕໍ່ມື້ 30 ມື້ລ່າສຸດ
 */
export default function WealthPage() {
  const [draft, setDraft] = useState(today());
  const [asOf, setAsOf] = useState(today());
  const isToday = asOf === today();
  const [viewMode, setViewMode] = useState<'summary' | 'detailed'>('summary');

  const wealthQuery = useQuery({
    queryKey: ['ledger', 'wealth', asOf],
    queryFn: () => api.get<Wealth>(isToday ? '/ledger/wealth' : `/ledger/wealth?as_of=${asOf}`),
    placeholderData: keepPreviousData,
    retry: false,
  });

  // 404 ໝາຍຄວາມວ່າຍັງບໍ່ໄດ້ຕັ້ງລາຄາຄຳ ຫຼື ອັດຕາແລກປ່ຽນ — ສະແດງເປັນສະຖານະວ່າງແທນ error.
  const wealthError =
    wealthQuery.isError &&
    !(wealthQuery.error instanceof ApiError && wealthQuery.error.status === 404);
  const data = wealthQuery.data;

  const days = useQuery({
    queryKey: ['ledger', 'wealth', 'history'],
    queryFn: () => api.get<WealthDay[]>('/ledger/wealth/history'),
    retry: false,
  });
  const historyRows = days.data ?? [];

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (draft && draft !== asOf && !wealthQuery.isFetching) {
      setAsOf(draft);
    }
  };

  const channels = data?.channels ?? [];
  const banks = data?.banks ?? [];
  const cashRow = channels.find((c) => c.key === 'CASH');
  const displayRows: WealthChannel[] =
    viewMode === 'detailed' && banks.length > 0
      ? [
          ...(cashRow ? [cashRow] : []),
          ...banks.map((b) => ({
            key: b.bankAccountId,
            labelLo: b.bankNameLo || b.bankCode,
            lak: b.lak,
            thb: b.thb,
            usd: b.usd,
            totalInLak: b.totalInLak,
          })),
        ]
      : channels;

  return (
    <div className="space-y-6">
      <PageHead
        title="Wealth"
        subtitle="ມູນຄ່າເງິນສົດ + ທະນາຄານ ທຽບເປັນທອງຄຳ ບວກ ນ້ຳໜັກຄຳໃນສາງ (TOR §3.7)"
      />

      {canPickDates() && (
        <form onSubmit={handleSearch} className="filter-bar">
          <div className="filter-dates">
            <span className="filter-select-label">ຢູ່ວັນທີ</span>
            <input
              className="filter-date"
              type="date"
              aria-label="ຢູ່ວັນທີ"
              value={draft}
              max={today()}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              className="btn-secondary h-9 py-0"
              disabled={!draft || draft === asOf || wealthQuery.isFetching}
            >
              ຄົ້ນຫາ
            </button>
            {!isToday && (
              <button
                type="button"
                className="filter-clear"
                onClick={() => {
                  setDraft(today());
                  setAsOf(today());
                }}
              >
                ລ້າງ
              </button>
            )}
          </div>
          <div className="filter-tail">
            <span className="filter-note">
              {wealthQuery.isFetching ? 'ກຳລັງໂຫຼດ...' : isToday ? 'ຍອດມື້ນີ້' : `ຍອດ ຢູ່ ${asOf}`}
            </span>
          </div>
        </form>
      )}

      {/* ສະຫຼຸບ 4 ຕົວເລກຫຼັກຕາມສູດ Excel */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="ລວມ LAK (ເງິນສົດ + ທະນາຄານ)"
          value={data && !wealthError ? formatLak(data.grandTotalLak) : '—'}
          sub={
            data && !wealthError
              ? `THB × ${formatRate(data.thbSellRate)} · USD × ${formatRate(data.usdSellRate)}`
              : 'ແປງທຸກສະກຸນເງິນເປັນກີບດ້ວຍອັດຕາຂາຍ'
          }
        />
        <StatCard
          label="ທຽບເປັນທອງຈາກເງິນ"
          value={
            data && !wealthError
              ? `${formatWeight(data.cashWeightG)} g / ${formatWeight(data.cashBaht)} ບາດ`
              : '—'
          }
          sub={
            data && !wealthError
              ? `ລາຄາຂາຍ/ບາດ: ${formatLak(data.price1Baht)} ກີບ`
              : '= (ລວມ LAK ÷ ລາຄາຂາຍ 1 ບາດ) × 15'
          }
        />
        <StatCard
          label="ນ້ຳໜັກຄຳໃນສາງ (ໃໝ່ + ເກົ່າ)"
          value={data && !wealthError ? `${formatWeight(data.stockGoldG)} g` : '—'}
          sub={
            data && !wealthError
              ? `ຄຳໃໝ່ ${formatWeight(data.newGoldG)} g + ຄຳເກົ່າ ${formatWeight(data.oldGoldG)} g`
              : 'ນ້ຳໜັກຄຳໃໝ່ + ນ້ຳໜັກຄຳເກົ່າ'
          }
        />
        <StatCard
          accent
          label="Wealth ລວມທັງໝົດ"
          value={
            data && !wealthError
              ? `${formatWeight(data.weightG)} g / ${formatWeight(data.baht)} ບາດ`
              : '—'
          }
          sub="ທອງຈາກເງິນ + ນ້ຳໜັກຄຳໃນສາງ"
        />
      </div>

      {/* ຕາຕະລາງແຍກຕາມຊ່ອງທາງ ແລະ ສະກຸນເງິນ → ແປງເປັນ LAK */}
      <div data-fade className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="card-title">ລາຍລະອຽດເງິນສົດ ແລະ ທະນາຄານ</h2>
            <p className="mt-0.5 text-xs text-muted">
              ແຍກຊ່ອງທາງຕາມສູດ Wealth (ສົດ, BCEL, LDB, ທະນາຄານອື່ນ) ແປງເປັນ LAK ດ້ວຍອັດຕາຂາຍ
            </p>
          </div>
          {banks.length > 0 && (
            <div className="seg" role="tablist" aria-label="ມຸມມອງທະນາຄານ">
              <button
                type="button"
                role="tab"
                className="seg-btn"
                aria-selected={viewMode === 'summary'}
                onClick={() => setViewMode('summary')}
              >
                ພາບລວມ
              </button>
              <button
                type="button"
                role="tab"
                className="seg-btn"
                aria-selected={viewMode === 'detailed'}
                onClick={() => setViewMode('detailed')}
              >
                ແຍກທະນາຄານ
                <span className="seg-count">{banks.length}</span>
              </button>
            </div>
          )}
        </div>

        <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍລະອຽດເງິນສົດ ແລະ ທະນາຄານ">
          <table className="table">
            <thead>
              <tr>
                <th>ຊ່ອງທາງ / ລາຍການ</th>
                <th className="text-right">ກີບ (LAK)</th>
                <th className="text-right">ບາດ (THB)</th>
                <th className="text-right">ດອນລາ (USD)</th>
                <th className="text-right">ລວມເປັນກີບ (LAK)</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={5}
                isLoading={wealthQuery.isLoading}
                isError={wealthError}
                error={wealthQuery.error}
                isEmpty={!wealthQuery.isLoading && !wealthError && !data}
                emptyText="ຍັງບໍ່ມີການຕັ້ງລາຄາຄຳ ຫຼື ອັດຕາແລກປ່ຽນ"
                onRetry={() => void wealthQuery.refetch()}
              />
              {data && !wealthError && (
                <>
                  {displayRows.map((ch) => (
                    <tr key={ch.key}>
                      <td className="font-medium">{ch.labelLo}</td>
                      <td className="num text-right">{formatLak(ch.lak)}</td>
                      <td className="num text-right">{formatMoney(ch.thb)}</td>
                      <td className="num text-right">{formatMoney(ch.usd)}</td>
                      <td className="num text-right font-medium">{formatLak(ch.totalInLak)}</td>
                    </tr>
                  ))}
                  <tr className="bg-recessed/60 font-medium [&>td]:border-t-2 [&>td]:border-line">
                    <td>ຍອດຄົງເຫຼືອລວມ</td>
                    <td className="num text-right">{formatLak(data.totalLak)}</td>
                    <td className="num text-right">{formatMoney(data.totalThb)}</td>
                    <td className="num text-right">{formatMoney(data.totalUsd)}</td>
                    <td className="num text-right text-muted">—</td>
                  </tr>
                  <tr>
                    <td className="text-muted">ອັດຕາແລກປ່ຽນ (ຂາຍ)</td>
                    <td className="num text-right text-muted">1</td>
                    <td className="num text-right">{formatRate(data.thbSellRate)}</td>
                    <td className="num text-right">{formatRate(data.usdSellRate)}</td>
                    <td className="num text-right text-muted">—</td>
                  </tr>
                  <tr className="font-semibold text-fg-strong [&>td]:border-t-2 [&>td]:border-gold">
                    <td>ມູນຄ່າແປງເປັນ LAK</td>
                    <td className="num text-right">{formatLak(data.totalLak)}</td>
                    <td className="num text-right">{formatLak(data.thbInLak)}</td>
                    <td className="num text-right">{formatLak(data.usdInLak)}</td>
                    <td className="num text-right text-gold">{formatLak(data.grandTotalLak)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ລວມ LAK = ກີບ + (ບາດ × ອັດຕາຂາຍບາດ) + (ດອນລາ × ອັດຕາຂາຍ USD) ·
          ອີງຕາມຍອດເງິນສົດ ແລະ ທະນາຄານຄົງເຫຼືອຈິງ (ບໍ່ຫັກ AP/Advance ແລະ ບໍ່ບວກ AR)
        </p>
      </div>

      {/* ສະຫຼຸບສູດຄຳນວນ Wealth ລວມເປັນນ້ຳໜັກຄຳ */}
      {data && !wealthError && (
        <div data-fade className="card">
          <div className="card-header">
            <h2 className="card-title">ການຄຳນວນ Wealth ເປັນນ້ຳໜັກຄຳ</h2>
            <span className="badge recessed num text-[11px] text-muted">1 ບາດ = 15 g</span>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="ການຄຳນວນ Wealth ເປັນນ້ຳໜັກຄຳ">
            <table className="table">
              <thead>
                <tr>
                  <th>ຂັ້ນຕອນການຄຳນວນ</th>
                  <th>ສູດ</th>
                  <th className="text-right">ຜົນລັບ</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>ລວມມູນຄ່າເງິນເປັນ LAK</td>
                  <td className="text-xs text-muted">ສົດ + BCEL + LDB + ທະນາຄານອື່ນ (ແປງເປັນ LAK)</td>
                  <td className="num text-right font-medium">{formatLak(data.grandTotalLak)} ກີບ</td>
                </tr>
                <tr>
                  <td>ລາຄາຂາຍ/ບາດຮູບປະພັນ</td>
                  <td className="text-xs text-muted">ລາຄາຂາຍ 1 ບາດ ອ້າງອີງ</td>
                  <td className="num text-right">{formatLak(data.price1Baht)} ກີບ</td>
                </tr>
                <tr>
                  <td>ທຽບເປັນບາດຄຳຈາກເງິນ</td>
                  <td className="text-xs text-muted">ລວມ LAK ÷ ລາຄາຂາຍ/ບາດ</td>
                  <td className="num text-right">{formatWeight(data.cashBaht)} ບາດ</td>
                </tr>
                <tr>
                  <td>ທຽບເປັນນ້ຳໜັກຄຳຈາກເງິນ</td>
                  <td className="text-xs text-muted">ບາດຄຳ × 15</td>
                  <td className="num text-right font-medium">{formatWeight(data.cashWeightG)} g</td>
                </tr>
                <tr>
                  <td>ນ້ຳໜັກຄຳໃນສາງ (ຄຳໃໝ່ + ຄຳເກົ່າ)</td>
                  <td className="num text-xs text-muted">
                    {formatWeight(data.newGoldG)} g + {formatWeight(data.oldGoldG)} g
                  </td>
                  <td className="num text-right font-medium">{formatWeight(data.stockGoldG)} g</td>
                </tr>
                <tr className="font-semibold text-fg-strong [&>td]:border-t-2 [&>td]:border-gold">
                  <td>Wealth ລວມທັງໝົດ</td>
                  <td className="text-xs text-muted">ທອງຈາກເງິນ (g) + ນ້ຳໜັກຄຳໃນສາງ (g)</td>
                  <td className="num text-right text-gold">
                    {formatWeight(data.weightG)} g ({formatWeight(data.baht)} ບາດ)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ຕາຕະລາງປະຫວັດຍອດຄຳຕໍ່ມື້ 30 ມື້ລ່າສຸດ (ຮັກສາໄວ້ຄືເກົ່າ) */}
      <div data-fade className="card">
        <div className="card-header">
          <h2 className="card-title">ຍອດຄຳຕໍ່ມື້</h2>
          <span className="num text-xs text-muted">{historyRows.length} ມື້</span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ຍອດຄຳຕໍ່ມື້">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th className="text-right">ຍອດຄຳຍົກມາ (g)</th>
                <th className="text-right">ຍອດຄຳສຸດທິ (g)</th>
                <th className="text-right">ສ່ວນຕ່າງ (g)</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={4}
                isLoading={days.isLoading}
                isError={days.isError}
                error={days.error}
                isEmpty={historyRows.length === 0}
                emptyText="ຍັງບໍ່ມີຂໍ້ມູນຍອດຄຳລາຍວັນ"
                onRetry={() => void days.refetch()}
              />
              {historyRows.map((row) => (
                <tr key={row.businessDayId}>
                  <td>{formatDate(row.date)}</td>
                  <td className="num text-right">{formatWeight(row.broughtForwardG)}</td>
                  <td className="num text-right">{formatWeight(row.netG)}</td>
                  <td className={`num text-right font-medium ${Number(row.differenceG) < 0 ? 'text-danger' : ''}`}>
                    {formatWeight(row.differenceG)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ຍົກມາ = ຍອດຕົ້ນມື້ຂອງ ສາງຄຳເກົ່າ + ສາງຄຳໃໝ່ · ສຸດທິ = ຍອດທ້າຍມື້ຂອງສອງສາງ ·
          ສ່ວນຕ່າງ = ຍົກມາ − ສຸດທິ
        </p>
      </div>
    </div>
  );
}
