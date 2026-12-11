'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { formatDate, formatDateTime, formatByCurrency, formatLak, formatWeight } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { statusClass } from '@/lib/status';
import { PageHead } from './page-head';
import { StatCard } from './stat-card';
import { useHistoryRange } from '@/components/date-range';
import { OrderFilterBar, useOrderSearchFilter } from '@/components/order-filter-bar';
import { Pagination, usePagination } from '@/components/pagination';
import { AddApArCashModal } from './add-ap-ar-cash-modal';
import { SettleApArCashModal, type ApArPartnerRow } from './settle-ap-ar-cash-modal';
import { SupplierCashSummaryDashboard } from './supplier-cash-summary-dashboard';
import { ReceiveCreditModal } from './receive-credit-modal';
import { Dialog } from './dialog';
import { useToast } from './toast';
import { creditApi, creditKeys, type CreditReceiptItem, type CreditRow } from '@/services/credit.service';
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

interface Total {
  currency: 'LAK' | 'THB' | 'USD';
  opening: string;
  increases: string;
  decreases: string;
  net: string;
}

interface HistoryRow {
  id: string;
  businessDate: string;
  createdAt?: string;
  sequence?: number;
  refType: string;
  refId?: string | null;
  currency: string;
  amountIn: string;
  amountOut: string;
  balance: string;
  note: string | null;
  partnerId?: string | null;
  partner: { id?: string; nameLo: string } | null;
  category: { nameLo: string } | null;
  method?: 'CASH' | 'BANK' | null;
  bankAccountId?: string | null;
  bankAccount?: { id: string; nameLo: string; code?: string } | null;
  creditCode?: string | null;
  customerPhone?: string | null;
  creditReceipts?: CreditReceiptItem[];
  /** ຜູ້ບັນທຶກລາຍການນີ້. */
  createdBy: string;
}

function extractTime(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const formatted = formatDateTime(value);
  if (formatted === '—') return undefined;
  return formatted.split(' ')[1];
}

interface Bank {
  id: string;
  nameLo: string;
}

function safeDec(value: string | number | null | undefined) {
  try {
    return dec(value ?? 0);
  } catch {
    return dec(0);
  }
}

function formatRefTypeLabel(row: Pick<HistoryRow, 'refType' | 'amountIn' | 'amountOut'>, side: 'AP' | 'AR'): string {
  switch (row.refType) {
    case 'LABOR_PAYABLE':
      return 'ຄ່າແຮງຊ່າງຄ້າງຈ່າຍ';
    case 'LABOR_PAYMENT':
      return 'ຈ່າຍຄ່າແຮງຊ່າງ';
    case 'CREDIT_ISSUED':
      return 'ຍອດສິນເຊື່ອໃໝ່';
    case 'CREDIT_RECEIPT':
      return 'ຮັບຄ່າງວດສິນເຊື່ອ';
    case 'ADJUSTMENT': {
      const isOut = safeDec(row.amountOut).gt(0) && safeDec(row.amountIn).lte(0);
      if (isOut) {
        return side === 'AP' ? 'ຊຳຣະໜີ້ AP' : 'ຮັບຊຳຣະ AR';
      }
      return `ເພີ່ມຍອດ ${side}`;
    }
    case 'OPENING':
      return 'ຍອດຕັ້ງຕົ້ນ';
    default:
      return row.refType;
  }
}

/**
 * TOR §9.3 / §9.4 — Module AR (Cash) and Module AP (Cash).
 *
 * One parameterised component for both sides: currency totals, a per-Partner
 * breakdown with modal settlement, and filterable/paginated ledger history.
 */
const REALTIME_KEYS = ['finance', 'credit', 'cash', 'ledger'] as const;

