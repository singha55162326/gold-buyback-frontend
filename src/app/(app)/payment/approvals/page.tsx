'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Eye, Info, Search, X } from 'lucide-react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { StatCard } from '@/components/stat-card';
import { DEFAULT_PAGE_SIZE, Pagination, usePagination } from '@/components/pagination';
import { useRealtime } from '@/lib/realtime';
import { today, type PagedResult } from '@/components/date-range';
import { creditApi, creditKeys, type CreditRow } from '@/services/credit.service';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApprovalHistoryTab } from './approval-history-tab';
import {
  EXCHANGE_TYPE_LABEL,
  MODULE_LABEL,
  PaymentApprovalDetail,
  PaymentLegsCell,
  SHAPE_LABEL,
  exchangeDirectionLabel,
  type ApprovalCurrency,
  type ApprovalModule,
  type PaymentLegDetail,
  type PendingBuybackDetail,
  type PendingExchangeDetail,
} from './payment-approval-detail';

/**
 * ຄິວລໍຖ້າອະນຸມັດ ບໍ່ຄວນຫາຍຕອນຂຶ້ນມື້ໃໝ່.
 *
 * ລາຍການປະຫວັດຕັ້ງຕົ້ນເປັນ "ມື້ນີ້" ຕາມ TOR, ແຕ່ບິນທີ່ຍັງບໍ່ໄດ້ອະນຸມັດຈາກມື້
 * ວານ ຍັງຕ້ອງເຫັນຢູ່ — ຈຶ່ງຖາມຍ້ອນຫຼັງ 1 ປີ ແລະ ເອົາທຸກແຖວໃນຊ່ວງ.
 */
const PENDING_RANGE = (() => {
  const to = today();
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  const p = (n: number) => String(n).padStart(2, '0');
  const fromIso = `${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}`;
  return `from_date=${fromIso}&to_date=${to}&all=true&status=PENDING`;
})();

type Currency = ApprovalCurrency;
type PaymentLeg = PaymentLegDetail;
type PendingBuyback = PendingBuybackDetail;
type PendingExchange = PendingExchangeDetail;
type TypeFilter = '' | ApprovalModule;
type ReadinessFilter = '' | 'READY' | 'BLOCKED';

interface WalletBalance {
  currency: Currency;
  inflow: string;
  outflow: string;
  balance: string;
  reserved?: string;
  available?: string;
}

interface Wallet {
  shiftId: string | null;
  openedAt: string | null;
  balances: WalletBalance[];
}

interface BankBalance {
  bankAccountId: string;
  bankCode: string;
  bankNameLo: string;
  currency: Currency;
  actual: string;
}

type ApproveTarget =
  | { path: 'buyback'; label: 'Buyback'; row: PendingBuyback }
  | { path: 'exchange'; label: 'ລາຍການປ່ຽນເປັນເງິນ'; row: PendingExchange }
  | { path: 'credit'; label: 'ລາຍການສິນເຊື່ອ'; row: CreditRow };

interface PendingQueueItem {
  key: string;
  type: ApprovalModule;
  target: ApproveTarget;
  code: string;
  createdAt: string;
  createdBy: string;
  customerPhone: string;
  subBadges: string[];
  lineCount: number;
  detailSummary: string;
  amountLak: string;
  amountSub: { text: string; toneClass: string } | null;
  legs: PaymentLeg[];
  blockers: string[];
  searchText: string;
}

const FILTER_SELECT_CLS =
  'h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground shadow-sm transition-colors hover:border-[var(--border-hover)] focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

function sumLineWeights(lines: Array<{ weightG: string; quantity: number }> | undefined): number {
  if (!lines || lines.length === 0) return 0;
  return lines.reduce((sum, l) => sum + Number(l.weightG) * (l.quantity || 1), 0);
}

/**
 * ກວດສອບວ່າຍອດເງິນໃນ ກະເປົ໋າເງິນສົດ (To Day) ແລະ ທະນາຄານ (Module Bank)
 * ພຽງພໍສຳລັບການ Approve ຫຼື ບໍ່ ເພື່ອປ້ອງກັນບໍ່ໃຫ້ຍອດຕິດລົບ.
 */
