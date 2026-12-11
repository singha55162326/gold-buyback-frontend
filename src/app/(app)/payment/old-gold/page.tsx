'use client';

import { Fragment, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec, type Decimal } from '@kpv/domain';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { useToast } from '@/components/toast';
import { formatLak, formatWeight, formatDate, formatDateTime, localDateString } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { PrintSheet } from '@/components/print-sheet';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { Pagination, usePagination } from '@/components/pagination';
import {
  canPickDates,
  isValidRange,
  rangeProblem,
  today,
  type PagedResult,
} from '@/components/date-range';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Info,
  Plus,
  Printer,
  X,
} from 'lucide-react';
import { useRealtimeInvalidate } from '@/lib/realtime';
import {
  oldGoldApi,
  oldGoldKeys,
  type GoldType,
  type HandoverRow,
  type HandoverStatus,
  type OldGoldReceivedRow,
  type OldGoldTransferRow,
  type PendingItem,
} from '@/services/old-gold.service';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const STATUS: Record<HandoverStatus, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າສາງຢືນຢັນ' },
  APPROVED: { lo: 'ສາງຮັບແລ້ວ' },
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

const FILTER_SELECT_CLS =
  'h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground shadow-sm transition-colors hover:border-[var(--border-hover)] focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

const FORM_SELECT_CLS =
  'flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm transition-colors hover:border-[var(--border-hover)] focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

const NUM_INPUT_CLS =
  'flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50 num';

/** ຄຳຕົ້ມ ມອບເປັນລາຍການ; ປະເພດອື່ນ ຊັ່ງເປັນຮອບ. */
const BOILED = 'BOILED';
/** ຄຳແທ່ງ ບໍ່ແຍກ ເນື້ອລ້ວນ / ມີແກ້ວ. */
const BAR = 'BAR';
/** ໃບມອບທີ່ຍັງມີຜົນໃນຕາຕະລາງພິມ (ບໍ່ນັບລາຍການທີ່ປະຕິເສດ ຫຼື ຍົກເລີກ). */
const ACTIVE_DELIVERY_STATUSES = new Set<string>(['PENDING', 'APPROVED', 'COMPLETED']);
/** ຮູບແບບຕົວເລກທົດສະນິຍົມທີ່ DTO ຝັ່ງ server ຍອມຮັບ (ບໍ່ຮັບຈຸດປິດທ້າຍເຊັ່ນ "10."). */
const DECIMAL_INPUT_RE = /^\d{1,15}(\.\d{1,4})?$/;

/** ຈຸດສີນຳໜ້າຊື່ປະເພດຄຳ — ອ່ານຕາຕະລາງກວ້າງໄດ້ໄວຂຶ້ນ. */
const DOT: Record<string, string> = {
  GOOD: 'bg-success-dot',
  HUMP: 'bg-warning-dot',
  BAR: 'bg-gold',
  BOILED: 'bg-danger-dot',
};

function TypeName({ code, nameLo }: { code: string; nameLo: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <i className={`h-2 w-2 shrink-0 rounded-full ${DOT[code] ?? 'bg-gold'}`} aria-hidden="true" />
      {nameLo}
    </span>
  );
}

const d = (v: string | null | undefined): Decimal => {
  const s = v?.trim();
  if (!s) return dec(0);
  try {
    return dec(s);
  } catch {
    return dec(0);
  }
};

const sumDec = (list: Array<string | null | undefined>): Decimal =>
  list.reduce<Decimal>((acc, v) => acc.plus(d(v)), dec(0));

const isCompleteDecimal = (raw: string): boolean => DECIMAL_INPUT_RE.test(raw.trim());

/** ຂາດດຸ = ນ້ຳໜັກລວມອອກ − (ເນື້ອລ້ວນ + ມີແກ້ວ) — ປົກກະຕິຕິດລົບເລັກນ້ອຍ. */
const shortfallOf = (r: {
  grossWeightG: string | null;
  weightG: string;
  pureWeightG: string | null;
  glassWeightG: string | null;
}): Decimal => d(r.grossWeightG ?? r.weightG).minus(d(r.pureWeightG).plus(d(r.glassWeightG)));

/** ຕົວເລກທີ່ອາດຕິດລົບ: ສະແດງເຄື່ອງໝາຍ ແລະ ສີໃຫ້ເຫັນທັນທີ. */
function Delta({ value }: { value: Decimal }) {
  const cls = value.lt(0)
    ? 'text-[var(--danger)]'
    : value.gt(0)
      ? 'text-[var(--success)]'
      : 'text-muted-foreground';
  return (
    <span className={cls}>
      {value.lt(0) ? '−' : ''}
      {formatWeight(value.abs())}
    </span>
  );
}

/** ແຖວໃນຕາຕະລາງ "ຮອບ": ຮອບໜຶ່ງມີໄດ້ຫຼາຍປະເພດຄຳ. */
interface RoundRow {
  key: string;
  roundNo: number;
  date: string;
  byType: Record<string, HandoverRow>;
}

function groupRounds(rows: HandoverRow[]): RoundRow[] {
  const map = new Map<string, RoundRow>();
  for (const row of rows) {
    if (!ACTIVE_DELIVERY_STATUSES.has(row.status)) continue;
    if (row.roundNo === null || row.goldType.code === BOILED) continue;
    const date = localDateString(row.createdAt) || row.createdAt.slice(0, 10);
    const key = `${date}#${row.roundNo}`;
    const entry = map.get(key) ?? { key, roundNo: row.roundNo, date, byType: {} };
    entry.byType[row.goldType.code] = row;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.roundNo - b.roundNo);
}

/** ແຖວຄຳຕົ້ມ: ແຕ່ລະລາຍການທີ່ມອບ ເປັນໜຶ່ງແຖວ. */
interface BoilRow {
  id: string;
  code: string;
  nameLo: string;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  cost: string;
  date: string;
}

