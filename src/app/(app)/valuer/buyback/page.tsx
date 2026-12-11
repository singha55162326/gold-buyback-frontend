'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency, gramsToBaht, localDateString } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import {
  Check,
  ChevronDown,
  Droplets,
  Eye,
  Pencil,
  Phone,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHistoryRange } from '@/components/date-range';
import { MultiPayment, calcTotalLak, newPaymentLines, paymentPayload, useInsufficientFundsError } from '@/components/multi-payment';
import type { PaymentLine, Rates } from '@/components/multi-payment';
import { GoldItemIdCombobox } from '@/components/gold-item-combobox';
import { Pagination, usePagination } from '@/components/pagination';
import { OrderFilterBar, useOrderSearchFilter } from '@/components/order-filter-bar';
import { BuybackTimeline, type BuybackAuditItem } from '@/components/buyback-timeline';
import { Dialog } from '@/components/dialog';
import { PrintSheet } from '@/components/print-sheet';
import { useRealtimeInvalidate } from '@/lib/realtime';

interface GoldType { id: string; code: string; nameLo: string }
interface GoldItem { id: string; code?: string; nameLo: string }
interface BankAccount { id: string; code: string; nameLo: string }
interface Shift { id: string; status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED' }

interface PreviewLine {
  goldTypeId: string;
  goldTypeNameLo: string;
  goldItemId: string | null;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  shopBuybackPrice: string;
  deduction: string;
  payableAmount: string;
  branch: string;
}

interface Preview {
  snapshotId: string;
  goldTypeCode: string;
  kind: string;
  shopBuybackPrice: string;
  deduction: string;
  /** ຍອດລວມທັງບິນ. */
  payableAmount: string;
  branch: string;
  totalWeightG: string;
  totalQuantity: number;
  lines: PreviewLine[];
}

/** ແຖວລາຍການຄຳໃນຟອມ. */
interface FormLine {
  goldTypeId: string;
  goldItemId: string;
  weightG: string;
  quantity: string;
  goldPercent: string;
  deduction: string;
}

const emptyLine = (goldTypeId = ''): FormLine => ({
  goldTypeId, goldItemId: '', weightG: '', quantity: '1', goldPercent: '', deduction: '',
});

/** ຈຳນວນທີ່ພິມຍັງບໍ່ຄົບ ນັບເປັນ 1. */
const qty = (value: string) => Math.max(1, Math.trunc(Number(value) || 0) || 1);

interface BuybackPayment {
  id: string; method: 'CASH' | 'BANK'; bankAccountId?: string | null; currency: string;
  amount: string; amountLak: string; changeLak: string;
  bankAccount?: { nameLo: string } | null;
}

/** ສົດ / ໂອນ ເປັນສອງຊ່ອງທາງແຍກກັນ, ສະນັ້ນ ປະຫວັດກໍບອກແຍກ. */
const METHOD_LABEL: Record<BuybackPayment['method'], string> = {
  CASH: 'ເງິນສົດ',
  BANK: 'ໂອນ',
};

type BuybackStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

interface BuybackLineRow {
  id: string;
  goldTypeId?: string;
  goldItemId?: string | null;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  shopBuybackPrice: string;
  deduction: string;
  payableAmount: string;
  branch?: string | null;
  goldType: { nameLo: string };
  goldItem: { nameLo: string } | null;
}

interface BuybackRow {
  id: string;
  code: string;
  source: 'KPV' | 'OTHER_SHOP';
  goldTypeId?: string;
  goldItemId?: string | null;
  goldPercent: string | null;
  paidAmount?: string;
  outstandingAmount: string;
  rejectReason?: string | null;
  approvedAt?: string | null;
  confirmedAt?: string | null;
  createdById?: string;
  createdBy?: string;
  updatedBy: string;
  payments: BuybackPayment[];
  goldItem: { nameLo: string } | null;
  /** ລາຍການຄຳໃນບິນ — ບິນດຽວມີໄດ້ຫຼາຍແຖວ. */
  lines?: BuybackLineRow[];
  status: BuybackStatus;
  weightG: string;
  quantity: number;
  payableAmount: string;
  createdAt: string;
  customer: { phone: string };
  goldType: { nameLo: string };
}

interface BuybackDetail extends BuybackRow {
  audits?: BuybackAuditItem[];
}

const STATUS_LABEL: Record<BuybackStatus, { lo: string }> = {
  DRAFT: { lo: 'ຮ່າງ' },
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ — ລໍຖ້າຢືນຢັນ' },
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

interface FilterOption<T extends string = string> {
  value: T;
  labelLo: string;
  dotColor: string;
}

type BuybackStatusFilter = '' | 'PENDING_ACTION' | BuybackStatus;

const BUYBACK_STATUS_FILTER_OPTIONS: FilterOption<BuybackStatusFilter>[] = [
  { value: '', labelLo: 'ທຸກສະຖານະ (ລວມລາຍການຄ້າງ)', dotColor: 'var(--gold)' },
  { value: 'PENDING_ACTION', labelLo: 'ສະເພາະວຽກຄ້າງ (ຍັງບໍ່ສຳເລັດ)', dotColor: 'var(--warning-dot)' },
  { value: 'PENDING', labelLo: 'ລໍຖ້າອະນຸມັດ', dotColor: 'var(--warning-dot)' },
  { value: 'APPROVED', labelLo: 'ອະນຸມັດແລ້ວ', dotColor: 'var(--gold)' },
  { value: 'COMPLETED', labelLo: 'ສຳເລັດ', dotColor: 'var(--success-dot)' },
  { value: 'REJECTED', labelLo: 'ປະຕິເສດ', dotColor: 'var(--danger-dot)' },
  { value: 'CANCELLED', labelLo: 'ຍົກເລີກ', dotColor: 'var(--muted)' },
];

function isPendingBuyback(row: BuybackRow): boolean {
  if (row.status === 'REJECTED' || row.status === 'CANCELLED') return false;
  if (row.status !== 'COMPLETED') return true;
  return Number(row.outstandingAmount) > 0.0001;
}

const BUYBACK_SOURCE_FILTER_OPTIONS: FilterOption<'' | 'KPV' | 'OTHER_SHOP'>[] = [
  { value: '', labelLo: 'ທຸກແຫຼ່ງຄຳ', dotColor: 'var(--gold)' },
  { value: 'KPV', labelLo: 'ຄຳຮ້ານ KPV', dotColor: 'var(--gold)' },
  { value: 'OTHER_SHOP', labelLo: 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)', dotColor: 'var(--warning-dot)' },
];

const REALTIME_KEYS = ['buyback', 'cash', 'notifications'] as const;

const isLineReady = (l: FormLine, isBoiled: boolean) => {
  if (!l.goldTypeId || !l.weightG.trim() || !(Number(l.weightG) > 0)) return false;
  if (isBoiled) {
    const pct = Number(l.goldPercent);
    if (!l.goldPercent.trim() || !Number.isFinite(pct) || pct <= 0 || pct > 100) return false;
  }
  return true;
};

/** ຄຳຮ້ານ KPV ປະເພດຄຳດີ (GOOD) ຫຼື ຄຳຫຍຸບ (HUMP) ຕ້ອງລະບຸລາຍການສິນຄ້າກ່ອນບັນທຶກ. */
const requiresGoldItem = (goldTypeCode: string | undefined, isBoiled: boolean) =>
  !isBoiled && (goldTypeCode === 'GOOD' || goldTypeCode === 'HUMP');

const isLineSubmittable = (
  l: FormLine,
  isBoiled: boolean,
  goldTypeCode: string | undefined,
) => isLineReady(l, isBoiled) && (!requiresGoldItem(goldTypeCode, isBoiled) || Boolean(l.goldItemId.trim()));

/**
 * TOR §5.1 — Buyback (ການຊື້ຄຳຄືນ).
 *
 * The preview comes from the API rather than being recomputed here: §5.1
 * depends on lookup tables and the live price snapshot, so the server is the
 * only place that can price it correctly. The response carries which branch
 * of the formula was taken, which is shown to the valuer.
 */
export default function BuybackPage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);