function getApprovalBlockers(
  target: ApproveTarget,
  wallet: Wallet | undefined,
  bankBalances: BankBalance[],
): string[] {
  const cashNeeded = new Map<Currency, number>();
  const bankNeeded = new Map<string, { amount: number; bankName?: string }>();

  const addCash = (currency: Currency, amt: number) => {
    if (!(amt > 0)) return;
    cashNeeded.set(currency, (cashNeeded.get(currency) ?? 0) + amt);
  };

  if (target.path === 'credit') {
    const receipts = target.row.receipts ?? [];
    const changeTotal = receipts.reduce((sum, r) => sum + Number(r.changeLak ?? 0), 0);
    if (changeTotal > 0) addCash('LAK', changeTotal);
    if (cashNeeded.size === 0) return [];
  } else {
    const payments = target.row.payments ?? [];
    if (payments.length === 0) return [];

    if (target.path === 'buyback') {
      for (const leg of payments) {
        const amt = Number(leg.amount);
        if (!(amt > 0)) continue;
        if (leg.method === 'CASH') {
          addCash(leg.currency, amt);
        } else if (leg.method === 'BANK' && leg.bankAccountId) {
          const key = `${leg.bankAccountId}:${leg.currency}`;
          const prev = bankNeeded.get(key);
          bankNeeded.set(key, {
            amount: (prev?.amount ?? 0) + amt,
            bankName: prev?.bankName ?? leg.bankAccount?.nameLo,
          });
        }
      }
    } else {
      const payable = Number(target.row.totalPayable);
      if (payable > 0) {
        for (const leg of payments) {
          const amt = Number(leg.amount);
          if (!(amt > 0)) continue;
          if (leg.method === 'CASH') {
            addCash(leg.currency, amt);
          } else if (leg.method === 'BANK' && leg.bankAccountId) {
            const key = `${leg.bankAccountId}:${leg.currency}`;
            const prev = bankNeeded.get(key);
            bankNeeded.set(key, {
              amount: (prev?.amount ?? 0) + amt,
              bankName: prev?.bankName ?? leg.bankAccount?.nameLo,
            });
          }
        }
      } else if (payable < 0) {
        const changeTotal = payments.reduce((sum, leg) => sum + Number(leg.changeLak ?? 0), 0);
        if (changeTotal > 0) addCash('LAK', changeTotal);
      }
    }
  }

  const reasons: string[] = [];
  const walletBalances = Array.isArray(wallet?.balances) ? wallet.balances : [];

  if (cashNeeded.size > 0) {
    if (!wallet?.shiftId) {
      reasons.push('ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາເປີດກະ ແລະ ເບີກເງິນເຂົ້າກະເປົ໋າເງິນສົດ (To Day) ກ່ອນ');
    } else {
      for (const [currency, reqAmount] of cashNeeded) {
        const bal = walletBalances.find((b) => b.currency === currency);
        const available = Number(bal?.available ?? bal?.balance ?? '0');
        if (reqAmount > available + 0.0001) {
          const shortage = reqAmount - available;
          reasons.push(
            `ຍອດເງິນສົດ ${currency} ໃນກະເປົ໋າເງິນສົດ (To Day) ບໍ່ພໍ (ພ້ອມໃຊ້ ${formatByCurrency(String(available), currency)}, ຕ້ອງການ ${formatByCurrency(String(reqAmount), currency)}, ຍັງຂາດ ${formatByCurrency(String(shortage), currency)})`,
          );
        }
      }
    }
  }

  for (const [key, info] of bankNeeded) {
    const [bankAccountId, currency] = key.split(':') as [string, Currency];
    const bal = bankBalances.find(
      (b) => b.bankAccountId === bankAccountId && b.currency === currency,
    );
    const actual = Number(bal?.actual ?? '0');
    const bankName = bal?.bankNameLo ?? info.bankName ?? 'ທະນາຄານ';
    if (info.amount > actual + 0.0001) {
      const shortage = info.amount - actual;
      reasons.push(
        `ຍອດເງິນ ${currency} ໃນບັນຊີ ${bankName} (Module Bank) ບໍ່ພໍ (ມີ ${formatByCurrency(String(actual), currency)}, ຕ້ອງການ ${formatByCurrency(String(info.amount), currency)}, ຍັງຂາດ ${formatByCurrency(String(shortage), currency)})`,
      );
    }
  }

  return reasons;
}