function flattenBoils(rows: HandoverRow[]): BoilRow[] {
  const out: BoilRow[] = [];
  for (const row of rows) {
    if (!ACTIVE_DELIVERY_STATUSES.has(row.status)) continue;
    if (row.goldType.code !== BOILED) continue;
    const date = localDateString(row.createdAt) || row.createdAt.slice(0, 10);
    for (const item of row.items) {
      out.push({
        id: item.id,
        code: item.buyback.code,
        nameLo: item.buyback.goldItem?.nameLo ?? '—',
        // ຫົວບິນເກັບຍອດລວມຢູ່ແລ້ວ — ບໍ່ຄູນດ້ວຍຈຳນວນອີກ.
        weightG: item.weightG,
        quantity: item.quantity,
        goldPercent: item.goldPercent,
        cost: item.payableAmount,
        date,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

const REALTIME_KEYS = ['stock'] as const;

/** TOR §4.2 — ຄຳເກົ່າທັງໝົດ & ສະຫຼຸບປະເພດຄຳ. */
export default function OldGoldPage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const currentUser = getStoredUser();

  const [mode, setMode] = useState<'ROUND' | 'BOILED' | null>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');

  // ── ຟອມຮອບ: ເລືອກໄດ້ຫຼາຍປະເພດຄຳໃນຮອບດຽວ
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [weights, setWeights] = useState<Record<string, { out: string; pure: string; glass: string }>>({});
  // ── ຟອມຄຳຕົ້ມ
  const [picked, setPicked] = useState<string[]>([]);
  const [poolQuery, setPoolQuery] = useState('');

  // ── ຊ່ວງວັນທີຂອງຕາຕະລາງໃບພິມ (ມີປຸ່ມລັດ ມື້ນີ້ / 7 ມື້ / ເດືອນນີ້)
  const [dlFrom, setDlFrom] = useState(today());
  const [dlTo, setDlTo] = useState(today());
  const [chip, setChip] = useState<'today' | '7d' | 'month' | null>('today');

  // ── ຕົວກອງ History ລວມ (ມອບຄຳ + ປ່ຽນປະເພດ + ຮັບເຂົ້າ Buyback & ປ່ຽນເປັນເງິນ)
  const [histDraftFrom, setHistDraftFrom] = useState(today());
  const [histDraftTo, setHistDraftTo] = useState(today());
  const [histApplied, setHistApplied] = useState({ from: today(), to: today() });
  const [historyKind, setHistoryKind] = useState<'' | 'HANDOVER' | 'TRANSFER' | 'BUYBACK' | 'EXCHANGE'>('');
  const [historyType, setHistoryType] = useState('');
  const [historyStatus, setHistoryStatus] = useState<HandoverStatus | ''>('');
  const [historyQuery, setHistoryQuery] = useState('');

  // ── Detail / Edit / Cancel / Delete modals
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOut, setEditOut] = useState('');
  const [editPure, setEditPure] = useState('');
  const [editGlass, setEditGlass] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPicked, setEditPicked] = useState<string[]>([]);
  const [editPoolQuery, setEditPoolQuery] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [cancellingRow, setCancellingRow] = useState<HandoverRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deletingRow, setDeletingRow] = useState<HandoverRow | null>(null);

  // ── ຟອມປ່ຽນປະເພດຄຳເກົ່າ (Transfer)
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferFromId, setTransferFromId] = useState('');
  const [transferToId, setTransferToId] = useState('');
  const [transferWeight, setTransferWeight] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);

  const shiftQ = useQuery({
    queryKey: oldGoldKeys.shiftMe(),
    queryFn: oldGoldApi.getMyShift,
  });
  const hasOpenShift = shiftQ.data?.status === 'OPEN';
  const shiftKnownClosed = !shiftQ.isLoading && !shiftQ.isError && !hasOpenShift;

  const {
    data: goldTypes = [],
    isError: goldTypesFailed,
    error: goldTypesError,
    refetch: refetchGoldTypes,
  } = useQuery({
    queryKey: oldGoldKeys.goldTypes(),
    queryFn: oldGoldApi.getGoldTypes,
  });
  const {
    data: summary = [],
    isError: summaryFailed,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: oldGoldKeys.summary(),
    queryFn: oldGoldApi.getSummary,
  });

  const detailQ = useQuery({
    queryKey: oldGoldKeys.detail(detailId ?? editingId),
    queryFn: () => oldGoldApi.getHandover((detailId ?? editingId)!),
    enabled: Boolean(detailId ?? editingId),
  });

  const needPendingPool = mode === 'BOILED' || detailQ.data?.goldType.code === BOILED && Boolean(editingId);
  const {
    data: pending = [],
    isError: pendingFailed,
    error: pendingError,
    refetch: refetchPending,
  } = useQuery({
    queryKey: oldGoldKeys.pendingItems(),
    queryFn: oldGoldApi.getPendingItems,
    enabled: needPendingPool,
  });

  const dlProblem = rangeProblem(dlFrom, dlTo);

  const delivery = useQuery({
    queryKey: oldGoldKeys.delivery(dlFrom, dlTo),
    queryFn: () => oldGoldApi.listDelivery(dlFrom, dlTo),
    enabled: isValidRange(dlFrom, dlTo),
    placeholderData: keepPreviousData,
  });

  const histProblem = rangeProblem(histDraftFrom, histDraftTo);
  const histDirty = histDraftFrom !== histApplied.from || histDraftTo !== histApplied.to;
  const histIsToday = histApplied.from === today() && histApplied.to === today();
  const histRangeOk = isValidRange(histApplied.from, histApplied.to);

  const wantHandovers = historyKind === '' || historyKind === 'HANDOVER';
  const wantPendingHandovers = wantHandovers && (!historyStatus || historyStatus === 'PENDING');
  const wantTransfers = historyKind === '' || historyKind === 'TRANSFER';
  const wantReceived = historyKind === '' || historyKind === 'BUYBACK' || historyKind === 'EXCHANGE';

  // ຄຳຮ້ອງມອບທີ່ "ລໍຖ້າສາງຢືນຢັນ" ບໍ່ຄວນຫາຍເມື່ອຂ້າມມື້ — ດຶງມາສະແດງອັນດັບທຳອິດສະເໝີໂດຍບໍ່ຕ້ອງ filter ວັນທີ.
  const pendingHandoverHistQ = useQuery({
    queryKey: [...oldGoldKeys.historyBase(), 'unified-pending', historyType],
    queryFn: () => {
      const from = new Date();
      from.setFullYear(from.getFullYear() - 1);
      const p = (n: number) => String(n).padStart(2, '0');
      const fromStr = `${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}`;
      const qs = new URLSearchParams({
        from_date: fromStr,
        to_date: today(),
        all: 'true',
        status: 'PENDING',
      });
      if (historyType) qs.set('goldTypeId', historyType);
      return api.get<PagedResult<HandoverRow>>(`/stock/handovers?${qs.toString()}`);
    },
    enabled: wantPendingHandovers,
    placeholderData: keepPreviousData,
  });

  const handoverHistQ = useQuery({
    queryKey: [...oldGoldKeys.historyBase(), 'unified', histApplied.from, histApplied.to, historyType, historyStatus],
    queryFn: () => {
      const qs = new URLSearchParams({
        from_date: histApplied.from,
        to_date: histApplied.to,
        all: 'true',
      });
      if (historyType) qs.set('goldTypeId', historyType);
      if (historyStatus) qs.set('status', historyStatus);
      return api.get<PagedResult<HandoverRow>>(`/stock/handovers?${qs.toString()}`);
    },
    enabled: histRangeOk && wantHandovers,
    placeholderData: keepPreviousData,
  });

  const transferHistQ = useQuery({
    queryKey: [...oldGoldKeys.transfersBase(), 'unified', histApplied.from, histApplied.to, historyType],
    queryFn: () => {
      const qs = new URLSearchParams({
        from_date: histApplied.from,
        to_date: histApplied.to,
        all: 'true',
      });
      if (historyType) qs.set('goldTypeId', historyType);
      return api.get<PagedResult<OldGoldTransferRow>>(`/stock/old-gold-transfers?${qs.toString()}`);
    },
    enabled: histRangeOk && wantTransfers,
    placeholderData: keepPreviousData,
  });

  const receivedHistQ = useQuery({
    queryKey: [...oldGoldKeys.receivedHistoryBase(), 'unified', histApplied.from, histApplied.to, historyKind, historyType],
    queryFn: () => {
      const qs = new URLSearchParams({
        from_date: histApplied.from,
        to_date: histApplied.to,
        all: 'true',
      });
      if (historyKind === 'BUYBACK' || historyKind === 'EXCHANGE') {
        qs.set('sourceType', historyKind);
      }
      if (historyType) qs.set('goldTypeId', historyType);
      return api.get<PagedResult<OldGoldReceivedRow>>(`/stock/old-gold/received-history?${qs.toString()}`);
    },
    enabled: histRangeOk && wantReceived,
    placeholderData: keepPreviousData,
  });

  const roundTypes = goldTypes.filter((t) => t.code !== BOILED);
  const transferTypes = goldTypes.filter((t) => t.code === 'GOOD' || t.code === 'HUMP');
  const boiledType = goldTypes.find((t) => t.code === BOILED);
  const summaryByType = useMemo(
    () => new Map(summary.map((r) => [r.goldTypeId, r])),
    [summary],
  );
  const remainingByType = useMemo(
    () => new Map(summary.map((r) => [r.goldTypeId, d(r.weightG)])),
    [summary],
  );
  const averageByType = useMemo(
    () =>
      new Map(
        summary.map((r) => [
          r.goldTypeId,
          d(r.weightG).gt(0) && d(r.totalPaid).gt(0)
            ? d(r.totalPaid).div(d(r.weightG))
            : d(r.receivedG).gt(0) && d(r.receivedPaid).gt(0)
              ? d(r.receivedPaid).div(d(r.receivedG))
              : d(r.productBuyback1Baht).gt(0)
                ? d(r.productBuyback1Baht).div(15)
                : dec(0),
        ]),
      ),
    [summary],
  );
  const estimateRoundCost = (goldTypeId: string, out: Decimal): Decimal => {
    if (out.lte(0)) return dec(0);
    const row = summaryByType.get(goldTypeId);
    if (!row) return dec(0);
    const remG = d(row.weightG);
    const remPaid = d(row.totalPaid);
    if (remG.gt(0)) {
      if (out.gte(remG)) return remPaid;
      return out.mul(remPaid.div(remG));
    }
    const recG = d(row.receivedG);
    const recPaid = d(row.receivedPaid);
    if (recG.gt(0) && recPaid.gt(0)) {
      return out.mul(recPaid.div(recG));
    }
    const bahtPrice = d(row.productBuyback1Baht);
    if (bahtPrice.gt(0)) {
      return out.div(15).mul(bahtPrice);
    }
    const productRate = d(row.productBuybackPerGram);
    return productRate.gt(0) ? out.mul(productRate) : dec(0);
  };

  const deliveryRows = delivery.data?.rows ?? [];
  const deliveryTruncated = (delivery.data?.total ?? 0) > deliveryRows.length;
  const rounds = useMemo(() => groupRounds(deliveryRows), [deliveryRows]);
  const boils = useMemo(() => flattenBoils(deliveryRows), [deliveryRows]);
  const multiDay = dlFrom !== dlTo;

  type UnifiedHistoryItem =
    | {
        kind: 'HANDOVER';
        id: string;
        timestamp: number;
        row: HandoverRow;
        item: HandoverRow['items'][number] | null;
      }
    | {
        kind: 'TRANSFER';
        id: string;
        timestamp: number;
        tf: OldGoldTransferRow;
      }
    | {
        kind: 'BUYBACK' | 'EXCHANGE';
        id: string;
        timestamp: number;
        rec: OldGoldReceivedRow;
      };

  const unifiedHistoryRows = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    const list: UnifiedHistoryItem[] = [];

    if (wantHandovers) {
      const mergedHandovers = new Map<string, HandoverRow>();
      if (wantPendingHandovers) {
        for (const row of pendingHandoverHistQ.data?.rows ?? []) {
          mergedHandovers.set(row.id, row);
        }
      }
      for (const row of handoverHistQ.data?.rows ?? []) {
        mergedHandovers.set(row.id, row);
      }
      for (const row of mergedHandovers.values()) {
        if (historyType && row.goldType.id !== historyType) continue;
        if (historyStatus && row.status !== historyStatus) continue;
        const expanded =
          row.goldType.code === BOILED && row.items.length > 0
            ? row.items.map((item) => ({ row, item }))
            : [{ row, item: null as HandoverRow['items'][number] | null }];
        const ts = new Date(row.createdAt).getTime() || 0;
        for (const entry of expanded) {
          if (q) {
            const matched = [
              entry.row.code,
              entry.item?.buyback.code,
              entry.item?.buyback.goldItem?.nameLo,
              entry.row.goldType.nameLo,
              entry.row.shift.user.fullName,
              entry.row.createdBy,
              entry.row.updatedBy,
              entry.row.rejectReason,
              entry.row.note,
            ]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q));
            if (!matched) continue;
          }
          list.push({
            kind: 'HANDOVER',
            id: `ho:${entry.item ? entry.item.id : entry.row.id}`,
            timestamp: ts,
            row: entry.row,
            item: entry.item,
          });
        }
      }
    }

    if (wantTransfers && (!historyStatus || historyStatus === 'COMPLETED')) {
      const tRows = transferHistQ.data?.rows ?? [];
      for (const tf of tRows) {
        if (historyType && tf.fromGoldType.id !== historyType && tf.toGoldType.id !== historyType) {
          continue;
        }
        if (q) {
          const matched = [
            tf.code,
            tf.fromGoldType.nameLo,
            tf.toGoldType.nameLo,
            tf.createdBy,
            tf.note,
          ]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q));
          if (!matched) continue;
        }
        list.push({
          kind: 'TRANSFER',
          id: `tf:${tf.id}`,
          timestamp: new Date(tf.createdAt).getTime() || 0,
          tf,
        });
      }
    }

    if (wantReceived && (!historyStatus || historyStatus === 'COMPLETED')) {
      const rRows = receivedHistQ.data?.rows ?? [];
      for (const rec of rRows) {
        if (historyKind === 'BUYBACK' && rec.sourceType !== 'BUYBACK') continue;
        if (historyKind === 'EXCHANGE' && rec.sourceType !== 'EXCHANGE') continue;
        if (historyType && rec.goldType.id !== historyType) continue;
        if (q) {
          const matched = [
            rec.code,
            rec.customerPhone,
            rec.goldType.nameLo,
            rec.goldItem?.nameLo,
            rec.createdBy,
            rec.updatedBy,
          ]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q));
          if (!matched) continue;
        }
        list.push({
          kind: rec.sourceType,
          id: `rec:${rec.id}`,
          timestamp: new Date(rec.receivedAt).getTime() || 0,
          rec,
        });
      }
    }

    const isPendingWarehouse = (entry: UnifiedHistoryItem) =>
      entry.kind === 'HANDOVER' && entry.row.status === 'PENDING';
    list.sort((a, b) => {
      const aPending = isPendingWarehouse(a) ? 0 : 1;
      const bPending = isPendingWarehouse(b) ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return b.timestamp - a.timestamp;
    });
    return list;
  }, [
    wantHandovers,
    wantPendingHandovers,
    wantTransfers,
    wantReceived,
    pendingHandoverHistQ.data?.rows,
    handoverHistQ.data?.rows,
    transferHistQ.data?.rows,
    receivedHistQ.data?.rows,
    historyKind,
    historyType,
    historyStatus,
    historyQuery,
  ]);
  const historyPager = usePagination(unifiedHistoryRows);

  const histLoading =
    (wantPendingHandovers && pendingHandoverHistQ.isLoading) ||
    (wantHandovers && handoverHistQ.isLoading) ||
    (wantTransfers && transferHistQ.isLoading) ||
    (wantReceived && receivedHistQ.isLoading);
  const histFetching =
    (wantPendingHandovers && pendingHandoverHistQ.isFetching) ||
    (wantHandovers && handoverHistQ.isFetching) ||
    (wantTransfers && transferHistQ.isFetching) ||
    (wantReceived && receivedHistQ.isFetching);
  const histError =
    (wantPendingHandovers && pendingHandoverHistQ.isError && pendingHandoverHistQ.error) ||
    (wantHandovers && handoverHistQ.isError && handoverHistQ.error) ||
    (wantTransfers && transferHistQ.isError && transferHistQ.error) ||
    (wantReceived && receivedHistQ.isError && receivedHistQ.error) ||
    null;
  const refetchAllHistory = () => {
    if (wantPendingHandovers) void pendingHandoverHistQ.refetch();
    if (wantHandovers) void handoverHistQ.refetch();
    if (wantTransfers) void transferHistQ.refetch();
    if (wantReceived) void receivedHistQ.refetch();
  };

  const setRange = (kind: 'today' | '7d' | 'month') => {
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const iso = (dt: Date) => `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    let from = today();
    if (kind === '7d') {
      const dt = new Date(now);
      dt.setDate(dt.getDate() - 6);
      from = iso(dt);
    }
    if (kind === 'month') from = `${today().slice(0, 8)}01`;
    setDlFrom(from);
    setDlTo(today());
    setChip(kind);
  };

  const closeForm = () => {
    setMode(null);
    setSelected({});
    setWeights({});
    setPicked([]);
    setPoolQuery('');
    setNote('');
    setError(null);
  };

  const closeEdit = () => {
    setEditingId(null);
    setEditOut('');
    setEditPure('');
    setEditGlass('');
    setEditNote('');
    setEditPicked([]);
    setEditPoolQuery('');
    setEditError(null);
  };

  const line = (id: string) => weights[id] ?? { out: '', pure: '', glass: '' };
  const setLine = (id: string, patch: Partial<{ out: string; pure: string; glass: string }>) =>
    setWeights((prev) => ({ ...prev, [id]: { ...line(id), ...patch } }));

  /** ກວດແຕ່ລະແຖວຢູ່ໜ້າຈໍດ້ວຍກົດດຽວກັນກັບ server. */
  const checkRoundInput = (
    type: GoldType,
    input: { out: string; pure: string; glass: string },
  ): { ready: boolean; message: string; warning: string } => {
    const outStr = input.out.trim();
    const pureStr = input.pure.trim();
    const glassStr = input.glass.trim();
    const split = type.code !== BAR;
    const remaining = remainingByType.get(type.id) ?? dec(0);

    if (!outStr) return { ready: false, message: '', warning: '' };
    if (!isCompleteDecimal(outStr)) {
      return { ready: false, message: 'ກະລຸນາປ້ອນຕົວເລກໃຫ້ຄົບ (ສູງສຸດ 4 ຫຼັກຫຼັງຈຸດ)', warning: '' };
    }
    const o = d(outStr);
    if (o.lte(0)) return { ready: false, message: 'ນ້ຳໜັກຕ້ອງຫຼາຍກວ່າ 0', warning: '' };

    const warning = o.gt(remaining)
      ? `ຄຳເຕືອນ: ນ້ຳໜັກເກີນຍອດຄົງເຫຼືອໃນມື້ນີ້ (${formatWeight(remaining)} g) — ຖ້າເປັນຄຳຕົກຄ້າງຈາກມື້ກ່ອນ ສາມາດບັນທຶກໄດ້`
      : '';

    if (!split) return { ready: true, message: '', warning };
    if (!pureStr || !glassStr) return { ready: false, message: '', warning };
    if (!isCompleteDecimal(pureStr) || !isCompleteDecimal(glassStr)) {
      return {
        ready: false,
        message: 'ກະລຸນາປ້ອນ ເນື້ອລ້ວນ ແລະ ມີແກ້ວ ໃຫ້ຄົບຖ້ວນ',
        warning,
      };
    }

    const parts = d(pureStr).plus(d(glassStr));
    if (parts.lt(o)) {
      return {
        ready: false,
        message: `ເນື້ອລ້ວນ + ມີແກ້ວ (${formatWeight(parts)} g) ນ້ອຍກວ່ານ້ຳໜັກລວມອອກ (${formatWeight(o)} g) — ຫຼາຍກວ່າໄດ້ ແຕ່ນ້ອຍກວ່າບໍ່ໄດ້`,
        warning,
      };
    }
    return { ready: true, message: '', warning };
  };

  const chosenTypes = roundTypes.filter((t) => selected[t.id]);
  const roundReady =
    !shiftKnownClosed &&
    chosenTypes.length > 0 &&
    chosenTypes.every((t) => checkRoundInput(t, line(t.id)).ready);
  const roundTotalG = chosenTypes.reduce(
    (acc, t) => acc.plus(isCompleteDecimal(line(t.id).out) ? d(line(t.id).out) : dec(0)),
    dec(0),
  );
  const roundTotalCost = chosenTypes.reduce((acc, t) => {
    const out = isCompleteDecimal(line(t.id).out) ? d(line(t.id).out) : dec(0);
    return acc.plus(estimateRoundCost(t.id, out));
  }, dec(0));

  const poolRows = pending.filter((p) => {
    const q = poolQuery.trim().toLowerCase();
    return !q || `${p.code} ${p.goldItem?.nameLo ?? ''}`.toLowerCase().includes(q);
  });
  const pickedRows = pending.filter((p) => picked.includes(p.id));
  const pickedWeight = sumDec(pickedRows.map((r) => r.totalWeightG));
  const pickedPaid = sumDec(pickedRows.map((r) => r.payableAmount));

  const invalidateAfterChange = () => {
    void queryClient.invalidateQueries({ queryKey: oldGoldKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const create = useMutation({
    mutationFn: () =>
      mode === 'BOILED'
        ? oldGoldApi.createHandover({
            goldTypeId: boiledType!.id,
            buybackIds: picked,
            note: note || undefined,
          })
        : oldGoldApi.createHandover({
            lines: chosenTypes.map((t) => ({
              goldTypeId: t.id,
              outWeightG: line(t.id).out.trim(),
              ...(t.code === BAR
                ? {}
                : { pureWeightG: line(t.id).pure.trim(), glassWeightG: line(t.id).glass.trim() }),
            })),
            note: note || undefined,
          }),
    onSuccess: () => {
      toast.success('ບັນທຶກການມອບແລ້ວ');
      closeForm();
      invalidateAfterChange();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const openEdit = (row: HandoverRow) => {
    setEditingId(row.id);
    setEditOut(row.grossWeightG ?? row.weightG);
    setEditPure(row.pureWeightG ?? '');
    setEditGlass(row.glassWeightG ?? '');
    setEditNote(row.note ?? '');
    setEditPicked(
      row.items
        .map((i) => i.buybackId ?? i.buyback.id)
        .filter((id): id is string => Boolean(id)),
    );
    setEditPoolQuery('');
    setEditError(null);
  };

  const editingDetail = editingId ? detailQ.data : undefined;
  const editPoolItems: PendingItem[] = useMemo(() => {
    if (!editingDetail || editingDetail.goldType.code !== BOILED) return [];
    const byId = new Map<string, PendingItem>();
    for (const item of editingDetail.items) {
      const bId = item.buybackId ?? item.buyback.id;
      if (!bId) continue;
      byId.set(bId, {
        id: bId,
        code: item.buyback.code,
        weightG: item.buyback.weightG ?? item.weightG,
        quantity: item.buyback.quantity ?? item.quantity,
        goldPercent: item.buyback.goldPercent ?? item.goldPercent,
        payableAmount: item.buyback.payableAmount ?? item.payableAmount,
        totalWeightG: item.buyback.weightG ?? item.weightG,
        createdAt: editingDetail.createdAt,
        goldItem: item.buyback.goldItem,
        goldType: { nameLo: editingDetail.goldType.nameLo },
        customer: { phone: '' },
      });
    }
    for (const p of pending) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    return [...byId.values()];
  }, [editingDetail, pending]);

  const filteredEditPool = editPoolItems.filter((p) => {
    const q = editPoolQuery.trim().toLowerCase();
    return !q || `${p.code} ${p.goldItem?.nameLo ?? ''}`.toLowerCase().includes(q);
  });

  const editCheck = editingDetail && editingDetail.goldType.code !== BOILED
    ? checkRoundInput(editingDetail.goldType, { out: editOut, pure: editPure, glass: editGlass })
    : { ready: editPicked.length > 0, message: '', warning: '' };

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingDetail) throw new Error('Missing handover');
      if (editingDetail.goldType.code === BOILED) {
        return oldGoldApi.updateHandover(editingDetail.id, {
          buybackIds: editPicked,
          note: editNote,
        });
      }
      const split = editingDetail.goldType.code !== BAR;
      return oldGoldApi.updateHandover(editingDetail.id, {
        outWeightG: editOut.trim(),
        ...(split ? { pureWeightG: editPure.trim(), glassWeightG: editGlass.trim() } : {}),
        note: editNote,
      });
    },
    onSuccess: () => {
      toast.success('ແກ້ໄຂໃບມອບຄຳແລ້ວ');
      closeEdit();
      invalidateAfterChange();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ';
      setEditError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      oldGoldApi.cancelHandover(cancellingRow!.id, {
        reason: cancelReason.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('ຍົກເລີກໃບມອບຄຳແລ້ວ');
      setCancellingRow(null);
      setCancelReason('');
      invalidateAfterChange();
    },
    onError: (e) => {
      toast.error('ຍົກເລີກບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : undefined);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => oldGoldApi.deleteHandover(id),
    onSuccess: () => {
      toast.success('ລຶບໃບມອບຄຳແລ້ວ');
      setDeletingRow(null);
      invalidateAfterChange();
    },
    onError: (e) => {
      toast.error('ລຶບບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : undefined);
    },
  });

  const openTransferModal = () => {
    const firstWithStock = transferTypes.find((t) => (remainingByType.get(t.id) ?? dec(0)).gt(0));
    const defaultFrom = firstWithStock?.id ?? transferTypes[0]?.id ?? '';
    const defaultTo = transferTypes.find((t) => t.id !== defaultFrom)?.id ?? '';
    setTransferFromId(defaultFrom);
    setTransferToId(defaultTo);
    setTransferWeight('');
    setTransferNote('');
    setTransferError(null);
    setTransferOpen(true);
  };

  const closeTransferModal = () => {
    setTransferOpen(false);
    setTransferWeight('');
    setTransferNote('');
    setTransferError(null);
  };

  const transferFromType = transferTypes.find((t) => t.id === transferFromId);
  const transferToType = transferTypes.find((t) => t.id === transferToId);
  const transferFromRemaining = remainingByType.get(transferFromId) ?? dec(0);
  const transferToRemaining = remainingByType.get(transferToId) ?? dec(0);
  const transferWeightStr = transferWeight.trim();
  const transferWeightComplete = Boolean(transferWeightStr) && isCompleteDecimal(transferWeightStr);
  const transferWeightDec = transferWeightComplete ? d(transferWeightStr) : dec(0);
  const transferCheck = (() => {
    if (!transferFromId || !transferToId) return { ready: false, message: '' };
    if (transferFromId === transferToId) {
      return { ready: false, message: 'ປະເພດຄຳຕົ້ນທາງ ແລະ ປາຍທາງຕ້ອງຕ່າງກັນ' };
    }
    if (!transferWeightStr) return { ready: false, message: '' };
    if (!transferWeightComplete) {
      return { ready: false, message: 'ກະລຸນາປ້ອນນ້ຳໜັກໃຫ້ຄົບ (ສູງສຸດ 4 ຫຼັກຫຼັງຈຸດ)' };
    }
    if (transferWeightDec.lte(0)) {
      return { ready: false, message: 'ນ້ຳໜັກຕ້ອງຫຼາຍກວ່າ 0' };
    }
    if (transferFromRemaining.lte(0)) {
      return {
        ready: false,
        message: `${transferFromType?.nameLo ?? 'ປະເພດຄຳນີ້'} ບໍ່ມີຍອດຄົງເຫຼືອໃຫ້ປ່ຽນ (ຄົງເຫຼືອ 0 g)`,
      };
    }
    if (transferWeightDec.gt(transferFromRemaining)) {
      return {
        ready: false,
        message: `ນ້ຳໜັກທີ່ຕ້ອງການປ່ຽນ (${formatWeight(transferWeightDec)} g) ເກີນຍອດຄົງເຫຼືອ (${formatWeight(transferFromRemaining)} g) — ປ້ອງກັນນ້ຳໜັກຕິດລົບ`,
      };
    }
    return { ready: true, message: '' };
  })();

  const transferMutation = useMutation({
    mutationFn: () =>
      oldGoldApi.transferOldGold({
        fromGoldTypeId: transferFromId,
        toGoldTypeId: transferToId,
        weightG: transferWeightStr,
        note: transferNote.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('ປ່ຽນປະເພດຄຳສຳເລັດ');
      closeTransferModal();
      invalidateAfterChange();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ປ່ຽນປະເພດຄຳບໍ່ສຳເລັດ';
      setTransferError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const canManageRow = (row: HandoverRow) =>
    currentUser?.role === 'ADMIN' ||
    currentUser?.role === 'MANAGER' ||
    (row.createdById !== undefined && row.createdById === currentUser?.id);

  return (
    <div className="space-y-6">
      <PageHead
        title="ຄຳເກົ່າທັງໝົດ & ສະຫຼຸບປະເພດຄຳ"
        subtitle="ຄຳເກົ່າທີ່ຮັບມາຈາກຜູ້ປະເມີນ ແລະ ການມອບຄຳລະຫວ່າງມື້ເຂົ້າສາງຄຳເກົ່າ (TOR §4.2)"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="default"
              onClick={() => {
                setMode('ROUND');
                setError(null);
              }}
            >
              <Plus className="h-4 w-4" />
              ມອບຄຳລະຫວ່າງມື້ — ຄຳດີ / ຄຳຫຍຸບ / ແທ່ງ
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setMode('BOILED');
                setError(null);
              }}
            >
              <Plus className="h-4 w-4" />
              ມອບຄຳລະຫວ່າງມື້ — ຄຳຕົ້ມ
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={transferTypes.length < 2}
              onClick={openTransferModal}
            >
              <ArrowLeftRight className="h-4 w-4" />
              ປ່ຽນປະເພດຄຳ (Transfer)
            </Button>
          </div>
        }
      />
      {goldTypesFailed && <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />}

      {/* ═══ 1. ສະຫຼຸບປະເພດຄຳ ═══ */}
      <section className="space-y-3" aria-labelledby="h-summary">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="h-summary" className="text-sm font-semibold text-[var(--gold-text)]">
            ສະຫຼຸບປະເພດຄຳ
          </h2>
          <span className="text-xs text-muted-foreground">ຂໍ້ມູນວັນທີ {formatDate(new Date())}</span>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card data-fade className="overflow-hidden rounded-xl">
            <CardHeader className="space-y-0.5 border-b border-border py-4">
              <CardTitle>① ຮັບມາຈາກຜູ້ປະເມີນ</CardTitle>
              <CardDescription className="text-xs">
                ຍອດທີ່ຮັບມາຈາກຜູ້ປະເມີນ (ກ່ອນມອບເຂົ້າສາງ)
              </CardDescription>
            </CardHeader>
            <div tabIndex={0} role="region" aria-label="ຮັບມາຈາກຜູ້ປະເມີນ">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>ປະເພດຄຳ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                    <TableHead className="text-right">ຕົ້ນທຶນ</TableHead>
                    <TableHead className="text-right">ສະເລ່ຍ / g</TableHead>
                    <TableHead className="text-right">ສະເລ່ຍ / ບາດ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableStateRow
                    colSpan={5}
                    isError={summaryFailed}
                    error={summaryError}
                    isEmpty={summary.length === 0}
                    emptyText="ຍັງບໍ່ມີຂໍ້ມູນໃນມື້ນີ້"
                    onRetry={() => void refetchSummary()}
                  />
                  {summary.map((row) => (
                    <TableRow key={row.goldTypeId}>
                      <TableCell className="font-medium">
                        <TypeName code={row.goldTypeCode} nameLo={row.goldTypeNameLo} />
                        {(d(row.carriedInG).gt(0) || d(row.carriedInPaid).gt(0)) && (
                          <div className="num tabular-nums mt-0.5 text-xs font-normal text-muted-foreground">
                            ຍົກມາຈາກກະກ່ອນ {formatWeight(row.carriedInG)} g
                            {d(row.carriedInPaid).gt(0) ? ` · ${formatLak(row.carriedInPaid)} LAK` : ''}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(row.receivedG)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(row.receivedPaid)}</TableCell>
                      <TableCell className="num tabular-nums text-right" title={row.receivedAverageMessageLo ?? ''}>
                        {row.receivedAveragePerGram ? formatLak(row.receivedAveragePerGram) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right" title={row.receivedAverageMessageLo ?? ''}>
                        {row.receivedAveragePerBaht ? formatLak(row.receivedAveragePerBaht) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {summary.length > 0 && (
                  <TableFooter>
                    <TableRow className="hover:bg-transparent">
                      <TableCell className="font-semibold">ລວມ</TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatWeight(sumDec(summary.map((r) => r.receivedG)))}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatLak(sumDec(summary.map((r) => r.receivedPaid)))}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">—</TableCell>
                      <TableCell className="text-right text-muted-foreground">—</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          </Card>

          <Card data-fade className="overflow-hidden rounded-xl">
            <CardHeader className="space-y-0.5 border-b border-border py-4">
              <CardTitle>② ຫຼັງສົ່ງມອບເຂົ້າສາງແລ້ວ</CardTitle>
              <CardDescription className="text-xs">
                ຍອດຄົງເຫຼືອ ຫຼັງຫັກນ້ຳໜັກ ແລະ ຕົ້ນທຶນທີ່ມອບເຂົ້າສາງຄຳເກົ່າ
              </CardDescription>
            </CardHeader>
            <div tabIndex={0} role="region" aria-label="ຫຼັງສົ່ງມອບເຂົ້າສາງແລ້ວ">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>ປະເພດຄຳ</TableHead>
                    <TableHead className="text-right">ມອບແລ້ວ (g)</TableHead>
                    <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກຄົງເຫຼືອ (g)</TableHead>
                    <TableHead className="text-right">ຕົ້ນທຶນຄົງເຫຼືອ</TableHead>
                    <TableHead className="text-right">ສະເລ່ຍ / g</TableHead>
                    <TableHead className="text-right">ສະເລ່ຍ / ບາດ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableStateRow
                    colSpan={7}
                    isError={summaryFailed}
                    error={summaryError}
                    isEmpty={summary.length === 0}
                    emptyText="ຍັງບໍ່ມີຂໍ້ມູນໃນມື້ນີ້"
                    onRetry={() => void refetchSummary()}
                  />
                  {summary.map((row) => (
                    <TableRow key={row.goldTypeId}>
                      <TableCell className="font-medium">
                        <TypeName code={row.goldTypeCode} nameLo={row.goldTypeNameLo} />
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {d(row.handedG).gt(0) ? (
                          <span className="text-[var(--danger)]">−{formatWeight(row.handedG)}</span>
                        ) : (
                          <span className="text-muted-foreground">0.00</span>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {d(row.handedPaid).gt(0) ? (
                          <span className="text-[var(--danger)]">−{formatLak(row.handedPaid)}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                        {formatWeight(row.weightG)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatLak(row.totalPaid)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right" title={row.averageMessageLo ?? ''}>
                        {row.averagePerGram ? formatLak(row.averagePerGram) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right" title={row.averageMessageLo ?? ''}>
                        {row.averagePerBaht ? formatLak(row.averagePerBaht) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {summary.length > 0 && (
                  <TableFooter>
                    <TableRow className="hover:bg-transparent">
                      <TableCell className="font-semibold">ລວມ</TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {sumDec(summary.map((r) => r.handedG)).gt(0) ? '−' : ''}
                        {formatWeight(sumDec(summary.map((r) => r.handedG)))}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {sumDec(summary.map((r) => r.handedPaid)).gt(0) ? '−' : ''}
                        {formatLak(sumDec(summary.map((r) => r.handedPaid)))}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                        {formatWeight(sumDec(summary.map((r) => r.weightG)))}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatLak(sumDec(summary.map((r) => r.totalPaid)))}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">—</TableCell>
                      <TableCell className="text-right text-muted-foreground">—</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          </Card>
        </div>

        <details className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
          <summary className="cursor-pointer text-sm font-medium text-[var(--gold-text)]">ວິທີຄິດໄລ່</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>ນ້ຳໜັກຮັບມາ (①) = ນ້ຳໜັກ Buyback + ນ້ຳໜັກຄຳເກົ່າທັງໝົດຈາກການປ່ຽນເປັນເງິນ</li>
            <li>ຕົ້ນທຶນ (①) = ລວມເງິນທີ່ຕ້ອງຈ່າຍ (LAK) ຈາກ Buyback + ຕົ້ນທຶນຄຳເກົ່າຈາກການປ່ຽນເປັນເງິນ (ຄຳດີ/ຄຳຫຍຸບ = ນ້ຳໜັກຄຳເກົ່າ ÷ 15 × ລາຄາຊື້ຄືນຮູບປະພັນ 1 ບາດ; ຄຳແທ່ງ = ນ້ຳໜັກຄຳເກົ່າ ÷ 15 × ລາຄາຊື້ຄືນຄຳແທ່ງ 1 ບາດ) ± ຍອດປ່ຽນປະເພດຄຳ ແລະ ຍອດຍົກມາ</li>
            <li>ສະເລ່ຍ/g = ຕົ້ນທຶນ ÷ ນ້ຳໜັກ · ສະເລ່ຍ/ບາດ = ສະເລ່ຍ/g × 15</li>
            <li>ນ້ຳໜັກຄົງເຫຼືອຫຼັງມອບ = ນ້ຳໜັກຮັບຈາກຜູ້ປະເມີນ − ນ້ຳໜັກລວມທີ່ມອບເຂົ້າສາງ (ຄຳດີ/ຫຍຸບ/ແທ່ງ ໃຊ້ “ນ້ຳໜັກລວມອອກ”, ຄຳຕົ້ມ ໃຊ້ນ້ຳໜັກລາຍການ)</li>
            <li>ຕົ້ນທຶນຄົງເຫຼືອ = ຕົ້ນທຶນ (①) − ຕົ້ນທຶນເຂົ້າສາງ</li>
            <li>ສະແດງ “—” ເມື່ອຕົວຫານເປັນ 0 ຫຼື ຕິດລົບ</li>
          </ul>
        </details>
      </section>

      {/* ═══ 2. ຕາຕະລາງມອບຄຳເຂົ້າສາງ (ໃບພິມ) ═══ */}
      <section className="no-print space-y-3" aria-labelledby="h-delivery">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="h-delivery" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--gold-text)]">
            ຕາຕະລາງມອບຄຳເຂົ້າສາງ
            <Badge variant="gold">ໃບພິມ</Badge>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {canPickDates() && (
              <>
                <div className="flex gap-1" role="group" aria-label="ຊ່ວງວັນທີ">
                  {([['today', 'ມື້ນີ້'], ['7d', '7 ມື້'], ['month', 'ເດືອນນີ້']] as const).map(([k, lo]) => (
                    <Button
                      key={k}
                      type="button"
                      size="sm"
                      variant={chip === k ? 'default' : 'outline'}
                      className="h-9"
                      onClick={() => setRange(k)}
                    >
                      {lo}
                    </Button>
                  ))}
                </div>
                <input
                  className="filter-date h-9 text-xs"
                  type="date"
                  aria-label="ຈາກວັນທີ"
                  value={dlFrom}
                  max={dlTo}
                  onChange={(e) => {
                    setDlFrom(e.target.value);
                    setChip(null);
                  }}
                />
                <span className="text-xs text-muted-foreground">–</span>
                <input
                  className="filter-date h-9 text-xs"
                  type="date"
                  aria-label="ຫາວັນທີ"
                  value={dlTo}
                  min={dlFrom}
                  onChange={(e) => {
                    setDlTo(e.target.value);
                    setChip(null);
                  }}
                />
                {dlProblem && <span className="text-xs font-medium text-[var(--warning)]">{dlProblem}</span>}
              </>
            )}
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setPreview(true)}>
              <Printer className="h-3.5 w-3.5" />
              ພິມຕາຕະລາງ
            </Button>
          </div>
        </div>

        {deliveryTruncated && (
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="text-xs">
              ຂໍ້ມູນເກີນ {(delivery.data?.pageSize ?? 5000).toLocaleString('en-US')} ແຖວ — ກະລຸນາແຄບຊ່ວງວັນທີລົງເພື່ອໃຫ້ໃບພິມຄົບຖ້ວນ
            </AlertDescription>
          </Alert>
        )}

        <Card data-fade className="overflow-hidden rounded-xl">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
            <div className="space-y-0.5">
              <CardTitle>ຄຳດີ · ຄຳຫຍຸບ · ຄຳແທ່ງ</CardTitle>
              <CardDescription className="text-xs">
                ບັນທຶກເປັນຮອບ — ນ້ຳໜັກເນື້ອລ້ວນ + ມີແກ້ວ ຕ້ອງບໍ່ນ້ອຍກວ່ານ້ຳໜັກລວມອອກ (ບໍ່ນັບລາຍການທີ່ຖືກປະຕິເສດ/ຍົກເລີກ)
              </CardDescription>
            </div>
            <span className="num tabular-nums text-xs text-muted-foreground">{rounds.length} ຮອບ</span>
          </CardHeader>
          <RoundTable
            rounds={rounds}
            multiDay={multiDay}
            isError={delivery.isError}
            error={delivery.error}
            onRetry={() => void delivery.refetch()}
          />
        </Card>

        <Card data-fade className="overflow-hidden rounded-xl">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
            <div className="space-y-0.5">
              <CardTitle>ຄຳຕົ້ມ</CardTitle>
              <CardDescription className="text-xs">
                ບັນທຶກຕາມລາຍການທີ່ພະນັກງານເລືອກ (ບໍ່ແບ່ງເປັນຮອບ) — ຕົ້ນທຶນເຂົ້າສາງ = ລວມເງິນທີ່ຕ້ອງຈ່າຍ (LAK) ຂອງລາຍການນັ້ນ
              </CardDescription>
            </div>
            <span className="num tabular-nums text-xs text-muted-foreground">{boils.length} ລາຍການ</span>
          </CardHeader>
          <BoilTable
            boils={boils}
            multiDay={multiDay}
            isError={delivery.isError}
            error={delivery.error}
            onRetry={() => void delivery.refetch()}
          />
        </Card>
      </section>

      {/* ═══ 3. History ຄຳເກົ່າລວມ (ມອບຄຳ · ປ່ຽນປະເພດ · ຮັບເຂົ້າ Buyback & ປ່ຽນເປັນເງິນ) ═══ */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border py-4">
          <div className="space-y-0.5">
            <CardTitle>History ຄຳເກົ່າ</CardTitle>
            <CardDescription className="text-xs">
              ລວມປະຫວັດການຮັບເຂົ້າ (Buyback &amp; ປ່ຽນເປັນເງິນ), ການປ່ຽນປະເພດຄຳ (Transfer) ແລະ ການມອບຄຳເຂົ້າສາງ
            </CardDescription>
          </div>
          <span className="num tabular-nums text-xs text-muted-foreground">{unifiedHistoryRows.length} ລາຍການ</span>
        </CardHeader>

        {canPickDates() ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/50 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">ວັນທີ</span>
              <input
                className="filter-date h-9 text-xs"
                type="date"
                value={histDraftFrom}
                max={histDraftTo || undefined}
                onChange={(e) => setHistDraftFrom(e.target.value)}
                aria-label="ຈາກວັນທີ History"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <input
                className="filter-date h-9 text-xs"
                type="date"
                value={histDraftTo}
                min={histDraftFrom || undefined}
                onChange={(e) => setHistDraftTo(e.target.value)}
                aria-label="ຫາວັນທີ History"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-9"
                disabled={!histDirty || !isValidRange(histDraftFrom, histDraftTo) || histFetching}
                onClick={() => {
                  if (!isValidRange(histDraftFrom, histDraftTo)) return;
                  setHistApplied({ from: histDraftFrom, to: histDraftTo });
                }}
              >
                ຄົ້ນຫາ
              </Button>
              {!histIsToday && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs text-primary"
                  onClick={() => {
                    const t = today();
                    setHistDraftFrom(t);
                    setHistDraftTo(t);
                    setHistApplied({ from: t, to: t });
                  }}
                >
                  ລ້າງ
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {histProblem && <span className="text-xs font-medium text-[var(--warning)]">{histProblem}</span>}
              <span className="num tabular-nums text-xs text-muted-foreground">
                {histFetching ? 'ກຳລັງໂຫຼດ...' : `${unifiedHistoryRows.length.toLocaleString('en-US')} ລາຍການ`}
              </span>
            </div>
          </div>
        ) : (
          <div className="border-b border-border bg-secondary/50 px-4 py-3 sm:px-5">
            <span className="text-xs font-medium text-muted-foreground">ສະແດງສະເພາະລາຍການພາຍໃນມື້ນີ້</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/35 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">ກິດຈະກຳ</span>
            <select
              className={FILTER_SELECT_CLS}
              aria-label="ກິດຈະກຳ"
              value={historyKind}
              onChange={(e) =>
                setHistoryKind(e.target.value as '' | 'HANDOVER' | 'TRANSFER' | 'BUYBACK' | 'EXCHANGE')
              }
            >
              <option value="">ທຸກກິດຈະກຳ</option>
              <option value="HANDOVER">ມອບຄຳເຂົ້າສາງ</option>
              <option value="TRANSFER">ປ່ຽນປະເພດຄຳ (Transfer)</option>
              <option value="BUYBACK">ຮັບເຂົ້າ — Buyback</option>
              <option value="EXCHANGE">ຮັບເຂົ້າ — ປ່ຽນເປັນເງິນ</option>
            </select>
            <span className="text-xs font-medium text-muted-foreground">ປະເພດຄຳ</span>
            <select
              className={FILTER_SELECT_CLS}
              aria-label="ປະເພດຄຳ"
              value={historyType}
              onChange={(e) => setHistoryType(e.target.value)}
            >
              <option value="">ທຸກປະເພດ</option>
              {goldTypes.map((t) => <option key={t.id} value={t.id}>{t.nameLo}</option>)}
            </select>
            <span className="text-xs font-medium text-muted-foreground">ສະຖານະ</span>
            <select
              className={FILTER_SELECT_CLS}
              aria-label="ສະຖານະ"
              value={historyStatus}
              onChange={(e) => setHistoryStatus(e.target.value as HandoverStatus | '')}
            >
              <option value="">ທຸກສະຖານະ</option>
              {(Object.keys(STATUS) as HandoverStatus[]).map((s) => (
                <option key={s} value={s}>{STATUS[s].lo}</option>
              ))}
            </select>
            <Input
              className="h-9 w-auto min-w-[230px] text-xs"
              type="search"
              aria-label="ຄົ້ນຫາ"
              placeholder="ຄົ້ນຫາລະຫັດ / ເບີໂທ / ລາຍການ / ຜູ້ດຳເນີນການ"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            {(historyKind || historyType || historyStatus || historyQuery) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-xs text-primary"
                onClick={() => {
                  setHistoryKind('');
                  setHistoryType('');
                  setHistoryStatus('');
                  setHistoryQuery('');
                }}
              >
                <X className="h-3.5 w-3.5" />
                ລ້າງຕົວກອງ
              </Button>
            )}
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="History ຄຳເກົ່າ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດ / ລາຍການ</TableHead>
                <TableHead>ກິດຈະກຳ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ປະເພດຄຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນ (ກີບ)</TableHead>
                <TableHead>ຜູ້ດຳເນີນການ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={9}
                isLoading={histLoading}
                isError={Boolean(histError)}
                error={histError}
                isEmpty={unifiedHistoryRows.length === 0}
                emptyText="ບໍ່ພົບປະຫວັດທີ່ກົງກັບຕົວກອງ"
                onRetry={refetchAllHistory}
              />
              {historyPager.pageItems.map((entry) => {
                if (entry.kind === 'HANDOVER') {
                  const { row, item } = entry;
                  const split = row.goldType.code !== BOILED && row.goldType.code !== BAR;
                  const ownerOrAdmin = canManageRow(row);
                  const canEditCancel = row.status === 'PENDING' && ownerOrAdmin;
                  const canDelete = ['PENDING', 'REJECTED', 'CANCELLED'].includes(row.status) && ownerOrAdmin;
                  const stockInG =
                    row.pureWeightG !== null && row.glassWeightG !== null
                      ? d(row.pureWeightG).plus(d(row.glassWeightG))
                      : d(row.weightG);

                  return (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-medium">
                          {item ? item.buyback.code : row.code}
                          {row.roundNo && (
                            <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground">
                              ຮອບທີ {row.roundNo}
                            </span>
                          )}
                        </div>
                        {item && (
                          <div className="mt-0.5 text-xs text-foreground">
                            {item.buyback.goldItem?.nameLo ?? '—'}{' '}
                            <span className="text-muted-foreground">({row.code})</span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">ມອບຄຳເຂົ້າສາງ</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                      <TableCell><TypeName code={row.goldType.code} nameLo={row.goldType.nameLo} /></TableCell>
                      <TableCell className="text-right">
                        <div className="num tabular-nums font-semibold text-foreground">
                          {formatWeight(item ? item.weightG : (row.grossWeightG ?? row.weightG))}
                        </div>
                        {split && (
                          <div className="num tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                            ເຂົ້າສາງ {formatWeight(stockInG)} · ເນື້ອ {formatWeight(row.pureWeightG)} · ແກ້ວ {formatWeight(row.glassWeightG)} · ຂາດ <Delta value={shortfallOf(row)} />
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {item ? formatLak(item.payableAmount) : (row.warehouseCost ? formatLak(row.warehouseCost) : '—')}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium">{row.shift.user.fullName}</div>
                        {row.approvedAt && row.updatedBy && (
                          <div className="text-[11px] text-muted-foreground">ກວດ: {row.updatedBy}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(row.status)}>
                          {STATUS[row.status]?.lo ?? row.status}
                        </Badge>
                        {row.rejectReason && (
                          <div className="mt-1 max-w-[180px] text-xs text-[var(--danger)]">
                            {row.rejectReason}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setDetailId(row.id)}
                          >
                            ເບິ່ງ
                          </Button>
                          {canEditCancel && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => openEdit(row)}
                              >
                                ແກ້ໄຂ
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs text-[var(--warning)]"
                                onClick={() => {
                                  setCancellingRow(row);
                                  setCancelReason('');
                                }}
                              >
                                ຍົກເລີກ
                              </Button>
                            </>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs text-[var(--danger)]"
                              onClick={() => setDeletingRow(row)}
                            >
                              ລຶບ
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }

                if (entry.kind === 'TRANSFER') {
                  const { tf } = entry;
                  return (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-medium">{tf.code}</div>
                        {tf.note && <div className="mt-0.5 text-xs text-muted-foreground">{tf.note}</div>}
                      </TableCell>
                      <TableCell>
                        <Badge variant="warning">ປ່ຽນປະເພດ (Transfer)</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDateTime(tf.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TypeName code={tf.fromGoldType.code} nameLo={tf.fromGoldType.nameLo} />
                          <span className="text-muted-foreground">→</span>
                          <TypeName code={tf.toGoldType.code} nameLo={tf.toGoldType.nameLo} />
                        </div>
                      </TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold">
                        {formatWeight(tf.weightG)}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">
                        {d(tf.cost).gt(0) ? formatLak(tf.cost) : '—'}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium">{tf.createdBy}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="success">ສຳເລັດ</Badge>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">—</TableCell>
                    </TableRow>
                  );
                }

                const { rec } = entry;
                const isBuyback = rec.sourceType === 'BUYBACK';
                return (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <div className="font-mono text-xs font-medium">{rec.code}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        <span className="num tabular-nums">{rec.customerPhone}</span>
                        {rec.goldItem?.nameLo && <> · {rec.goldItem.nameLo}</>}
                        {rec.goldPercent && <> · {Number(rec.goldPercent)}%</>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={isBuyback ? 'gold' : 'success'}>
                        {isBuyback ? 'ຮັບເຂົ້າ · Buyback' : 'ຮັບເຂົ້າ · ປ່ຽນເປັນເງິນ'}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(rec.receivedAt)}</TableCell>
                    <TableCell><TypeName code={rec.goldType.code} nameLo={rec.goldType.nameLo} /></TableCell>
                    <TableCell className="text-right">
                      <div className="num tabular-nums font-semibold text-[var(--success)]">
                        +{formatWeight(rec.weightG)}
                      </div>
                      <div className="num tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                        {rec.quantity} ຊິ້ນ
                      </div>
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">{formatLak(rec.costLak)}</TableCell>
                    <TableCell>
                      <div className="text-xs font-medium">{rec.createdBy}</div>
                      {rec.updatedBy && rec.updatedBy !== rec.createdBy && (
                        <div className="text-[11px] text-muted-foreground">Approve: {rec.updatedBy}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="success">ສຳເລັດ</Badge>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">—</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...historyPager} />
      </Card>

      {/* ── ຟອມ: ປ່ຽນປະເພດຄຳເກົ່າ (Transfer) ── */}
      <Dialog
        open={transferOpen}
        onClose={closeTransferModal}
        title="ປ່ຽນປະເພດຄຳເກົ່າ (Transfer)"
        size="md"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeTransferModal}>
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={shiftKnownClosed || !transferCheck.ready || transferMutation.isPending}
              onClick={() => transferMutation.mutate()}
            >
              {transferMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນປ່ຽນປະເພດ'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {shiftKnownClosed && (
            <Alert variant="warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                ກະລຸນາກົດ “ເປີດກະ” ຢູ່ແຖບດ້ານເທິງກ່ອນປ່ຽນປະເພດຄຳ
              </AlertDescription>
            </Alert>
          )}
          <Alert variant="default" className="bg-secondary/60">
            <Info className="h-4 w-4" />
            <AlertDescription className="text-xs">
              ປ່ຽນນ້ຳໜັກຄຳເກົ່າຄົງເຫຼືອລະຫວ່າງ ຄຳດີ ແລະ ຄຳຫຍຸບ ກ່ອນມອບເຂົ້າສາງ (ບໍ່ສາມາດປ່ຽນເກີນຍອດຄົງເຫຼືອໄດ້).
            </AlertDescription>
          </Alert>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="transfer-from">ຈາກປະເພດຄຳ</Label>
              <select
                id="transfer-from"
                className={FORM_SELECT_CLS}
                value={transferFromId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setTransferFromId(nextFrom);
                  if (nextFrom === transferToId) {
                    const alt = transferTypes.find((t) => t.id !== nextFrom)?.id ?? '';
                    setTransferToId(alt);
                  }
                  setTransferError(null);
                }}
              >
                {transferTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameLo} (ຄົງເຫຼືອ {formatWeight(remainingByType.get(t.id) ?? dec(0))} g)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transfer-to">ເປັນປະເພດຄຳ</Label>
              <select
                id="transfer-to"
                className={FORM_SELECT_CLS}
                value={transferToId}
                onChange={(e) => {
                  setTransferToId(e.target.value);
                  setTransferError(null);
                }}
              >
                {transferTypes
                  .filter((t) => t.id !== transferFromId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nameLo} (ຄົງເຫຼືອ {formatWeight(remainingByType.get(t.id) ?? dec(0))} g)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="transfer-weight">ນ້ຳໜັກທີ່ຕ້ອງການປ່ຽນ (g)</Label>
              {transferFromRemaining.gt(0) && (
                <button
                  type="button"
                  className="cursor-pointer text-xs font-medium text-[var(--gold-text)] hover:underline"
                  onClick={() => setTransferWeight(transferFromRemaining.toDecimalPlaces(4).toFixed())}
                >
                  ໃຊ້ທັງໝົດ ({formatWeight(transferFromRemaining)} g)
                </button>
              )}
            </div>
            <NumberInput
              id="transfer-weight"
              decimals={4}
              className={`${NUM_INPUT_CLS} font-semibold`}
              placeholder="0.00"
              value={transferWeight}
              onValueChange={(v) => {
                setTransferWeight(v);
                setTransferError(null);
              }}
            />
          </div>

          {transferFromId && transferToId && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/60 p-3 text-xs">
              <div>
                <div className="text-muted-foreground">
                  {transferFromType?.nameLo ?? 'ຕົ້ນທາງ'} ຫຼັງປ່ຽນ
                </div>
                <div
                  className={`num tabular-nums mt-0.5 text-sm font-semibold ${
                    transferFromRemaining.minus(transferWeightDec).lt(0)
                      ? 'text-[var(--danger)]'
                      : 'text-foreground'
                  }`}
                >
                  {formatWeight(transferFromRemaining.minus(transferWeightDec))} g
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">
                  {transferToType?.nameLo ?? 'ປາຍທາງ'} ຫຼັງປ່ຽນ
                </div>
                <div className="num tabular-nums mt-0.5 text-sm font-semibold text-[var(--success)]">
                  {formatWeight(transferToRemaining.plus(transferWeightDec))} g
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="transfer-note">ໝາຍເຫດ (ທາງເລືອກ)</Label>
            <Input
              id="transfer-note"
              maxLength={500}
              placeholder="ເຊັ່ນ: ຄັດແຍກຄຳດີທີ່ມີຕຳໜິເປັນຄຳຫຍຸບ"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
            />
          </div>

          {transferCheck.message && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">{transferCheck.message}</AlertDescription>
            </Alert>
          )}
          {transferError && !transferCheck.message && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">{transferError}</AlertDescription>
            </Alert>
          )}
        </div>
      </Dialog>

      {/* ── ຟອມ: ຮອບ (ຄຳດີ / ຄຳຫຍຸບ / ແທ່ງ) ── */}
      <Dialog
        open={mode === 'ROUND'}
        onClose={closeForm}
        title="ມອບຄຳເຂົ້າສາງ — ຄຳດີ · ຄຳຫຍຸບ · ຄຳແທ່ງ"
        size="lg"
        footer={
          <>
            <div className="num tabular-nums mr-auto text-xs text-muted-foreground">
              ລວມຮອບນີ້: <b className="text-foreground">{formatWeight(roundTotalG)} g</b> ·
              {' '}ຕົ້ນທຶນ <b className="text-foreground">{formatLak(roundTotalCost)} ກີບ</b>
            </div>
            <Button type="button" variant="secondary" onClick={closeForm}>ຍົກເລີກ</Button>
            <Button
              type="button"
              variant="default"
              disabled={!roundReady || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'ກຳລັງສົ່ງ...' : 'ບັນທຶກການມອບ'}
            </Button>
          </>
        }
      >
        {shiftKnownClosed && (
          <Alert variant="warning" className="mb-3">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="text-xs">
              ກະລຸນາກົດ “ເປີດກະ” ຢູ່ແຖບດ້ານເທິງກ່ອນບັນທຶກການມອບຄຳ
            </AlertDescription>
          </Alert>
        )}
        <Alert variant="default" className="mb-3 bg-secondary/60">
          <Info className="h-4 w-4" />
          <AlertDescription className="text-xs">
            ເລືອກປະເພດຄຳທີ່ມອບໃນຮອບນີ້ — ເລືອກພ້ອມກັນໄດ້ຫຼາຍປະເພດ ແລະ ທັງໝົດຈະຢູ່ຮອບດຽວກັນ.
            ຄຳດີ ແລະ ຄຳຫຍຸບ ມີຫ້ອງປ້ອນ ເນື້ອລ້ວນ ແລະ ມີແກ້ວ.
          </AlertDescription>
        </Alert>

        <div className="flex flex-wrap gap-2">
          {roundTypes.map((type) => (
            <label
              key={type.id}
              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${
                selected[type.id]
                  ? 'border-[var(--gold)] bg-accent/60'
                  : 'border-border bg-card hover:bg-secondary/40'
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--gold)]"
                checked={Boolean(selected[type.id])}
                onChange={(e) => setSelected((prev) => ({ ...prev, [type.id]: e.target.checked }))}
              />
              <TypeName code={type.code} nameLo={type.nameLo} />
              <small className="num tabular-nums text-muted-foreground">
                ຄົງເຫຼືອ {formatWeight(remainingByType.get(type.id) ?? dec(0))} g
              </small>
            </label>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          {chosenTypes.length === 0 && (
            <p className="rounded-xl border border-border bg-secondary/60 p-4 text-center text-sm text-muted-foreground">
              ເລືອກຢ່າງໜ້ອຍ 1 ປະເພດຄຳ
            </p>
          )}
          {chosenTypes.map((type) => {
            const split = type.code !== BAR;
            const current = line(type.id);
            const check = checkRoundInput(type, current);
            const outOk = isCompleteDecimal(current.out);
            const o = outOk ? d(current.out) : dec(0);
            const pureOk = isCompleteDecimal(current.pure);
            const glassOk = isCompleteDecimal(current.glass);
            const diff = split && outOk && pureOk && glassOk
              ? o.minus(d(current.pure).plus(d(current.glass)))
              : null;
            const cost = estimateRoundCost(type.id, o);
            const remaining = remainingByType.get(type.id) ?? dec(0);

            return (
              <fieldset key={type.id} className="rounded-xl border border-border bg-card p-4">
                <legend className="px-1 text-sm font-medium">
                  <TypeName code={type.code} nameLo={type.nameLo} />
                  <span className="num tabular-nums ml-2 text-xs text-muted-foreground">
                    · ສະເລ່ຍ {formatLak(averageByType.get(type.id) ?? dec(0))} ກີບ/g
                  </span>
                </legend>
                <div className={`grid gap-3 ${split ? 'sm:grid-cols-3' : 'sm:grid-cols-1'}`}>
                  <div className="space-y-1.5">
                    <Label htmlFor={`out-${type.id}`}>
                      {split ? 'ນ້ຳໜັກລວມອອກ (g)' : 'ນ້ຳໜັກ (g)'}
                    </Label>
                    <NumberInput
                      decimals={4}
                      id={`out-${type.id}`}
                      className={NUM_INPUT_CLS}
                      placeholder="0.00"
                      value={current.out}
                      onValueChange={(v) => setLine(type.id, { out: v })}
                    />
                  </div>
                  {split && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor={`pure-${type.id}`}>ເນື້ອລ້ວນ (g)</Label>
                        <NumberInput
                          decimals={4}
                          id={`pure-${type.id}`}
                          className={NUM_INPUT_CLS}
                          placeholder="0.00"
                          value={current.pure}
                          onValueChange={(v) => setLine(type.id, { pure: v })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`glass-${type.id}`}>ມີແກ້ວ (g)</Label>
                        <NumberInput
                          decimals={4}
                          id={`glass-${type.id}`}
                          className={NUM_INPUT_CLS}
                          placeholder="0.00"
                          value={current.glass}
                          onValueChange={(v) => setLine(type.id, { glass: v })}
                        />
                      </div>
                    </>
                  )}
                </div>
                <div className="num tabular-nums mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                  {split && (
                    <>
                      <span>
                        ນ້ຳໜັກເຂົ້າ Stock (OLD):{' '}
                        <b className="text-foreground">
                          {pureOk && glassOk
                            ? `${formatWeight(d(current.pure).plus(d(current.glass)))} g`
                            : '—'}
                        </b>
                      </span>
                      <span>ນ້ຳໜັກຂາດດຸ: <b className="text-foreground">{diff === null ? '—' : <Delta value={diff} />}</b></span>
                    </>
                  )}
                  <span>ຕົ້ນທຶນເຂົ້າສາງ: <b className="text-foreground">{o.gt(0) ? formatLak(cost) : '—'} ກີບ</b></span>
                  <span>ຄົງເຫຼືອຫຼັງມອບ: <b className="text-foreground">{formatWeight(remaining.minus(o))} g</b></span>
                </div>
                {check.warning && !check.message && (
                  <Alert variant="warning" className="mt-2">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{check.warning}</AlertDescription>
                  </Alert>
                )}
                {check.message && (
                  <Alert variant="destructive" className="mt-2">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{check.message}</AlertDescription>
                  </Alert>
                )}
              </fieldset>
            );
          })}
        </div>

        <div className="mt-4 space-y-1.5">
          <Label htmlFor="note-round">ໝາຍເຫດ</Label>
          <Input id="note-round" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <Alert variant="destructive" className="mt-3">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}
        <p className="mt-2 text-xs text-muted-foreground">ຮອບທີ ອອກໃຫ້ອັດຕະໂນມັດຕາມມື້ການຄ້າ · ສົ່ງໃຫ້ສາງກົດຢືນຢັນ</p>
      </Dialog>

      {/* ── ຟອມ: ຄຳຕົ້ມ (ເລືອກລາຍການ) ── */}
      <Dialog
        open={mode === 'BOILED'}
        onClose={closeForm}
        title="ມອບຄຳເຂົ້າສາງ — ຄຳຕົ້ມ"
        size="lg"
        footer={
          <>
            <div className="num tabular-nums mr-auto text-xs text-muted-foreground">
              ເລືອກ <b className="text-foreground">{picked.length}</b> ລາຍການ ·
              {' '}<b className="text-foreground">{formatWeight(pickedWeight)} g</b> ·
              {' '}ຕົ້ນທຶນ <b className="text-foreground">{formatLak(pickedPaid)} ກີບ</b>
            </div>
            <Button type="button" variant="secondary" onClick={closeForm}>ຍົກເລີກ</Button>
            <Button
              type="button"
              variant="default"
              disabled={shiftKnownClosed || picked.length === 0 || !boiledType || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'ກຳລັງສົ່ງ...' : 'ບັນທຶກການມອບ'}
            </Button>
          </>
        }
      >
        {shiftKnownClosed && (
          <Alert variant="warning" className="mb-3">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="text-xs">
              ກະລຸນາກົດ “ເປີດກະ” ຢູ່ແຖບດ້ານເທິງກ່ອນບັນທຶກການມອບຄຳ
            </AlertDescription>
          </Alert>
        )}
        <Alert variant="default" className="mb-3 bg-secondary/60">
          <Info className="h-4 w-4" />
          <AlertDescription className="text-xs">
            ເລືອກລາຍການຄຳເກົ່າທີ່ຮັບຊື້ຄືນມາ. ເລືອກໄດ້ຫຼາຍລາຍການໃນ 1 ຄັ້ງ;
            ນ້ຳໜັກ ແລະ ລາຄາ ດຶງມາຈາກລາຍການ, ແກ້ໄຂບໍ່ໄດ້.
          </AlertDescription>
        </Alert>
        {pendingFailed && <QueryErrorNotice error={pendingError} onRetry={() => void refetchPending()} />}
        <Input
          className="mb-3"
          type="search"
          aria-label="ຄົ້ນຫາລາຍການ"
          placeholder="ຄົ້ນຫາລະຫັດ ຫຼື ຊື່ລາຍການ"
          value={poolQuery}
          onChange={(e) => setPoolQuery(e.target.value)}
        />
        <div
          className="overflow-hidden rounded-lg border border-border bg-card"
          tabIndex={0}
          role="region"
          aria-label="ລາຍການຄຳເກົ່າທີ່ຍັງບໍ່ໄດ້ມອບ"
        >
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--gold)]"
                    aria-label="ເລືອກທັງໝົດ"
                    checked={poolRows.length > 0 && poolRows.every((p) => picked.includes(p.id))}
                    onChange={(e) => setPicked(e.target.checked ? poolRows.map((p) => p.id) : [])}
                  />
                </TableHead>
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ລາຍການຄຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ຈຳນວນ</TableHead>
                <TableHead className="text-right">% ຄຳ</TableHead>
                <TableHead className="text-right">ລວມເງິນທີ່ຕ້ອງຈ່າຍ (LAK)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={7}
                isError={pendingFailed}
                error={pendingError}
                isEmpty={poolRows.length === 0}
                emptyText="ບໍ່ພົບລາຍການຄຳເກົ່າທີ່ລໍຖ້າມອບ"
                onRetry={() => void refetchPending()}
              />
              {poolRows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={picked.includes(row.id) ? 'selected' : undefined}
                >
                  <TableCell>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--gold)]"
                      aria-label={`ເລືອກ ${row.code}`}
                      checked={picked.includes(row.id)}
                      onChange={(e) =>
                        setPicked((prev) =>
                          e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                        )}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.code}</TableCell>
                  <TableCell>{row.goldItem?.nameLo ?? '—'}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatWeight(row.weightG)}</TableCell>
                  <TableCell className="num tabular-nums text-right">{row.quantity}</TableCell>
                  <TableCell className="num tabular-nums text-right">
                    {row.goldPercent ? formatWeight(row.goldPercent, 2) : '—'}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right">{formatLak(row.payableAmount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="mt-4 space-y-1.5">
          <Label htmlFor="note-boiled">ໝາຍເຫດ</Label>
          <Input id="note-boiled" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <Alert variant="destructive" className="mt-3">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}
      </Dialog>

      {/* ── ລາຍລະອຽດໃບມອບຄຳ ── */}
      <Dialog
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={`ລາຍລະອຽດໃບມອບຄຳ ${detailQ.data?.code ?? ''}`}
        size="lg"
        footer={<Button type="button" variant="secondary" onClick={() => setDetailId(null)}>ປິດ</Button>}
      >
        {detailQ.isLoading && <div className="p-6 text-center text-sm text-muted-foreground">ກຳລັງໂຫຼດ...</div>}
        {detailQ.isError && <QueryErrorNotice error={detailQ.error} onRetry={() => void detailQ.refetch()} />}
        {detailQ.data && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 rounded-xl border border-border bg-secondary/40 p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">ລະຫັດ / ຮອບທີ</div>
                <div className="font-mono font-medium">
                  {detailQ.data.code} {detailQ.data.roundNo ? `(ຮອບທີ ${detailQ.data.roundNo})` : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ປະເພດຄຳ</div>
                <div className="font-medium">
                  <TypeName code={detailQ.data.goldType.code} nameLo={detailQ.data.goldType.nameLo} />
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ສະຖານະ</div>
                <Badge variant={statusBadgeVariant(detailQ.data.status)} className="mt-0.5">
                  {STATUS[detailQ.data.status]?.lo ?? detailQ.data.status}
                </Badge>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຜູ້ມອບ</div>
                <div>{detailQ.data.createdBy} ({formatDateTime(detailQ.data.createdAt)})</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຜູ້ກວດ / ຢືນຢັນ</div>
                <div>
                  {detailQ.data.approvedAt
                    ? `${detailQ.data.updatedBy ?? '—'} (${formatDateTime(detailQ.data.approvedAt)})`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຕົ້ນທຶນເຂົ້າສາງ</div>
                <div className="num tabular-nums font-medium">
                  {detailQ.data.warehouseCost ? `${formatLak(detailQ.data.warehouseCost)} ກີບ` : '—'}
                </div>
              </div>
            </div>

            {detailQ.data.goldType.code !== BOILED && (
              <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-5">
                <div>
                  <div className="text-xs text-muted-foreground">ນ້ຳໜັກອອກ</div>
                  <div className="num tabular-nums font-medium">
                    {formatWeight(detailQ.data.grossWeightG ?? detailQ.data.weightG)} g
                  </div>
                </div>
                {detailQ.data.goldType.code !== BAR && (
                  <>
                    <div>
                      <div className="text-xs text-muted-foreground">ເນື້ອລ້ວນ</div>
                      <div className="num tabular-nums">{formatWeight(detailQ.data.pureWeightG)} g</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">ມີແກ້ວ</div>
                      <div className="num tabular-nums">{formatWeight(detailQ.data.glassWeightG)} g</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">ເຂົ້າ Stock (OLD)</div>
                      <div className="num tabular-nums font-semibold text-[var(--gold-text)]">
                        {detailQ.data.pureWeightG !== null && detailQ.data.glassWeightG !== null
                          ? `${formatWeight(d(detailQ.data.pureWeightG).plus(d(detailQ.data.glassWeightG)))} g`
                          : `${formatWeight(detailQ.data.weightG)} g`}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">ຂາດດຸ</div>
                      <div className="num tabular-nums"><Delta value={shortfallOf(detailQ.data)} /></div>
                    </div>
                  </>
                )}
              </div>
            )}

            {detailQ.data.rejectReason && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">
                  ເຫດຜົນ: {detailQ.data.rejectReason}
                </AlertDescription>
              </Alert>
            )}
            {detailQ.data.note && (
              <div className="rounded-xl border border-border bg-secondary/60 p-3 text-xs">
                ໝາຍເຫດ: {detailQ.data.note}
              </div>
            )}

            {detailQ.data.items.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>ລະຫັດ Buyback</TableHead>
                      <TableHead>ລາຍການຄຳ</TableHead>
                      <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                      <TableHead className="text-right">ຈຳນວນ</TableHead>
                      <TableHead className="text-right">% ຄຳ</TableHead>
                      <TableHead className="text-right">ຕົ້ນທຶນ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailQ.data.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs">{item.buyback.code}</TableCell>
                        <TableCell>{item.buyback.goldItem?.nameLo ?? '—'}</TableCell>
                        <TableCell className="num tabular-nums text-right">{formatWeight(item.weightG)}</TableCell>
                        <TableCell className="num tabular-nums text-right">{item.quantity}</TableCell>
                        <TableCell className="num tabular-nums text-right">
                          {item.goldPercent ? formatWeight(item.goldPercent, 2) : '—'}
                        </TableCell>
                        <TableCell className="num tabular-nums text-right">{formatLak(item.payableAmount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {detailQ.data.audits && detailQ.data.audits.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-medium text-muted-foreground">ປະຫວັດການດຳເນີນການ</h4>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {detailQ.data.audits.map((a) => (
                    <li key={a.id}>
                      {formatDateTime(a.createdAt)} · <b className="text-foreground">{a.actor?.fullName ?? '—'}</b> · {a.summary ?? a.action}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* ── ແກ້ໄຂໃບມອບຄຳ (PENDING) ── */}
      <Dialog
        open={Boolean(editingId)}
        onClose={closeEdit}
        title={`ແກ້ໄຂໃບມອບຄຳ ${editingDetail?.code ?? ''}`}
        size="lg"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeEdit}>ຍົກເລີກ</Button>
            <Button
              type="button"
              variant="default"
              disabled={!editingDetail || !editCheck.ready || updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
            >
              {updateMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການແກ້ໄຂ'}
            </Button>
          </>
        }
      >
        {detailQ.isLoading && <div className="p-6 text-center text-sm text-muted-foreground">ກຳລັງໂຫຼດ...</div>}
        {detailQ.isError && <QueryErrorNotice error={detailQ.error} onRetry={() => void detailQ.refetch()} />}
        {editingDetail && editingDetail.goldType.code !== BOILED && (
          <div className="space-y-4">
            <div className="text-sm font-medium">
              <TypeName code={editingDetail.goldType.code} nameLo={editingDetail.goldType.nameLo} />
            </div>
            <div className={`grid gap-3 ${editingDetail.goldType.code !== BAR ? 'sm:grid-cols-3' : 'sm:grid-cols-1'}`}>
              <div className="space-y-1.5">
                <Label htmlFor="edit-out">
                  {editingDetail.goldType.code !== BAR ? 'ນ້ຳໜັກລວມອອກ (g)' : 'ນ້ຳໜັກ (g)'}
                </Label>
                <NumberInput
                  decimals={4}
                  id="edit-out"
                  className={NUM_INPUT_CLS}
                  value={editOut}
                  onValueChange={setEditOut}
                />
              </div>
              {editingDetail.goldType.code !== BAR && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-pure">ເນື້ອລ້ວນ (g)</Label>
                    <NumberInput
                      decimals={4}
                      id="edit-pure"
                      className={NUM_INPUT_CLS}
                      value={editPure}
                      onValueChange={setEditPure}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-glass">ມີແກ້ວ (g)</Label>
                    <NumberInput
                      decimals={4}
                      id="edit-glass"
                      className={NUM_INPUT_CLS}
                      value={editGlass}
                      onValueChange={setEditGlass}
                    />
                  </div>
                </>
              )}
            </div>
            {editingDetail.goldType.code !== BAR && (
              <div className="text-xs text-muted-foreground">
                ນ້ຳໜັກເຂົ້າ Stock (OLD):{' '}
                <b className="num tabular-nums text-foreground">
                  {isCompleteDecimal(editPure) && isCompleteDecimal(editGlass)
                    ? `${formatWeight(d(editPure).plus(d(editGlass)))} g`
                    : '—'}
                </b>
              </div>
            )}
            {editCheck.warning && !editCheck.message && (
              <Alert variant="warning">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription className="text-xs">{editCheck.warning}</AlertDescription>
              </Alert>
            )}
            {editCheck.message && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{editCheck.message}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="edit-note">ໝາຍເຫດ</Label>
              <Input id="edit-note" value={editNote} onChange={(e) => setEditNote(e.target.value)} />
            </div>
          </div>
        )}
        {editingDetail && editingDetail.goldType.code === BOILED && (
          <div className="space-y-3">
            {pendingFailed && <QueryErrorNotice error={pendingError} onRetry={() => void refetchPending()} />}
            <Input
              type="search"
              aria-label="ຄົ້ນຫາລາຍການ"
              placeholder="ຄົ້ນຫາລະຫັດ ຫຼື ຊື່ລາຍການ"
              value={editPoolQuery}
              onChange={(e) => setEditPoolQuery(e.target.value)}
            />
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10" />
                    <TableHead>ລະຫັດລາຍການ</TableHead>
                    <TableHead>ລາຍການຄຳ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                    <TableHead className="text-right">ລວມເງິນທີ່ຕ້ອງຈ່າຍ (LAK)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEditPool.map((item) => (
                    <TableRow
                      key={item.id}
                      data-state={editPicked.includes(item.id) ? 'selected' : undefined}
                    >
                      <TableCell>
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--gold)]"
                          checked={editPicked.includes(item.id)}
                          onChange={(e) =>
                            setEditPicked((prev) =>
                              e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                            )}
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.code}</TableCell>
                      <TableCell>{item.goldItem?.nameLo ?? '—'}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(item.weightG)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatLak(item.payableAmount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-boiled-note">ໝາຍເຫດ</Label>
              <Input
                id="edit-boiled-note"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
              />
            </div>
          </div>
        )}
        {editError && (
          <Alert variant="destructive" className="mt-3">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-xs">{editError}</AlertDescription>
          </Alert>
        )}
      </Dialog>

      {/* ── ຢືນຢັນຍົກເລີກ ── */}
      <Dialog
        open={Boolean(cancellingRow)}
        onClose={() => setCancellingRow(null)}
        title={`ຍົກເລີກໃບມອບຄຳ ${cancellingRow?.code ?? ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setCancellingRow(null)}>ປິດ</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted-foreground">
          ລາຍການຄຳຕົ້ມທີ່ຢູ່ໃນໃບນີ້ຈະກັບຄືນເຂົ້າຄິວລໍຖ້າມອບເພື່ອໃຫ້ມອບໃໝ່ໄດ້.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="cancel-reason">ເຫດຜົນ (ຖ້າມີ)</Label>
          <Input
            id="cancel-reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="ເຊັ່ນ ຄีย์ນ້ຳໜັກຜິດ"
          />
        </div>
      </Dialog>

      {/* ── ຢືນຢັນລຶບ ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => setDeletingRow(null)}
        title={`ລຶບໃບມອບຄຳ ${deletingRow?.code ?? ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setDeletingRow(null)}>ຍົກເລີກ</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          ຕ້ອງການລຶບໃບມອບຄຳ <b className="text-foreground">{deletingRow?.code}</b> ຫຼື ບໍ່?
        </p>
      </Dialog>

      {/* ── ຕົວຢ່າງໃບພິມ ── */}
      <PrintSheet open={preview} onClose={() => setPreview(false)}>
        <div className="sheet-head">
          <div>
            <h2>ໃບມອບຄຳເຂົ້າສາງຄຳເກົ່າ</h2>
            <div className="text-xs">ຮ້ານຄຳພູວົງ · KHAMPHOUVONG</div>
          </div>
          <div className="text-right text-xs">
            ຊ່ວງວັນທີ: <b>{formatDate(dlFrom)}{multiDay ? ` – ${formatDate(dlTo)}` : ''}</b>
            <br />
            ພິມເມື່ອ: {formatDateTime(new Date())}
          </div>
        </div>
        <h3>1. ຕາຕະລາງມອບຄຳເຂົ້າສາງ ຄຳດີ, ຄຳຫຍຸບ, ຄຳແທ່ງ</h3>
        {rounds.length > 0
          ? <RoundTable rounds={rounds} multiDay={multiDay} isError={false} error={null} onRetry={() => {}} />
          : <p className="text-xs">ບໍ່ມີລາຍການ</p>}
        <h3>2. ຕາຕະລາງມອບຄຳເຂົ້າສາງ ຄຳຕົ້ມ</h3>
        {boils.length > 0
          ? <BoilTable boils={boils} multiDay={multiDay} isError={false} error={null} onRetry={() => {}} />
          : <p className="text-xs">ບໍ່ມີລາຍການ</p>}
        <div className="sheet-sign">
          <div>ຜູ້ມອບ</div>
          <div>ຜູ້ຮັບ (ສາງຄຳ)</div>
          <div>ຜູ້ກວດກາ</div>
        </div>
      </PrintSheet>
    </div>
  );
}

