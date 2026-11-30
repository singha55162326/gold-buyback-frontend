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
            <button
              type="button"
              className="btn-secondary btn-sm h-9 py-0 px-3 text-xs"
              onClick={handleRefreshAll}
            >
              ໂຫຼດຂໍ້ມູນຄືນ
            </button>
            <button
              type="button"
              className="btn-primary"
              aria-haspopup="dialog"
              onClick={() => {
                setShowAdd(true);
                setSettling(null);
              }}
            >
              + Add {side} Cash
            </button>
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
        <div data-fade className="notice status-info text-xs">
          <span>
            ຍອດລວມ AR (Cash) ລວມຍອດສິນເຊື່ອລູກຄ້າ (Module Credit) ທີ່ບໍ່ໄດ້ຜູກກັບແຫຼ່ງຄູ່ຄ້າ:{' '}
            <strong>
              {unallocatedByCurrency
                .map((d) => `${formatByCurrency(d.amount, d.currency)} ${d.currency}`)
                .join(' · ')}
            </strong>{' '}
            (ຈັດການຮັບຄ່າງວດໄດ້ທີ່ຕາຕະລາງ &quot;ໜີ້ສິນເຊື່ອລູກຄ້າ&quot; ດ້ານລຸ່ມ)
          </span>
        </div>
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
        <div data-fade className="card">
          <div className="card-header flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="card-title">ໜີ້ສິນເຊື່ອລູກຄ້າ — ຄ້າງຮັບ (Module Credit)</h2>
                <span className="num badge bg-[var(--gold-tint)] text-xs font-semibold text-gold">
                  {outstandingCredits.length} ບິນ · {formatLak(totalOutstandingCreditLak.toFixed())} LAK
                </span>
              </div>
              <p className="text-xs text-muted mt-0.5">
                ບິນສິນເຊື່ອຈາກ Valuer ທີ່ອະນຸມັດແລ້ວ ແລະ ຍັງມີຍອດຄ້າງຮັບ — ກົດ &quot;ຮັບຄ່າງວດ&quot; ເພື່ອເບິ່ງລາຍລະອຽດ ແລະ ຮັບເງິນຕັດຍອດ AR
              </p>
            </div>
            <div className="w-full sm:w-64">
              <input
                type="search"
                aria-label="ຄົ້ນຫາບິນສິນເຊື່ອ"
                className="input h-9 text-xs"
                placeholder="ຄົ້ນຫາ ລະຫັດ CR-... ຫຼື ເບີໂທ..."
                value={creditSearch}
                onChange={(e) => setCreditSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="ໜີ້ສິນເຊື່ອລູກຄ້າ">
            <table className="table">
              <thead>
                <tr>
                  <th>ລະຫັດ</th>
                  <th>ວັນທີ</th>
                  <th>ເບີໂທລູກຄ້າ</th>
                  <th>ລາຍການຄຳ</th>
                  <th className="text-right">ລາຄາຂາຍ</th>
                  <th className="text-right">ຊຳຣະແລ້ວ</th>
                  <th className="text-right">ຍອດຄ້າງຮັບ (AR)</th>
                  <th>ສະຖານະ</th>
                  <th className="text-right">ຈັດການ</th>
                </tr>
              </thead>
              <tbody>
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
                    <tr key={row.id}>
                      <td className="align-top font-mono text-xs font-medium">{row.code}</td>
                      <td className="align-top">
                        <div className="flex flex-col leading-tight whitespace-nowrap">
                          <span className="num font-medium text-fg-strong">
                            {formatDate(row.createdAt)}
                          </span>
                          {extractTime(row.createdAt) && (
                            <span className="num mt-0.5 text-[11px] text-muted">
                              {extractTime(row.createdAt)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="align-top num font-medium">{row.customer.phone}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{firstItemName}</span>
                          {extraCount > 0 && (
                            <span className="num badge bg-[var(--gold-tint)] text-[10px] font-semibold text-gold">
                              +{extraCount} ລາຍການ
                            </span>
                          )}
                        </div>
                        <div className="num text-[11px] text-muted">
                          {formatWeight(row.weightG)} g · {row.quantity} ຊິ້ນ
                        </div>
                      </td>
                      <td className="num text-right">{formatLak(row.sellPrice)} LAK</td>
                      <td className="num text-right text-success">
                        {formatLak(row.paidAmount ?? row.downPayment)} LAK
                      </td>
                      <td className="num text-right font-semibold text-gold">
                        {formatLak(row.outstanding)} LAK
                      </td>
                      <td>
                        <span className={statusClass('PENDING')}>ຄ້າງຮັບ</span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn-primary btn-sm h-8 min-h-0 px-3 text-xs cursor-pointer"
                          aria-haspopup="dialog"
                          onClick={() => {
                            setReceivingCredit(row);
                            setSettling(null);
                            setShowAdd(false);
                          }}
                        >
                          ຮັບຄ່າງວດ
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination {...creditPager} />
        </div>
      )}

      <div data-fade className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-3">
          <h2 className="card-title">History {side} (Cash)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="apar-history-partner" className="text-xs font-medium text-muted">
              {partnerColLabel}:
            </label>
            <select
              id="apar-history-partner"
              className="input h-8 !w-auto text-xs py-0 px-2"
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

            <label htmlFor="apar-history-currency" className="text-xs font-medium text-muted">
              ສະກຸນເງິນ:
            </label>
            <select
              id="apar-history-currency"
              className="input h-8 !w-auto text-xs py-0 px-2"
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
        <div className="table-wrap" tabIndex={0} role="region" aria-label={`History ${side} (Cash)`}>
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th>{partnerColLabel}</th>
                <th>ປະເພດລາຍການ</th>
                <th>ທຸລະກຳ</th>
                <th>ສະກຸນເງິນ</th>
                <th className="text-right">(+)</th>
                <th className="text-right">(−)</th>
                <th className="text-right">ຍອດສະສົມ</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={row.id}>
                    <td className="align-top">
                      <div className="flex flex-col leading-tight whitespace-nowrap">
                        <span className="num font-medium text-fg-strong">
                          {formatDate(row.businessDate)}
                        </span>
                        {createdTime && (
                          <span className="num mt-0.5 text-[11px] text-muted">
                            {createdTime}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="align-top font-medium text-fg-strong">
                      {row.partner?.nameLo ?? (row.refType.startsWith('CREDIT') ? 'ລູກຄ້າສິນເຊື່ອ' : '—')}
                    </td>
                    <td className="align-top">{row.category?.nameLo ?? '—'}</td>
                    <td className="align-top whitespace-nowrap">
                      <span className="text-xs font-medium text-muted">
                        {formatRefTypeLabel(row, side)}
                      </span>
                    </td>
                    <td className="align-top whitespace-nowrap font-medium">{row.currency}</td>
                    <td className="align-top num text-right text-success">
                      {formatByCurrency(row.amountIn, row.currency)}
                    </td>
                    <td className="align-top num text-right text-danger">
                      {formatByCurrency(row.amountOut, row.currency)}
                    </td>
                    <td className="align-top num text-right font-semibold text-fg-strong">
                      {formatByCurrency(row.balance, row.currency)}
                    </td>
                    <td className="align-top text-muted max-w-[200px] truncate" title={row.note ?? undefined}>
                      {row.note ?? '—'}
                    </td>
                    <td className="align-top text-muted">{row.createdBy}</td>
                    <td className="align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="btn-ghost inline-flex items-center gap-1.5 cursor-pointer"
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
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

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
            <span className="text-xs text-muted font-mono">
              {viewingHistory ? `ID: ${viewingHistory.id}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {side === 'AR' &&
                viewingHistory?.refId &&
                (() => {
                  const matched = outstandingCredits.find((c) => c.id === viewingHistory.refId);
                  if (!matched) return null;
                  return (
                    <button
                      type="button"
                      className="btn-primary btn-sm cursor-pointer"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setViewingHistory(null);
                        setReceivingCredit(matched);
                      }}
                    >
                      ຮັບຄ່າງວດ
                    </button>
                  );
                })()}
              {canDeleteViewing && viewingHistory && (
                confirmDeleteId === viewingHistory.id ? (
                  <>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      disabled={deleteEntry.isPending}
                      onClick={() => deleteEntry.mutate(viewingHistory.id)}
                    >
                      {deleteEntry.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={deleteEntry.isPending}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      ບໍ່ລຶບ
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-ghost text-danger"
                    onClick={() => setConfirmDeleteId(viewingHistory.id)}
                  >
                    ລຶບລາຍການ
                  </button>
                )
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setViewingHistory(null);
                }}
              >
                ປິດ (Close)
              </button>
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
              <div className="rounded-xl border border-line bg-recessed p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-muted">ດ້ານ &amp; ປະເພດທຸລະກຳ</div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        side === 'AP' ? 'status-danger' : 'status-success'
                      }`}
                    >
                      {side} (Cash)
                    </span>
                    <span className="badge recessed text-xs">
                      {refLabel}
                    </span>
                    {viewingHistory.creditCode && (
                      <span className="badge bg-gold-tint text-gold font-mono text-xs">
                        {viewingHistory.creditCode}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted">ວັນທີ / ເວລາທຸລະກຳ</div>
                  <div className="text-sm font-semibold text-fg mt-1 num">
                    {viewingHistory.createdAt
                      ? formatDateTime(viewingHistory.createdAt)
                      : formatDate(viewingHistory.businessDate)}
                  </div>
                </div>
              </div>

              {/* Grid Information */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="summary-card p-3 rounded-lg">
                  <div className="text-xs text-muted">{partnerColLabel}</div>
                  <div className="font-semibold text-fg mt-1">
                    {viewingHistory.partner?.nameLo ?? (viewingHistory.refType.startsWith('CREDIT') ? 'ລູກຄ້າສິນເຊື່ອ' : '—')}
                  </div>
                  {viewingHistory.customerPhone && (
                    <div className="num text-xs text-muted mt-0.5">
                      ເບີໂທ: {viewingHistory.customerPhone}
                    </div>
                  )}
                </div>

                <div className="summary-card p-3 rounded-lg">
                  <div className="text-xs text-muted">ປະເພດລາຍການ</div>
                  <div className="font-medium text-fg mt-1">
                    {viewingHistory.category?.nameLo ?? (isCreditRow ? refLabel : '—')}
                  </div>
                </div>

                <div className="summary-card p-3 rounded-lg">
                  <div className="text-xs text-muted">ສະກຸນເງິນ</div>
                  <div className="font-semibold text-fg mt-1">
                    {viewingHistory.currency}
                  </div>
                </div>

                <div className="summary-card p-3 rounded-lg">
                  <div className="text-xs text-muted">ຜູ້ບັນທຶກ</div>
                  <div className="font-medium text-fg mt-1">
                    {viewingHistory.createdBy || '—'}
                  </div>
                </div>
              </div>

              {/* Amounts Card */}
              <div className="summary-card rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-gold uppercase tracking-wider">
                    ຍອດເງິນ ແລະ ການເຄື່ອນໄຫວ
                  </div>
                  {methodBadgeLabel && (
                    <span
                      className={
                        isMixedCredit || resolvedMethod === 'BANK'
                          ? 'status-info text-xs font-medium'
                          : 'status-success text-xs font-medium'
                      }
                    >
                      {methodBadgeLabel}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-line text-sm">
                  <div>
                    <span className="text-xs text-muted block">ເພີ່ມ (+)</span>
                    <span className="num font-semibold text-success block text-base mt-0.5">
                      {safeDec(viewingHistory.amountIn).gt(0)
                        ? `+${formatByCurrency(viewingHistory.amountIn, viewingHistory.currency)}`
                        : '0'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted block">ຫຼຸດ (−)</span>
                    <span className="num font-semibold text-danger block text-base mt-0.5">
                      {safeDec(viewingHistory.amountOut).gt(0)
                        ? `−${formatByCurrency(viewingHistory.amountOut, viewingHistory.currency)}`
                        : '0'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-muted block">ຍອດສະສົມ (Balance)</span>
                    <span className="num font-bold text-gold block text-base mt-0.5">
                      {formatByCurrency(viewingHistory.balance, viewingHistory.currency)} {viewingHistory.currency}
                    </span>
                  </div>
                </div>

                {/* Payment Method and Bank Information */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-line text-xs">
                  <div className="p-2.5 rounded-lg bg-recessed border border-line">
                    <span className="text-muted block text-[11px]">ຮູບແບບການຊຳລະ / ຮັບເງິນ</span>
                    <div className="font-medium text-fg mt-1 flex items-center gap-1.5">
                      {isMixedCredit ? (
                        <span>ຮັບທັງເງິນສົດ ແລະ ເງິນໂອນ</span>
                      ) : resolvedMethod === 'BANK' ? (
                        <span>ເງິນໂອນ (Bank Transfer)</span>
                      ) : resolvedMethod === 'CASH' ? (
                        <span>ເງິນສົດ (Cash)</span>
                      ) : viewingHistory.refType === 'CREDIT_RECEIPT' ? (
                        <span className="text-muted">ຮັບຄ່າງວດສິນເຊື່ອ</span>
                      ) : (
                        <span className="text-muted">ບັນທຶກຍອດຄ້າງ (ຍັງບໍ່ເຄື່ອນໄຫວເງິນ)</span>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-recessed border border-line">
                    <span className="text-muted block text-[11px]">
                      {isMixedCredit || resolvedMethod === 'BANK'
                        ? 'ຮັບເຂົ້າ Bank / ຊ່ອງທາງ'
                        : 'ແຫຼ່ງເກັບເງິນ / ບັນຊີ'}
                    </span>
                    <div className="font-medium text-fg mt-1 flex items-center gap-1.5">
                      {isMixedCredit ? (
                        <span className="font-semibold text-fg truncate">
                          {resolvedBankName
                            ? `ເງິນສົດ + ${resolvedBankName}`
                            : 'ເງິນສົດ + ທະນາຄານ'}
                        </span>
                      ) : resolvedMethod === 'BANK' ? (
                        <span className="font-semibold text-fg truncate">
                          {resolvedBankName ?? '— ບໍ່ໄດ້ລະບຸ Bank —'}
                        </span>
                      ) : resolvedMethod === 'CASH' ? (
                        <span className="text-muted">ລິ້ນຊັກເງິນສົດ (Cash Drawer)</span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Detailed per-leg breakdown for Credit Receipts */}
                {creditReceipts.length > 0 && (
                  <div className="pt-2.5 border-t border-line space-y-2">
                    <div className="text-[11px] font-semibold text-muted">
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
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-recessed border border-line px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={
                                  leg.method === 'BANK'
                                    ? 'status-info text-[11px]'
                                    : 'status-success text-[11px]'
                                }
                              >
                                {leg.method === 'BANK' ? 'ເງິນໂອນ' : 'ເງິນສົດ'}
                              </span>
                              <span className="font-medium text-fg-strong">
                                {leg.method === 'BANK'
                                  ? `Bank: ${legBankName ?? '— ບໍ່ໄດ້ລະບຸ Bank —'}`
                                  : 'ລິ້ນຊັກເງິນສົດ (Cash)'}
                              </span>
                            </div>
                            <div className="num text-right">
                              <span className="font-semibold text-fg-strong">
                                {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
                              </span>
                              {leg.currency !== 'LAK' && (
                                <span className="text-muted ml-1.5">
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
              </div>

              {/* Note Section */}
              <div className="summary-card p-3 rounded-lg text-sm">
                <div className="text-xs text-muted mb-1">ໝາຍເຫດ (Note)</div>
                <div className="text-fg whitespace-pre-wrap break-words">
                  {viewingHistory.note || '— ບໍ່ມີໝາຍເຫດ —'}
                </div>
              </div>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
}