  // The history is the landing view; the form opens on demand.
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const toast = useToast();
  const user = getStoredUser();
  const canConfirm = user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [phone, setPhone] = useState('');
  const [source, setSource] = useState<'KPV' | 'OTHER_SHOP'>('KPV');
  // ບິນດຽວ Add ລາຍການຄຳໄດ້ຫຼາຍແຖວ (TOR §5.1 ຕາມທີ່ລູກຄ້າແຈ້ງ).
  const [lines, setLines] = useState<FormLine[]>([emptyLine()]);
  const linesListRef = useRef<HTMLDivElement | null>(null);
  const scrollToBottomRef = useRef(false);
  const setLine = (i: number, patch: Partial<FormLine>) =>
    setLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const handleAddLine = () => {
    scrollToBottomRef.current = true;
    setLines((p) => [...p, emptyLine(isBoiled && boiledGoldType ? boiledGoldType.id : '')]);
  };
  // ສົດ ແລະ ໂອນ ແຍກແຖວກັນ: one buyback may be paid part cash, part transfer,
  // and each leg carries its own currency and rate.
  const [payments, setPayments] = useState<PaymentLine[]>(newPaymentLines);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [viewingRow, setViewingRow] = useState<BuybackRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  // History filters
  const [statusFilter, setStatusFilter] = useState<BuybackStatusFilter>('');
  const [sourceFilter, setSourceFilter] = useState<string>('');
  const searchFilter = useOrderSearchFilter();

