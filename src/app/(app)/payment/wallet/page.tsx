'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatDateTime, formatByCurrency } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { statusClass } from '@/lib/status';
import { StatCard } from '@/components/stat-card';
import { useRealtime } from '@/lib/realtime';
import { today, type PagedResult } from '@/components/date-range';

interface Balance {
  currency: 'LAK' | 'THB' | 'USD';
  inflow: string;
  outflow: string;
  balance: string;
  reserved?: string;
  available?: string;
}
interface Wallet {
  shiftId: string | null;
  openedAt: string | null;
  hasUnclosedPriorShift?: boolean;
  balances: Balance[];
}
interface Request {
  id: string; direction: 'WITHDRAW' | 'HANDOVER'; status: string;
  note: string | null; createdAt: string;
  lines: Array<{ id: string; currency: string; amount: string }>;
  requestedById: string;
  rejectReason?: string | null;
  /** ຜູ້ບັນທຶກ (ຜູ້ຮ້ອງຂໍ) ແລະ ມືສຸດທ້າຍ (ຜູ້ອະນຸມັດ). */
  createdBy: string;
  updatedBy: string;
}
interface WalletMovement {
  id: string;
  type: string;
  direction: 'IN' | 'OUT';
  currency: 'LAK' | 'THB' | 'USD';
  amount: string;
  refType: string | null;
  refId?: string | null;
  note: string | null;
  createdAt: string;
  createdBy: string;
}

const REF_LABEL: Record<string, string> = {
  CashRequest: 'ເບີກ / ມອບເງິນ',
  Buyback: 'ຮັບຊື້ຄືນ (Buyback)',
  GoldExchange: 'ປ່ຽນເປັນເງິນ',
  GoldCredit: 'ສິນເຊື່ອ',
  ShiftClose: 'ປິດກະ',
  ShiftCarryOver: 'ຍອດຍົກມາຈາກກະກ່ອນ',
};

const STATUS: Record<string, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ — ກົດຢືນຢັນ' },
  REJECTED: { lo: 'ປະຕິເສດ' },
  COMPLETED: { lo: 'ສຳເລັດ' },
  CANCELLED: { lo: 'ຍົກເລີກ' },
};

function isToday(val: string | Date | null | undefined): boolean {
  if (!val) return false;
  const d = typeof val === 'string' ? new Date(val) : val;
  if (Number.isNaN(d.getTime())) return false;
  const p = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return dateStr === today();
}

/**
 * TOR §4.1 — ກະເປົ໋າເງິນສົດ (To Day).
 *
 * - ເບີກເງິນ (+): ສ້າງລາຍການ → FC Approve → Payment ກົດຢືນຢັນຮັບເງິນ (Completed)
 * - ມອບເງິນ (−): ສ້າງລາຍການ → FC Approve → ສຳເລັດ (Completed) ທັນທີ
 */