/** ຫ້າຖັນຂອງປະເພດທີ່ແຍກ ເນື້ອລ້ວນ / ມີແກ້ວ; ແທ່ງ ໃຊ້ສອງຖັນ. */
function SplitCells({ row }: { row: HandoverRow | undefined }) {
  if (!row) {
    return (
      <>
        <TableCell className="border-l border-border text-right text-muted-foreground">—</TableCell>
        <TableCell className="text-right text-muted-foreground">—</TableCell>
        <TableCell className="text-right text-muted-foreground">—</TableCell>
        <TableCell className="text-right text-muted-foreground">—</TableCell>
        <TableCell className="text-right text-muted-foreground">—</TableCell>
      </>
    );
  }
  return (
    <>
      <TableCell className="num tabular-nums border-l border-border text-right">
        {formatWeight(row.grossWeightG ?? row.weightG)}
      </TableCell>
      <TableCell className="num tabular-nums text-right">{formatWeight(row.pureWeightG)}</TableCell>
      <TableCell className="num tabular-nums text-right">{formatWeight(row.glassWeightG)}</TableCell>
      <TableCell className="num tabular-nums text-right"><Delta value={shortfallOf(row)} /></TableCell>
      <TableCell className="num tabular-nums text-right">
        {row.warehouseCost ? formatLak(row.warehouseCost) : '—'}
      </TableCell>
    </>
  );
}