function toDetailSource(target: ApproveTarget) {
  if (target.path === 'buyback') {
    return { kind: 'buyback' as const, id: target.row.id, pendingRow: target.row };
  }
  if (target.path === 'exchange') {
    return { kind: 'exchange' as const, id: target.row.id, pendingRow: target.row };
  }
  return { kind: 'credit' as const, id: target.row.id, pendingRow: target.row };
}

/**
 * TOR §4.2 — payment reviews what the Valuer created.
 *
 * All three transaction types share one approve/reject shape, so they share
 * one unified queue table matching the Approval History layout.
 */
export default function PaymentApprovalsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'HISTORY'>('QUEUE');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
  const [readinessFilter, setReadinessFilter] = useState<ReadinessFilter>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [rejectTarget, setRejectTarget] = useState<ApproveTarget | null>(null);
  const [approving, setApproving] = useState<ApproveTarget | null>(null);
  const [viewing, setViewing] = useState<ApproveTarget | null>(null);

  const walletQuery = useQuery({
    queryKey: ['cash', 'wallet'],
    queryFn: () => api.get<Wallet>('/cash/wallet'),
  });
  const bankBalancesQuery = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances'),
  });
  const buybacks = useQuery({
    queryKey: ['buyback', 'PENDING'],
    queryFn: () => api.get<PagedResult<PendingBuyback>>(`/buyback?${PENDING_RANGE}`),
  });
  const exchanges = useQuery({
    queryKey: ['exchange', 'PENDING'],
    queryFn: () => api.get<PagedResult<PendingExchange>>(`/exchange?${PENDING_RANGE}`),
  });
  const pendingFromDate = (() => {
    const from = new Date();
    from.setFullYear(from.getFullYear() - 1);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}`;
  })();

  const credits = useQuery({
    queryKey: creditKeys.list({ status: 'PENDING', from_date: pendingFromDate, to_date: today(), all: true }),
    queryFn: () =>
      creditApi.list({ status: 'PENDING', from_date: pendingFromDate, to_date: today(), all: true }),
  });

  const wallet = walletQuery.data;
  const walletBalances = Array.isArray(wallet?.balances) ? wallet.balances : [];
  const bankBalances = Array.isArray(bankBalancesQuery.data) ? bankBalancesQuery.data : [];
  const balancesPending = walletQuery.isPending || bankBalancesQuery.isPending;

  const buybackRows = buybacks.data?.rows ?? [];
  const exchangeRows = exchanges.data?.rows ?? [];
  const creditRows = credits.data?.rows ?? [];

  const queueItems = useMemo<PendingQueueItem[]>(() => {
    const items: PendingQueueItem[] = [];

    for (const row of buybackRows) {
      const target: ApproveTarget = { path: 'buyback', label: 'Buyback', row };
      const blockers = getApprovalBlockers(target, wallet, bankBalances);
      const lineCount = row.lines?.length ?? 0;
      const primaryItem = row.lines?.[0]?.goldItem?.nameLo ?? row.goldItem?.nameLo;
      const detailSummary = `${row.goldType.nameLo}${primaryItem ? ` · ${primaryItem}` : ''} · ${formatWeight(row.weightG)} g × ${row.quantity}`;
      const subBadges = [
        row.source === 'OTHER_SHOP' ? 'ຮ້ານອື່ນ' : 'ຮ້ານ KPV',
        ...(row.goldPercent ? [`${formatWeight(row.goldPercent)}%`] : []),
      ];
      const deductionNum = Number(row.deduction ?? 0);

      items.push({
        key: `BUYBACK:${row.id}`,
        type: 'BUYBACK',
        target,
        code: row.code,
        createdAt: row.createdAt,
        createdBy: row.createdBy ?? '',
        customerPhone: row.customer.phone,
        subBadges,
        lineCount,
        detailSummary,
        amountLak: row.payableAmount,
        amountSub:
          deductionNum > 0
            ? { text: `ຫັກ −${formatLak(row.deduction ?? '0')}`, toneClass: 'text-[var(--danger)]' }
            : null,
        legs: row.payments ?? [],
        blockers,
        searchText: [row.code, row.customer.phone, row.createdBy, detailSummary, ...subBadges]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      });
    }

    for (const row of exchangeRows) {
      const target: ApproveTarget = { path: 'exchange', label: 'ລາຍການປ່ຽນເປັນເງິນ', row };
      const blockers = getApprovalBlockers(target, wallet, bankBalances);
      const oldW = sumLineWeights(row.oldLines);
      const newW = sumLineWeights(row.newLines);
      const remW = sumLineWeights(row.remainingLines);
      const oldType = row.oldLines?.[0]?.goldType?.nameLo;
      const newSku = row.newLines?.[0]?.goldSku?.fullSkuName;
      const detailSummary =
        `ເກົ່າ ${formatWeight(String(oldW))} g${oldType ? ` (${oldType})` : ''} → ` +
        `ໃໝ່ ${formatWeight(String(newW))} g${newSku ? ` (${newSku})` : ''}` +
        (remW > 0 ? ` · ເຫຼືອ ${formatWeight(String(remW))} g` : '');
      const subBadges = [
        (row.txnType && EXCHANGE_TYPE_LABEL[row.txnType]) ?? 'ປ່ຽນເປັນເງິນ',
        ...(row.shapeCondition ? [SHAPE_LABEL[row.shapeCondition] ?? row.shapeCondition] : []),
      ];
      const payableNum = Number(row.totalPayable);
      const lineCount = Math.max(row.oldLines?.length ?? 0, row.newLines?.length ?? 0);

      items.push({
        key: `EXCHANGE:${row.id}`,
        type: 'EXCHANGE',
        target,
        code: row.code,
        createdAt: row.createdAt,
        createdBy: row.createdBy ?? '',
        customerPhone: row.customer.phone,
        subBadges,
        lineCount,
        detailSummary,
        amountLak: String(Math.abs(payableNum)),
        amountSub: exchangeDirectionLabel(payableNum),
        legs: row.payments ?? [],
        blockers,
        searchText: [row.code, row.customer.phone, row.createdBy, detailSummary, ...subBadges]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      });
    }

    for (const row of creditRows) {
      const target: ApproveTarget = { path: 'credit', label: 'ລາຍການສິນເຊື່ອ', row };
      const blockers = getApprovalBlockers(target, wallet, bankBalances);
      const lineCount = row.lines?.length ?? 0;
      const detailSummary = `${row.goldItem.nameLo} · ${formatWeight(row.weightG)} g × ${row.quantity}${
        row.cabinet?.nameLo ? ` · ${row.cabinet.nameLo}` : ''
      }`;
      const receiptLegs: PaymentLeg[] = (row.receipts ?? []).map((r) => ({
        id: r.id,
        method: r.method,
        bankAccountId: r.bankAccountId,
        bankAccount: r.bankAccount,
        currency: r.currency,
        amount: r.amount,
        amountLak: r.amountLak,
        changeLak: r.changeLak,
      }));

      items.push({
        key: `CREDIT:${row.id}`,
        type: 'CREDIT',
        target,
        code: row.code,
        createdAt: row.createdAt,
        createdBy: row.createdBy ?? '',
        customerPhone: row.customer.phone,
        subBadges: [],
        lineCount,
        detailSummary,
        amountLak: row.sellPrice,
        amountSub: {
          text: `ດາວ ${formatLak(row.downPayment)} · ຄ້າງ ${formatLak(row.outstanding)}`,
          toneClass: 'text-muted-foreground',
        },
        legs: receiptLegs,
        blockers,
        searchText: [row.code, row.customer.phone, row.createdBy, detailSummary]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      });
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return items;
  }, [buybackRows, exchangeRows, creditRows, wallet, bankBalances]);

  const q = searchTerm.trim().toLowerCase();
  const filteredItems = useMemo(
    () =>
      queueItems.filter((item) => {
        if (typeFilter && item.type !== typeFilter) return false;
        if (readinessFilter === 'READY' && item.blockers.length > 0) return false;
        if (readinessFilter === 'BLOCKED' && item.blockers.length === 0) return false;
        if (q && !item.searchText.includes(q)) return false;
        return true;
      }),
    [queueItems, typeFilter, readinessFilter, q],
  );

  const pager = usePagination(filteredItems, DEFAULT_PAGE_SIZE);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    void queryClient.invalidateQueries({ queryKey: ['buyback'] });
    void queryClient.invalidateQueries({ queryKey: ['exchange'] });
    void queryClient.invalidateQueries({ queryKey: ['credit'] });
    void queryClient.invalidateQueries({ queryKey: ['cash'] });
    void queryClient.invalidateQueries({ queryKey: ['stock'] });
    void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  useRealtime(() => {
    invalidate();
  });

  const review = useMutation({
    mutationFn: (input: {
      path: string;
      id: string;
      decision: 'APPROVED' | 'REJECTED';
      reason?: string;
    }) =>
      input.path === 'credit'
        ? creditApi.review(input.id, { decision: input.decision, reason: input.reason })
        : api.post(`/${input.path}/${input.id}/review`, {
            decision: input.decision,
            reason: input.reason,
          }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setApproving(null);
      setViewing(null);
      setRejectTarget(null);
      setReason('');
      setError(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const closeApproveModal = () => {
    if (review.isPending) return;
    setApproving(null);
    setError(null);
  };

  const closeRejectModal = () => {
    if (review.isPending) return;
    setRejectTarget(null);
    setReason('');
    setError(null);
  };

  const hasFilters = Boolean(typeFilter || readinessFilter || searchTerm.trim());

  const clearFilters = () => {
    setTypeFilter('');
    setReadinessFilter('');
    setSearchTerm('');
    pager.reset();
  };

  const total = queueItems.length;
  const isQueueLoading = buybacks.isLoading || exchanges.isLoading || credits.isLoading;
  const isQueueFetching = buybacks.isFetching || exchanges.isFetching || credits.isFetching;
  const approvingBlockers = approving ? getApprovalBlockers(approving, wallet, bankBalances) : [];
  const viewingBlockers = viewing ? getApprovalBlockers(viewing, wallet, bankBalances) : [];

  return (
    <div className="space-y-6">
      <PageHead
        title={activeTab === 'QUEUE' ? 'ລາຍການລໍຖ້າ Approve' : 'ປະຫວັດ Approve'}
        subtitle="Buyback, ປ່ຽນເປັນເງິນ ແລະ ສິນເຊື່ອ ທີ່ຜູ້ປະເມີນສ້າງໄວ້ (TOR §4.2)"
        actions={
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'QUEUE' | 'HISTORY')}
          >
            <TabsList aria-label="ມຸມມອງການ Approve">
              <TabsTrigger value="QUEUE" className="text-xs">
                ລໍຖ້າ Approve
                {total > 0 && (
                  <span className="num tabular-nums inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                    {total}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="HISTORY" className="text-xs">
                ປະຫວັດ Approve
              </TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />

      {activeTab === 'HISTORY' ? (
        <ApprovalHistoryTab />
      ) : (
        <>
          {walletQuery.isError && <QueryErrorNotice error={walletQuery.error} onRetry={() => void walletQuery.refetch()} />}
          {bankBalancesQuery.isError && (
            <QueryErrorNotice error={bankBalancesQuery.error} onRetry={() => void bankBalancesQuery.refetch()} />
          )}
          {buybacks.isError && <QueryErrorNotice error={buybacks.error} onRetry={() => void buybacks.refetch()} />}
          {exchanges.isError && <QueryErrorNotice error={exchanges.error} onRetry={() => void exchanges.refetch()} />}
          {credits.isError && <QueryErrorNotice error={credits.error} onRetry={() => void credits.refetch()} />}

          {!walletQuery.isPending && !walletQuery.isError && wallet && !wallet.shiftId && (
            <Alert data-fade variant="warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                ຍັງບໍ່ໄດ້ເປີດກະ — ລາຍການທີ່ມີການຈ່າຍເງິນສົດຈະບໍ່ສາມາດ Approve ໄດ້ຈົນກວ່າຈະເປີດກະ ແລະ ເບີກເງິນເຂົ້າກະເປົ໋າເງິນສົດ (To Day)
              </AlertDescription>
            </Alert>
          )}

          {walletBalances.length > 0 && (
            <div className="stat-grid">
              {walletBalances.map((b) => {
                const reservedNum = Number(b.reserved ?? '0');
                const availableVal = b.available ?? b.balance;
                return (
                  <StatCard
                    key={b.currency}
                    label={`ກະເປົ໋າເງິນສົດ ${b.currency}`}
                    value={formatByCurrency(availableVal, b.currency)}
                    sub={
                      reservedNum > 0
                        ? `ຄົງເຫຼືອ ${formatByCurrency(b.balance, b.currency)} · ຈອງລໍຖ້າຢືນຢັນ ${formatByCurrency(b.reserved!, b.currency)}`
                        : `(+) ${formatByCurrency(b.inflow, b.currency)} · (−) ${formatByCurrency(b.outflow, b.currency)}`
                    }
                  />
                );
              })}
            </div>
          )}

          {error && !approving && !rejectTarget && (
            <Alert id="approvals-error" variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Card data-fade className="overflow-hidden rounded-xl">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border py-4">
              <div className="space-y-0.5">
                <CardTitle>ລາຍການລໍຖ້າ Approve</CardTitle>
                <CardDescription className="text-xs">
                  ລາຍການ Buyback, ປ່ຽນເປັນເງິນ ແລະ ສິນເຊື່ອ ທີ່ລໍຖ້າການກວດສອບ ແລະ ອະນຸມັດ
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {buybackRows.length > 0 && (
                  <Badge variant="secondary" className="num tabular-nums">
                    Buyback {buybackRows.length}
                  </Badge>
                )}
                {exchangeRows.length > 0 && (
                  <Badge variant="secondary" className="num tabular-nums">
                    ປ່ຽນເປັນເງິນ {exchangeRows.length}
                  </Badge>
                )}
                {creditRows.length > 0 && (
                  <Badge variant="secondary" className="num tabular-nums">
                    ສິນເຊື່ອ {creditRows.length}
                  </Badge>
                )}
                <span className="num tabular-nums text-muted-foreground">
                  {isQueueFetching
                    ? 'ກຳລັງໂຫຼດ...'
                    : `${filteredItems.length.toLocaleString('en-US')} ລາຍການ`}
                </span>
              </div>
            </CardHeader>

            {/* Filter bar: ປະເພດ + ຄວາມພ້ອມ + ຄົ້ນຫາ */}
            <div className="space-y-2.5 border-b border-border bg-secondary/50 px-4 py-3.5 sm:px-5">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
                  <label className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">ປະເພດ</span>
                    <select
                      className={FILTER_SELECT_CLS}
                      aria-label="ກັ່ນຕອງຕາມປະເພດ"
                      value={typeFilter}
                      onChange={(e) => {
                        setTypeFilter(e.target.value as TypeFilter);
                        pager.reset();
                      }}
                    >
                      <option value="">ທຸກປະເພດ</option>
                      <option value="BUYBACK">Buyback</option>
                      <option value="EXCHANGE">ປ່ຽນເປັນເງິນ</option>
                      <option value="CREDIT">ສິນເຊື່ອ</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">ສະຖານະ</span>
                    <select
                      className={FILTER_SELECT_CLS}
                      aria-label="ກັ່ນຕອງຕາມຄວາມພ້ອມ Approve"
                      value={readinessFilter}
                      onChange={(e) => {
                        setReadinessFilter(e.target.value as ReadinessFilter);
                        pager.reset();
                      }}
                    >
                      <option value="">ທຸກສະຖານະ</option>
                      <option value="READY">ພ້ອມ Approve</option>
                      <option value="BLOCKED">ຍອດເງິນບໍ່ພໍ</option>
                    </select>
                  </label>
                </div>

                <div className="flex w-full items-center gap-2 xl:w-auto xl:min-w-[300px] xl:max-w-[380px]">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gold-icon)]"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      className="h-9 w-full pl-9 pr-3 text-xs"
                      placeholder="ຄົ້ນຫາ ລະຫັດ / ເບີໂທ / ລາຍການ / ຜູ້ສ້າງ..."
                      aria-label="ຄົ້ນຫາລາຍການລໍຖ້າ Approve"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        pager.reset();
                      }}
                    />
                  </div>
                  {hasFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 shrink-0 text-xs text-primary"
                      onClick={clearFilters}
                    >
                      <X className="h-3.5 w-3.5" />
                      ລ້າງ
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="ລາຍການລໍຖ້າ Approve">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>ລະຫັດລາຍການ</TableHead>
                    <TableHead>ປະເພດ</TableHead>
                    <TableHead>ວັນທີສ້າງ</TableHead>
                    <TableHead>ເບີໂທ</TableHead>
                    <TableHead>ລາຍລະອຽດ</TableHead>
                    <TableHead className="text-right">ມູນຄ່າ (LAK)</TableHead>
                    <TableHead>ຊ່ອງທາງ</TableHead>
                    <TableHead>ຜູ້ສ້າງ</TableHead>
                    <TableHead>ສະຖານະ</TableHead>
                    <TableHead className="text-right">ຈັດການ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableStateRow
                    colSpan={10}
                    isLoading={isQueueLoading}
                    isEmpty={filteredItems.length === 0}
                    emptyText={
                      hasFilters
                        ? 'ບໍ່ພົບລາຍການລໍຖ້າອະນຸມັດທີ່ຕົງກັບຕົວກອງ'
                        : 'ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ'
                    }
                  />
                  {pager.pageItems.map((item) => {
                    const isBlocked = item.blockers.length > 0;
                    return (
                      <TableRow key={item.key}>
                        <TableCell>
                          <div className="font-mono text-xs font-medium text-foreground">{item.code}</div>
                          {(item.subBadges.length > 0 || item.lineCount > 1) && (
                            <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                              {item.subBadges.map((label, idx) => (
                                <span key={idx}>{idx > 0 ? `· ${label}` : label}</span>
                              ))}
                              {item.lineCount > 1 && (
                                <span>
                                  {item.subBadges.length > 0
                                    ? `· ${item.lineCount} ແຖວ`
                                    : `${item.lineCount} ແຖວ`}
                                </span>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{MODULE_LABEL[item.type]}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(item.createdAt)}
                        </TableCell>
                        <TableCell className="num tabular-nums">{item.customerPhone}</TableCell>
                        <TableCell className="max-w-[260px] truncate" title={item.detailSummary}>
                          {item.detailSummary}
                        </TableCell>
                        <TableCell className="num tabular-nums text-right">
                          <div className="font-medium text-foreground">{formatLak(item.amountLak)}</div>
                          {item.amountSub && (
                            <div className={`text-[11px] ${item.amountSub.toneClass}`}>
                              {item.amountSub.text}
                            </div>
                          )}
                        </TableCell>
                        <PaymentLegsCell legs={item.legs} />
                        <TableCell className="text-muted-foreground">{item.createdBy || '—'}</TableCell>
                        <TableCell>
                          {balancesPending ? (
                            <Badge variant="secondary" className="text-muted-foreground">
                              ກຳລັງກວດສອບ...
                            </Badge>
                          ) : isBlocked ? (
                            <Badge
                              variant="destructive"
                              className="cursor-help"
                              title={item.blockers.join('\n')}
                            >
                              ຍອດເງິນບໍ່ພໍ
                            </Badge>
                          ) : (
                            <Badge variant="success">ພ້ອມ Approve</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`ເບິ່ງ ${item.code}`}
                              onClick={() => {
                                setError(null);
                                setViewing(item.target);
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              ເບິ່ງ
                            </Button>
                            <Button
                              type="button"
                              variant="default"
                              size="sm"
                              aria-describedby={error ? 'approvals-error' : undefined}
                              title={isBlocked ? item.blockers.join(' · ') : undefined}
                              onClick={() => {
                                if (isBlocked) return;
                                setError(null);
                                setApproving(item.target);
                              }}
                              disabled={review.isPending || balancesPending || isBlocked}
                            >
                              Approve
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              aria-describedby={error ? 'approvals-error' : undefined}
                              onClick={() => {
                                setError(null);
                                setReason('');
                                setRejectTarget(item.target);
                              }}
                              disabled={review.isPending}
                            >
                              Reject
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <Pagination
              page={pager.page}
              pageCount={pager.pageCount}
              pageSize={pager.pageSize}
              total={pager.total}
              from={pager.from}
              to={pager.to}
              setPage={pager.setPage}
              setPageSize={pager.setPageSize}
            />
          </Card>

          {/* Read-only Detail Modal */}
          <Dialog
            open={Boolean(viewing)}
            onClose={() => setViewing(null)}
            title={`ລາຍລະອຽດ ${viewing?.row.code ?? ''}`}
            subtitle={viewing?.label}
            size="xl"
            footer={
              viewing && (
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
                    ປິດ
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => {
                        const t = viewing;
                        setViewing(null);
                        setError(null);
                        setReason('');
                        setRejectTarget(t);
                      }}
                    >
                      Reject
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      disabled={review.isPending || balancesPending || viewingBlockers.length > 0}
                      onClick={() => {
                        const t = viewing;
                        setViewing(null);
                        setError(null);
                        setApproving(t);
                      }}
                    >
                      Approve
                    </Button>
                  </div>
                </div>
              )
            }
          >
            {viewing && (
              <div className="space-y-4">
                {viewingBlockers.length > 0 && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="space-y-1 text-xs">
                      {viewingBlockers.map((msg, idx) => (
                        <div key={idx}>{msg}</div>
                      ))}
                    </AlertDescription>
                  </Alert>
                )}
                <PaymentApprovalDetail source={toDetailSource(viewing)} />
              </div>
            )}
          </Dialog>

          {/* Approve Confirmation Modal */}
          <Dialog
            open={Boolean(approving)}
            onClose={closeApproveModal}
            title={`ຢືນຢັນ Approve ${approving?.row.code ?? ''}`}
            subtitle={approving?.label}
            size="xl"
            footer={
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={review.isPending}
                  onClick={closeApproveModal}
                >
                  ຍົກເລີກ
                </Button>
                <Button
                  type="button"
                  variant="default"
                  disabled={review.isPending || balancesPending || approvingBlockers.length > 0}
                  onClick={() =>
                    approving &&
                    approvingBlockers.length === 0 &&
                    review.mutate({
                      path: approving.path,
                      id: approving.row.id,
                      decision: 'APPROVED',
                    })
                  }
                >
                  {review.isPending ? 'ກຳລັງດຳເນີນການ...' : 'Confirm'}
                </Button>
              </div>
            }
          >
            {approving && (
              <div className="space-y-4 text-sm">
                <p>
                  ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການ Approve ລາຍການ{' '}
                  <b className="font-mono text-foreground">{approving.row.code}</b>?
                </p>
                {approving.path === 'buyback' && (
                  <Alert variant="default" className="bg-secondary/60">
                    <Info className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                      ການ Approve ຈະຕັດເງິນອອກຈາກກະເປົ໋າ/ທະນາຄານທັນທີ ແລະ ສົ່ງຄຳເກົ່າເຂົ້າໜ້າ “ຄຳເກົ່າທັງໝົດ” ເພື່ອລໍຖ້າມອບເຂົ້າສາງ.
                    </AlertDescription>
                  </Alert>
                )}
                {approvingBlockers.length > 0 && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="space-y-1 text-xs">
                      {approvingBlockers.map((msg, idx) => (
                        <div key={idx}>{msg}</div>
                      ))}
                    </AlertDescription>
                  </Alert>
                )}
                {error && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{error}</AlertDescription>
                  </Alert>
                )}
                <PaymentApprovalDetail source={toDetailSource(approving)} />
              </div>
            )}
          </Dialog>

          {/* Reject Confirmation Modal */}
          <Dialog
            open={Boolean(rejectTarget)}
            onClose={closeRejectModal}
            title={`ຢືນຢັນ Reject ${rejectTarget?.row.code ?? ''}`}
            subtitle={rejectTarget?.label}
            size="xl"
            footer={
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={review.isPending}
                  onClick={closeRejectModal}
                >
                  ຍົກເລີກ
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={review.isPending}
                  onClick={() =>
                    rejectTarget &&
                    review.mutate({
                      path: rejectTarget.path,
                      id: rejectTarget.row.id,
                      decision: 'REJECTED',
                      reason,
                    })
                  }
                >
                  {review.isPending ? 'ກຳລັງດຳເນີນການ...' : 'ຢືນຢັນ Reject'}
                </Button>
              </div>
            }
          >
            {rejectTarget && (
              <div className="space-y-4 text-sm">
                <p>
                  ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການ Reject ລາຍການ{' '}
                  <b className="font-mono text-foreground">{rejectTarget.row.code}</b>?
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="reject-reason-input" className="text-xs">
                    ເຫດຜົນການ Reject
                  </Label>
                  <Input
                    id="reject-reason-input"
                    className="w-full"
                    placeholder="ລະບຸເຫດຜົນ (ຖ້າມີ)..."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    autoFocus
                  />
                </div>
                {error && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{error}</AlertDescription>
                  </Alert>
                )}
                <PaymentApprovalDetail source={toDetailSource(rejectTarget)} />
              </div>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
