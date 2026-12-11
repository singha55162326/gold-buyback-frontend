'use client';

import { useMemo, useState } from 'react';
import { dec } from '@kpv/domain';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Info,
  Search,
  X,
} from 'lucide-react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatDateTime, formatByCurrency } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { StatCard } from '@/components/stat-card';
import { useRealtime } from '@/lib/realtime';
import { today, type PagedResult } from '@/components/date-range';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
  id: string;
  direction: 'WITHDRAW' | 'HANDOVER';
  status: string;
  note: string | null;
  createdAt: string;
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

function statusBadgeVariant(status: string): BadgeProps['variant'] {
  switch (status) {
    case 'PENDING':
      return 'warning';
    case 'APPROVED':
      return 'gold';
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
      return 'destructive';
    default:
      return 'secondary';
  }
}

function isToday(val: string | Date | null | undefined): boolean {
  if (!val) return false;
  const d = typeof val === 'string' ? new Date(val) : val;
  if (Number.isNaN(d.getTime())) return false;
  const p = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return dateStr === today();
}

const SELECT_CLS =
  'h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground shadow-sm transition-colors hover:border-[var(--border-hover)] focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

const NUM_INPUT_LG_CLS =
  'flex h-11 w-full rounded-md border border-input bg-card px-3 py-2 text-base font-medium text-foreground shadow-sm transition-colors placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50 num';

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
      setLak('');
      setThb('');
      setUsd('');
      setNote('');
      setError(null);
      invalidate();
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

  const exceedsBalance =
    direction === 'HANDOVER' &&
    ((lakNum > 0 && lakNum > getBalanceNum('LAK')) ||
      (thbNum > 0 && thbNum > getBalanceNum('THB')) ||
      (usdNum > 0 && usdNum > getBalanceNum('USD')));

  const hasPositiveAmount = [lak, thb, usd].some((v) => v.trim() && Number(v.replace(/,/g, '')) > 0);
  const canSave = Boolean(wallet?.shiftId) && !exceedsBalance && hasPositiveAmount;

  const todayRequests = useMemo(
    () => requests.filter((r) => isToday(r.createdAt) || r.status === 'PENDING' || r.status === 'APPROVED'),
    [requests],
  );

  const pager = usePagination(todayRequests);

  const txInflowCount = useMemo(() => movements.filter((m) => m.direction === 'IN').length, [movements]);
  const txOutflowCount = useMemo(() => movements.filter((m) => m.direction === 'OUT').length, [movements]);
  const isTxFilterActive =
    txDirection !== 'ALL' || txCurrency !== 'ALL' || txRefType !== 'ALL' || txSearch.trim() !== '';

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
    (r) =>
      r.status === 'APPROVED' &&
      (!currentUser || r.requestedById === currentUser.id || ['ADMIN', 'MANAGER'].includes(currentUser.role)),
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
        <Alert data-fade variant="warning">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {wallet?.hasUnclosedPriorShift
              ? 'ຍັງບໍ່ໄດ້ເປີດກະມື້ນີ້ — ມີຍອດຄົງເຫຼືອຈາກກະກ່ອນໜ້າທີ່ຍັງບໍ່ໄດ້ປິດກະ ລະບົບຈະຍົກຍອດເຂົ້າກະມື້ນີ້ອັດຕະໂນມັດເມື່ອກົດ "ເປີດກະ"'
              : 'ຍັງບໍ່ໄດ້ເປີດກະ — ຍອດໃນກະເປົ໋າຈະເປັນ 0 ຈົນກວ່າຈະເປີດກະ ແລະ ເບີກເງິນ'}
          </AlertDescription>
        </Alert>
      )}

      {pendingApprovedCount > 0 && (
        <Alert data-fade variant="info">
          <Info className="h-4 w-4" />
          <AlertDescription>
            ມີ <strong>{pendingApprovedCount}</strong> ລາຍການເບີກເງິນທີ່ໄດ້ຮັບການອະນຸມັດແລ້ວ — ກະລຸນາກົດປຸ່ມ{' '}
            <strong>&quot;ຢືນຢັນຮັບເງິນ&quot;</strong> ຢູ່ຕາຕະລາງດ້ານລຸ່ມ ເພື່ອໃຫ້ຍອດເງິນເຂົ້າກະເປົ໋າຕົວຈິງ
          </AlertDescription>
        </Alert>
      )}

      <div className="stat-grid">
        {balances.map((b) => (
          <StatCard
            key={b.currency}
            label={`ຍອດຄົງເຫຼືອ ${b.currency}`}
            value={formatByCurrency(b.balance, b.currency)}
            sub={`ເຂົ້າ ${formatByCurrency(b.inflow, b.currency)} · ອອກ ${formatByCurrency(b.outflow, b.currency)}`}
          />
        ))}
      </div>

      {error && (
        <Alert id="wallet-error" variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {exceedsBalance && (
        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            ຈຳນວນເງິນທີ່ຕ້ອງການມອບເກີນຍອດຄົງເຫຼືອໃນກະເປົ໋າ ກະລຸນາກວດສອບຄືນ
          </AlertDescription>
        </Alert>
      )}

      <Card data-fade className="rounded-xl">
        <CardContent className="p-5">
          <div className="mb-4 flex flex-wrap gap-2">
            <Button
              type="button"
              aria-pressed={direction === 'WITHDRAW'}
              variant={direction === 'WITHDRAW' ? 'default' : 'outline'}
              onClick={() => {
                setDirection('WITHDRAW');
                setError(null);
              }}
            >
              <ArrowDownLeft className="h-4 w-4" />
              ເບີກເງິນ (+)
            </Button>
            <Button
              type="button"
              aria-pressed={direction === 'HANDOVER'}
              variant={direction === 'HANDOVER' ? 'default' : 'outline'}
              onClick={() => {
                setDirection('HANDOVER');
                setError(null);
              }}
            >
              <ArrowUpRight className="h-4 w-4" />
              ມອບເງິນ (−)
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="lak">Amount (LAK)</Label>
              <NumberInput
                decimals={0}
                id="lak"
                className={NUM_INPUT_LG_CLS}
                aria-describedby={error ? 'wallet-error' : undefined}
                value={lak}
                onValueChange={setLak}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="thb">Amount (THB)</Label>
              <NumberInput
                decimals={2}
                id="thb"
                className={NUM_INPUT_LG_CLS}
                value={thb}
                onValueChange={setThb}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usd">Amount (USD)</Label>
              <NumberInput
                decimals={2}
                id="usd"
                className={NUM_INPUT_LG_CLS}
                value={usd}
                onValueChange={setUsd}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="note">Note</Label>
              <Input
                id="note"
                className="h-11 text-base"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-5">
            <Button
              size="lg"
              className="min-h-[50px] w-full sm:w-auto sm:min-w-[240px]"
              disabled={!canSave || create.isPending}
              onClick={() => create.mutate()}
            >
              {!wallet?.shiftId
                ? 'ກະລຸນາເປີດກະກ່ອນ'
                : exceedsBalance
                  ? 'ຍອດເງິນບໍ່ພໍສຳລັບມອບເງິນ'
                  : create.isPending
                    ? 'ກຳລັງສົ່ງ...'
                    : direction === 'WITHDRAW'
                      ? 'ຢືນຢັນການເບີກເງິນ'
                      : 'ຢືນຢັນການມອບເງິນ'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
          <CardTitle>History ເບີກ / ມອບເງິນ</CardTitle>
          <span className="num text-xs text-muted-foreground">
            ສະແດງມື້ນີ້ ແລະ ລາຍການທີ່ຍັງຄ້າງ · {todayRequests.length} ລາຍການ
          </span>
        </CardHeader>
        <div tabIndex={0} role="region" aria-label="History ເບີກ / ມອບເງິນ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead className="text-right">LAK</TableHead>
                <TableHead className="text-right">THB</TableHead>
                <TableHead className="text-right">USD</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={9}
                isError={requestsFailed}
                error={requestsError}
                isEmpty={todayRequests.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການສຳລັບມື້ນີ້"
                onRetry={() => void refetchRequests()}
              />
              {pager.pageItems.map((row) => {
                const isApproved = row.status === 'APPROVED';
                const canComplete = canCompleteRow(row);
                const isThisCompleting = completingId === row.id;

                return (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap font-medium">
                      {row.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)'}
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">{amountFor(row.lines, 'LAK')}</TableCell>
                    <TableCell className="num tabular-nums text-right">{amountFor(row.lines, 'THB')}</TableCell>
                    <TableCell className="num tabular-nums text-right">{amountFor(row.lines, 'USD')}</TableCell>
                    <TableCell className="text-muted-foreground">{row.note ?? '—'}</TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant={statusBadgeVariant(row.status)}>
                          {STATUS[row.status]?.lo ?? row.status}
                        </Badge>
                        {row.status === 'REJECTED' && row.rejectReason && (
                          <span className="text-xs text-[var(--danger)]" title={row.rejectReason}>
                            ເຫດຜົນ: {row.rejectReason}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.createdBy}</TableCell>
                    <TableCell className="text-right">
                      {isApproved ? (
                        canComplete ? (
                          <Button
                            size="sm"
                            onClick={() => complete.mutate(row.id)}
                            disabled={isThisCompleting}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {isThisCompleting
                              ? 'ກຳລັງຢືນຢັນ...'
                              : row.direction === 'WITHDRAW'
                                ? 'ຢືນຢັນຮັບເງິນ'
                                : 'ຢືນຢັນ Completed'}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">ລໍຖ້າຜູ້ຮ້ອງຂໍຢືນຢັນ</span>
                        )
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
          <div className="space-y-0.5">
            <CardTitle>History ເງິນເຂົ້າ / ອອກ ໃນກະ (To Day)</CardTitle>
            <CardDescription className="text-xs">
              ລວມທຸລະກຳເງິນສົດໃນກະເປົ໋າ: ເບີກ/ມອບເງິນ, Buyback, ປ່ຽນເປັນເງິນ, ສິນເຊື່ອ ແລະ ເງິນທອນ
            </CardDescription>
          </div>
          <span className="num tabular-nums text-xs text-muted-foreground">
            {filteredMovements.length.toLocaleString('en-US')} ລາຍການ
            {isTxFilterActive ? ` (ຈາກ ${movements.length.toLocaleString('en-US')})` : ''}
          </span>
        </CardHeader>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/40 px-5 py-3">
          <Tabs
            value={txDirection}
            onValueChange={(v) => {
              setTxDirection(v as 'ALL' | 'IN' | 'OUT');
              txPager.reset();
            }}
          >
            <TabsList aria-label="ກັ່ນຕອງທິດທາງເງິນໃນກະເປົ໋າ">
              <TabsTrigger value="ALL" className="text-xs">
                ທັງໝົດ
                <span className="num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                  {movements.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="IN" className="text-xs">
                <span>ເຂົ້າ (+)</span>
                <span className="num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                  {txInflowCount}
                </span>
              </TabsTrigger>
              <TabsTrigger value="OUT" className="text-xs">
                <span>ອອກ (−)</span>
                <span className="num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                  {txOutflowCount}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${SELECT_CLS} min-w-[130px]`}
              value={txRefType}
              onChange={(e) => {
                setTxRefType(e.target.value);
                txPager.reset();
              }}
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
              className={`${SELECT_CLS} min-w-[110px]`}
              value={txCurrency}
              onChange={(e) => {
                setTxCurrency(e.target.value as 'ALL' | 'LAK' | 'THB' | 'USD');
                txPager.reset();
              }}
              aria-label="ກັ່ນຕອງສະກຸນເງິນ"
            >
              <option value="ALL">ທຸກສະກຸນ</option>
              <option value="LAK">LAK</option>
              <option value="THB">THB</option>
              <option value="USD">USD</option>
            </select>

            <div className="relative min-w-[190px]">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--gold-icon)]"
                aria-hidden="true"
              />
              <Input
                type="text"
                className="h-9 pl-8 text-xs"
                placeholder="ຄົ້ນຫາ ໝາຍເຫດ, ຜູ້ບັນທຶກ..."
                value={txSearch}
                onChange={(e) => {
                  setTxSearch(e.target.value);
                  txPager.reset();
                }}
                aria-label="ຄົ້ນຫາປະຫວັດເງິນເຂົ້າອອກ"
              />
            </div>

            {isTxFilterActive && (
              <Button type="button" variant="ghost" size="sm" onClick={resetTxFilters} className="h-9 text-primary">
                <X className="h-3.5 w-3.5" />
                ລ້າງຕົວກອງ
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-secondary/60 px-5 py-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">ເຂົ້າລວມ:</span>
            {txSummary.inflows.length > 0 ? (
              <span className="flex flex-wrap items-center gap-2">
                {txSummary.inflows.map((inf) => (
                  <span key={inf.currency} className="num tabular-nums font-semibold text-[var(--success)]">
                    (+) {formatByCurrency(inf.amount, inf.currency)} {inf.currency}
                  </span>
                ))}
              </span>
            ) : (
              <span className="num tabular-nums text-muted-foreground">0</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">ອອກລວມ:</span>
            {txSummary.outflows.length > 0 ? (
              <span className="flex flex-wrap items-center gap-2">
                {txSummary.outflows.map((out) => (
                  <span key={out.currency} className="num tabular-nums font-semibold text-[var(--danger)]">
                    (−) {formatByCurrency(out.amount, out.currency)} {out.currency}
                  </span>
                ))}
              </span>
            ) : (
              <span className="num tabular-nums text-muted-foreground">0</span>
            )}
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="History ເງິນເຂົ້າ / ອອກ ໃນກະ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ວັນທີ &amp; ເວລາ</TableHead>
                <TableHead>ທິດທາງ</TableHead>
                <TableHead>ທີ່ມາ / ອ້າງອີງ</TableHead>
                <TableHead>ສະກຸນເງິນ</TableHead>
                <TableHead className="text-right">ຈຳນວນເງິນ</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant={isInflow ? 'success' : 'destructive'}>
                        {isInflow ? 'ເຂົ້າ (+)' : 'ອອກ (−)'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {REF_LABEL[row.refType ?? ''] ?? row.refType ?? '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {row.currency}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={`num tabular-nums text-right font-medium ${
                        isInflow ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                      }`}
                    >
                      {isInflow ? '+' : '−'}
                      {formatByCurrency(row.amount, row.currency)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.note ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{row.createdBy}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...txPager} />
      </Card>
    </div>
  );
}