export default function WalletPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const currentUser = getStoredUser();

  const [direction, setDirection] = useState<'WITHDRAW' | 'HANDOVER'>('WITHDRAW');
  const [lak, setLak] = useState('');
  const [thb, setThb] = useState('');
  const [usd, setUsd] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  /*
   * ຍອດໃນກະເປົ໋າ ບໍ່ແມ່ນຍອດເງິນສົດຂອງຮ້ານ.
   *
   * ມັນຄືເງິນທີ່ພະນັກງານຄົນນີ້ຖືຢູ່ໃນກະນີ້: ເຂົ້າຈາກການເບີກ ແລະ ສິນເຊື່ອ,
   * ອອກຕອນຈ່າຍ Buyback / ປ່ຽນເປັນເງິນ ແລະ ຕອນມອບເງິນຄືນ.
   */
  const { data: wallet, isError: balancesFailed, error: balancesError, refetch: refetchBalances } = useQuery({
    queryKey: ['cash', 'wallet'],
    queryFn: () => api.get<Wallet>('/cash/wallet'),
  });
  const balances = wallet?.balances ?? [];
  const { data: requests = [], isError: requestsFailed, error: requestsError, refetch: refetchRequests } = useQuery({
    queryKey: ['cash', 'requests'],
    queryFn: () => api.get<Request[]>('/cash/requests'),
  });
  const {
    data: movementsPage,
    isError: movementsFailed,
    error: movementsError,
    refetch: refetchMovements,
  } = useQuery({
    queryKey: ['cash', 'wallet', 'history'],
    queryFn: () => api.get<PagedResult<WalletMovement>>('/cash/wallet/history?all=true'),
  });
  const movements = movementsPage?.rows ?? [];

  const [txDirection, setTxDirection] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [txCurrency, setTxCurrency] = useState<'ALL' | 'LAK' | 'THB' | 'USD'>('ALL');
  const [txRefType, setTxRefType] = useState<string>('ALL');
  const [txSearch, setTxSearch] = useState('');

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['cash'] });
    void queryClient.invalidateQueries({ queryKey: ['ledger'] });
  };

  // ຮັບ event ຈາກ WebSocket ເມື່ອ FC ອະນຸມັດ ຫຼື ມີການປ່ຽນແປງ
  useRealtime(() => {
    invalidate();
  });

  const create = useMutation({
    mutationFn: () => {
      const lines = [
        { currency: 'LAK', amount: lak },
        { currency: 'THB', amount: thb },
        { currency: 'USD', amount: usd },
      ]
        .filter((l) => l.amount.trim() && Number(l.amount.replace(/,/g, '')) > 0)
        .map((l) => ({ currency: l.currency, amount: l.amount.replace(/,/g, '').trim() }));
      return api.post('/cash/requests', { direction, lines, note: note || undefined });
    },
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setLak(''); setThb(''); setUsd(''); setNote(''); setError(null); invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const complete = useMutation({
    mutationFn: (id: string) => {
      setCompletingId(id);
      return api.post(`/cash/requests/${id}/complete`);
    },
    onSuccess: () => {
      setCompletingId(null);
      setError(null);
      toast.success('ຢືນຢັນສຳເລັດ');
      invalidate();
    },
    onError: (e) => {
      setCompletingId(null);
      const detail = e instanceof ApiError ? e.message : 'ຢືນຢັນບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const amountFor = (lines: Array<{ currency: string; amount: string }>, currency: string) =>
    formatByCurrency(lines.find((l) => l.currency === currency)?.amount ?? '0', currency);

  const getBalanceNum = (curr: 'LAK' | 'THB' | 'USD') => {
    const b = balances.find((x) => x.currency === curr);
    return Number(b?.balance ?? '0');
  };

  const lakNum = Number(lak.replace(/,/g, '') || '0');
  const thbNum = Number(thb.replace(/,/g, '') || '0');
  const usdNum = Number(usd.replace(/,/g, '') || '0');

  const exceedsBalance = direction === 'HANDOVER' && (
    (lakNum > 0 && lakNum > getBalanceNum('LAK')) ||
    (thbNum > 0 && thbNum > getBalanceNum('THB')) ||
    (usdNum > 0 && usdNum > getBalanceNum('USD'))
  );

  const hasPositiveAmount = [lak, thb, usd].some((v) => v.trim() && Number(v.replace(/,/g, '')) > 0);
  const canSave = Boolean(wallet?.shiftId) && !exceedsBalance && hasPositiveAmount;

  const todayRequests = useMemo(
    () => requests.filter((r) => isToday(r.createdAt) || r.status === 'PENDING' || r.status === 'APPROVED'),
    [requests],
  );

  const pager = usePagination(todayRequests);

  const txInflowCount = useMemo(() => movements.filter((m) => m.direction === 'IN').length, [movements]);
  const txOutflowCount = useMemo(() => movements.filter((m) => m.direction === 'OUT').length, [movements]);
  const isTxFilterActive = txDirection !== 'ALL' || txCurrency !== 'ALL' || txRefType !== 'ALL' || txSearch.trim() !== '';

  const filteredMovements = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return movements.filter((row) => {
      if (txDirection !== 'ALL' && row.direction !== txDirection) return false;
      if (txCurrency !== 'ALL' && row.currency !== txCurrency) return false;
      if (txRefType !== 'ALL' && row.refType !== txRefType) return false;
      if (q) {
        const refLabel = (REF_LABEL[row.refType ?? ''] ?? row.refType ?? '').toLowerCase();
        const noteText = (row.note ?? '').toLowerCase();
        const creator = (row.createdBy ?? '').toLowerCase();
        const amountText = row.amount.toLowerCase();
        if (
          !refLabel.includes(q) &&
          !noteText.includes(q) &&
          !creator.includes(q) &&
          !amountText.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [movements, txDirection, txCurrency, txRefType, txSearch]);

  const txPager = usePagination(filteredMovements);

  const txSummary = useMemo(() => {
    const inflowSums: Record<string, ReturnType<typeof dec>> = {};
    const outflowSums: Record<string, ReturnType<typeof dec>> = {};
    for (const row of filteredMovements) {
      const amt = dec(row.amount || '0');
      if (row.direction === 'IN') {
        inflowSums[row.currency] = (inflowSums[row.currency] ?? dec(0)).plus(amt);
      } else {
        outflowSums[row.currency] = (outflowSums[row.currency] ?? dec(0)).plus(amt);
      }
    }
    return {
      inflows: Object.entries(inflowSums).map(([currency, sum]) => ({ currency, amount: sum.toFixed() })),
      outflows: Object.entries(outflowSums).map(([currency, sum]) => ({ currency, amount: sum.toFixed() })),
    };
  }, [filteredMovements]);

  const resetTxFilters = () => {
    setTxDirection('ALL');
    setTxCurrency('ALL');
    setTxRefType('ALL');
    setTxSearch('');
    txPager.reset();
  };

  const pendingApprovedCount = todayRequests.filter(
    (r) => r.status === 'APPROVED' && (!currentUser || r.requestedById === currentUser.id || ['ADMIN', 'MANAGER'].includes(currentUser.role)),
  ).length;

  const canCompleteRow = (row: Request) => {
    if (row.status !== 'APPROVED') return false;
    if (!currentUser) return true;
    return row.requestedById === currentUser.id || ['ADMIN', 'MANAGER'].includes(currentUser.role);
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="ກະເປົ໋າເງິນສົດ (To Day)"
        subtitle="ເບີກເງິນ (+) ຕ້ອງຢືນຢັນຮັບເງິນຫຼັງ FC Approve · ມອບເງິນ (−) ສຳເລັດທັນທີເມື່ອ FC Approve (TOR §4.1)"
      />
      {balancesFailed && <QueryErrorNotice error={balancesError} onRetry={() => void refetchBalances()} />}

      {!wallet?.shiftId && (
        <div data-fade className="notice status-warning">
          {wallet?.hasUnclosedPriorShift
            ? 'ຍັງບໍ່ໄດ້ເປີດກະມື້ນີ້ — ມີຍອດຄົງເຫຼືອຈາກກະກ່ອນໜ້າທີ່ຍັງບໍ່ໄດ້ປິດກະ ລະບົບຈະຍົກຍອດເຂົ້າກະມື້ນີ້ອັດຕະໂນມັດເມື່ອກົດ "ເປີດກະ"'
            : 'ຍັງບໍ່ໄດ້ເປີດກະ — ຍອດໃນກະເປົ໋າຈະເປັນ 0 ຈົນກວ່າຈະເປີດກະ ແລະ ເບີກເງິນ'}
        </div>
      )}

      {pendingApprovedCount > 0 && (
        <div data-fade className="notice status-info">
          ມີ <strong>{pendingApprovedCount}</strong> ລາຍການເບີກເງິນທີ່ໄດ້ຮັບການອະນຸມັດແລ້ວ — ກະລຸນາກົດປຸ່ມ <strong>"ຢືນຢັນຮັບເງິນ"</strong> ຢູ່ຕາຕະລາງດ້ານລຸ່ມ ເພື່ອໃຫ້ຍອດເງິນເຂົ້າກະເປົ໋າຕົວຈິງ
        </div>
      )}

      <div className="stat-grid">
        {balances.map((b) => (
          <StatCard key={b.currency} label={`ຍອດຄົງເຫຼືອ ${b.currency}`} value={formatByCurrency(b.balance, b.currency)}
            sub={`ເຂົ້າ ${formatByCurrency(b.inflow, b.currency)} · ອອກ ${formatByCurrency(b.outflow, b.currency)}`} />
        ))}
      </div>

      {error && (
        <div id="wallet-error" role="alert" className="notice status-danger">{error}</div>
      )}

      {exceedsBalance && (
        <div role="alert" className="notice status-warning">
          ຈຳນວນເງິນທີ່ຕ້ອງການມອບເກີນຍອດຄົງເຫຼືອໃນກະເປົ໋າ ກະລຸນາກວດສອບຄືນ
        </div>
      )}

      <div data-fade className="card p-5">
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" aria-pressed={direction === 'WITHDRAW'}
            className={direction === 'WITHDRAW' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => { setDirection('WITHDRAW'); setError(null); }}>
            ເບີກເງິນ (+)
          </button>
          <button type="button" aria-pressed={direction === 'HANDOVER'}
            className={direction === 'HANDOVER' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => { setDirection('HANDOVER'); setError(null); }}>
            ມອບເງິນ (−)
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="lak">Amount (LAK)</label>
            <NumberInput decimals={0} id="lak" className="input input-lg num" aria-describedby={error ? 'wallet-error' : undefined} value={lak}
              onValueChange={setLak} />
          </div>
          <div>
            <label className="label" htmlFor="thb">Amount (THB)</label>
            <NumberInput decimals={2} id="thb" className="input input-lg num" value={thb}
              onValueChange={setThb} />
          </div>
          <div>
            <label className="label" htmlFor="usd">Amount (USD)</label>
            <NumberInput decimals={2} id="usd" className="input input-lg num" value={usd}
              onValueChange={setUsd} />
          </div>
          <div>
            <label className="label" htmlFor="note">Note</label>
            <input id="note" className="input input-lg" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <div className="mt-4">
          <button className="btn-primary min-h-[54px] w-full sm:w-auto sm:min-w-[240px]" disabled={!canSave || create.isPending}
            onClick={() => create.mutate()}>
            {!wallet?.shiftId
              ? 'ກະລຸນາເປີດກະກ່ອນ'
              : exceedsBalance
              ? 'ຍອດເງິນບໍ່ພໍສຳລັບມອບເງິນ'
              : create.isPending
              ? 'ກຳລັງສົ່ງ...'
              : direction === 'WITHDRAW'
              ? 'ຢືນຢັນການເບີກເງິນ'
              : 'ຢືນຢັນການມອບເງິນ'}
          </button>
        </div>
      </div>

      <div data-fade className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-2">
          <h2 className="card-title">History ເບີກ / ມອບເງິນ</h2>
          <span className="text-xs text-muted">ສະແດງມື້ນີ້ ແລະ ລາຍການທີ່ຍັງຄ້າງ · {todayRequests.length} ລາຍການ</span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="History ເບີກ / ມອບເງິນ">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th>ປະເພດ</th>
                <th className="text-right">LAK</th>
                <th className="text-right">THB</th>
                <th className="text-right">USD</th>
                <th>ໝາຍເຫດ</th>
                <th>ສະຖານະ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow colSpan={9} isError={requestsFailed} error={requestsError} isEmpty={todayRequests.length === 0} emptyText="ຍັງບໍ່ມີລາຍການສຳລັບມື້ນີ້" onRetry={() => void refetchRequests()} />
              {pager.pageItems.map((row) => {
                const isApproved = row.status === 'APPROVED';
                const canComplete = canCompleteRow(row);
                const isThisCompleting = completingId === row.id;

                return (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>{row.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)'}</td>
                    <td className="num text-right">{amountFor(row.lines, 'LAK')}</td>
                    <td className="num text-right">{amountFor(row.lines, 'THB')}</td>
                    <td className="num text-right">{amountFor(row.lines, 'USD')}</td>
                    <td className="text-muted">{row.note ?? '—'}</td>
                    <td>
                      <div className="flex flex-col gap-1 items-start">
                        <span className={statusClass(row.status)}>
                          {STATUS[row.status]?.lo ?? row.status}
                        </span>
                        {row.status === 'REJECTED' && row.rejectReason && (
                          <span className="text-xs text-danger" title={row.rejectReason}>
                            ເຫດຜົນ: {row.rejectReason}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-muted">{row.createdBy}</td>
                    <td className="text-right">
                      {isApproved ? (
                        canComplete ? (
                          <button className="btn-primary"
                            onClick={() => complete.mutate(row.id)} disabled={isThisCompleting}>
                            {isThisCompleting
                              ? 'ກຳລັງຢືນຢັນ...'
                              : row.direction === 'WITHDRAW'
                              ? 'ຢືນຢັນຮັບເງິນ'
                              : 'ຢືນຢັນ Completed'}
                          </button>
                        ) : (
                          <span className="text-xs text-muted">ລໍຖ້າຜູ້ຮ້ອງຂໍຢືນຢັນ</span>
                        )
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

      <div data-fade className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="card-title">History ເງິນເຂົ້າ / ອອກ ໃນກະ (To Day)</h2>
            <p className="text-xs text-muted">
              ລວມທຸລະກຳເງິນສົດໃນກະເປົ໋າ: ເບີກ/ມອບເງິນ, Buyback, ປ່ຽນເປັນເງິນ, ສິນເຊື່ອ ແລະ ເງິນທອນ
            </p>
          </div>
          <span className="text-xs text-muted num">
            {filteredMovements.length.toLocaleString('en-US')} ລາຍການ
            {isTxFilterActive ? ` (ຈາກ ${movements.length.toLocaleString('en-US')})` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[var(--line)] bg-[var(--surface-solid)]">
          <div className="seg" role="tablist" aria-label="ກັ່ນຕອງທິດທາງເງິນໃນກະເປົ໋າ">
            <button
              type="button"
              role="tab"
              className="seg-btn cursor-pointer"
              aria-selected={txDirection === 'ALL'}
              onClick={() => { setTxDirection('ALL'); txPager.reset(); }}
            >
              ທັງໝົດ
              <span className="seg-count">{movements.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn cursor-pointer"
              aria-selected={txDirection === 'IN'}
              onClick={() => { setTxDirection('IN'); txPager.reset(); }}
            >
              <span>ເຂົ້າ (+)</span>
              <span className="seg-count">{txInflowCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn cursor-pointer"
              aria-selected={txDirection === 'OUT'}
              onClick={() => { setTxDirection('OUT'); txPager.reset(); }}
            >
              <span>ອອກ (−)</span>
              <span className="seg-count">{txOutflowCount}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className="filter-date cursor-pointer text-xs h-9 min-w-[130px]"
              value={txRefType}
              onChange={(e) => { setTxRefType(e.target.value); txPager.reset(); }}
              aria-label="ກັ່ນຕອງຕາມທີ່ມາ"
            >
              <option value="ALL">ທຸກທີ່ມາ</option>
              <option value="CashRequest">ເບີກ / ມອບເງິນ</option>
              <option value="Buyback">ຮັບຊື້ຄືນ (Buyback)</option>
              <option value="GoldExchange">ປ່ຽນເປັນເງິນ</option>
              <option value="GoldCredit">ສິນເຊື່ອ</option>
              <option value="ShiftCarryOver">ຍອດຍົກມາຈາກກະກ່ອນ</option>
            </select>

            <select
              className="filter-date cursor-pointer text-xs h-9 min-w-[110px]"
              value={txCurrency}
              onChange={(e) => { setTxCurrency(e.target.value as 'ALL' | 'LAK' | 'THB' | 'USD'); txPager.reset(); }}
              aria-label="ກັ່ນຕອງສະກຸນເງິນ"
            >
              <option value="ALL">ທຸກສະກຸນ</option>
              <option value="LAK">LAK</option>
              <option value="THB">THB</option>
              <option value="USD">USD</option>
            </select>

            <input
              type="text"
              className="filter-date text-xs h-9 min-w-[190px]"
              placeholder="ຄົ້ນຫາ ໝາຍເຫດ, ຜູ້ບັນທຶກ..."
              value={txSearch}
              onChange={(e) => { setTxSearch(e.target.value); txPager.reset(); }}
              aria-label="ຄົ້ນຫາປະຫວັດເງິນເຂົ້າອອກ"
            />

            {isTxFilterActive && (
              <button type="button" onClick={resetTxFilters} className="filter-clear text-xs h-9 cursor-pointer">
                ລ້າງຕົວກອງ
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-4 px-5 py-2.5 bg-[var(--recessed)] border-b border-[var(--line)] text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-muted">ເຂົ້າລວມ:</span>
            {txSummary.inflows.length > 0 ? (
              <span className="flex flex-wrap items-center gap-2">
                {txSummary.inflows.map((inf) => (
                  <span key={inf.currency} className="num font-semibold text-success">
                    (+) {formatByCurrency(inf.amount, inf.currency)} {inf.currency}
                  </span>
                ))}
              </span>
            ) : (
              <span className="num text-muted">0</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-muted">ອອກລວມ:</span>
            {txSummary.outflows.length > 0 ? (
              <span className="flex flex-wrap items-center gap-2">
                {txSummary.outflows.map((out) => (
                  <span key={out.currency} className="num font-semibold text-danger">
                    (−) {formatByCurrency(out.amount, out.currency)} {out.currency}
                  </span>
                ))}
              </span>
            ) : (
              <span className="num text-muted">0</span>
            )}
          </div>
        </div>

        <div className="table-wrap" tabIndex={0} role="region" aria-label="History ເງິນເຂົ້າ / ອອກ ໃນກະ">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ & ເວລາ</th>
                <th>ທິດທາງ</th>
                <th>ທີ່ມາ / ອ້າງອີງ</th>
                <th>ສະກຸນເງິນ</th>
                <th className="text-right">ຈຳນວນເງິນ</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ບັນທຶກ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={7}
                isError={movementsFailed}
                error={movementsError}
                isEmpty={filteredMovements.length === 0}
                emptyText={wallet?.shiftId ? 'ຍັງບໍ່ມີການເຄື່ອນໄຫວເງິນສົດໃນກະນີ້' : 'ຍັງບໍ່ໄດ້ເປີດກະ'}
                onRetry={() => void refetchMovements()}
              />
              {txPager.pageItems.map((row) => {
                const isInflow = row.direction === 'IN';
                return (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>
                      <span className={isInflow ? 'status-success' : 'status-danger'}>
                        {isInflow ? 'ເຂົ້າ (+)' : 'ອອກ (−)'}
                      </span>
                    </td>
                    <td className="text-muted">{REF_LABEL[row.refType ?? ''] ?? row.refType ?? '—'}</td>
                    <td>{row.currency}</td>
                    <td className={`num text-right font-medium ${isInflow ? 'text-success' : 'text-danger'}`}>
                      {isInflow ? '+' : '−'}
                      {formatByCurrency(row.amount, row.currency)}
                    </td>
                    <td className="text-muted">{row.note ?? '—'}</td>
                    <td className="text-muted">{row.createdBy}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...txPager} />
      </div>
    </div>
  );
}
