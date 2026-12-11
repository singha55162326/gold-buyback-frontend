'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { dec } from '@kpv/domain';
import { api, ApiError, getStoredUser, type SessionUser } from '@/lib/api';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { PageHead } from '@/components/page-head';
import { ReadinessPanel } from '@/components/readiness-panel';
import { today } from '@/components/date-range';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { formatDate, formatLak, formatWeight } from '@/lib/format';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type {
  DashboardSummaryResponse,
  PriceBoard,
  Rates,
  Wac,
} from './dashboard-types';
import {
  CohCashHeroCard,
  CounterStatementCard,
  DailyIncomeExpenseCard,
  DashboardLoadingSkeleton,
  DashboardZonePanel,
  GoldPositionEquationCard,
  LiquidityLedgerMatrix,
  MarketTickerBar,
  WealthShowcaseCard,
  WideConsignmentCard,
  WideOrderAdvanceCard,
} from './dashboard-cards';
import {
  BuybackIcon,
  CashIcon,
  ChevronDownIcon,
  CounterZoneIcon,
  CreditIcon,
  ExchangeIcon,
  GoldBarIcon,
  OrderBoxIcon,
  PriceBoardIcon,
  RefreshIcon,
  SafeDepositIcon,
  ScaleIcon,
  WealthDiamondIcon,
} from './dashboard-icons';

const REALTIME_KEYS = ['ledger', 'pricing', 'rates'] as const;

function hasPositiveValue(val: string | null | undefined): boolean {
  if (!val) return false;
  try {
    return dec(val).gt(0);
  } catch {
    return false;
  }
}