export function ApArCashModule({
  side,
  titleLo,
  descriptionLo,
}: {
  side: 'AP' | 'AR';
  titleLo: string;
  descriptionLo: string;
}) {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();

  const [showAdd, setShowAdd] = useState(false);
  const [settling, setSettling] = useState<ApArPartnerRow | null>(null);
  const [receivingCredit, setReceivingCredit] = useState<CreditRow | null>(null);
  const [creditSearch, setCreditSearch] = useState('');
  const [viewingHistory, setViewingHistory] = useState<HistoryRow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [selectedCurrency, setSelectedCurrency] = useState<string>('');
  const searchFilter = useOrderSearchFilter();

  const userRole = getStoredUser()?.role;
  const canWrite =
    userRole === 'ADMIN' || userRole === 'MANAGER' || userRole === 'FINANCIAL_CONTROLLER';

  const {
    data: totals = [],
    isLoading: totalsLoading,
    isError: totalsFailed,
    error: totalsError,
    refetch: refetchTotals,
  } = useQuery({
    queryKey: ['finance', 'ap-ar', side, 'totals'],
    queryFn: () => api.get<Total[]>(`/finance/ap-ar/${side}/totals`),
  });

  const {
    data: partnerRows = [],
    isLoading: partnersLoading,
    isError: partnersFailed,
    error: partnersError,
    refetch: refetchPartners,
  } = useQuery({
    queryKey: ['finance', 'ap-ar', side, 'partners'],
    queryFn: () => api.get<ApArPartnerRow[]>(`/finance/ap-ar/${side}/partners`),
  });

  // ປະຫວັດ: ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້, ກວ້າງອອກໄດ້ຈາກແຖບ filter.
  const historyRange = useHistoryRange<HistoryRow>(
    ['finance', 'ap-ar', side, 'history'],
    `/finance/ap-ar/${side}/history`,
    {
      params: {
        partnerId: selectedPartnerId || undefined,
        currency: selectedCurrency || undefined,
        search: searchFilter.debouncedSearch || undefined,
      },
    },
  );
  const sortedHistory = useMemo(() => {
    return [...historyRange.rows].sort((a, b) => {
      const dateCmp = (b.businessDate ?? '').localeCompare(a.businessDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.sequence ?? 0) - (a.sequence ?? 0);
    });
  }, [historyRange.rows]);
  const pager = usePagination(sortedHistory);
  const { setPage: setHistoryPage } = pager;

  useEffect(() => {
    setHistoryPage(1);
  }, [
    historyRange.from,
    historyRange.to,
    selectedPartnerId,
    selectedCurrency,
    searchFilter.debouncedSearch,
    setHistoryPage,
  ]);

  const { data: banks = [] } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<Bank[]>('/catalog/bank-accounts'),
  });

  const {
    data: creditPaged,
    isLoading: creditsLoading,
    isError: creditsFailed,
    error: creditsError,
    refetch: refetchCredits,
  } = useQuery({
    queryKey: creditKeys.list({ outstandingOnly: true, all: true }),
    queryFn: () => creditApi.list({ outstandingOnly: true, all: true }),
    enabled: side === 'AR',
  });

  const outstandingCredits = useMemo(() => {
    const raw = creditPaged?.rows ?? [];
    return raw.filter((c) => safeDec(c.outstanding).gt(0));
  }, [creditPaged]);

  const filteredCredits = useMemo(() => {
    const q = creditSearch.trim().toLowerCase();
    if (!q) return outstandingCredits;
    return outstandingCredits.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.customer.phone.toLowerCase().includes(q) ||
        c.goldItem.nameLo.toLowerCase().includes(q),
    );
  }, [outstandingCredits, creditSearch]);

  const creditPager = usePagination(filteredCredits);

  const totalOutstandingCreditLak = useMemo(
    () => outstandingCredits.reduce((sum, c) => sum.plus(safeDec(c.outstanding)), dec(0)),
    [outstandingCredits],
  );

  const uniquePartners = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of partnerRows) {
      if (!map.has(r.partnerId)) map.set(r.partnerId, r.partnerNameLo);
    }
    return Array.from(map.entries()).map(([id, nameLo]) => ({ id, nameLo }));
  }, [partnerRows]);

  // Detect any unassigned AR balance (e.g. GoldCredit rows without partnerId).
  const unallocatedByCurrency = useMemo(() => {
    if (totalsLoading || partnersLoading || totals.length === 0) return [];
    const diffs: Array<{ currency: Total['currency']; amount: string }> = [];
    for (const t of totals) {
      const partnerSum = partnerRows
        .filter((p) => p.currency === t.currency)
        .reduce((acc, p) => acc.plus(safeDec(p.current)), dec(0));
      const diff = safeDec(t.net).minus(partnerSum);
      if (diff.abs().gt(0)) {
        diffs.push({ currency: t.currency, amount: diff.toFixed() });
      }
    }
    return diffs;
  }, [totals, partnerRows, totalsLoading, partnersLoading]);

  const deleteEntry = useMutation({
    mutationFn: (id: string) => api.delete(`/finance/ap-ar/${side}/entries/${id}`),
    onSuccess: () => {
      toast.success(`ລຶບລາຍການ ${side} (Cash) ສຳເລັດ`);
      setConfirmDeleteId(null);
      setViewingHistory(null);
      void queryClient.invalidateQueries({ queryKey: ['finance', 'ap-ar', side] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    },
    onError: (e) => {
      const msg = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      toast.error('ລຶບບໍ່ສຳເລັດ', msg);
    },
  });

  const handleRefreshAll = () => {
    void refetchTotals();
    void refetchPartners();
    if (side === 'AR') void refetchCredits();
    historyRange.refetch();
  };

  const partnerColLabel = side === 'AP' ? 'Supplier / ຊ່າງ' : 'ແຫຼ່ງ / ຄູ່ຄ້າ';

  const canDeleteViewing =
    Boolean(viewingHistory) &&
    canWrite &&
    viewingHistory?.refType === 'ADJUSTMENT' &&
    !viewingHistory?.refId &&
    safeDec(viewingHistory?.amountIn).gt(0);

  return (
    <div className="space-y-6">
      <PageHead
        title={titleLo}
        subtitle={descriptionLo}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-9 px-3 text-xs"
              onClick={handleRefreshAll}
            >
              ໂຫຼດຂໍ້ມູນຄືນ
            </Button>
            <Button
              type="button"
              variant="default"
              aria-haspopup="dialog"
              onClick={() => {
                setShowAdd(true);
                setSettling(null);
              }}
            >
              + Add {side} Cash
            </Button>
          </div>
        }
      />

      <AddApArCashModal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        side={side}
      />

      <SettleApArCashModal
        row={settling}
        onClose={() => setSettling(null)}
        side={side}
      />

      {side === 'AR' && (
        <ReceiveCreditModal
          credit={receivingCredit}
          onClose={() => setReceivingCredit(null)}
          canReceive={canWrite || userRole === 'PAYMENT'}
        />
      )}

      {totalsFailed ? (
        <QueryErrorNotice error={totalsError} onRetry={() => void refetchTotals()} />
      ) : totalsLoading ? (
        <div className="stat-grid">
          {(['LAK', 'THB', 'USD'] as const).map((c) => (
            <StatCard key={c} label={`ຍອດລວມ ${side} (Cash) — ${c}`} value="…" sub="ກຳລັງໂຫຼດ..." />
          ))}
        </div>
      ) : (
        <div className="stat-grid">
          {totals.map((t) => (
            <StatCard
              key={t.currency}
              label={`ຍອດລວມ ${side} (Cash) — ${t.currency}`}
              value={formatByCurrency(t.net, t.currency)}
              sub={`ຍົກມາ ${formatByCurrency(t.opening, t.currency)} · (+) ${formatByCurrency(t.increases, t.currency)} · (−) ${formatByCurrency(t.decreases, t.currency)}`}
            />
          ))}
        </div>
      )}

      {side === 'AR' && unallocatedByCurrency.length > 0 && (
        <Alert data-fade variant="info" className="text-xs">
          <span>
            ຍອດລວມ AR (Cash) ລວມຍອດສິນເຊື່ອລູກຄ້າ (Module Credit) ທີ່ບໍ່ໄດ້ຜູກກັບແຫຼ່ງຄູ່ຄ້າ:{' '}
            <strong className="num tabular-nums">
              {unallocatedByCurrency
                .map((d) => `${formatByCurrency(d.amount, d.currency)} ${d.currency}`)
                .join(' · ')}
            </strong>{' '}
            (ຈັດການຮັບຄ່າງວດໄດ້ທີ່ຕາຕະລາງ &quot;ໜີ້ສິນເຊື່ອລູກຄ້າ&quot; ດ້ານລຸ່ມ)
          </span>
        </Alert>
      )}

      <SupplierCashSummaryDashboard
        side={side}
        partnerRows={partnerRows}
        isLoading={partnersLoading}
        isError={partnersFailed}
        error={partnersError}
        onRetry={() => void refetchPartners()}
        selectedPartnerId={selectedPartnerId}
        onSelectPartner={setSelectedPartnerId}
        onSettle={(row) => {
          setSettling(row);
          setShowAdd(false);
        }}
      />

      {side === 'AR' && (
        <Card data-fade className="overflow-hidden rounded-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">ໜີ້ສິນເຊື່ອລູກຄ້າ — ຄ້າງຮັບ (Module Credit)</h2>
                <Badge variant="gold" className="num tabular-nums text-xs font-semibold">
                  {outstandingCredits.length} ບິນ · {formatLak(totalOutstandingCreditLak.toFixed())} LAK
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                ບິນສິນເຊື່ອຈາກ Valuer ທີ່ອະນຸມັດແລ້ວ ແລະ ຍັງມີຍອດຄ້າງຮັບ — ກົດ &quot;ຮັບຄ່າງວດ&quot; ເພື່ອເບິ່ງລາຍລະອຽດ ແລະ ຮັບເງິນຕັດຍອດ AR
              </p>
            </div>
            <div className="w-full sm:w-64">
              <Input
                type="search"
                aria-label="ຄົ້ນຫາບິນສິນເຊື່ອ"
                className="h-9 text-xs"
                placeholder="ຄົ້ນຫາ ລະຫັດ CR-... ຫຼື ເບີໂທ..."
                value={creditSearch}
                onChange={(e) => setCreditSearch(e.target.value)}
              />
            </div>
          </div>
          <div tabIndex={0} role="region" aria-label="ໜີ້ສິນເຊື່ອລູກຄ້າ">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ລະຫັດ</TableHead>
                  <TableHead>ວັນທີ</TableHead>
                  <TableHead>ເບີໂທລູກຄ້າ</TableHead>
                  <TableHead>ລາຍການຄຳ</TableHead>
                  <TableHead className="text-right">ລາຄາຂາຍ</TableHead>
                  <TableHead className="text-right">ຊຳຣະແລ້ວ</TableHead>
                  <TableHead className="text-right">ຍອດຄ້າງຮັບ (AR)</TableHead>
                  <TableHead>ສະຖານະ</TableHead>
                  <TableHead className="text-right">ຈັດການ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableStateRow
                  colSpan={9}
                  isLoading={creditsLoading}
                  isError={creditsFailed}
                  error={creditsError}
                  isEmpty={filteredCredits.length === 0}
                  emptyText={creditSearch.trim() ? 'ບໍ່ພົບບິນສິນເຊື່ອທີ່ຄົ້ນຫາ' : 'ບໍ່ມີບິນສິນເຊື່ອຄ້າງຮັບ'}
                  onRetry={() => void refetchCredits()}
                />
                {creditPager.pageItems.map((row) => {
                  const rowLines = row.lines ?? [];
                  const extraCount = Math.max(0, rowLines.length - 1);
                  const firstItemName = rowLines[0]?.goldItem?.nameLo ?? row.goldItem.nameLo;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="align-top font-mono text-xs font-medium">{row.code}</TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col whitespace-nowrap leading-tight">
                          <span className="num tabular-nums font-medium text-foreground">
                            {formatDate(row.createdAt)}
                          </span>
                          {extractTime(row.createdAt) && (
                            <span className="num tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                              {extractTime(row.createdAt)}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="align-top num tabular-nums font-medium">{row.customer.phone}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{firstItemName}</span>
                          {extraCount > 0 && (
                            <Badge variant="gold" className="num tabular-nums text-[10px]">
                              +{extraCount} ລາຍການ
                            </Badge>
                          )}
                        </div>
                        <div className="num tabular-nums text-[11px] text-muted-foreground">
                          {formatWeight(row.weightG)} g · {row.quantity} ຊິ້ນ
                        </div>
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(row.sellPrice)} LAK</TableCell>
                      <TableCell className="num tabular-nums text-right text-[var(--success)]">
                        {formatLak(row.paidAmount ?? row.downPayment)} LAK
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                        {formatLak(row.outstanding)} LAK
                      </TableCell>
                      <TableCell>
                        <span className={statusClass('PENDING')}>ຄ້າງຮັບ</span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          aria-haspopup="dialog"
                          onClick={() => {
                            setReceivingCredit(row);
                            setSettling(null);
                            setShowAdd(false);
                          }}
                        >
                          ຮັບຄ່າງວດ
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Pagination {...creditPager} />
        </Card>
      )}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">History {side} (Cash)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="apar-history-partner" className="text-xs font-medium text-muted-foreground">
              {partnerColLabel}:
            </label>
            <select
              id="apar-history-partner"
              className="input h-8 !w-auto px-2 py-0 text-xs"
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
            >
              <option value="">ທັງໝົດ</option>
              {uniquePartners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameLo}
                </option>
              ))}
              {side === 'AR' && <option value="UNASSIGNED">ສິນເຊື່ອ / ບໍ່ລະບຸແຫຼ່ງ</option>}
            </select>

            <label htmlFor="apar-history-currency" className="text-xs font-medium text-muted-foreground">
              ສະກຸນເງິນ:
            </label>
            <select
              id="apar-history-currency"
              className="input h-8 !w-auto px-2 py-0 text-xs"
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value)}
            >
              <option value="">ທັງໝົດ</option>
              <option value="LAK">LAK</option>
              <option value="THB">THB</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <OrderFilterBar
          history={historyRange}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາ ຄູ່ຄ້າ / ປະເພດ / ໝາຍເຫດ..."
        />
        <div tabIndex={0} role="region" aria-label={`History ${side} (Cash)`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>{partnerColLabel}</TableHead>
                <TableHead>ປະເພດລາຍການ</TableHead>
                <TableHead>ທຸລະກຳ</TableHead>
                <TableHead>ສະກຸນເງິນ</TableHead>
                <TableHead className="text-right">(+)</TableHead>
                <TableHead className="text-right">(−)</TableHead>
                <TableHead className="text-right">ຍອດສະສົມ</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={11}
                isLoading={historyRange.isLoading}
                isError={historyRange.isError}
                error={historyRange.error}
                isEmpty={sortedHistory.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => historyRange.refetch()}
              />
              {pager.pageItems.map((row) => {
                const createdTime = extractTime(row.createdAt);
                return (
                  <TableRow key={row.id}>
                    <TableCell className="align-top">
                      <div className="flex flex-col whitespace-nowrap leading-tight">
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
                    <TableCell className="align-top font-medium text-foreground">
                      {row.partner?.nameLo ?? (row.refType.startsWith('CREDIT') ? 'ລູກຄ້າສິນເຊື່ອ' : '—')}
                    </TableCell>
                    <TableCell className="align-top">{row.category?.nameLo ?? '—'}</TableCell>
                    <TableCell className="align-top whitespace-nowrap">
                      <span className="text-xs font-medium text-muted-foreground">
                        {formatRefTypeLabel(row, side)}
                      </span>
                    </TableCell>
                    <TableCell className="align-top whitespace-nowrap font-medium">{row.currency}</TableCell>
                    <TableCell className="align-top num tabular-nums text-right text-[var(--success)]">
                      {formatByCurrency(row.amountIn, row.currency)}
                    </TableCell>
                    <TableCell className="align-top num tabular-nums text-right text-[var(--danger)]">
                      {formatByCurrency(row.amountOut, row.currency)}
                    </TableCell>
                    <TableCell className="align-top num tabular-nums text-right font-semibold text-foreground">
                      {formatByCurrency(row.balance, row.currency)}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate align-top text-muted-foreground" title={row.note ?? undefined}>
                      {row.note ?? '—'}
                    </TableCell>
                    <TableCell className="align-top text-muted-foreground">{row.createdBy}</TableCell>
                    <TableCell className="whitespace-nowrap align-top text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setViewingHistory(row);
                        }}
                        aria-label={`View detail ${row.id}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>View</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      {/* Modal ລາຍລະອຽດປະຫວັດ (History Detail Modal) */}
      <Dialog
        open={Boolean(viewingHistory)}
        onClose={() => {
          setConfirmDeleteId(null);
          setViewingHistory(null);
        }}
        title={`ລາຍລະອຽດ ${side} (Cash)`}
        size="md"
        dismissOnScrim={true}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {viewingHistory ? `ID: ${viewingHistory.id}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {side === 'AR' &&
                viewingHistory?.refId &&
                (() => {
                  const matched = outstandingCredits.find((c) => c.id === viewingHistory.refId);
                  if (!matched) return null;
                  return (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setViewingHistory(null);
                        setReceivingCredit(matched);
                      }}
                    >
                      ຮັບຄ່າງວດ
                    </Button>
                  );
                })()}
              {canDeleteViewing && viewingHistory && (
                confirmDeleteId === viewingHistory.id ? (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleteEntry.isPending}
                      onClick={() => deleteEntry.mutate(viewingHistory.id)}
                    >
                      {deleteEntry.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={deleteEntry.isPending}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      ບໍ່ລຶບ
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setConfirmDeleteId(viewingHistory.id)}
                  >
                    ລຶບລາຍການ
                  </Button>
                )
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setViewingHistory(null);
                }}
              >
                ປິດ (Close)
              </Button>
            </div>
          </div>
        }
      >
        {viewingHistory && (() => {
          const creditReceipts = viewingHistory.creditReceipts ?? [];
          const hasCashLeg = creditReceipts.some((r) => r.method === 'CASH');
          const hasBankLeg = creditReceipts.some((r) => r.method === 'BANK');
          const isMixedCredit = hasCashLeg && hasBankLeg;

          const resolvedMethod: 'CASH' | 'BANK' | null =
            viewingHistory.method ??
            (hasCashLeg && !hasBankLeg
              ? 'CASH'
              : hasBankLeg && !hasCashLeg
                ? 'BANK'
                : null);

          const legBankNames = Array.from(
            new Set(
              creditReceipts
                .filter((r) => r.method === 'BANK')
                .map(
                  (r) =>
                    r.bankAccount?.nameLo ??
                    banks.find((b) => b.id === r.bankAccountId)?.nameLo ??
                    null,
                )
                .filter((name): name is string => Boolean(name)),
            ),
          );

          const resolvedBankName =
            viewingHistory.bankAccount?.nameLo ??
            banks.find((b) => b.id === viewingHistory.bankAccountId)?.nameLo ??
            (legBankNames.length > 0 ? legBankNames.join(', ') : null);

          const refLabel = formatRefTypeLabel(viewingHistory, side);
          const isCreditRow =
            viewingHistory.refType === 'CREDIT_RECEIPT' ||
            viewingHistory.refType === 'CREDIT_ISSUED';

          const methodBadgeLabel = isMixedCredit
            ? 'ເງິນສົດ + ເງິນໂອນ'
            : resolvedMethod === 'BANK'
              ? 'ເງິນໂອນ (Bank Transfer)'
              : resolvedMethod === 'CASH'
                ? 'ເງິນສົດ (Cash)'
                : null;

          return (
            <div className="space-y-4">
              {/* Header summary banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/60 p-4">
                <div>
                  <div className="text-xs text-muted-foreground">ດ້ານ &amp; ປະເພດທຸລະກຳ</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant={side === 'AP' ? 'destructive' : 'success'}>
                      {side} (Cash)
                    </Badge>
                    <Badge variant="secondary">
                      {refLabel}
                    </Badge>
                    {viewingHistory.creditCode && (
                      <Badge variant="gold" className="font-mono">
                        {viewingHistory.creditCode}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">ວັນທີ / ເວລາທຸລະກຳ</div>
                  <div className="num tabular-nums mt-1 text-sm font-semibold text-foreground">
                    {viewingHistory.createdAt
                      ? formatDateTime(viewingHistory.createdAt)
                      : formatDate(viewingHistory.businessDate)}
                  </div>
                </div>
              </div>

              {/* Grid Information */}
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">{partnerColLabel}</div>
                  <div className="mt-1 font-semibold text-foreground">
                    {viewingHistory.partner?.nameLo ?? (viewingHistory.refType.startsWith('CREDIT') ? 'ລູກຄ້າສິນເຊື່ອ' : '—')}
                  </div>
                  {viewingHistory.customerPhone && (
                    <div className="num tabular-nums mt-0.5 text-xs text-muted-foreground">
                      ເບີໂທ: {viewingHistory.customerPhone}
                    </div>
                  )}
                </Card>

                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">ປະເພດລາຍການ</div>
                  <div className="mt-1 font-medium text-foreground">
                    {viewingHistory.category?.nameLo ?? (isCreditRow ? refLabel : '—')}
                  </div>
                </Card>

                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">ສະກຸນເງິນ</div>
                  <div className="mt-1 font-semibold text-foreground">
                    {viewingHistory.currency}
                  </div>
                </Card>

                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">ຜູ້ບັນທຶກ</div>
                  <div className="mt-1 font-medium text-foreground">
                    {viewingHistory.createdBy || '—'}
                  </div>
                </Card>
              </div>

              {/* Amounts Card */}
              <Card className="space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-primary">
                    ຍອດເງິນ ແລະ ການເຄື່ອນໄຫວ
                  </div>
                  {methodBadgeLabel && (
                    <Badge variant={isMixedCredit || resolvedMethod === 'BANK' ? 'info' : 'success'}>
                      {methodBadgeLabel}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-border pt-2 text-sm">
                  <div>
                    <span className="block text-xs text-muted-foreground">ເພີ່ມ (+)</span>
                    <span className="num tabular-nums mt-0.5 block text-base font-semibold text-[var(--success)]">
                      {safeDec(viewingHistory.amountIn).gt(0)
                        ? `+${formatByCurrency(viewingHistory.amountIn, viewingHistory.currency)}`
                        : '0'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-xs text-muted-foreground">ຫຼຸດ (−)</span>
                    <span className="num tabular-nums mt-0.5 block text-base font-semibold text-[var(--danger)]">
                      {safeDec(viewingHistory.amountOut).gt(0)
                        ? `−${formatByCurrency(viewingHistory.amountOut, viewingHistory.currency)}`
                        : '0'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-xs text-muted-foreground">ຍອດສະສົມ (Balance)</span>
                    <span className="num tabular-nums mt-0.5 block text-base font-bold text-[var(--gold-text)]">
                      {formatByCurrency(viewingHistory.balance, viewingHistory.currency)} {viewingHistory.currency}
                    </span>
                  </div>
                </div>

                {/* Payment Method and Bank Information */}
                <div className="grid grid-cols-1 gap-2 border-t border-border pt-2.5 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-secondary/50 p-2.5">
                    <span className="block text-[11px] text-muted-foreground">ຮູບແບບການຊຳລະ / ຮັບເງິນ</span>
                    <div className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                      {isMixedCredit ? (
                        <span>ຮັບທັງເງິນສົດ ແລະ ເງິນໂອນ</span>
                      ) : resolvedMethod === 'BANK' ? (
                        <span>ເງິນໂອນ (Bank Transfer)</span>
                      ) : resolvedMethod === 'CASH' ? (
                        <span>ເງິນສົດ (Cash)</span>
                      ) : viewingHistory.refType === 'CREDIT_RECEIPT' ? (
                        <span className="text-muted-foreground">ຮັບຄ່າງວດສິນເຊື່ອ</span>
                      ) : (
                        <span className="text-muted-foreground">ບັນທຶກຍອດຄ້າງ (ຍັງບໍ່ເຄື່ອນໄຫວເງິນ)</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-secondary/50 p-2.5">
                    <span className="block text-[11px] text-muted-foreground">
                      {isMixedCredit || resolvedMethod === 'BANK'
                        ? 'ຮັບເຂົ້າ Bank / ຊ່ອງທາງ'
                        : 'ແຫຼ່ງເກັບເງິນ / ບັນຊີ'}
                    </span>
                    <div className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                      {isMixedCredit ? (
                        <span className="truncate font-semibold text-foreground">
                          {resolvedBankName
                            ? `ເງິນສົດ + ${resolvedBankName}`
                            : 'ເງິນສົດ + ທະນາຄານ'}
                        </span>
                      ) : resolvedMethod === 'BANK' ? (
                        <span className="truncate font-semibold text-foreground">
                          {resolvedBankName ?? '— ບໍ່ໄດ້ລະບຸ Bank —'}
                        </span>
                      ) : resolvedMethod === 'CASH' ? (
                        <span className="text-muted-foreground">ລິ້ນຊັກເງິນສົດ (Cash Drawer)</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Detailed per-leg breakdown for Credit Receipts */}
                {creditReceipts.length > 0 && (
                  <div className="space-y-2 border-t border-border pt-2.5">
                    <div className="text-[11px] font-semibold text-muted-foreground">
                      ລາຍລະອຽດຊ່ອງທາງຮັບເງິນ ({creditReceipts.length} ລາຍການ)
                    </div>
                    <div className="space-y-1.5">
                      {creditReceipts.map((leg) => {
                        const legBankName =
                          leg.bankAccount?.nameLo ??
                          banks.find((b) => b.id === leg.bankAccountId)?.nameLo ??
                          null;
                        return (
                          <div
                            key={leg.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={leg.method === 'BANK' ? 'info' : 'success'} className="text-[11px]">
                                {leg.method === 'BANK' ? 'ເງິນໂອນ' : 'ເງິນສົດ'}
                              </Badge>
                              <span className="font-medium text-foreground">
                                {leg.method === 'BANK'
                                  ? `Bank: ${legBankName ?? '— ບໍ່ໄດ້ລະບຸ Bank —'}`
                                  : 'ລິ້ນຊັກເງິນສົດ (Cash)'}
                              </span>
                            </div>
                            <div className="num tabular-nums text-right">
                              <span className="font-semibold text-foreground">
                                {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
                              </span>
                              {leg.currency !== 'LAK' && (
                                <span className="ml-1.5 text-muted-foreground">
                                  ({formatLak(leg.amountLak)} LAK)
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Card>

              {/* Note Section */}
              <Card className="p-3 text-sm">
                <div className="mb-1 text-xs text-muted-foreground">ໝາຍເຫດ (Note)</div>
                <div className="whitespace-pre-wrap break-words text-foreground">
                  {viewingHistory.note || '— ບໍ່ມີໝາຍເຫດ —'}
                </div>
              </Card>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
}