  // Action dialogs
  const [confirmingRow, setConfirmingRow] = useState<BuybackRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<BuybackRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deletingRow, setDeletingRow] = useState<BuybackRow | null>(null);
  const [settlingRow, setSettlingRow] = useState<BuybackRow | null>(null);
  const [settlePayments, setSettlePayments] = useState<PaymentLine[]>(newPaymentLines);
  const [printingRow, setPrintingRow] = useState<BuybackRow | null>(null);

  const { data: shift } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  const { data: goldTypes = [], isError: goldTypesFailed, error: goldTypesError, refetch: refetchGoldTypes } = useQuery({
    queryKey: ['catalog', 'gold-types'],
    queryFn: () => api.get<GoldType[]>('/catalog/gold-types?stockOnly=true'),
  });
  const { data: goldItems = [], isLoading: goldItemsLoading, isError: goldItemsFailed, error: goldItemsError, refetch: refetchGoldItems } = useQuery({
    queryKey: ['catalog', 'gold-items'],
    queryFn: () => api.get<GoldItem[]>('/catalog/gold-items'),
  });
  // ຄຳດີ (GOOD) ຫຼື ຄຳຫຍຸບ (HUMP) ບໍ່ໃຫ້ເລືອກ "ຄຳແທ່ງ" ໃນຊ່ອງລາຍການສິນຄ້າ.
  const jewelryGoldItems = useMemo(
    () => goldItems.filter((item) => item.code !== 'GOLD_BAR'),
    [goldItems],
  );
  const { data: rates } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
  });
  const { isError: banksFailed, error: banksError, refetch: refetchBanks } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<BankAccount[]>('/catalog/bank-accounts'),
  });

  const serverStatusParam =
    statusFilter && statusFilter !== 'PENDING_ACTION' ? statusFilter : undefined;

  const historyParams = useMemo(
    () => ({
      ...(serverStatusParam ? { status: serverStatusParam } : {}),
      ...(sourceFilter ? { source: sourceFilter } : {}),
      ...(searchFilter.debouncedSearch ? { search: searchFilter.debouncedSearch } : {}),
    }),
    [serverStatusParam, sourceFilter, searchFilter.debouncedSearch],
  );

  // ຄ່າເລີ່ມຕົ້ນ = ມື້ນີ້ (ລວມລາຍການທີ່ຍັງຄ້າງຂ້າມມື້); the range is widened from the filter strip.
  const history = useHistoryRange<BuybackRow>(['buyback'], '/buyback', { params: historyParams });
  const rows = history.rows;
  const rowsFailed = history.isError;
  const rowsError = history.error;
  const refetchRows = history.refetch;

  const carryOverCount = useMemo(
    () =>
      rows.filter((row) => {
        const createdDay = localDateString(row.createdAt);
        return Boolean(createdDay && history.from && createdDay < history.from && isPendingBuyback(row));
      }).length,
    [rows, history.from],
  );

  const { data: viewedDetail, isFetching: detailLoading } = useQuery({
    queryKey: ['buyback', 'detail', viewingRow?.id],
    queryFn: () => api.get<BuybackDetail>(`/buyback/${viewingRow!.id}`),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter === 'PENDING_ACTION') {
        if (!isPendingBuyback(row)) return false;
      } else if (statusFilter && row.status !== statusFilter) {
        return false;
      }
      if (sourceFilter && row.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.customer.phone.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, sourceFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const isBoiled = source === 'OTHER_SHOP';
  const boiledGoldType = useMemo(
    () => goldTypes.find((t) => t.code === 'BOILED'),
    [goldTypes],
  );
  const selectableGoldTypes = useMemo(() => {
    if (isBoiled) return boiledGoldType ? [boiledGoldType] : goldTypes;
    return goldTypes.filter((t) => t.code !== 'BOILED');
  }, [isBoiled, boiledGoldType, goldTypes]);

  // ຖ້າເລືອກ "ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)" ແລະ ໂຫຼດປະເພດຄຳແລ້ວ, ຕັ້ງຄ່າ BOILED ໃຫ້ອັດຕະໂນມັດ.
  useEffect(() => {
    if (!isBoiled || !boiledGoldType) return;
    setLines((prev) =>
      prev.some((l) => l.goldTypeId !== boiledGoldType.id)
        ? prev.map((l) => ({ ...l, goldTypeId: boiledGoldType.id, deduction: '' }))
        : prev,
    );
  }, [isBoiled, boiledGoldType]);

  // ເມື່ອກົດເພີ່ມແຖວຄຳ (> 1 ລາຍການ), ເລື່ອນລາຍການໄປທີ່ແຖວໃໝ່ອັດຕະໂນມັດ.
  useEffect(() => {
    if (!scrollToBottomRef.current) return;
    scrollToBottomRef.current = false;
    const container = linesListRef.current;
    if (!container) return;
    requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      const lastIndex = lines.length - 1;
      const targetId = isBoiled && boiledGoldType ? `line-weight-${lastIndex}` : `line-type-${lastIndex}`;
      document.getElementById(targetId)?.focus({ preventScroll: true });
    });
  }, [lines.length, isBoiled, boiledGoldType]);

  const handleSourceChange = (next: 'KPV' | 'OTHER_SHOP') => {
    setSource(next);
    if (next === 'OTHER_SHOP') {
      setLines((prev) =>
        prev.map((l) => ({
          ...l,
          goldTypeId: boiledGoldType?.id ?? l.goldTypeId,
          weightG: l.weightG.replace(/^(\d+\.\d{2})\d+$/, '$1'),
          deduction: '',
        })),
      );
    } else {
      setLines((prev) =>
        prev.map((l) => ({
          ...l,
          goldTypeId: boiledGoldType && l.goldTypeId === boiledGoldType.id ? '' : l.goldTypeId,
          goldPercent: '',
          deduction: '',
        })),
      );
    }
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setPhone('');
    setSource('KPV');
    setLines([emptyLine()]);
    setPayments(newPaymentLines());
    setPreview(null);
    setError(null);
  };

  const startEdit = (row: BuybackRow) => {
    const nextSource = row.source;
    const rowLines = row.lines?.length
      ? row.lines.map((l) => ({
          goldTypeId: l.goldTypeId ?? row.goldTypeId ?? '',
          goldItemId: l.goldItemId ?? '',
          weightG: String(Number(l.weightG)),
          quantity: String(l.quantity),
          goldPercent: l.goldPercent ? String(Number(l.goldPercent)) : '',
          deduction: '',
        }))
      : [
          {
            goldTypeId: row.goldTypeId ?? '',
            goldItemId: row.goldItemId ?? '',
            weightG: String(Number(row.weightG)),
            quantity: String(row.quantity),
            goldPercent: row.goldPercent ? String(Number(row.goldPercent)) : '',
            deduction: '',
          },
        ];

    const rowPayments: PaymentLine[] = row.payments?.length
      ? row.payments.map((p) => ({
          method: p.method,
          bankAccountId: p.bankAccountId ?? undefined,
          currency: p.currency as PaymentLine['currency'],
          amount: String(Number(p.amount)),
        }))
      : newPaymentLines();

    setEditingId(row.id);
    setPhone(row.customer.phone);
    setSource(nextSource);
    setLines(rowLines);
    setPayments(rowPayments);
    setError(null);
    setShowForm(true);
  };

  const openCreateForm = () => {
    setEditingId(null);
    setPhone('');
    setSource('KPV');
    setLines([emptyLine()]);
    setPayments(newPaymentLines());
    setPreview(null);
    setError(null);
    setShowForm(true);
  };

  const goldTypeCodeOf = (goldTypeId: string) =>
    goldTypes.find((t) => t.id === goldTypeId)?.code;

  /** ແຖວທີ່ພ້ອມຄິດລາຄາ preview ພ້ອມ mapping ກັບ index ໃນຟອມ. */
  const readyEntries = lines
    .map((l, idx) => ({ l, idx }))
    .filter(({ l }) => isLineReady(l, isBoiled));
  const readyLines = readyEntries.map(({ l }) => {
    const isBarLine = goldTypeCodeOf(l.goldTypeId) === 'BAR';
    return {
      goldTypeId: l.goldTypeId,
      goldItemId: isBarLine ? undefined : l.goldItemId || undefined,
      weightG: l.weightG.trim(),
      quantity: qty(l.quantity),
      goldPercent: l.goldPercent.trim() || undefined,
    };
  });
  const previewIndexByFormLine = new Map<number, number>(
    readyEntries.map((entry, previewIdx) => [entry.idx, previewIdx]),
  );
  const submittableCount = lines.filter((l) =>
    isLineSubmittable(l, isBoiled, goldTypeCodeOf(l.goldTypeId)),
  ).length;
  const allLinesValid = lines.length > 0 && submittableCount === lines.length;
  const linesKey = JSON.stringify(readyLines);

  /* Re-price whenever the inputs change. */
  useEffect(() => {
    const payloadLines = JSON.parse(linesKey) as typeof readyLines;
    if (payloadLines.length === 0) {
      setPreview(null);
      setIsPreviewing(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setIsPreviewing(true);
    const timer = setTimeout(() => {
      api
        .post<Preview>('/buyback/preview', { source, lines: payloadLines })
        .then((result) => {
          if (!cancelled) {
            setPreview(result);
            setIsPreviewing(false);
            setError(null);
          }
        })
        .catch((e) => {
          if (!cancelled) {
            setPreview(null);
            setIsPreviewing(false);
            setError(e instanceof ApiError ? e.message : null);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, linesKey]);

  const invalidateAfterMutation = (includeLedgerAndCash = false) => {
    void queryClient.invalidateQueries({ queryKey: ['buyback'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedgerAndCash) {
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
    }
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = {
        phone,
        source,
        lines: readyLines,
        payments: paymentPayload(payments),
      };
      return editingId
        ? api.patch(`/buyback/${editingId}`, body)
        : api.post('/buyback', body);
    },
    onSuccess: () => {
      resetForm();
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidateAfterMutation(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => api.post(`/buyback/${id}/confirm`),
    onSuccess: () => {
      setConfirmingRow(null);
      setError(null);
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidateAfterMutation(true);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຢືນຢັນບໍ່ສຳເລັດ';
      setConfirmingRow(null);
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.post(`/buyback/${id}/cancel`, { reason: reason?.trim() || undefined }),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidateAfterMutation(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/buyback/${id}`),
    onSuccess: () => {
      setDeletingRow(null);
      setError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidateAfterMutation(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      setDeletingRow(null);
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const settleMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/buyback/${id}/payments`, { payments: paymentPayload(settlePayments) }),
    onSuccess: () => {
      setSettlingRow(null);
      setSettlePayments(newPaymentLines());
      setError(null);
      toast.success('ຊຳລະຍອດຄ້າງຈ່າຍສຳເລັດ');
      invalidateAfterMutation(true);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຊຳລະບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  // ແຕ່ລະແຖວຈ່າຍຕ້ອງຄົບ: ແຖວໂອນ ຕ້ອງເລືອກທະນາຄານ ກ່ອນບັນທຶກໄດ້.
  // ບໍ່ຕ້ອງກວດຍອດ ກະເປົ໋າເງິນສົດ (To Day) / Module Bank ຢູ່ໜ້າສ້າງ Buyback ເພາະ Payment ເປັນຜູ້ຕັດສິນໃຈອະນຸມັດ.
  const paymentLines = paymentPayload(payments);
  const bankLegReady = paymentLines.every((l) => l.method !== 'BANK' || Boolean(l.bankAccountId));
  const settlePaymentLines = paymentPayload(settlePayments);
  const settleBankReady = settlePaymentLines.every(
    (l) => l.method !== 'BANK' || Boolean(l.bankAccountId),
  );
  const settleInsufficientError = useInsufficientFundsError(
    settlePayments,
    Boolean(settlingRow && settlingRow.status === 'COMPLETED'),
    'ຊຳລະຄ້າງ Buyback',
    'wallet',
  );

  const lakLegsTotal = paymentLines
    .filter((l) => l.currency === 'LAK')
    .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const totalPaymentLak = calcTotalLak(payments, rates, 'out');
  const foreignLakTotal = totalPaymentLak - lakLegsTotal;
  const lakExceedsPayable = Boolean(
    preview && lakLegsTotal > Number(preview.payableAmount) + 0.0001,
  );
  const totalExceedsPayable = Boolean(
    preview && totalPaymentLak > Number(preview.payableAmount) + 0.0001,
  );
  const mixedLakOverpay = Boolean(
    preview && lakLegsTotal > 0 && foreignLakTotal >= Number(preview.payableAmount) - 0.0001,
  );

  const settleTotalLak = calcTotalLak(settlePayments, rates, 'out');
  const settleLakTotal = settlePaymentLines
    .filter((l) => l.currency === 'LAK')
    .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const settleForeignLak = settleTotalLak - settleLakTotal;
  const settleExceedsOutstanding = Boolean(
    settlingRow &&
      (settleTotalLak > Number(settlingRow.outstandingAmount) + 0.0001 ||
        (settleLakTotal > 0 && settleForeignLak >= Number(settlingRow.outstandingAmount) - 0.0001)),
  );

  const phoneValid = /^\d{8}$/.test(phone);
  const paymentReady =
    paymentLines.length > 0 &&
    bankLegReady &&
    !lakExceedsPayable &&
    !totalExceedsPayable &&
    !mixedLakOverpay;
  const canSave =
    hasOpenShift &&
    phoneValid &&
    allLinesValid &&
    readyLines.length === lines.length &&
    preview !== null &&
    Number(preview.payableAmount) > 0 &&
    paymentReady;

  const canManageRow = (row: BuybackRow) =>
    user?.role === 'ADMIN' || user?.role === 'MANAGER' || !row.createdById || row.createdById === user?.id;

  const viewingDetail: BuybackDetail | null = viewingRow
    ? (viewedDetail && viewedDetail.id === viewingRow.id ? viewedDetail : viewingRow)
    : null;

  return (
    <div className="space-y-6">
      <PageHead
        title="Buyback — ການຊື້ຄຳຄືນ"
        subtitle="ຄຳຮ້ານ KPV ແລະ ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ) — ສ້າງລາຍການສົ່ງໃຫ້ payment ອະນຸມັດ (TOR §5.1)"
        actions={
          <Button type="button" onClick={openCreateForm}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            ສ້າງລາຍການ Buyback
          </Button>
        }
      />
      {goldTypesFailed && <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />}
      {goldItemsFailed && <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />}
      {banksFailed && <QueryErrorNotice error={banksError} onRetry={() => void refetchBanks()} />}

      {error && !showForm && (
        <Alert id="buyback-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Dialog
        open={showForm}
        onClose={resetForm}
        size="2xl"
        flushBody
        title={editingId ? 'ແກ້ໄຂລາຍການ Buyback' : 'ສ້າງລາຍການ Buyback'}
        subtitle="ບັນທຶກການຮັບຊື້ຄຳຄືນ ແລະ ຄຳນວນລາຄາອັດຕະໂນມັດ (§5.1)"
        footer={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" aria-label="ສະຖານະຄວາມພ້ອມ">
              <ReadinessPill ok={hasOpenShift} label={hasOpenShift ? 'ກະເປີດຢູ່' : 'ຍັງບໍ່ເປີດກະ'} />
              <ReadinessPill ok={phoneValid} label={`ເບີໂທ ${phone.length}/8`} />
              <ReadinessPill
                ok={allLinesValid && Boolean(preview && Number(preview.payableAmount) > 0)}
                label={`ຄຳ ${submittableCount}/${lines.length} ແຖວ`}
              />
              <ReadinessPill ok={paymentReady} label="ການຈ່າຍເງິນ" />
            </div>

            <div className="ml-auto flex items-center gap-2.5">
              <Button type="button" variant="outline" onClick={resetForm}>
                ຍົກເລີກ
              </Button>
              <Button
                type="button"
                className="min-w-[190px]"
                aria-describedby={error ? 'buyback-error-modal' : undefined}
                disabled={!canSave || saveMutation.isPending}
                onClick={() => {
                  if (!canSave) return;
                  saveMutation.mutate();
                }}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {saveMutation.isPending
                  ? 'ກຳລັງບັນທຶກ...'
                  : editingId
                  ? 'ບັນທຶກການແກ້ໄຂ'
                  : 'ຢືນຢັນສ້າງ Buyback'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          {/* ==========================================================
               LEFT COLUMN (7 cols): Step 1 (Customer & Source) + Step 2 (Gold Items)
               ========================================================== */}
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-border">
            {error && (
              <Alert id="buyback-error-modal" variant="destructive" className="shrink-0">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {editingId && (
              <Alert variant="warning" className="shrink-0">
                <AlertDescription className="text-xs">
                  ກຳລັງແກ້ໄຂລາຍການ Buyback (ສະຖານະ PENDING) — ລາຄາຈະຖືກຄຳນວນໃໝ່ຕາມກະດານປັດຈຸບັນ
                </AlertDescription>
              </Alert>
            )}

            {!hasOpenShift && (
              <Alert variant="warning" className="shrink-0">
                <AlertDescription className="text-xs">
                  ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາກົດ "ເປີດກະ" ຢູ່ແຖບດ້ານເທິງກ່ອນຈຶ່ງຈະບັນທຶກລາຍການ Buyback ໄດ້
                </AlertDescription>
              </Alert>
            )}

            {/* ── ຂັ້ນຕອນ 1: ຂໍ້ມູນລູກຄ້າ & ແຫຼ່ງທີ່ມາ ── */}
            <section className="shrink-0 space-y-3.5" aria-labelledby="buyback-step-1">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  1
                </span>
                <h3 id="buyback-step-1" className="font-serif text-sm font-semibold text-foreground">
                  ຂໍ້ມູນລູກຄ້າ ແລະ ແຫຼ່ງທີ່ມາ
                </h3>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <Label className="text-xs font-medium text-muted-foreground" htmlFor="phone">ເບີໂທລູກຄ້າ</Label>
                    <span className={`num text-[11px] font-semibold ${phoneValid ? 'text-success' : 'text-muted-foreground'}`}>
                      {phone.length}/8
                    </span>
                  </div>
                  <div className="relative">
                    <Phone
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="phone"
                      className="num pl-9 font-medium tracking-wide"
                      inputMode="numeric"
                      maxLength={8}
                      placeholder="20XXXXXX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {phone.length === 0
                      ? 'ຕົວຢ່າງ: 20555123 (8 ໂຕ)'
                      : phoneValid
                      ? 'ເບີໂທຖືກຕ້ອງແລ້ວ'
                      : `ຍັງຂາດອີກ ${8 - phone.length} ໂຕ`}
                  </p>
                </div>

                <div className="sm:col-span-7">
                  <span className="mb-1.5 block text-xs font-medium text-muted-foreground">ແຫຼ່ງທີ່ມາຂອງຄຳ</span>
                  <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="ແຫຼ່ງທີ່ມາຂອງຄຳ">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={source === 'KPV'}
                      onClick={() => handleSourceChange('KPV')}
                      className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors duration-150 ${
                        source === 'KPV'
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : 'border-border bg-secondary/60 hover:border-[var(--border-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <Sparkles className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                          ຄຳຮ້ານ KPV
                        </span>
                        {source === 'KPV' && (
                          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">ຄຳດີ · ຄຳຫຍຸບ · ຄຳແທ່ງ</p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={source === 'OTHER_SHOP'}
                      onClick={() => handleSourceChange('OTHER_SHOP')}
                      className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors duration-150 ${
                        source === 'OTHER_SHOP'
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : 'border-border bg-secondary/60 hover:border-[var(--border-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <Droplets className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                          ຄຳຮ້ານອື່ນ
                        </span>
                        {source === 'OTHER_SHOP' && (
                          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">ຄຳຕົ້ມ · ຄິດຕາມ %ຄຳ</p>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <Separator className="shrink-0" />

            {/* ── ຂັ້ນຕອນ 2: ລາຍການຄຳ ── */}
            <section
              className={lines.length > 1 ? 'flex min-h-0 flex-1 flex-col gap-3.5' : 'shrink-0 space-y-3.5'}
              aria-labelledby="buyback-step-2"
            >
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span aria-hidden="true" className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    2
                  </span>
                  <h3 id="buyback-step-2" className="font-serif text-sm font-semibold text-foreground">
                    ລາຍການຄຳທີ່ຮັບຊື້
                  </h3>
                  {lines.length > 1 && (
                    <Badge variant="gold" className="num text-[11px] font-semibold">
                      {lines.length} ລາຍການ · ເລື່ອນເບິ່ງໄດ້
                    </Badge>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={handleAddLine}
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                  ເພີ່ມແຖວຄຳ
                </Button>
              </div>

              <div
                ref={linesListRef}
                data-testid="buyback-lines-list"
                role={lines.length > 1 ? 'region' : undefined}
                aria-label={lines.length > 1 ? 'ລາຍການຄຳທີ່ຮັບຊື້' : undefined}
                className={
                  lines.length > 1
                    ? 'nav-scroll max-h-[380px] min-h-0 flex-1 space-y-3 overflow-y-auto pr-1.5 lg:min-h-[220px] lg:max-h-none'
                    : 'space-y-3'
                }
              >
                {lines.map((line, i) => {
                  const lineReady = isLineReady(line, isBoiled);
                  const pIdx = previewIndexByFormLine.get(i);
                  const linePreview = pIdx !== undefined ? preview?.lines?.[pIdx] : undefined;
                  const lineTypeCode = goldTypeCodeOf(line.goldTypeId);
                  const isHump = !isBoiled && lineTypeCode === 'HUMP';
                  const isBar = lineTypeCode === 'BAR';
                  const needsGoldItem = requiresGoldItem(lineTypeCode, isBoiled);
                  const missingGoldItem = needsGoldItem && !line.goldItemId.trim();
                  const lineSubmittable = lineReady && !missingGoldItem;
                  const weightNum = Number(line.weightG);
                  const bahtText = weightNum > 0 ? gramsToBaht(line.weightG) : null;

                  return (
                    <div
                      key={i}
                      className={`rounded-xl border bg-secondary/60 p-3.5 transition-colors duration-150 ${
                        lineSubmittable ? 'border-[var(--border-hover)]' : 'border-border'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="gold" className="num font-bold">#{i + 1}</Badge>
                          <Badge variant={lineSubmittable ? 'success' : 'warning'}>
                            {!lineReady
                              ? 'ປ້ອນນ້ຳໜັກ'
                              : missingGoldItem
                              ? 'ເລືອກລາຍການສິນຄ້າ'
                              : 'ພ້ອມຄຳນວນ'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="num text-sm font-bold text-foreground">
                            {linePreview ? `${formatLak(linePreview.payableAmount)} LAK` : '0 LAK'}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            disabled={lines.length === 1}
                            aria-label={`ລຶບແຖວທີ ${i + 1}`}
                            onClick={() => setLines((p) => p.filter((_, idx) => idx !== i))}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {/* Row 1: Type & Item */}
                      <div className="mb-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-type-${i}`}>ປະເພດຄຳ</Label>
                          <select
                            id={`line-type-${i}`}
                            className="input"
                            value={line.goldTypeId}
                            disabled={isBoiled && Boolean(boiledGoldType)}
                            onChange={(e) => {
                              const nextTypeId = e.target.value;
                              const nextCode = goldTypes.find((t) => t.id === nextTypeId)?.code;
                              const currentItemIsBar =
                                goldItems.find((item) => item.id === line.goldItemId)?.code === 'GOLD_BAR';
                              setLine(i, {
                                goldTypeId: nextTypeId,
                                ...(nextCode === 'BAR' ||
                                ((nextCode === 'GOOD' || nextCode === 'HUMP') && currentItemIsBar)
                                  ? { goldItemId: '' }
                                  : {}),
                              });
                            }}
                          >
                            {(!isBoiled || !boiledGoldType) && <option value="">— ເລືອກປະເພດຄຳ —</option>}
                            {selectableGoldTypes.map((t) => (
                              <option key={t.id} value={t.id}>
                                {isBoiled && t.code === 'BOILED' ? `${t.nameLo} (ອັດຕະໂນມັດ)` : t.nameLo}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-item-${i}`}>
                            ລາຍການສິນຄ້າ
                            {needsGoldItem && (
                              <span className="ml-1 text-danger" aria-hidden="true">*</span>
                            )}
                          </Label>
                          <GoldItemIdCombobox
                            id={`line-item-${i}`}
                            value={isBar ? '' : line.goldItemId}
                            options={
                              !isBoiled && (lineTypeCode === 'GOOD' || lineTypeCode === 'HUMP')
                                ? jewelryGoldItems
                                : goldItems
                            }
                            loading={goldItemsLoading}
                            disabled={isBar}
                            placeholder={
                              isBar
                                ? '— ບໍ່ຕ້ອງເລືອກ —'
                                : needsGoldItem
                                ? '— ເລືອກລາຍການສິນຄ້າ —'
                                : undefined
                            }
                            className={missingGoldItem ? '!border-[var(--warning-border)]' : undefined}
                            showIcon={false}
                            onSelect={(nextId) => setLine(i, { goldItemId: nextId })}
                          />
                          {missingGoldItem && (
                            <p className="mt-1 text-[11px] font-medium text-warning">
                              ກະລຸນາເລືອກລາຍການສິນຄ້າ
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Weight, Qty, Soft Gold Deduction (HUMP) / % (BOILED) */}
                      <div className={`grid grid-cols-1 gap-2.5 ${isBoiled || isHump ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <Label className="text-xs text-muted-foreground" htmlFor={`line-weight-${i}`}>ນ້ຳໜັກ (g)</Label>
                            {bahtText && bahtText !== '—' && (
                              <span className="num text-[10px] font-medium text-[var(--gold-text)]">≈ {bahtText} ບາດ</span>
                            )}
                          </div>
                          <NumberInput
                            id={`line-weight-${i}`}
                            decimals={2}
                            className="input num font-semibold"
                            placeholder="0.00"
                            value={line.weightG}
                            onValueChange={(v) => setLine(i, { weightG: v })}
                          />
                        </div>

                        <div>
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-qty-${i}`}>ຈຳນວນ (ຊິ້ນ)</Label>
                          <Input
                            id={`line-qty-${i}`}
                            className="num"
                            type="number"
                            min={1}
                            placeholder="1"
                            value={line.quantity}
                            onChange={(e) => setLine(i, { quantity: e.target.value })}
                          />
                        </div>

                        {isBoiled ? (
                          <div>
                            <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-pct-${i}`}>%ຄຳ (0-100)</Label>
                            <NumberInput
                              id={`line-pct-${i}`}
                              decimals={2}
                              max={100}
                              className="input num"
                              placeholder="96.5"
                              value={line.goldPercent}
                              onValueChange={(v) => setLine(i, { goldPercent: v })}
                            />
                          </div>
                        ) : isHump ? (
                          <div>
                            <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-ded-${i}`}>ຫັກຄ່າຄຳອ່ອນ/ຊິ້ນ</Label>
                            <div className="relative">
                              <Input
                                id={`line-ded-${i}`}
                                type="text"
                                readOnly
                                aria-readonly="true"
                                tabIndex={-1}
                                className="num bg-secondary/60 pr-12 font-semibold text-foreground"
                                value={linePreview ? formatLak(linePreview.deduction) : '0'}
                              />
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] text-muted-foreground"
                              >
                                LAK
                              </span>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!allLinesValid && readyLines.length > 0 && (
                <Alert variant="warning" className="shrink-0">
                  <AlertDescription className="text-xs">
                    ມີແຖວທີ່ຍັງປ້ອນຂໍ້ມູນບໍ່ຄົບ — ກະລຸນາປ້ອນໃຫ້ຄົບທຸກແຖວ ຫຼື ລຶບແຖວທີ່ບໍ່ໃຊ້ອອກກ່ອນບັນທຶກ
                  </AlertDescription>
                </Alert>
              )}
            </section>
          </div>

          {/* ==========================================================
               RIGHT COLUMN (5 cols): Receipt-Style Summary + Step 3 (Payment)
               ========================================================== */}
          <div className="nav-scroll flex flex-col justify-between bg-secondary/40 p-5 sm:p-6 lg:col-span-5 lg:min-h-0 lg:overflow-y-auto">
            <div className="space-y-5">
              {/* ── ສະຫຼຸບຍອດສຸດທິ (Receipt-Style Summary Card) ── */}
              <Card aria-label="ຜົນການຄຳນວນ" className="rounded-xl border border-border bg-card shadow-sm">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-text)]">
                      ສະຫຼຸບການຄຳນວນ (§5.1)
                    </span>
                    <span className="live-dot text-[11px]">
                      {isPreviewing ? 'ກຳລັງຄຳນວນ...' : 'ຄຳນວນສົດ'}
                    </span>
                  </div>

                  {/* Hero Payable Amount */}
                  <div className="my-4">
                    <div className="text-xs text-muted-foreground">ລວມເງິນທີ່ຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ</div>
                    <div className="num mt-0.5 font-serif text-3xl font-bold tracking-tight text-foreground">
                      {preview ? `${formatLak(preview.payableAmount)} LAK` : '0 LAK'}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {preview
                        ? preview.lines.length === 1
                          ? preview.branch
                          : `ລວມທັງໝົດ ${preview.lines.length} ລາຍການ`
                        : 'ລໍຖ້າປ້ອນຂໍ້ມູນຄຳ'}
                    </div>
                  </div>

                  {/* Compact Metrics Grid */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-secondary/60 p-3">
                    <div>
                      <div className="text-[11px] text-muted-foreground">ນ້ຳໜັກລວມ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {preview ? `${formatWeight(preview.totalWeightG)} g` : '0 g'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">
                        {preview ? `≈ ${gramsToBaht(preview.totalWeightG)} ບາດ` : '0 ບາດ'}
                      </div>
                    </div>
                    <div className="border-l border-border pl-2.5">
                      <div className="text-[11px] text-muted-foreground">ຈຳນວນ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {preview ? `${preview.totalQuantity} ຊິ້ນ` : '0 ຊິ້ນ'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">
                        {readyLines.length}/{lines.length} ແຖວ
                      </div>
                    </div>
                    <div className="border-l border-border pl-2.5">
                      <div className="text-[11px] text-muted-foreground">ຄ່າຫັກລວມ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {preview
                          ? formatLak(
                              preview.lines.reduce(
                                (sum, l) => sum + Number(l.deduction) * l.quantity,
                                0,
                              ),
                            )
                          : '0'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">LAK</div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ── ຂັ້ນຕອນ 3: ການຈ່າຍເງິນ ── */}
              <section className="space-y-3" aria-labelledby="buyback-step-3">
                <MultiPayment
                  compact
                  lines={payments}
                  onChange={setPayments}
                  owedLak={preview?.payableAmount}
                  direction="out"
                  preventOverpay
                  settlementMode="always-500"
                  cashSource="wallet"
                  cashIntegerOnly
                  skipFundsCheck
                  headerSlot={
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true" className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                        3
                      </span>
                      <h3 id="buyback-step-3" className="font-serif text-sm font-semibold text-foreground">ການຈ່າຍເງິນ</h3>
                    </div>
                  }
                />
              </section>
            </div>
          </div>
        </div>
      </Dialog>

      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle className="font-serif text-base font-semibold text-foreground">ປະຫວັດ Buyback</CardTitle>
            {carryOverCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'PENDING_ACTION' ? '' : 'PENDING_ACTION'))
                }
                className="cursor-pointer transition-opacity hover:opacity-90"
                title="ກົດເພື່ອກອງສະເພາະລາຍການຄ້າງຂ້າມມື້"
              >
                <Badge variant="warning" className="num">
                  ວຽກຄ້າງຂ້າມມື້ {carryOverCount} ບິນ
                </Badge>
              </button>
            )}
          </div>
          <span className="num text-xs text-muted-foreground">
            {filteredRows.length === rows.length
              ? `${rows.length} ລາຍການ`
              : `${filteredRows.length} / ${rows.length} ລາຍການ`}
          </span>
        </CardHeader>
        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາ ລະຫັດລາຍການ (BB-...) / ເບີໂທລູກຄ້າ..."
          statusSlot={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <BuybackFilterDropdown
                id="buyback-status-filter"
                label="ສະຖານະ"
                value={statusFilter}
                options={BUYBACK_STATUS_FILTER_OPTIONS}
                onChange={setStatusFilter}
                minWidthClass="min-w-[215px]"
              />
              <BuybackFilterDropdown
                id="buyback-source-filter"
                label="ແຫຼ່ງຄຳ"
                value={sourceFilter}
                options={BUYBACK_SOURCE_FILTER_OPTIONS}
                onChange={setSourceFilter}
                minWidthClass="min-w-[185px]"
              />
              {(statusFilter || sourceFilter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('');
                    setSourceFilter('');
                  }}
                >
                  ລ້າງຕົວກອງ
                </Button>
              )}
            </div>
          }
        />
        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Buyback">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead>ແຫຼ່ງຄຳ / ປະເພດຄຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g) / ຈຳນວນ</TableHead>
                <TableHead className="text-right">ຍອດຕ້ອງຈ່າຍ (LAK)</TableHead>
                <TableHead className="text-right">ຄ້າງຈ່າຍ (LAK)</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={10}
                isLoading={history.isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={filteredRows.length === 0}
                emptyText={
                  searchFilter.hasActiveFilter || statusFilter || sourceFilter
                    ? 'ບໍ່ພົບລາຍການທີ່ກອງ'
                    : 'ຍັງບໍ່ມີລາຍການ'
                }
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const canAct = canManageRow(row);
                const hasOutstanding = Number(row.outstandingAmount) > 0;
                const extraLineCount = (row.lines?.length ?? 0) > 1 ? row.lines!.length - 1 : 0;
                const showUpdatedBy = Boolean(row.updatedBy && row.updatedBy !== row.createdBy);
                const rowCreatedDay = localDateString(row.createdAt);
                const isCarryOver = Boolean(
                  rowCreatedDay && history.from && rowCreatedDay < history.from && isPendingBuyback(row),
                );

                return (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-foreground">{row.code}</span>
                      {extraLineCount > 0 && (
                        <Badge variant="secondary" className="num px-1.5 py-0 text-[10px]">
                          {row.lines!.length} ລາຍການ
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="num font-medium text-foreground">{row.customer.phone}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={row.source === 'KPV' ? 'gold' : 'warning'}
                        className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      >
                        {row.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ'}
                      </Badge>
                      {row.goldPercent && (
                        <Badge variant="secondary" className="num rounded px-1.5 py-0 text-[10px]">
                          {Number(row.goldPercent)}%
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-foreground">
                      <span className="font-medium">{row.goldType.nameLo}</span>
                      {extraLineCount > 0 && (
                        <span className="text-[11px] text-muted-foreground">+{extraLineCount} ອື່ນໆ</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="num font-semibold text-foreground">{formatWeight(row.weightG)} g</div>
                    <div className="num mt-0.5 text-[11px] text-muted-foreground">
                      {row.quantity} ຊິ້ນ
                    </div>
                  </TableCell>
                  <TableCell className="num text-right font-semibold text-foreground">
                    {formatLak(row.payableAmount)}
                  </TableCell>
                  <TableCell className="text-right">
                    {hasOutstanding ? (
                      <Badge variant="destructive" className="num rounded-md font-semibold">
                        {formatLak(row.outstandingAmount)}
                      </Badge>
                    ) : (
                      <span className="num text-xs text-muted-foreground">0</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusBadgeVariant(row.status)}>
                      {STATUS_LABEL[row.status]?.lo ?? row.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="text-xs font-medium text-foreground">{row.createdBy ?? '—'}</div>
                    {showUpdatedBy && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">ແກ້ໄຂ: {row.updatedBy}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num whitespace-nowrap text-xs font-medium text-foreground">{formatDateTime(row.createdAt)}</span>
                      {isCarryOver && (
                        <Badge variant="warning" className="px-1.5 py-0 text-[10px]" title="ລາຍການຄ້າງຈາກມື້ກ່ອນໜ້າ">
                          ຄ້າງຂ້າມມື້
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                      {row.status === 'APPROVED' && canConfirm && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setConfirmingRow(row)}
                          disabled={confirmMutation.isPending || !hasOpenShift}
                        >
                          ຢືນຢັນ
                        </Button>
                      )}
                      {(row.status === 'APPROVED' || row.status === 'COMPLETED') && hasOutstanding && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSettlingRow(row);
                            setSettlePayments(newPaymentLines());
                          }}
                        >
                          ຈ່າຍຄ້າງ
                        </Button>
                      )}
                      <div className="ml-0.5 flex items-center gap-0.5 border-l border-border pl-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          title="ເບິ່ງລາຍລະອຽດ"
                          aria-label={`View ${row.code}`}
                          onClick={() => setViewingRow(row)}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {row.status !== 'CANCELLED' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            title="ພິມໃບບິນ"
                            aria-label={`ພິມ ${row.code}`}
                            onClick={() => setPrintingRow(row)}
                          >
                            <Printer className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        {row.status === 'PENDING' && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                            title="ແກ້ໄຂລາຍການ"
                            aria-label={`ແກ້ໄຂ ${row.code}`}
                            onClick={() => startEdit(row)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        {(row.status === 'PENDING' || row.status === 'APPROVED') && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            title="ຍົກເລີກລາຍການ"
                            aria-label={`ຍົກເລີກ ${row.code}`}
                            onClick={() => {
                              setCancellingRow(row);
                              setCancelReason('');
                            }}
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        {(row.status === 'PENDING' || row.status === 'REJECTED' || row.status === 'CANCELLED') && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            title="ລຶບລາຍການ"
                            aria-label={`ລຶບ ${row.code}`}
                            onClick={() => setDeletingRow(row)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      {/* ── Dialog ລາຍລະອຽດ Buyback (View Detail) ── */}
      <Dialog
        open={Boolean(viewingDetail)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດ Buyback — ${viewingDetail?.code ?? ''}`}
        subtitle={
          viewingDetail
            ? `${viewingDetail.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)'} · ເບີໂທ ${viewingDetail.customer.phone}`
            : undefined
        }
        size="lg"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {viewingDetail && (
                <>
                  ສ້າງເມື່ອ: <span className="num font-medium text-foreground">{formatDateTime(viewingDetail.createdAt)}</span>
                  {' · '}ບັນທຶກໂດຍ: <span className="font-medium text-foreground">{viewingDetail.createdBy ?? '—'}</span>
                  {viewingDetail.updatedBy && viewingDetail.updatedBy !== viewingDetail.createdBy && (
                    <> · ແກ້ໄຂ: <span className="font-medium text-foreground">{viewingDetail.updatedBy}</span></>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {viewingDetail && viewingDetail.status !== 'CANCELLED' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPrintingRow(viewingDetail)}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  ພິມໃບບິນ
                </Button>
              )}
              <Button
                type="button"
                onClick={() => setViewingRow(null)}
              >
                ປິດ
              </Button>
            </div>
          </div>
        }
      >
        {viewingDetail && (() => {
          const detailLines = viewingDetail.lines ?? [];
          const detailPayments = viewingDetail.payments ?? [];
          const payableNum = Number(viewingDetail.payableAmount) || 0;
          const outstandingNum = Number(viewingDetail.outstandingAmount) || 0;
          const paidVal = viewingDetail.paidAmount ?? String(Math.max(0, payableNum - outstandingNum));
          const detailHasOutstanding = outstandingNum > 0;
          const detailBaht = gramsToBaht(viewingDetail.weightG);

          return (
            <div className="space-y-4">
              {viewingDetail.rejectReason && (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">
                    ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{viewingDetail.rejectReason}</b>
                  </AlertDescription>
                </Alert>
              )}

              {/* 1. ຂໍ້ມູນທົ່ວໄປ */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/60 p-3.5 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-muted-foreground">ເບີໂທລູກຄ້າ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-foreground">{viewingDetail.customer.phone}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ແຫຼ່ງຄຳ</div>
                  <div className="mt-1">
                    <Badge
                      variant={viewingDetail.source === 'KPV' ? 'gold' : 'warning'}
                      className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    >
                      {viewingDetail.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ'}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ນ້ຳໜັກ / ຈຳນວນລວມ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-foreground">
                    {formatWeight(viewingDetail.weightG)} g
                  </div>
                  <div className="num text-[11px] text-muted-foreground">
                    {detailBaht} ບາດ · {viewingDetail.quantity} ຊິ້ນ
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">ສະຖານະ</div>
                  <div className="mt-1">
                    <Badge variant={statusBadgeVariant(viewingDetail.status)}>
                      {STATUS_LABEL[viewingDetail.status]?.lo ?? viewingDetail.status}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* 2. ສະຫຼຸບຍອດເງິນ */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ລວມເງິນທີ່ຕ້ອງຈ່າຍ</div>
                  <div className="num mt-1 font-serif text-lg font-bold text-foreground">
                    {formatLak(viewingDetail.payableAmount)} LAK
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ຈ່າຍແລ້ວ</div>
                  <div className="num mt-1 font-serif text-lg font-bold text-success">
                    {formatLak(paidVal)} LAK
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                  <div className="text-xs text-muted-foreground">ຍອດຄ້າງຈ່າຍ</div>
                  <div className={`num mt-1 font-serif text-lg font-bold ${detailHasOutstanding ? 'text-danger' : 'text-foreground'}`}>
                    {formatLak(viewingDetail.outstandingAmount)} LAK
                  </div>
                </div>
              </div>

              {/* 3. ລາຍການຄຳໃນບິນ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[var(--gold-text)]">ລາຍການຄຳໃນບິນ</div>
                  <span className="num text-xs text-muted-foreground">
                    {Math.max(1, detailLines.length)} ລາຍການ
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ປະເພດຄຳ</TableHead>
                        <TableHead>ລາຍການຄຳ</TableHead>
                        <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">%ຄຳ</TableHead>
                        <TableHead className="text-right">ລາຄາທີ່ຕ້ອງຈ່າຍ</TableHead>
                        <TableHead>ສູດທີ່ໃຊ້</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailLines.length === 0 ? (
                        <TableRow>
                          {/* ບິນເກົ່າກ່ອນມີຕາຕະລາງແຖວ — ສະແດງຈາກຫົວບິນ. */}
                          <TableCell>{viewingDetail.goldType.nameLo}</TableCell>
                          <TableCell>{viewingDetail.goldItem?.nameLo ?? '—'}</TableCell>
                          <TableCell className="num text-right">{formatWeight(viewingDetail.weightG)}</TableCell>
                          <TableCell className="num text-right">{viewingDetail.quantity}</TableCell>
                          <TableCell className="num text-right">
                            {viewingDetail.goldPercent ? `${Number(viewingDetail.goldPercent)}%` : '—'}
                          </TableCell>
                          <TableCell className="num text-right font-medium">{formatLak(viewingDetail.payableAmount)}</TableCell>
                          <TableCell className="text-muted-foreground">—</TableCell>
                        </TableRow>
                      ) : (
                        detailLines.map((line) => (
                          <TableRow key={line.id}>
                            <TableCell>{line.goldType.nameLo}</TableCell>
                            <TableCell>{line.goldItem?.nameLo ?? '—'}</TableCell>
                            <TableCell className="num text-right">{formatWeight(line.weightG)}</TableCell>
                            <TableCell className="num text-right">{line.quantity}</TableCell>
                            <TableCell className="num text-right">
                              {line.goldPercent ? `${Number(line.goldPercent)}%` : '—'}
                            </TableCell>
                            <TableCell className="num text-right font-medium">{formatLak(line.payableAmount)}</TableCell>
                            <TableCell className="text-muted-foreground">{line.branch ?? '—'}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* 4. ລາຍລະອຽດ payment */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[var(--gold-text)]">ລາຍລະອຽດ payment</div>
                  <span className="num text-xs text-muted-foreground">{detailPayments.length} ຊ່ອງທາງ</span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ຮູບແບບຈ່າຍ</TableHead>
                        <TableHead>ສະກຸນເງິນ</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">= LAK</TableHead>
                        <TableHead className="text-right">ເງິນທອນ (LAK)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailPayments.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">
                            ຍັງບໍ່ມີຂໍ້ມູນການຊຳລະ
                          </TableCell>
                        </TableRow>
                      ) : (
                        detailPayments.map((pmt) => (
                          <TableRow key={pmt.id}>
                            <TableCell>
                              {METHOD_LABEL[pmt.method] ?? pmt.method}
                              {pmt.method === 'BANK' && (
                                <span className="text-muted-foreground"> — {pmt.bankAccount?.nameLo ?? '—'}</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="rounded px-2 py-0.5 text-[11px] font-semibold">
                                {pmt.currency}
                              </Badge>
                            </TableCell>
                            <TableCell className="num text-right font-medium">{formatByCurrency(pmt.amount, pmt.currency)}</TableCell>
                            <TableCell className="num text-right">{formatLak(pmt.amountLak)}</TableCell>
                            <TableCell className="num text-right">{formatLak(pmt.changeLak)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* 5. ປະຫວັດການດຳເນີນການ (Timeline) */}
              <BuybackTimeline
                status={viewingDetail.status}
                createdAt={viewingDetail.createdAt}
                createdBy={viewingDetail.createdBy}
                updatedBy={viewingDetail.updatedBy}
                approvedAt={viewingDetail.approvedAt}
                confirmedAt={viewingDetail.confirmedAt}
                rejectReason={viewingDetail.rejectReason}
                audits={viewingDetail.audits}
                isLoadingAudits={detailLoading}
              />
            </div>
          );
        })()}
      </Dialog>

      {/* ── Dialog ຢືນຢັນ Buyback (COMPLETED) ── */}
      <Dialog
        open={Boolean(confirmingRow)}
        onClose={() => setConfirmingRow(null)}
        title={`ຢືນຢັນລາຍການ Buyback ${confirmingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              disabled={confirmMutation.isPending || !hasOpenShift}
              onClick={() => confirmingRow && confirmMutation.mutate(confirmingRow.id)}
            >
              {confirmMutation.isPending ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນການຈ່າຍ ແລະ ຮັບຄຳ'}
            </Button>
          </div>
        }
      >
        {confirmingRow && (
          <div className="space-y-3 text-sm">
            {!hasOpenShift && (
              <Alert variant="warning">
                <AlertDescription className="text-xs">
                  ຕ້ອງເປີດກະກ່ອນຈຶ່ງຈະຢືນຢັນລາຍການໄດ້
                </AlertDescription>
              </Alert>
            )}
            <p className="text-foreground">
              ການຢືນຢັນຈະຕັດຍອດເງິນອອກຈາກລະບົບ ແລະ ສົ່ງຄຳເຂົ້າໜ້າຄຳເກົ່າ (Payment) ເພື່ອລໍຖ້າມອບເຂົ້າ Stock (OLD):
            </p>
            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3 text-xs">
              <div>ເບີໂທລູກຄ້າ: <b className="num">{confirmingRow.customer.phone}</b></div>
              <div>ນ້ຳໜັກລວມ: <b className="num">{formatWeight(confirmingRow.weightG)} g</b></div>
              <div>ລວມເງິນທີ່ຕ້ອງຈ່າຍ: <b className="num">{formatLak(confirmingRow.payableAmount)} LAK</b></div>
            </div>
          </div>
        )}
      </Dialog>

      {/* ── Dialog ຍົກເລີກ Buyback ── */}
      <Dialog
        open={Boolean(cancellingRow)}
        onClose={() => setCancellingRow(null)}
        title={`ຍົກເລີກລາຍການ ${cancellingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancellingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() =>
                cancellingRow && cancelMutation.mutate({ id: cancellingRow.id, reason: cancelReason })
              }
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="cancel-reason">ເຫດຜົນການຍົກເລີກ (ຖ້ามี)</Label>
          <Input
            id="cancel-reason"
            maxLength={300}
            placeholder="ເຊັ່ນ: ປ້ອນນ້ຳໜັກຜິດ ຫຼື ລູກຄ້າປ່ຽນໃຈ"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </div>
      </Dialog>

      {/* ── Dialog ລຶບ Buyback ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => setDeletingRow(null)}
        title={`ລຶບລາຍການ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeletingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-foreground">
          ທ່ານຕ້ອງການລຶບລາຍການ <b className="font-mono">{deletingRow?.code}</b> ຫຼື ບໍ່? (ສາມາດກວດຄືນໄດ້ໃນ Deleted List)
        </p>
      </Dialog>

      {/* ── Dialog ຊຳລະຍອດຄ້າງຈ່າຍ ── */}
      <Dialog
        open={Boolean(settlingRow)}
        onClose={() => setSettlingRow(null)}
        size="lg"
        title={`ຊຳລະຍອດຄ້າງຈ່າຍ — ${settlingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSettlingRow(null)}>
              ປິດ
            </Button>
            <Button
              type="button"
              disabled={
                settleMutation.isPending ||
                !hasOpenShift ||
                settlePaymentLines.length === 0 ||
                !settleBankReady ||
                settleExceedsOutstanding ||
                Boolean(settleInsufficientError)
              }
              onClick={() => settlingRow && settleMutation.mutate(settlingRow.id)}
            >
              {settleMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການຊຳລະ'}
            </Button>
          </div>
        }
      >
        {settlingRow && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/60 p-3 text-sm">
              ຍອດຄ້າງຈ່າຍ: <b className="num text-foreground">{formatLak(settlingRow.outstandingAmount)} LAK</b>
            </div>
            <MultiPayment
              lines={settlePayments}
              onChange={setSettlePayments}
              owedLak={settlingRow.outstandingAmount}
              direction="out"
              preventOverpay
              settlementMode="always-500"
              cashSource="wallet"
              cashIntegerOnly
              labelLo="ຊຳລະເພີ່ມ — ສົດ / ໂອນ"
            />
          </div>
        )}
      </Dialog>

      {/* ── ຕົວຢ່າງໃບພິມ Buyback ── */}
      <PrintSheet open={Boolean(printingRow)} onClose={() => setPrintingRow(null)}>
        {printingRow && (
          <div className="space-y-4">
            <div className="sheet-head">
              <div>
                <h2>ໃບຮັບຊື້ຄຳຄືນ (Buyback)</h2>
                <div className="text-xs">ຮ້ານຄຳພູວົງ · KHAMPHOUVONG</div>
              </div>
              <div className="text-right text-xs">
                ລະຫັດ: <b className="font-mono">{printingRow.code}</b>
                <br />
                ວັນທີ: <b>{formatDateTime(printingRow.createdAt)}</b>
                <br />
                ເບີໂທລູກຄ້າ: <b className="num">{printingRow.customer.phone}</b>
              </div>
            </div>

            <div className="text-xs">
              ປະເພດທຸລະກຳ: <b>{printingRow.source === 'KPV' ? 'ຄຳຮ້ານ KPV' : 'ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)'}</b> ·
              ສະຖານະ: <b>{STATUS_LABEL[printingRow.status]?.lo ?? printingRow.status}</b>
            </div>

            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>ປະເພດຄຳ</th>
                  <th>ລາຍການຄຳ</th>
                  <th className="text-right">ນ້ຳໜັກ (g)</th>
                  <th className="text-right">ຈຳນວນ</th>
                  <th className="text-right">%ຄຳ</th>
                  <th className="text-right">ລາຄາທີ່ຕ້ອງຈ່າຍ (LAK)</th>
                </tr>
              </thead>
              <tbody>
                {(printingRow.lines ?? []).length === 0 ? (
                  <tr>
                    <td>1</td>
                    <td>{printingRow.goldType.nameLo}</td>
                    <td>{printingRow.goldItem?.nameLo ?? '—'}</td>
                    <td className="num text-right">{formatWeight(printingRow.weightG)}</td>
                    <td className="num text-right">{printingRow.quantity}</td>
                    <td className="num text-right">
                      {printingRow.goldPercent ? `${Number(printingRow.goldPercent)}%` : '—'}
                    </td>
                    <td className="num text-right">{formatLak(printingRow.payableAmount)}</td>
                  </tr>
                ) : (
                  (printingRow.lines ?? []).map((l, idx) => (
                    <tr key={l.id}>
                      <td>{idx + 1}</td>
                      <td>{l.goldType.nameLo}</td>
                      <td>{l.goldItem?.nameLo ?? '—'}</td>
                      <td className="num text-right">{formatWeight(l.weightG)}</td>
                      <td className="num text-right">{l.quantity}</td>
                      <td className="num text-right">
                        {l.goldPercent ? `${Number(l.goldPercent)}%` : '—'}
                      </td>
                      <td className="num text-right">{formatLak(l.payableAmount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className="font-medium">ລວມທັງໝົດ</td>
                  <td className="num text-right font-medium">{formatWeight(printingRow.weightG)}</td>
                  <td className="num text-right font-medium">{printingRow.quantity}</td>
                  <td className="text-right">—</td>
                  <td className="num text-right font-medium">{formatLak(printingRow.payableAmount)}</td>
                </tr>
              </tfoot>
            </table>

            <div className="text-xs">
              ການຊຳລະ: {(printingRow.payments ?? []).map((p) =>
                `${METHOD_LABEL[p.method] ?? p.method}${p.bankAccount ? ` (${p.bankAccount.nameLo})` : ''}: ${formatByCurrency(p.amount, p.currency)} ${p.currency}`
              ).join(' · ') || '—'}
            </div>

            <div className="sheet-sign">
              <div>ຜູ້ປະເມີນ ({printingRow.createdBy ?? '—'})</div>
              <div>ຜູ້ອະນຸມັດ ({printingRow.updatedBy})</div>
              <div>ລູກຄ້າ ({printingRow.customer.phone})</div>
            </div>
          </div>
        )}
      </PrintSheet>
    </div>
  );
}

function ReadinessPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant={ok ? 'success' : 'secondary'} className="num text-[11px]">
      {label}
    </Badge>
  );
}

/** Dropdown ກອງຂໍ້ມູນແບບ Radix ສຳລັບແຖບກອງປະຫວັດ Buyback. */
function BuybackFilterDropdown<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  minWidthClass = 'min-w-[180px]',
}: {
  id: string;
  label: string;
  value: T;
  options: FilterOption<T>[];
  onChange: (next: T) => void;
  minWidthClass?: string;
}) {
  const labelId = `${id}-label`;
  const activeOption = options.find((opt) => opt.value === value) ?? options[0];
  const isFiltered = value !== '';

  return (
    <div className="flex items-center gap-2">
      <span className="filter-select-label" id={labelId}>
        {label}
      </span>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            id={id}
            aria-labelledby={labelId}
            className={`filter-date group inline-flex ${minWidthClass} cursor-pointer items-center justify-between gap-2.5 pr-3 text-left transition-colors ${
              isFiltered ? '!border-primary !bg-primary/5' : ''
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activeOption.dotColor }}
              />
              <span className={`truncate font-medium ${isFiltered ? 'text-primary' : 'text-foreground'}`}>
                {activeOption.labelLo}
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-[var(--gold-text)] transition-transform duration-150 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="z-50 min-w-[220px] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
          >
            <DropdownMenu.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
              {options.map((opt) => {
                const active = value === opt.value;
                return (
                  <DropdownMenu.RadioItem
                    key={opt.value || 'ALL'}
                    value={opt.value}
                    className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-sm outline-none transition-colors ${
                      active
                        ? 'bg-primary/10 font-semibold text-primary'
                        : 'text-popover-foreground data-[highlighted]:bg-secondary data-[highlighted]:text-foreground'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                      <span className="truncate">{opt.labelLo}</span>
                    </span>
                    {active && (
                      <Check
                        className="h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenu.RadioItem>
                );
              })}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