/** TOR §3.7 — Executive Command Center Dashboard (Color-Coded Zones + Liquidity Matrix). */
export default function DashboardPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [priceBoardOpen, setPriceBoardOpen] = useState(true);

  useEffect(() => {
    const stored = getStoredUser();
    setUser(stored);
    // Default collapsed for Admin/Manager/FC so the executive page stays crisp;
    // default expanded for Counter/Warehouse staff who check prices continuously.
    const financeRole =
      stored?.role === 'ADMIN' ||
      stored?.role === 'MANAGER' ||
      stored?.role === 'FINANCIAL_CONTROLLER';
    setPriceBoardOpen(!financeRole);
    setHydrated(true);
  }, []);

  const [draftDate, setDraftDate] = useState(() => today());
  const [asOf, setAsOf] = useState(() => today());
  const todayStr = today();
  const isToday = asOf === todayStr;

  useRealtimeInvalidate(REALTIME_KEYS);

  const role = user?.role;
  const isFinance =
    role === 'ADMIN' || role === 'MANAGER' || role === 'FINANCIAL_CONTROLLER';
  const seesGold = isFinance || role === 'WAREHOUSE';
  const allowDatePicker = hydrated && role !== 'VALUER';

  const {
    data: board,
    isError: boardFailedRaw,
    error: boardError,
    refetch: refetchBoard,
  } = useQuery({
    queryKey: ['pricing', 'current'],
    queryFn: () => api.get<PriceBoard>('/pricing/current'),
    retry: false,
  });

  const {
    data: rates,
    isError: ratesFailedRaw,
    error: ratesError,
    refetch: refetchRates,
  } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
  });

  const {
    data: wac,
    isError: wacFailedRaw,
    error: wacError,
    refetch: refetchWac,
  } = useQuery({
    queryKey: ['ledger', 'wac'],
    queryFn: () => api.get<Wac>('/ledger/wac'),
    retry: false,
    enabled: hydrated && seesGold,
  });

  const {
    data: summary,
    isLoading: summaryLoading,
    isFetching: summaryFetching,
    isError: summaryFailedRaw,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['ledger', 'dashboard', asOf],
    queryFn: () =>
      api.get<DashboardSummaryResponse>(
        isToday ? '/ledger/dashboard' : `/ledger/dashboard?as_of=${asOf}`,
      ),
    placeholderData: keepPreviousData,
    retry: false,
    enabled: hydrated,
  });

  const real = (failed: boolean, e: unknown) =>
    failed && !(e instanceof ApiError && e.status === 404);
  const boardFailed = real(boardFailedRaw, boardError);
  const loadFailures = [
    { failed: real(ratesFailedRaw, ratesError), error: ratesError, retry: refetchRates },
    { failed: real(wacFailedRaw, wacError), error: wacError, retry: refetchWac },
    { failed: real(summaryFailedRaw, summaryError), error: summaryError, retry: refetchSummary },
  ].filter((f) => f.failed);

  const handleApplyDate = (e: FormEvent) => {
    e.preventDefault();
    if (draftDate && draftDate !== asOf && !summaryFetching) {
      setAsOf(draftDate);
    }
  };

  const handleResetToday = () => {
    const t = today();
    setDraftDate(t);
    setAsOf(t);
  };

  const handleRefreshAll = () => {
    void refetchSummary();
    void refetchBoard();
    void refetchRates();
    if (seesGold) void refetchWac();
  };

  const dateBadge = isToday ? `ມື້ນີ້ · ${formatDate(asOf)}` : `ຢູ່ວັນທີ ${formatDate(asOf)}`;
  const counter = summary?.counter ?? null;
  const gold = summary?.gold ?? null;
  const finance = summary?.finance ?? null;

  return (
    <div className="space-y-6">
      <PageHead
        title="Dashboard"
        subtitle={
          user
            ? `ສະບາຍດີ ${user.fullName} — ພາບລວມທຸລະກຳ, ສະພາບຄ່ອງ ແລະ ຄັງຄຳ`
            : 'ພາບລວມທຸລະກຳ, ສະພາບຄ່ອງ ແລະ ຄັງຄຳ'
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={summaryFetching}
            aria-label="ໂຫຼດຂໍ້ມູນ Dashboard ໃໝ່"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${summaryFetching ? 'animate-spin' : ''}`} />
            <span>{summaryFetching ? 'ກຳລັງອັບເດດ...' : 'ໂຫຼດໃໝ່'}</span>
          </Button>
        }
      />

      {/* Single-date filter (as_of) — locked to today for VALUER */}
      {allowDatePicker && (
        <Card className="rounded-xl p-0 overflow-hidden">
          <form
            onSubmit={handleApplyDate}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 bg-secondary/50 px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-muted-foreground">ຢູ່ວັນທີ</span>
              <input
                className="filter-date cursor-pointer"
                type="date"
                aria-label="ເລືອກວັນທີສະແດງ Dashboard"
                value={draftDate}
                max={todayStr}
                onChange={(e) => setDraftDate(e.target.value)}
              />
              <Button
                type="submit"
                size="sm"
                className="h-9"
                disabled={!draftDate || draftDate === asOf || summaryFetching}
              >
                ສະແດງຂໍ້ມູນ
              </Button>
              {!isToday && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-primary hover:text-primary"
                  onClick={handleResetToday}
                >
                  ກັບມາມື້ນີ້
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isToday ? 'secondary' : 'gold'} className="num tabular-nums">
                {summaryFetching ? 'ກຳລັງໂຫຼດ...' : dateBadge}
              </Badge>
            </div>
          </form>
        </Card>
      )}

      {/* Setup readiness warning (Admin / Manager / FC only) */}
      {hydrated && isFinance && <ReadinessPanel />}

      {loadFailures.map((f, i) => (
        <QueryErrorNotice key={i} error={f.error} onRetry={() => void f.retry()} />
      ))}

      {/* Compact Market Ticker Strip — Gold 1 Baht · THB · USD · WAC */}
      <MarketTickerBar board={board} rates={rates} wac={wac} seesGold={seesGold} />

      {/* Initial loading skeleton */}
      {hydrated && summaryLoading && !summary && <DashboardLoadingSkeleton />}

      {/* ===================================================================
          ZONE 1: ທຸລະກຳໜ້າຮ້ານ (AMBER · DAILY FLOW)
          *Buyback · *ລາຍການປ່ຽນເປັນເງິນ · *ລາຍການສິນເຊື່ອ
         =================================================================== */}
      {counter && (
        <DashboardZonePanel
          tone="amber"
          flowType="FLOW"
          icon={<CounterZoneIcon className="h-4 w-4" />}
          title="ທຸລະກຳໜ້າຮ້ານ (Counter Operations)"
          subtitle="ຍອດສະຫຼຸບບິນທີ່ອະນຸມັດແລ້ວຂອງວັນທີທີ່ເລືອກ"
          metaBadge={dateBadge}
        >
          <div className="grid gap-4 lg:grid-cols-3">
            <CounterStatementCard
              title="Buyback (ຮັບຊື້ຄືນ)"
              href="/valuer/buyback"
              icon={<BuybackIcon className="h-5 w-5" />}
              headlineLabel="TOTAL ຍອດຕ້ອງຈ່າຍ (LAK)"
              headlineValueLak={counter.buyback.totalPayableLak}
              billCount={counter.buyback.billCount}
              rows={[
                {
                  label: 'ລວມນໍ້າໜັກຄໍາເກົ່າ',
                  value: formatWeight(counter.buyback.totalOldWeightG),
                  unit: 'g',
                },
                {
                  label: 'ບາດຄໍາ (ນໍ້າໜັກ ÷ 15)',
                  value: formatWeight(counter.buyback.bahtGold),
                  unit: 'ບາດ',
                  emphasis: 'gold',
                },
                {
                  label: 'ລາຄາ LAK/ບາດ',
                  value: hasPositiveValue(counter.buyback.bahtGold)
                    ? formatLak(counter.buyback.pricePerBahtLak)
                    : '—',
                  unit: hasPositiveValue(counter.buyback.bahtGold) ? 'LAK/ບາດ' : undefined,
                  emphasis: 'warning',
                },
              ]}
              formulaHint="ບາດຄໍາ = ລວມນໍ້າໜັກຄໍາເກົ່າ / 15 · ລາຄາ/ບາດ = ຍອດຕ້ອງຈ່າຍ / ບາດຄໍາ"
            />

            <CounterStatementCard
              title="ລາຍການປ່ຽນເປັນເງິນ"
              href="/valuer/exchange"
              icon={<ExchangeIcon className="h-5 w-5" />}
              headlineLabel="TOTAL ຍອດຕ້ອງຈ່າຍ (LAK)"
              headlineValueLak={counter.exchange.totalPayableLak}
              billCount={counter.exchange.billCount}
              rows={[
                {
                  label: 'ລວມນໍ້າໜັກຄໍາເກົ່າ',
                  value: formatWeight(counter.exchange.totalOldWeightG),
                  unit: 'g',
                },
                {
                  label: 'ລວມນໍ້າໜັກຄໍາໃໝ່',
                  value: formatWeight(counter.exchange.totalNewWeightG),
                  unit: 'g',
                },
                {
                  label: 'ບາດຄໍາ ((ເກົ່າ − ໃໝ່) ÷ 15)',
                  value: formatWeight(counter.exchange.bahtGold),
                  unit: 'ບາດ',
                  emphasis: 'gold',
                },
                {
                  label: 'ລາຄາ LAK/ບາດ',
                  value: hasPositiveValue(counter.exchange.bahtGold)
                    ? formatLak(counter.exchange.pricePerBahtLak)
                    : '—',
                  unit: hasPositiveValue(counter.exchange.bahtGold) ? 'LAK/ບາດ' : undefined,
                  emphasis: 'warning',
                },
              ]}
              formulaHint="ບາດຄໍາ = (ຄໍາເກົ່າ − ຄໍາໃໝ່) / 15 · ສະເພາະປ່ຽນເປັນເງິນ (EXCHANGE_TO_CASH)"
            />

            <CounterStatementCard
              title="ລາຍການສິນເຊື່ອ"
              href="/valuer/credit"
              icon={<CreditIcon className="h-5 w-5" />}
              headlineLabel="TOTAL ເງິນວາງດາວ (LAK)"
              headlineValueLak={counter.credit.totalDownPaymentLak}
              billCount={counter.credit.billCount}
              rows={[
                {
                  label: 'ລວມນໍ້າໜັກ (g)',
                  value: formatWeight(counter.credit.totalWeightG),
                  unit: 'g',
                },
                {
                  label: 'ບາດຄໍາ (ນໍ້າໜັກ ÷ 15)',
                  value: formatWeight(counter.credit.bahtGold),
                  unit: 'ບາດ',
                  emphasis: 'gold',
                },
                {
                  label: 'ເງິນວາງດາວສະເລ່ຍ/ບິນ',
                  value:
                    counter.credit.billCount > 0
                      ? formatLak(
                          dec(counter.credit.totalDownPaymentLak)
                            .div(counter.credit.billCount)
                            .toFixed(),
                        )
                      : '—',
                  unit: counter.credit.billCount > 0 ? 'LAK' : undefined,
                },
              ]}
              formulaHint="ບາດຄໍາ = ລວມນໍ້າໜັກ(g) / 15 · ບິນສິນເຊື່ອທີ່ອະນຸມັດແລ້ວ"
            />
          </div>
        </DashboardZonePanel>
      )}

      {/* ===================================================================
          ZONE 2: ສະພາບຄ່ອງ ແລະ ການເງິນ (INFO/CYAN · HYBRID HERO + MATRIX)
          #1 Cash · #2 Bank · #3 Cash+Bank · #4 I/E · #5 AP/AR · #6b Advance · #11 COH Cash
         =================================================================== */}
      {finance && (
        <DashboardZonePanel
          tone="info"
          flowType="MIXED"
          icon={<CashIcon className="h-4 w-4" />}
          title="ສະພາບຄ່ອງ ແລະ ການເງິນ (Cash, Bank & Liquidity)"
          subtitle="ຍອດເງິນສົດ, ທະນາຄານທັງໝົດ, ລາຍຮັບ-ລາຍຈ່າຍ, AP/AR (Cash), Advance ແລະ COH Cash ຄົບ 3 ສະກຸນ"
          metaBadge="LAK · THB · USD"
        >
          {/* Top 2 wide hero cards: COH Cash (Balance) + Income/Expense (Daily Flow) */}
          <div className="grid gap-4 xl:grid-cols-2">
            <CohCashHeroCard
              cohCash={finance.cohCash}
              totalCashAndBank={finance.totalCashAndBank}
              icon={<ScaleIcon className="h-5 w-5" />}
            />
            <DailyIncomeExpenseCard
              income={finance.income}
              expense={finance.expense}
              incomeCount={finance.incomeCount}
              expenseCount={finance.expenseCount}
              dateLabel={formatDate(asOf)}
            />
          </div>

          {/* Full-width aligned 3-currency Liquidity Matrix */}
          <LiquidityLedgerMatrix finance={finance} />
        </DashboardZonePanel>
      )}

      {/* ===================================================================
          ZONE 3: ຄັງຄຳ ແລະ WEALTH (GOLD · BALANCE)
          #8 Stock NEW · #9 Stock OLD · #10 AP/AR GOLD · #12 COH Gold · #13 Wealth
         =================================================================== */}
      {gold && (
        <DashboardZonePanel
          tone="gold"
          flowType="BALANCE"
          icon={<GoldBarIcon className="h-4 w-4" />}
          title="ຄັງຄຳ ແລະ Wealth (Gold Position & Wealth)"
          subtitle="ສົມຜົນ Stock NEW + OLD − AP + AR = COH Gold ແລະ ສະຫຼຸບຍອດຄຳ Wealth ປະຈຳວັນ"
          metaBadge={dateBadge}
        >
          <div className={`grid gap-4 ${finance ? 'lg:grid-cols-12' : 'grid-cols-1'}`}>
            <div className={finance ? 'lg:col-span-7' : ''}>
              <GoldPositionEquationCard
                gold={gold}
                cohGold={finance ? finance.cohGold : null}
              />
            </div>

            {finance && (
              <div className="lg:col-span-5 flex flex-col">
                <WealthShowcaseCard
                  href="/ledger/wealth"
                  icon={<WealthDiamondIcon className="h-5 w-5" />}
                  broughtForwardG={finance.wealth.broughtForwardG}
                  currentG={finance.wealth.currentG}
                  differenceG={finance.wealth.differenceG}
                />
              </div>
            )}
          </div>
        </DashboardZonePanel>
      )}

      {/* ===================================================================
          ZONE 4: ລາຍການຄ້າງລູກຄ້າ (AMBER · ACTIVE OBLIGATIONS)
          #6 TOTAL Order & Advance · #7 TOTAL ຝາກສິນຄ້າ
         =================================================================== */}
      {finance && (
        <DashboardZonePanel
          tone="amber"
          flowType="BALANCE"
          icon={<OrderBoxIcon className="h-4 w-4" />}
          title="ລາຍການຄ້າງລູກຄ້າ (Active Orders & Consignments)"
          subtitle="ລາຍການ Order ທີ່ຍັງເປີດຢູ່, ເງິນມັດຈຳ Advance ແລະ ສິນຄ້າລູກຄ້າຝາກໄວ້ໃນຮ້ານ"
          metaBadge={dateBadge}
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <WideOrderAdvanceCard
              orders={finance.orders}
              advance={finance.advance}
              icon={<OrderBoxIcon className="h-5 w-5" />}
            />
            <WideConsignmentCard
              consignments={finance.consignments}
              href="/fc/consignments"
              icon={<SafeDepositIcon className="h-5 w-5" />}
            />
          </div>
        </DashboardZonePanel>
      )}

      {/* ===================================================================
          ZONE 5: ຕາຕະລາງລາຄາປັດຈຸບັນ (COLLAPSIBLE)
         =================================================================== */}
      <Card className="overflow-hidden rounded-xl" data-fade>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <button
            type="button"
            onClick={() => setPriceBoardOpen((v) => !v)}
            aria-expanded={priceBoardOpen}
            className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--gold)]/30 bg-accent text-[var(--gold-text)]">
              <PriceBoardIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  ຕາຕະລາງລາຄາປັດຈຸບັນ
                </h2>
                {board && (
                  <Badge variant="gold" className="num text-[11px] font-semibold tabular-nums">
                    1 ບາດ = {formatLak(board.price1Baht)} ₭
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {board
                  ? `ອັບເດດລ່າສຸດ ${formatDate(board.effectiveAt)} · ກົດເພື່ອ${priceBoardOpen ? 'ພັບເກັບ' : 'ເປີດເບິ່ງ'} (${board.lines.length} ຂັ້ນນ້ຳໜັກ)`
                  : 'ກົດເພື່ອເບິ່ງລາຄາຂາຍ ແລະ ຊື້ຄືນ'}
              </p>
            </div>
            <ChevronDownIcon
              className={`ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                priceBoardOpen ? 'rotate-180 text-[var(--gold-text)]' : ''
              }`}
            />
          </button>

          <Button asChild variant="ghost" size="sm" className="shrink-0 text-primary hover:text-primary">
            <Link href="/admin/products">ຈັດການ Products →</Link>
          </Button>
        </div>

        {priceBoardOpen && (
          <div tabIndex={0} role="region" aria-label="ຕາຕະລາງລາຄາປັດຈຸບັນ">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ໝວດ / ລາຍການ</TableHead>
                  <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                  <TableHead className="text-right">ລາຄາຊື້ຄືນ (LAK)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableStateRow
                  colSpan={3}
                  isError={boardFailed}
                  error={boardError}
                  isEmpty={!board}
                  emptyText="ຍັງບໍ່ມີການຕັ້ງລາຄາ — ໄປທີ່ ຈັດການ Products ເພື່ອຕັ້ງລາຄາຂາຍ 1 ບາດ"
                  onRetry={() => void refetchBoard()}
                />
                {(board?.lines ?? []).map((line) => (
                  <TableRow key={line.tierCode}>
                    <TableCell className="font-medium">{line.labelLo}</TableCell>
                    <TableCell className="num text-right font-semibold tabular-nums text-[var(--gold-text)]">
                      {formatLak(line.sellPrice)}
                    </TableCell>
                    <TableCell className="num text-right tabular-nums">
                      {formatLak(line.buybackPrice)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