function RoundTable({
  rounds,
  multiDay,
  isError,
  error,
  onRetry,
}: {
  rounds: RoundRow[];
  multiDay: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const totals = (code: string) => {
    const rows = rounds.map((r) => r.byType[code]).filter(Boolean) as HandoverRow[];
    return {
      out: sumDec(rows.map((r) => r.grossWeightG ?? r.weightG)),
      pure: sumDec(rows.map((r) => r.pureWeightG)),
      glass: sumDec(rows.map((r) => r.glassWeightG)),
      diff: rows.reduce((acc, r) => acc.plus(shortfallOf(r)), dec(0)),
      cost: sumDec(rows.map((r) => r.warehouseCost)),
    };
  };
  const good = totals('GOOD');
  const hump = totals('HUMP');
  const bar = totals('BAR');

  return (
    <div tabIndex={0} role="region" aria-label="ຕາຕະລາງມອບຄຳ ຄຳດີ ຄຳຫຍຸບ ຄຳແທ່ງ">
      <Table className="table">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead rowSpan={2} className="align-bottom">ລຳດັບ</TableHead>
            <TableHead colSpan={5} className="border-l border-border text-center">ຄຳດີ</TableHead>
            <TableHead colSpan={5} className="border-l border-border text-center">ຄຳຫຍຸບ</TableHead>
            <TableHead colSpan={2} className="border-l border-border text-center">ຄຳແທ່ງ</TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            <TableHead className="border-l border-border text-right">ນ້ຳໜັກລວມອອກ</TableHead>
            <TableHead className="text-right">ເນື້ອລ້ວນ</TableHead>
            <TableHead className="text-right">ມີແກ້ວ</TableHead>
            <TableHead className="text-right">ຂາດດຸ</TableHead>
            <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</TableHead>
            <TableHead className="border-l border-border text-right">ນ້ຳໜັກລວມອອກ</TableHead>
            <TableHead className="text-right">ເນື້ອລ້ວນ</TableHead>
            <TableHead className="text-right">ມີແກ້ວ</TableHead>
            <TableHead className="text-right">ຂາດດຸ</TableHead>
            <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</TableHead>
            <TableHead className="border-l border-border text-right">ນ້ຳໜັກ</TableHead>
            <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableStateRow
            colSpan={13}
            isError={isError}
            error={error}
            isEmpty={rounds.length === 0}
            emptyText="ບໍ່ມີການມອບຄຳໃນຊ່ວງວັນທີນີ້"
            onRetry={onRetry}
          />
          {rounds.map((round) => (
            <TableRow key={round.key}>
              <TableCell className="whitespace-nowrap font-medium">
                ຮອບທີ {round.roundNo}
                {multiDay && (
                  <>
                    <br />
                    <span className="text-xs text-muted-foreground">{formatDate(round.date)}</span>
                  </>
                )}
              </TableCell>
              <SplitCells row={round.byType.GOOD} />
              <SplitCells row={round.byType.HUMP} />
              {round.byType.BAR ? (
                <>
                  <TableCell className="num tabular-nums border-l border-border text-right">
                    {formatWeight(round.byType.BAR.grossWeightG ?? round.byType.BAR.weightG)}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right">
                    {round.byType.BAR.warehouseCost ? formatLak(round.byType.BAR.warehouseCost) : '—'}
                  </TableCell>
                </>
              ) : (
                <>
                  <TableCell className="border-l border-border text-right text-muted-foreground">—</TableCell>
                  <TableCell className="text-right text-muted-foreground">—</TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
        {rounds.length > 0 && (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className="font-semibold">ລວມ</TableCell>
              {[good, hump].map((t, i) => (
                <Fragment key={i}>
                  <TableCell className="num tabular-nums border-l border-border text-right font-semibold">
                    {formatWeight(t.out)}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold">{formatWeight(t.pure)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold">{formatWeight(t.glass)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold"><Delta value={t.diff} /></TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold">{formatLak(t.cost)}</TableCell>
                </Fragment>
              ))}
              <TableCell className="num tabular-nums border-l border-border text-right font-semibold">
                {formatWeight(bar.out)}
              </TableCell>
              <TableCell className="num tabular-nums text-right font-semibold">{formatLak(bar.cost)}</TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}

function BoilTable({
  boils,
  multiDay,
  isError,
  error,
  onRetry,
}: {
  boils: BoilRow[];
  multiDay: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div tabIndex={0} role="region" aria-label="ຕາຕະລາງມອບຄຳ ຄຳຕົ້ມ">
      <Table className="table">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>ລະຫັດລາຍການ</TableHead>
            <TableHead>ລາຍການຄຳ</TableHead>
            <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
            <TableHead className="text-right">ຈຳນວນ</TableHead>
            <TableHead className="text-right">% ຄຳ</TableHead>
            <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ (ກີບ)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableStateRow
            colSpan={6}
            isError={isError}
            error={error}
            isEmpty={boils.length === 0}
            emptyText="ບໍ່ມີການມອບຄຳຕົ້ມໃນຊ່ວງວັນທີນີ້"
            onRetry={onRetry}
          />
          {boils.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-mono text-xs">
                {row.code}
                {multiDay && (
                  <>
                    <br />
                    <span className="font-sans text-xs text-muted-foreground">ມອບ {formatDate(row.date)}</span>
                  </>
                )}
              </TableCell>
              <TableCell>{row.nameLo}</TableCell>
              <TableCell className="num tabular-nums text-right">{formatWeight(row.weightG)}</TableCell>
              <TableCell className="num tabular-nums text-right">{row.quantity}</TableCell>
              <TableCell className="num tabular-nums text-right">
                {row.goldPercent ? formatWeight(row.goldPercent, 2) : '—'}
              </TableCell>
              <TableCell className="num tabular-nums text-right">{formatLak(row.cost)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        {boils.length > 0 && (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={2} className="font-semibold">ລວມ</TableCell>
              <TableCell className="num tabular-nums text-right font-semibold">
                {formatWeight(sumDec(boils.map((b) => b.weightG)))}
              </TableCell>
              <TableCell className="num tabular-nums text-right font-semibold">
                {boils.reduce((acc, b) => acc + b.quantity, 0)}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">—</TableCell>
              <TableCell className="num tabular-nums text-right font-semibold">
                {formatLak(sumDec(boils.map((b) => b.cost)))}
              </TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
