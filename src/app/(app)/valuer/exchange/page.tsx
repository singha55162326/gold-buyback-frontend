'use client';

import { type MutableRefObject, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Coins,
  CreditCard,
  Gem,
  Package,
  Plus,
  X,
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHistoryRange } from '@/components/date-range';
import {
  calcTotalLak,
  MultiPayment,
  newPaymentLines,
  paymentPayload,
  useInsufficientFundsError,
} from '@/components/multi-payment';
import type { PaymentLine, Rates } from '@/components/multi-payment';
import { OrderFilterBar, useOrderSearchFilter } from '@/components/order-filter-bar';
import { Pagination, usePagination } from '@/components/pagination';
import { Dialog } from '@/components/dialog';
import { GoldItemIdCombobox } from '@/components/gold-item-combobox';
import { SkuCombobox } from '@/components/sku-combobox';
import { useRealtimeInvalidate } from '@/lib/realtime';
import {
  dec,
  deriveNewStandardWeight,
  deriveOldStandardWeight,
  resolveCashLakSettlement,
  splitWeightIntoExchangeTiers,
  trimTrailingZeros,
  truncateWeight2,
  type ExchangeGoldKind,
  type SkuGoldCategory,
} from '@kpv/domain';

interface GoldType { id: string; code: string; nameLo: string }
interface GoldItem { id: string; code?: string; nameLo: string }
interface Sku {
  id: string;
  fullSkuName: string;
  weightG: string;
  category?: SkuGoldCategory;
  goldItem?: { code?: string };
}
interface Cabinet { id: string; nameLo: string }
interface BankAccount { id: string; code: string; nameLo: string }
interface Shift { id: string; status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED' }

interface OldLine {
  goldTypeId: string;
  goldItemId: string;
  weightG: string;
  quantity: string;
  standardWeightG: string;
}

interface NewLine {
  goldSkuId: string;
  cabinetId: string;
  weightG: string;
  standardWeightG: string;
  quantity: string;
  patternFee: string;
}

interface RemainingLine {
  weightG: string;
  quantity: string;
}

interface Preview {
  standardOldWeightG: string;
  actualOldWeightG: string;
  actualNewWeightG?: string;
  totalNewWeightG: string;
  totalRemainingWeightG: string;
  softGoldFee: string;
  humpFee: string;
  barConvertFee: string;
  patternFee: string;
  shopBuybackPrice: string;
  totalPayable: string;
  isBalanced: boolean;
  newExceedsActualOld?: boolean;
  difference: string;
  messageLo: string | null;
  newLines?: Array<{
    weightG?: string;
    standardWeightG?: string;
    humpFee: string;
    barConvertFee: string;
    patternFee: string;
  }>;
  remainingLines?: Array<{ shopBuybackPrice: string }>;
}

type ExchangeStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

interface ExchangePayment {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string | null;
  currency: string;
  amount: string;
  amountLak: string;
  changeLak: string;
  bankAccount?: { nameLo: string } | null;
}

interface ExchangeRow {
  id: string;
  code: string;
  txnType: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE' | string;
  shapeCondition?: 'GOOD' | 'DAMAGED';
  softGoldFee?: string;
  totalPayable: string;
  paidAmount?: string;
  outstandingAmount: string;
  status: ExchangeStatus;
  rejectReason?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  createdById?: string;
  createdBy?: string;
  updatedBy?: string;
  customer: { phone: string };
  oldLines: Array<{
    id: string;
    goldTypeId?: string;
    goldItemId?: string | null;
    weightG: string;
    quantity: number;
    standardWeightG?: string;
    shopBuybackPrice?: string;
    goldType?: { id: string; code: string; nameLo: string };
    goldItem?: { id: string; nameLo: string } | null;
  }>;
  newLines: Array<{
    id: string;
    goldSkuId?: string;
    cabinetId?: string | null;
    weightG: string;
    standardWeightG?: string | null;
    quantity: number;
    humpFee?: string;
    barConvertFee?: string;
    patternFee?: string;
    goldSku?: { id: string; fullSkuName: string; weightG: string; category?: SkuGoldCategory };
    cabinet?: { id: string; nameLo: string } | null;
  }>;
  remainingLines?: Array<{
    id: string;
    weightG: string;
    quantity: number;
    shopBuybackPrice: string;
  }>;
  payments?: ExchangePayment[];
}

interface ExchangeDetail extends ExchangeRow {
  audits?: Array<{
    id: string;
    action: string;
    summary: string | null;
    createdAt: string;
    actor?: { fullName: string } | null;
  }>;
}

const STATUS_LABEL: Record<ExchangeStatus, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ' },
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

const AUDIT_ACTION_LABEL: Record<string, string> = {
  CREATE: 'ສ້າງລາຍການ',
  UPDATE: 'ອັບເດດ',
  APPROVE: 'ອະນຸມັດ',
  COMPLETE: 'ສຳເລັດ',
  REJECT: 'ປະຕິເສດ',
  DELETE: 'ລຶບ',
};

const emptyOld = (): OldLine => ({
  goldTypeId: '', goldItemId: '', weightG: '', quantity: '1', standardWeightG: '',
});
const emptyNew = (): NewLine => ({
  goldSkuId: '', cabinetId: '', weightG: '', standardWeightG: '', quantity: '1', patternFee: '',
});
const emptyRemaining = (): RemainingLine => ({
  weightG: '', quantity: '1',
});

/** Split a remaining weight into standard tiers, grouping identical tiers by quantity. */
const buildAutoRemainingLines = (
  targetWeightG: string,
  primaryKind: Exclude<ExchangeGoldKind, 'BOILED'>,
): RemainingLine[] => {
  const { tiers, remainder } = splitWeightIntoExchangeTiers(targetWeightG, primaryKind);
  const rawWeights = [
    ...tiers.map((t) => trimTrailingZeros(t.toFixed())),
    ...(remainder.gt(0) ? [trimTrailingZeros(remainder.toFixed())] : []),
  ];
  if (rawWeights.length === 0) {
    return [{ weightG: trimTrailingZeros(dec(targetWeightG).toFixed()), quantity: '1' }];
  }
  const grouped: RemainingLine[] = [];
  for (const w of rawWeights) {
    const last = grouped[grouped.length - 1];
    if (last && last.weightG === w) {
      last.quantity = String(Number(last.quantity) + 1);
    } else {
      grouped.push({ weightG: w, quantity: '1' });
    }
  }
  return grouped;
};

const qty = (value: string) => Math.max(1, Math.trunc(Number(value) || 0) || 1);

const safeDec = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '.') return dec(0);
  try {
    const d = dec(trimmed);
    return d.isFinite() ? d : dec(0);
  } catch {
    return dec(0);
  }
};

const isOldLineReady = (l: OldLine) =>
  Boolean(l.goldTypeId && Number(l.weightG) > 0 && Number(l.standardWeightG) > 0);
const isNewLineReady = (l: NewLine) =>
  Boolean(l.goldSkuId && Number(l.weightG) > 0 && Number(l.standardWeightG) > 0);
const skuCategoryOf = (sku: Pick<Sku, 'category' | 'goldItem'>): SkuGoldCategory =>
  sku.category ?? (sku.goldItem?.code === 'GOLD_BAR' ? 'BAR' : 'JEWELRY');
const formatSkuDisplayWeight2 = (weightG: string): string => {
  const truncated = truncateWeight2(weightG);
  return truncated.gt(0) ? trimTrailingZeros(truncated.toFixed()) : '';
};
const isRemainingLineReady = (l: RemainingLine) => Number(l.weightG) > 0;
const isPatternFeeEntered = (patternFee: string) => {
  const trimmed = patternFee.trim();
  if (trimmed === '' || trimmed === '.' || trimmed === '-') return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0;
};

const REALTIME_KEYS = ['exchange', 'cash', 'notifications'] as const;
const JEWELRY_TIER_PRESETS = ['15', '7.5', '3.75', '1.875', '1.125', '0.75', '0.375'] as const;
const BAR_TIER_PRESETS = ['15', '7.5', '3.75', '1'] as const;

/**
 * TOR §5.2 — ລາຍການປ່ຽນເປັນເງິນ (Gold Exchange & Trade-in).
 *
 * The totals and the ⚠ zero-balance check come from the API on every change,
 * because §5.2 depends on the ຄ່າປ່ຽນ tables and the live price snapshot. The
 * Save button enforces the same zero-balance rule plus shift and payment checks.
 */
export default function ExchangePage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const user = getStoredUser();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [phone, setPhone] = useState('');
  const [txnType, setTxnType] = useState<'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE'>('EXCHANGE_TO_CASH');
  const [shapeCondition, setShapeCondition] = useState<'GOOD' | 'DAMAGED'>('GOOD');
  const [oldLines, setOldLines] = useState<OldLine[]>([emptyOld()]);
  const [newLines, setNewLines] = useState<NewLine[]>([emptyNew()]);
  const [remainingLines, setRemainingLines] = useState<RemainingLine[]>([]);
  const oldListRef = useRef<HTMLDivElement | null>(null);
  const newListRef = useRef<HTMLDivElement | null>(null);
  const remainingListRef = useRef<HTMLDivElement | null>(null);
  const scrollOldRef = useRef(false);
  const scrollNewRef = useRef(false);
  const scrollRemainingRef = useRef(false);
  const skipAutoRemainingRef = useRef(false);
  const lastOldNewSigRef = useRef('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [payments, setPayments] = useState<PaymentLine[]>(newPaymentLines);
  const [error, setError] = useState<string | null>(null);

  // History filters & dialogs
  const [statusFilter, setStatusFilter] = useState('');
  const [txnTypeFilter, setTxnTypeFilter] = useState('');
  const searchFilter = useOrderSearchFilter();
  const [viewingRow, setViewingRow] = useState<ExchangeRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<ExchangeRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deletingRow, setDeletingRow] = useState<ExchangeRow | null>(null);
  const [settlingRow, setSettlingRow] = useState<ExchangeRow | null>(null);
  const [settlePayments, setSettlePayments] = useState<PaymentLine[]>(newPaymentLines);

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
  const { data: skus = [], isLoading: skusLoading, isError: skusFailed, error: skusError, refetch: refetchSkus } = useQuery({
    queryKey: ['skus'],
    queryFn: () => api.get<Sku[]>('/skus'),
  });
  const { data: cabinets = [], isError: cabinetsFailed, error: cabinetsError, refetch: refetchCabinets } = useQuery({
    queryKey: ['catalog', 'cabinets'],
    queryFn: () => api.get<Cabinet[]>('/catalog/cabinets'),
  });
  const { isError: banksFailed, error: banksError, refetch: refetchBanks } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<BankAccount[]>('/catalog/bank-accounts'),
  });

  // ຄຳຕົ້ມ (BOILED) ບໍ່ຮອງຮັບໃນ §5.2 — ກອງອອກຈາກລາຍການເລືອກໃຫ້ກົງກັບ API.
  const selectableGoldTypes = useMemo(
    () => goldTypes.filter((t) => t.code !== 'BOILED'),
    [goldTypes],
  );
  // ຄຳດີ (GOOD) ຫຼື ຄຳຫຍຸບ (HUMP) ບໍ່ໃຫ້ເລືອກ "ຄຳແທ່ງ" ໃນຊ່ອງລາຍການຄຳ.
  const jewelryGoldItems = useMemo(
    () => goldItems.filter((item) => item.code !== 'GOLD_BAR'),
    [goldItems],
  );

  const historyParams = useMemo(
    () => ({
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(txnTypeFilter ? { txnType: txnTypeFilter } : {}),
      ...(searchFilter.debouncedSearch ? { search: searchFilter.debouncedSearch } : {}),
    }),
    [statusFilter, txnTypeFilter, searchFilter.debouncedSearch],
  );

  const history = useHistoryRange<ExchangeRow>(['exchange'], '/exchange', { params: historyParams });
  const rows = history.rows;
  const rowsFailed = history.isError;
  const rowsError = history.error;
  const refetchRows = history.refetch;

  const { data: viewedDetail, isFetching: detailLoading } = useQuery({
    queryKey: ['exchange', 'detail', viewingRow?.id],
    queryFn: () => api.get<ExchangeDetail>(`/exchange/${viewingRow!.id}`),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (txnTypeFilter && row.txnType !== txnTypeFilter) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.customer.phone.toLowerCase().includes(q);
    });
  }, [rows, statusFilter, txnTypeFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const goldKindFor = (goldTypeId: string): Exclude<ExchangeGoldKind, 'BOILED'> | null => {
    const code = goldTypes.find((t) => t.id === goldTypeId)?.code;
    if (code === 'GOOD' || code === 'HUMP' || code === 'BAR') return code;
    return null;
  };
  const requiresOldGoldItem = (l: OldLine) => {
    const kind = goldKindFor(l.goldTypeId);
    return kind === 'GOOD' || kind === 'HUMP';
  };
  const isOldLineSubmittable = (l: OldLine) =>
    isOldLineReady(l) && (!requiresOldGoldItem(l) || Boolean(l.goldItemId));
  const oldKinds = useMemo(
    () =>
      oldLines
        .map((l) => goldKindFor(l.goldTypeId))
        .filter((k): k is Exclude<ExchangeGoldKind, 'BOILED'> => Boolean(k)),
    [oldLines, goldTypes],
  );
  const hasOldBar = oldKinds.includes('BAR');
  const hasOldJewelry = oldKinds.some((k) => k === 'GOOD' || k === 'HUMP');
  // ຖ້າຄຳເກົ່າມີຄຳດີ ຫຼື ຄຳຫຍຸບ (ໂດຍບໍ່ມີຄຳແທ່ງປົນ) → ຊ່ອນ SKU ຄຳແທ່ງໃນ ລາຍການຄຳໃໝ່.
  const disallowBarSkus = hasOldJewelry && !hasOldBar;
  const selectableSkus = useMemo(
    () => (disallowBarSkus ? skus.filter((s) => skuCategoryOf(s) !== 'BAR') : skus),
    [skus, disallowBarSkus],
  );
  const isNewLineBarBlocked = (l: NewLine) => {
    if (!disallowBarSkus || !l.goldSkuId) return false;
    const sku = skus.find((s) => s.id === l.goldSkuId);
    return sku ? skuCategoryOf(sku) === 'BAR' : false;
  };
  const isNewLineSubmittable = (l: NewLine) =>
    isNewLineReady(l) &&
    !isNewLineBarBlocked(l) &&
    Boolean(l.cabinetId) &&
    (txnType === 'FREE_EXCHANGE' || isPatternFeeEntered(l.patternFee));

  const allOldValid = oldLines.length > 0 && oldLines.every(isOldLineSubmittable);
  const allNewValid = newLines.every(isNewLineSubmittable);
  const allRemainingValid = remainingLines.every(isRemainingLineReady);
  const allLinesValid = allOldValid && allNewValid && allRemainingValid;

  /** Request body for preview & save (without `phone`/`payments` so typing phone never triggers preview). */
  const previewPayload = useMemo(
    () => ({
      txnType,
      shapeCondition,
      oldLines: oldLines.filter(isOldLineReady).map((l) => {
        const isBarLine = goldTypes.find((t) => t.id === l.goldTypeId)?.code === 'BAR';
        return {
          goldTypeId: l.goldTypeId,
          goldItemId: isBarLine ? undefined : (l.goldItemId || undefined),
          weightG: l.weightG.trim(),
          quantity: qty(l.quantity),
          standardWeightG: l.standardWeightG.trim(),
        };
      }),
      newLines: newLines.filter(isNewLineReady).map((l) => ({
        goldSkuId: l.goldSkuId,
        cabinetId: l.cabinetId || undefined,
        weightG: l.weightG.trim(),
        standardWeightG: l.standardWeightG.trim(),
        quantity: qty(l.quantity),
        patternFee: txnType === 'FREE_EXCHANGE' ? undefined : (l.patternFee.trim() || undefined),
      })),
      remainingLines: remainingLines.filter(isRemainingLineReady).map((l) => ({
        weightG: l.weightG.trim(),
        quantity: qty(l.quantity),
      })),
    }),
    [txnType, shapeCondition, oldLines, newLines, remainingLines, goldTypes],
  );
  const previewKey = JSON.stringify(previewPayload);

  /* Re-price and re-check the balance when gold lines or txn options change. */
  useEffect(() => {
    const parsed = JSON.parse(previewKey) as typeof previewPayload;
    if (!showForm || parsed.oldLines.length === 0) {
      setPreview(null);
      setIsPreviewing(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setIsPreviewing(true);
    const timer = setTimeout(() => {
      api
        .post<Preview>('/exchange/preview', parsed)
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
  }, [showForm, previewKey]);

  const resetForm = () => {
    skipAutoRemainingRef.current = false;
    lastOldNewSigRef.current = '';
    setShowForm(false);
    setEditingId(null);
    setStep(1);
    setPhone('');
    setTxnType('EXCHANGE_TO_CASH');
    setShapeCondition('GOOD');
    setOldLines([emptyOld()]);
    setNewLines([emptyNew()]);
    setRemainingLines([]);
    setPreview(null);
    setIsPreviewing(false);
    setError(null);
    setPayments(newPaymentLines());
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const startEdit = (row: ExchangeRow) => {
    skipAutoRemainingRef.current = true;
    setEditingId(row.id);
    setPhone(row.customer.phone);
    setTxnType(row.txnType === 'FREE_EXCHANGE' ? 'FREE_EXCHANGE' : 'EXCHANGE_TO_CASH');
    setShapeCondition(row.shapeCondition === 'DAMAGED' ? 'DAMAGED' : 'GOOD');
    setOldLines(
      row.oldLines.length
        ? row.oldLines.map((l) => {
            const typeId = l.goldTypeId ?? l.goldType?.id ?? '';
            const isBarLine = goldKindFor(typeId) === 'BAR' || l.goldType?.code === 'BAR';
            return {
              goldTypeId: typeId,
              goldItemId: isBarLine ? '' : (l.goldItemId ?? l.goldItem?.id ?? ''),
              weightG: String(Number(l.weightG)),
              quantity: String(l.quantity),
              standardWeightG: l.standardWeightG ? String(Number(l.standardWeightG)) : String(Number(l.weightG)),
            };
          })
        : [emptyOld()],
    );
    setNewLines(
      row.newLines.length
        ? row.newLines.map((l) => {
            const skuId = l.goldSkuId ?? l.goldSku?.id ?? '';
            const matchedSku = skus.find((s) => s.id === skuId);
            const skuCategory: SkuGoldCategory = matchedSku
              ? skuCategoryOf(matchedSku)
              : l.goldSku?.category ?? 'JEWELRY';
            const displayWeight = formatSkuDisplayWeight2(matchedSku?.weightG ?? l.weightG) || String(Number(l.weightG));
            const derivedStd = deriveNewStandardWeight(skuCategory, matchedSku?.weightG ?? l.weightG);
            const stdWeight = l.standardWeightG
              ? trimTrailingZeros(dec(l.standardWeightG).toFixed())
              : derivedStd.valid
                ? trimTrailingZeros(derivedStd.standardWeightG.toFixed())
                : String(Number(l.weightG));
            return {
              goldSkuId: skuId,
              cabinetId: l.cabinetId ?? l.cabinet?.id ?? '',
              weightG: displayWeight,
              standardWeightG: stdWeight,
              quantity: String(l.quantity),
              patternFee:
                row.txnType === 'FREE_EXCHANGE'
                  ? ''
                  : l.patternFee !== undefined && l.patternFee !== null && String(l.patternFee).trim() !== ''
                    ? String(Number(l.patternFee))
                    : '',
            };
          })
        : [],
    );
    setRemainingLines(
      (row.remainingLines ?? []).map((l) => ({
        weightG: String(Number(l.weightG)),
        quantity: String(l.quantity),
      })),
    );
    setPayments(
      row.payments?.length
        ? row.payments.map((p) => ({
            method: p.method,
            bankAccountId: p.bankAccountId ?? undefined,
            currency: p.currency as PaymentLine['currency'],
            amount: String(Number(p.amount)),
          }))
        : newPaymentLines(),
    );
    setError(null);
    setShowForm(true);
  };

  const invalidateExchangeQueries = (includeLedger = false) => {
    void queryClient.invalidateQueries({ queryKey: ['exchange'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedger) {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    }
  };

  const payableNum = preview ? Number(preview.totalPayable) : 0;
  const isIncomingPayment = payableNum < 0;
  const isZeroPayable = preview !== null && Math.abs(payableNum) < 0.0001;
  const absOwedLak = preview ? String(Math.abs(payableNum)) : undefined;

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = {
        ...previewPayload,
        phone,
        payments: isZeroPayable ? [] : paymentPayload(payments),
      };
      return editingId
        ? api.patch(`/exchange/${editingId}`, body)
        : api.post('/exchange', body);
    },
    onSuccess: () => {
      resetForm();
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidateExchangeQueries(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.post(`/exchange/${id}/cancel`, { reason: reason?.trim() || undefined }),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidateExchangeQueries(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/exchange/${id}`),
    onSuccess: () => {
      setDeletingRow(null);
      setError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidateExchangeQueries(false);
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
      api.post(`/exchange/${id}/payments`, { payments: paymentPayload(settlePayments) }),
    onSuccess: () => {
      setSettlingRow(null);
      setSettlePayments(newPaymentLines());
      setError(null);
      toast.success('ຊຳລະຍອດຄ້າງສຳເລັດ');
      invalidateExchangeQueries(true);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຊຳລະບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const { data: rates } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    enabled: showForm,
    retry: false,
  });

  // ຖ້າຜູ້ໃຊ້ກັບໄປປ່ຽນຄຳເກົ່າເປັນ ຄຳດີ/ຄຳຫຍຸບ ແລ້ວມີ SKU ຄຳແທ່ງຄ້າງຢູ່ → ລ້າງອອກອັດຕະໂນມັດ ແລະ ແຈ້ງເຕືອນ.
  useEffect(() => {
    if (!showForm || !disallowBarSkus || skus.length === 0) return;
    const barSkuIds = new Set(skus.filter((s) => skuCategoryOf(s) === 'BAR').map((s) => s.id));
    if (!newLines.some((l) => l.goldSkuId && barSkuIds.has(l.goldSkuId))) return;
    setNewLines((prev) =>
      prev.map((line) =>
        line.goldSkuId && barSkuIds.has(line.goldSkuId)
          ? { ...line, goldSkuId: '', weightG: '', standardWeightG: '' }
          : line,
      ),
    );
    toast.info(
      'ລ້າງ SKU ຄຳແທ່ງແລ້ວ',
      'ຄຳເກົ່າເປັນຄຳດີ ຫຼື ຄຳຫຍຸບ — ໃນລາຍການ (SKU) ຕ້ອງບໍ່ມີຄຳແທ່ງ',
    );
  }, [showForm, disallowBarSkus, skus, newLines, toast]);

  const setOld = (i: number, patch: Partial<OldLine>) =>
    setOldLines((p) =>
      p.map((l, idx) => {
        if (idx !== i) return l;
        const next = { ...l, ...patch };
        if ('goldTypeId' in patch || 'weightG' in patch) {
          const kind = goldKindFor(next.goldTypeId);
          if (kind === 'BAR') {
            next.goldItemId = '';
          } else if (kind === 'GOOD' || kind === 'HUMP') {
            const currentItemIsBar =
              goldItems.find((item) => item.id === next.goldItemId)?.code === 'GOLD_BAR';
            if (currentItemIsBar) {
              next.goldItemId = '';
            }
          }
          if (kind && Number(next.weightG) > 0) {
            const derived = deriveOldStandardWeight(kind, next.weightG);
            next.standardWeightG = derived.valid
              ? trimTrailingZeros(derived.standardWeightG.toFixed())
              : '';
          } else {
            next.standardWeightG = '';
          }
        }
        return next;
      }),
    );
  const setNew = (i: number, patch: Partial<NewLine>) =>
    setNewLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const setRemaining = (i: number, patch: Partial<RemainingLine>) =>
    setRemainingLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const handleAddOld = () => {
    setStep(1);
    scrollOldRef.current = true;
    setOldLines((p) => [...p, emptyOld()]);
  };
  const handleAddNew = () => {
    setStep(2);
    scrollNewRef.current = true;
    setNewLines((p) => [...p, emptyNew()]);
  };
  const handleAddRemaining = () => {
    setStep(3);
    scrollRemainingRef.current = true;
    setRemainingLines((p) => [...p, emptyRemaining()]);
  };

  const fillRemainingDifference = () => {
    if (!preview) return;
    const diff = Number(preview.difference);
    if (!Number.isFinite(diff) || diff <= 0) return;

    const firstOld = oldLines.find(isOldLineReady) ?? oldLines[0];
    const primaryKind = goldKindFor(firstOld?.goldTypeId ?? '') ?? 'HUMP';
    const linesToFill = buildAutoRemainingLines(preview.difference, primaryKind);

    setStep(3);
    setRemainingLines((prev) => {
      const next = [...prev];
      const added: RemainingLine[] = [];
      for (const item of linesToFill) {
        const emptyIdx = next.findIndex((l) => !l.weightG.trim() || Number(l.weightG) <= 0);
        if (emptyIdx !== -1) {
          next[emptyIdx] = { ...next[emptyIdx]!, weightG: item.weightG, quantity: item.quantity };
        } else {
          added.push(item);
        }
      }
      if (added.length > 0) scrollRemainingRef.current = true;
      return [...next, ...added];
    });
  };

  const oldStdWeightSumDec = useMemo(
    () =>
      oldLines
        .filter(isOldLineReady)
        .reduce((s, l) => s.plus(safeDec(l.standardWeightG).mul(qty(l.quantity))), dec(0)),
    [oldLines],
  );
  const oldStdWeightSum = oldStdWeightSumDec.toNumber();
  const oldActualWeightSumDec = useMemo(
    () => oldLines.reduce((s, l) => s.plus(safeDec(l.weightG).mul(qty(l.quantity))), dec(0)),
    [oldLines],
  );
  const newActualWeightSumDec = useMemo(
    () =>
      newLines
        .filter(isNewLineReady)
        .reduce((s, l) => s.plus(safeDec(l.weightG).mul(qty(l.quantity))), dec(0)),
    [newLines],
  );
  const newWeightSumDec = useMemo(
    () =>
      newLines
        .filter(isNewLineReady)
        .reduce((s, l) => s.plus(safeDec(l.standardWeightG).mul(qty(l.quantity))), dec(0)),
    [newLines],
  );
  const newWeightSum = newWeightSumDec.toNumber();
  const remainingWeightSum = useMemo(
    () => remainingLines.reduce((s, l) => s + (Number(l.weightG) || 0) * qty(l.quantity), 0),
    [remainingLines],
  );
  const exceedsActualOldLocal = oldActualWeightSumDec.gt(0) && newActualWeightSumDec.gt(oldActualWeightSumDec);
  const newExceedsActualOld = exceedsActualOldLocal || preview?.newExceedsActualOld === true;
  const newExceedsActualOldAmount = exceedsActualOldLocal
    ? trimTrailingZeros(newActualWeightSumDec.minus(oldActualWeightSumDec).toDecimalPlaces(4).toFixed())
    : null;
  const differenceNum = preview ? Number(preview.difference) : 0;

  const oldNewSignature = useMemo(
    () =>
      JSON.stringify({
        old: oldLines.filter(isOldLineReady).map((l) => ({
          t: l.goldTypeId,
          w: l.weightG.trim(),
          q: qty(l.quantity),
          s: l.standardWeightG.trim(),
        })),
        new: newLines.filter(isNewLineReady).map((l) => ({
          w: l.weightG.trim(),
          s: l.standardWeightG.trim(),
          q: qty(l.quantity),
        })),
      }),
    [oldLines, newLines],
  );

  /* Auto-populate ຄຳເກົ່າຄົງເຫຼືອ whenever old/new gold weights change, so remaining weight and buyback price update without clicking. */
  useEffect(() => {
    if (!showForm) {
      lastOldNewSigRef.current = '';
      return;
    }
    if (skipAutoRemainingRef.current) {
      skipAutoRemainingRef.current = false;
      lastOldNewSigRef.current = oldNewSignature;
      return;
    }
    if (lastOldNewSigRef.current === oldNewSignature) return;
    lastOldNewSigRef.current = oldNewSignature;

    const readyOld = oldLines.filter(isOldLineReady);
    if (readyOld.length === 0 || exceedsActualOldLocal) {
      setRemainingLines([]);
      return;
    }
    const targetRemainingDec = oldStdWeightSumDec.minus(newWeightSumDec);
    if (targetRemainingDec.lte(0)) {
      setRemainingLines([]);
      return;
    }
    const code = goldTypes.find((t) => t.id === readyOld[0]!.goldTypeId)?.code;
    const primaryKind: Exclude<ExchangeGoldKind, 'BOILED'> =
      code === 'GOOD' || code === 'HUMP' || code === 'BAR' ? code : 'HUMP';
    setRemainingLines(buildAutoRemainingLines(targetRemainingDec.toFixed(), primaryKind));
  }, [showForm, oldNewSignature, oldStdWeightSumDec, newWeightSumDec, exceedsActualOldLocal, oldLines, goldTypes]);

  useScrollOnAdd(oldLines.length, scrollOldRef, oldListRef, 'old-type');
  useScrollOnAdd(newLines.length, scrollNewRef, newListRef, 'new-sku');
  useScrollOnAdd(remainingLines.length, scrollRemainingRef, remainingListRef, 'rem-weight');

  // ບໍ່ຕ້ອງກວດຍອດ ກະເປົ໋າເງິນສົດ (To Day) / Module Bank ຢູ່ໜ້າສ້າງລາຍການ ເພາະ Payment ເປັນຜູ້ຕັດສິນໃຈອະນຸມັດ.
  const paymentLines = paymentPayload(payments);
  const bankLegReady = paymentLines.every((l) => l.method !== 'BANK' || Boolean(l.bankAccountId));

  const paymentDirection = isIncomingPayment ? 'in' : 'out';
  const paymentTotalLak = calcTotalLak(payments, rates, paymentDirection);
  const paymentSettlement =
    preview !== null && !isZeroPayable
      ? resolveCashLakSettlement(Math.abs(payableNum), paymentTotalLak, paymentLines.length > 0)
      : null;
  const paymentRemaining = paymentSettlement ? paymentSettlement.remainingLak.toNumber() : 0;
  // ສະເພາະໜ້ານີ້: ຖ້າຍອດ "ຍັງຂາດ" ຕ່ຳກວ່າ 500 LAK (LAK/THB/USD) ໃຫ້ຖືວ່າເປັນ 0 ແລະ submit ໄດ້.
  const hasPaymentShortfall = paymentRemaining > 0;

  const lakLegsTotal = paymentLines
    .filter((l) => l.currency === 'LAK')
    .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const foreignLakTotal = paymentLines
    .filter((l) => l.currency !== 'LAK')
    .reduce((sum, l) => {
      const rate = l.currency === 'THB' ? Number(rates?.thbBuybackRate ?? 0) : Number(rates?.usdBuybackRate ?? 0);
      return sum + (Number(l.amount) || 0) * rate;
    }, 0);

  const lakExceedsPayable = payableNum > 0 && lakLegsTotal > payableNum + 0.0001;
  const mixedLakInvalid =
    payableNum > 0 && lakLegsTotal > 0 && foreignLakTotal >= payableNum - 0.0001;

  const paymentReady =
    preview !== null &&
    (isZeroPayable ||
      (paymentLines.length > 0 &&
        bankLegReady &&
        !hasPaymentShortfall &&
        (isIncomingPayment || (!lakExceedsPayable && !mixedLakInvalid))));

  const phoneValid = /^\d{8}$/.test(phone);
  const canAdvanceFromStep1 = allOldValid;
  const canAdvanceFromStep2 = allNewValid && !newExceedsActualOld;
  const canAdvanceStep =
    (step === 1 && canAdvanceFromStep1) ||
    (step === 2 && canAdvanceFromStep2) ||
    step === 3;
  const canVisitStep = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep <= step) return true;
    if (targetStep === 2) return canAdvanceFromStep1;
    return canAdvanceFromStep1 && canAdvanceFromStep2;
  };
  const canSave =
    hasOpenShift &&
    phoneValid &&
    allLinesValid &&
    !newExceedsActualOld &&
    !isPreviewing &&
    preview?.isBalanced === true &&
    paymentReady;

  const settlePaymentLines = paymentPayload(settlePayments);
  const settleBankReady = settlePaymentLines.every(
    (l) => l.method !== 'BANK' || Boolean(l.bankAccountId),
  );
  const settleIsIncoming = settlingRow ? Number(settlingRow.totalPayable) < 0 : false;
  const settleInsufficientError = useInsufficientFundsError(
    settlePayments,
    Boolean(settlingRow && !settleIsIncoming),
    'ຊຳລະຄ້າງປ່ຽນເປັນເງິນ',
    'wallet',
  );

  const canManageRow = (row: ExchangeRow) =>
    user?.role === 'ADMIN' || user?.role === 'MANAGER' || !row.createdById || row.createdById === user?.id;

  const viewingDetail: ExchangeDetail | null = viewingRow
    ? (viewedDetail && viewedDetail.id === viewingRow.id ? viewedDetail : viewingRow)
    : null;

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການປ່ຽນເປັນເງິນ"
        subtitle="Gold Exchange & Trade-in — ນ້ຳໜັກຕ້ອງສົມດຸນພໍດີຈຶ່ງບັນທຶກໄດ້ (TOR §5.2)"
        actions={
          <Button type="button" onClick={openCreateForm}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            ສ້າງລາຍການປ່ຽນເປັນເງິນ
          </Button>
        }
      />
      {goldTypesFailed && <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />}
      {goldItemsFailed && <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />}
      {skusFailed && <QueryErrorNotice error={skusError} onRetry={() => void refetchSkus()} />}
      {cabinetsFailed && <QueryErrorNotice error={cabinetsError} onRetry={() => void refetchCabinets()} />}
      {banksFailed && <QueryErrorNotice error={banksError} onRetry={() => void refetchBanks()} />}

      {error && !showForm && (
        <Alert id="exchange-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* ── Form Dialog (4-Step Full-Width Wizard) ── */}
      <Dialog
        open={showForm}
        onClose={resetForm}
        size="xl"
        flushBody
        title={editingId ? 'ແກ້ໄຂລາຍການປ່ຽນເປັນເງິນ' : 'ສ້າງລາຍການປ່ຽນເປັນເງິນ'}
        subtitle="ດຳເນີນການຕາມ 4 ຂັ້ນຕອນ — ກວດສອບຄວາມສົມດຸນອັດຕະໂນມັດ (TOR §5.2)"
        footer={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <StatusPill ok={hasOpenShift} label={hasOpenShift ? 'ກະເປີດຢູ່' : 'ຍັງບໍ່ເປີດກະ'} />
              <StatusPill ok={phoneValid} label={`ເບີໂທ ${phone.length}/8`} />
              <StatusPill ok={!newExceedsActualOld && allLinesValid && preview?.isBalanced === true} label="ນ້ຳໜັກສົມດຸນ" />
              <StatusPill ok={paymentReady} label="ການຈ່າຍເງິນ" />
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={resetForm}>
                ຍົກເລີກ
              </Button>
              {step > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  ກັບຄືນ
                </Button>
              )}
              {step < 4 ? (
                <Button
                  type="button"
                  className="min-w-[150px]"
                  disabled={!canAdvanceStep}
                  onClick={() => {
                    if (!canAdvanceStep) return;
                    setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s));
                  }}
                >
                  ຖັດໄປ
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="button"
                  className="min-w-[190px]"
                  aria-describedby={error ? 'exchange-error-modal' : undefined}
                  disabled={!canSave || saveMutation.isPending}
                  onClick={() => {
                    if (!canSave) return;
                    saveMutation.mutate();
                  }}
                >
                  {saveMutation.isPending
                    ? 'ກຳລັງບັນທຶກ...'
                    : editingId
                      ? 'ບັນທຶກການແກ້ໄຂ'
                      : 'ບັນທຶກລາຍການ'}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* ── Sticky Top: 4-Step Bar + Live Mini-Summary Strip ── */}
          <div className="shrink-0 space-y-3 border-b border-border bg-secondary/60 px-5 py-3.5 sm:px-6">
            <nav aria-label="ຂັ້ນຕອນການປ່ຽນເປັນເງິນ">
              <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {(
                  [
                    {
                      num: 1 as const,
                      title: 'ລູກຄ້າ & ຄຳເກົ່າ',
                      meta: `${oldLines.length} ແຖວ · ${formatWeight(String(oldStdWeightSum))} g`,
                      done: phoneValid && allOldValid,
                      warn: false,
                    },
                    {
                      num: 2 as const,
                      title: 'ລາຍການຄຳໃໝ່',
                      meta: `${newLines.length} ແຖວ · ${formatWeight(String(newWeightSum))} g`,
                      done: !newExceedsActualOld && allNewValid && (newLines.length > 0 || remainingLines.length > 0),
                      warn: newExceedsActualOld,
                    },
                    {
                      num: 3 as const,
                      title: 'ຄຳເກົ່າຄົງເຫຼືອ',
                      meta: `${remainingLines.length} ແຖວ · ${formatWeight(String(remainingWeightSum))} g`,
                      done: !newExceedsActualOld && preview?.isBalanced === true && (remainingLines.length > 0 || differenceNum === 0),
                      warn: !newExceedsActualOld && differenceNum > 0,
                    },
                    {
                      num: 4 as const,
                      title: 'ສະຫຼຸບ & ຈ່າຍເງິນ',
                      meta: preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : 'ລໍຖ້າຄຳນວນ',
                      done: !newExceedsActualOld && preview?.isBalanced === true && paymentReady,
                      warn: false,
                    },
                  ] as const
                ).map((s) => {
                  const active = step === s.num;
                  const canVisit = canVisitStep(s.num);
                  return (
                    <li key={s.num}>
                      <button
                        type="button"
                        aria-current={active ? 'step' : undefined}
                        disabled={!canVisit}
                        onClick={() => {
                          if (!canVisit) return;
                          setStep(s.num);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors duration-150 ${
                          !canVisit ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        } ${
                          active
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                            : s.done
                              ? 'border-[var(--success-border)] bg-[var(--success-bg)]/50 hover:border-[var(--border-hover)]'
                              : 'border-border bg-card hover:border-[var(--border-hover)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            active
                              ? 'bg-primary text-primary-foreground'
                              : s.done
                                ? 'border border-[var(--success-border)] bg-[var(--success-bg)] text-success'
                                : 'border border-border bg-secondary text-muted-foreground'
                          }`}
                        >
                          {s.done && !active ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            s.num
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`truncate text-xs font-bold ${active ? 'text-primary' : 'text-foreground'}`}>
                              {s.title}
                            </span>
                            {s.warn && !active && (
                              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[var(--gold)]" />
                            )}
                          </div>
                          <div className="num truncate text-[11px] text-muted-foreground">{s.meta}</div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {/* Compact Live Mini-Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-muted-foreground">
                  ຄຳເກົ່າຈິງ: <strong className="num text-foreground">{preview ? `${formatWeight(preview.actualOldWeightG)} g` : `${formatWeight(oldActualWeightSumDec.toFixed())} g`}</strong>
                </span>
                <span className="text-muted-foreground">
                  ເກນເກົ່າ: <strong className="num text-foreground">{preview ? `${formatWeight(preview.standardOldWeightG)} g` : `${formatWeight(String(oldStdWeightSum))} g`}</strong>
                </span>
                <span className="text-muted-foreground">
                  ຄຳໃໝ່: <strong className="num text-foreground">{preview ? `${formatWeight(preview.totalNewWeightG)} g` : `${formatWeight(String(newWeightSum))} g`}</strong>
                </span>
                <span className="text-muted-foreground">
                  ຄົງເຫຼືອ: <strong className="num text-foreground">{preview ? `${formatWeight(preview.totalRemainingWeightG)} g` : `${formatWeight(String(remainingWeightSum))} g`}</strong>
                </span>
                {newExceedsActualOld ? (
                  <Badge variant="destructive" className="num">
                    ຄຳໃໝ່ເກີນຄຳເກົ່າ{newExceedsActualOldAmount ? ` ${newExceedsActualOldAmount} g` : ''}
                  </Badge>
                ) : preview && (
                  <Badge variant={preview.isBalanced ? 'success' : 'destructive'} className="num">
                    {preview.isBalanced
                      ? 'ສົມດຸນ'
                      : differenceNum > 0
                        ? `ຂາດ ${formatWeight(preview.difference)} g`
                        : `ເກີນ ${formatWeight(String(Math.abs(differenceNum)))} g`}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isPreviewing && <span className="live-dot text-[11px]">ກຳລັງຄຳນວນ...</span>}
                <span className="text-muted-foreground">
                  {isIncomingPayment ? 'ລູກຄ້າຈ່າຍເພີ່ມ:' : 'ຍອດສຸດທິ:'}{' '}
                  <strong className="num text-sm font-bold text-[var(--gold-text)]">
                    {preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : '0 LAK'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* ── Scrollable Step Body ── */}
          <div className="nav-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            {error && (
              <Alert id="exchange-error-modal" variant="destructive" className="mb-4">
                <AlertDescription className="text-xs">{error}</AlertDescription>
              </Alert>
            )}

            {!hasOpenShift && (
              <Alert variant="warning" className="mb-4">
                <AlertDescription className="text-xs">
                  ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນຈຶ່ງຈະບັນທຶກລາຍການໄດ້
                </AlertDescription>
              </Alert>
            )}

            {/* ── Step 1: ຂໍ້ມູນລູກຄ້າ & ຄຳເກົ່າ ── */}
            {step === 1 && (
              <div className="space-y-5">
                <section className="space-y-2.5" aria-label="ຂໍ້ມູນລູກຄ້າ ແລະ ທຸລະກຳ">
                  <div className="grid gap-3.5 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <div className="mb-1 flex items-center justify-between">
                        <Label className="text-xs text-muted-foreground" htmlFor="phone">ເບີໂທ (8 ໂຕ)</Label>
                        <span className={`num text-[11px] font-semibold ${phoneValid ? 'text-success' : 'text-muted-foreground'}`}>
                          {phone.length}/8
                        </span>
                      </div>
                      <Input
                        id="phone"
                        className="num font-medium tracking-wide"
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="20XXXXXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <span className="mb-1 block text-xs font-medium text-muted-foreground">ທຸລະກຳ</span>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ທຸລະກຳ">
                        {(
                          [
                            ['EXCHANGE_TO_CASH', 'ປ່ຽນເປັນເງິນ'],
                            ['FREE_EXCHANGE', 'ປ່ຽນຟຣີ'],
                          ] as const
                        ).map(([val, labelLo]) => {
                          const active = txnType === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setTxnType(val)}
                              className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                                active
                                  ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary/20'
                                  : 'border-border bg-secondary/60 text-foreground hover:border-[var(--border-hover)]'
                              }`}
                            >
                              {labelLo}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <span className="mb-1 block text-xs font-medium text-muted-foreground">ຮູບປະພັນ</span>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ຮູບປະພັນ">
                        {(
                          [
                            ['GOOD', 'ດີ'],
                            ['DAMAGED', 'ເສຍ'],
                          ] as const
                        ).map(([val, labelLo]) => {
                          const active = shapeCondition === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setShapeCondition(val)}
                              className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                                active
                                  ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary/20'
                                  : 'border-border bg-secondary/60 text-foreground hover:border-[var(--border-hover)]'
                              }`}
                            >
                              {labelLo}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                <Separator />

                <section className="space-y-3" aria-label="ລາຍການຄຳເກົ່າ">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-sm font-semibold text-foreground">ລາຍການຄຳເກົ່າ</h3>
                      {oldLines.length > 1 && (
                        <Badge variant="gold" className="num text-[11px] font-semibold">
                          {oldLines.length} ລາຍການ
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={handleAddOld}
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                      ເພີ່ມຄຳເກົ່າ
                    </Button>
                  </div>

                  <div ref={oldListRef} className="space-y-3">
                    {oldLines.map((line, i) => {
                      const ready = isOldLineReady(line);
                      const submittable = isOldLineSubmittable(line);
                      const kind = goldKindFor(line.goldTypeId);
                      const isBar = kind === 'BAR';
                      const requiresItem = requiresOldGoldItem(line);
                      const missingGoldItem = requiresItem && !line.goldItemId;
                      const oldCheck =
                        kind && Number(line.weightG) > 0
                          ? deriveOldStandardWeight(kind, line.weightG)
                          : null;
                      const invalidWeight = Boolean(oldCheck && !oldCheck.valid);
                      return (
                        <div
                          key={i}
                          className={`space-y-3 rounded-xl border bg-secondary/60 p-4 transition-colors duration-150 ${
                            submittable ? 'border-[var(--border-hover)]' : 'border-border'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="gold" className="num font-bold">#{i + 1}</Badge>
                              <Badge
                                variant={
                                  invalidWeight
                                    ? 'destructive'
                                    : submittable
                                      ? 'success'
                                      : 'warning'
                                }
                              >
                                {invalidWeight
                                  ? 'ບໍ່ຕົງຕາມເງືອນໄຂ'
                                  : submittable
                                    ? 'ພ້ອມຄຳນວນ'
                                    : missingGoldItem
                                      ? 'ເລືອກລາຍການຄຳ'
                                      : 'ປ້ອນໃຫ້ຄົບ'}
                              </Badge>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                              disabled={oldLines.length === 1}
                              aria-label={`ລຶບຄຳເກົ່າແຖວທີ ${i + 1}`}
                              onClick={() => setOldLines((p) => p.filter((_, idx) => idx !== i))}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            <div className="min-w-0">
                              <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`old-type-${i}`}>ປະເພດຄຳ</Label>
                              <select
                                id={`old-type-${i}`}
                                className="input"
                                value={line.goldTypeId}
                                onChange={(e) => setOld(i, { goldTypeId: e.target.value })}
                              >
                                <option value="">— ເລືອກປະເພດຄຳ —</option>
                                {selectableGoldTypes.map((t) => (
                                  <option key={t.id} value={t.id}>{t.nameLo}</option>
                                ))}
                              </select>
                            </div>
                            <div className="min-w-0">
                              <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`old-item-${i}`}>
                                ລາຍການຄຳ{requiresItem && <span className="text-danger"> *</span>}
                              </Label>
                              <GoldItemIdCombobox
                                id={`old-item-${i}`}
                                ariaLabel="ລາຍການຄຳ"
                                value={isBar ? '' : line.goldItemId}
                                options={kind === 'GOOD' || kind === 'HUMP' ? jewelryGoldItems : goldItems}
                                loading={goldItemsLoading}
                                disabled={isBar}
                                className={missingGoldItem ? '!border-[var(--warning-border)]' : undefined}
                                placeholder={isBar ? '— ບໍ່ຕ້ອງເລືອກ —' : undefined}
                                showIcon={false}
                                onSelect={(nextId) => setOld(i, { goldItemId: nextId })}
                              />
                            </div>
                            <div className="min-w-0">
                              <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`old-weight-${i}`}>ນ້ຳໜັກຈິງ (g)</Label>
                              <NumberInput
                                id={`old-weight-${i}`}
                                decimals={2}
                                className="input num font-semibold"
                                placeholder="0.00"
                                value={line.weightG}
                                onValueChange={(v) => setOld(i, { weightG: v })}
                              />
                            </div>
                            <div className="min-w-0">
                              <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`old-qty-${i}`}>ຈຳນວນ</Label>
                              <Input
                                id={`old-qty-${i}`}
                                className="num"
                                type="number"
                                min={1}
                                step={1}
                                value={line.quantity}
                                onChange={(e) => setOld(i, { quantity: e.target.value })}
                                onBlur={(e) => setOld(i, { quantity: String(qty(e.target.value)) })}
                              />
                            </div>
                            <div className="min-w-0">
                              <span className="mb-1 block text-xs font-medium text-muted-foreground">ເກນ standard (ອັດຕະໂນມັດ)</span>
                              <div
                                id={`old-std-${i}`}
                                className="num flex h-10 select-none items-center rounded-md border border-border bg-secondary/80 px-3 text-sm font-semibold text-foreground"
                              >
                                {line.standardWeightG ? `${formatWeight(line.standardWeightG)} g` : '—'}
                              </div>
                            </div>
                          </div>

                          {invalidWeight && oldCheck?.errorLo && (
                            <p role="alert" className="text-xs font-medium text-danger">
                              {oldCheck.errorLo}
                            </p>
                          )}
                          {!invalidWeight && missingGoldItem && (
                            <p className="text-xs font-medium text-[var(--warning)]">
                              ກະລຸນາເລືອກລາຍການສິນຄ້າ
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    ລະບົບຄຳນວນເກນ standard ອັດຕະໂນມັດຈາກນ້ຳໜັກຈິງ: ຄຳຫຍຸບຄິດຄ່າອ່ອນ 0.1g ຕໍ່ຂັ້ນ — ຄຳດີ ແລະ ຄຳແທ່ງບໍ່ເສຍຄ່າອ່ອນ ແລະ ຕ້ອງຕົງຕາມເກນ
                  </p>
                </section>
              </div>
            )}

            {/* ── Step 2: ລາຍການຄຳໃໝ່ ── */}
            {step === 2 && (
              <section className="space-y-3" aria-label="ລາຍການຄຳໃໝ່">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-sm font-semibold text-foreground">ລາຍການຄຳໃໝ່</h3>
                    {newLines.length > 1 && (
                      <Badge variant="gold" className="num text-[11px] font-semibold">
                        {newLines.length} ລາຍການ
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={handleAddNew}
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                    ເພີ່ມຄຳໃໝ່
                  </Button>
                </div>

                {newExceedsActualOld && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ນ້ຳໜັກລວມຄຳໃໝ່ (<strong className="num">{formatWeight(newActualWeightSumDec.toFixed(), 2)} g</strong>) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (<strong className="num">{formatWeight(oldActualWeightSumDec.toFixed())} g</strong>) — ນ້ຳໜັກຄຳໃໝ່ຕ້ອງບໍ່ເກີນຄຳເກົ່າ ຈຶ່ງຈະໄປຂັ້ນຕອນຕໍ່ໄປໄດ້
                    </AlertDescription>
                  </Alert>
                )}

                {newLines.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 p-8 text-center">
                    <p className="text-sm text-muted-foreground">ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)</p>
                    <Button type="button" variant="outline" size="sm" onClick={handleAddNew}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      ເພີ່ມລາຍການຄຳໃໝ່
                    </Button>
                  </div>
                ) : (
                  <div ref={newListRef} className="space-y-3">
                    {(() => {
                      let readyIdx = -1;
                      return newLines.map((line, i) => {
                        const selectedSku = skus.find((s) => s.id === line.goldSkuId);
                        const selectedCat = selectedSku ? skuCategoryOf(selectedSku) : 'JEWELRY';
                        const newCheck =
                          selectedSku && Number(selectedSku.weightG) > 0
                            ? deriveNewStandardWeight(selectedCat, selectedSku.weightG)
                            : null;
                        const invalidNewWeight = Boolean(newCheck && !newCheck.valid);
                        const barBlocked = isNewLineBarBlocked(line);
                        const ready = isNewLineReady(line);
                        const submittable = isNewLineSubmittable(line);
                        const missingCabinet = !line.cabinetId;
                        const missingPatternFee =
                          txnType !== 'FREE_EXCHANGE' && !isPatternFeeEntered(line.patternFee);
                        if (ready) readyIdx += 1;
                        const linePreview = ready ? preview?.newLines?.[readyIdx] : undefined;
                        const lineFeeTotal = linePreview
                          ? Number(linePreview.humpFee) +
                            Number(linePreview.barConvertFee) +
                            Number(linePreview.patternFee)
                          : 0;
                        return (
                          <div
                            key={i}
                            className={`space-y-3 rounded-xl border bg-secondary/60 p-4 transition-colors duration-150 ${
                              submittable ? 'border-[var(--border-hover)]' : 'border-border'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="gold" className="num font-bold">#{i + 1}</Badge>
                                <Badge
                                  variant={
                                    invalidNewWeight || barBlocked
                                      ? 'destructive'
                                      : submittable
                                        ? 'success'
                                        : 'warning'
                                  }
                                >
                                  {invalidNewWeight
                                    ? 'ບໍ່ຕົງຕາມເງືອນໄຂ'
                                    : barBlocked
                                      ? 'ຫ້າມເລືອກຄຳແທ່ງ'
                                      : submittable
                                        ? 'ພ້ອມຄຳນວນ'
                                        : !ready
                                          ? 'ເລືອກ SKU'
                                          : missingCabinet
                                            ? 'ເລືອກຕູ້ເຄື່ອງ'
                                            : 'ປ້ອນຄ່າລາຍ'}
                                </Badge>
                              </div>
                              <div className="flex items-center gap-2">
                                {linePreview && (
                                  <span className="num text-xs font-bold text-foreground">
                                    ຄ່າປ່ຽນ {formatLak(String(lineFeeTotal))} LAK
                                  </span>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                                  disabled={newLines.length === 1 && remainingLines.length === 0}
                                  aria-label={`ລຶບຄຳໃໝ່ແຖວທີ ${i + 1}`}
                                  onClick={() => setNewLines((p) => p.filter((_, idx) => idx !== i))}
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                              <div className="min-w-0 lg:col-span-2">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`new-sku-${i}`}>
                                  ລາຍການ (SKU)
                                  {disallowBarSkus && (
                                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                      (ສະເພາະຮູບປະພັນ)
                                    </span>
                                  )}
                                </Label>
                                <SkuCombobox
                                  id={`new-sku-${i}`}
                                  ariaLabel="ລາຍການ (SKU)"
                                  value={line.goldSkuId}
                                  options={selectableSkus}
                                  loading={skusLoading}
                                  onSelect={(sku) => {
                                    if (!sku) {
                                      setNew(i, { goldSkuId: '', weightG: '', standardWeightG: '' });
                                      return;
                                    }
                                    const fullSku = skus.find((s) => s.id === sku.id);
                                    const cat = fullSku
                                      ? skuCategoryOf(fullSku)
                                      : (sku.category ?? 'JEWELRY');
                                    const derived = deriveNewStandardWeight(cat, sku.weightG);
                                    setNew(i, {
                                      goldSkuId: sku.id,
                                      weightG: formatSkuDisplayWeight2(sku.weightG),
                                      standardWeightG: derived.valid
                                        ? trimTrailingZeros(derived.standardWeightG.toFixed())
                                        : '',
                                    });
                                  }}
                                />
                              </div>
                              <div className="min-w-0">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`new-weight-${i}`}>ນ້ຳໜັກ (g)</Label>
                                <NumberInput
                                  id={`new-weight-${i}`}
                                  decimals={2}
                                  readOnly
                                  aria-readonly="true"
                                  tabIndex={-1}
                                  className="input num cursor-not-allowed select-none bg-secondary/80 font-semibold text-foreground"
                                  placeholder="0.00"
                                  value={line.weightG}
                                  onValueChange={() => {}}
                                />
                              </div>
                              <div className="min-w-0">
                                <span className="mb-1 block text-xs font-medium text-muted-foreground">ເກນ standard (ອັດຕະໂນມັດ)</span>
                                <div
                                  id={`new-std-${i}`}
                                  className="num flex h-10 select-none items-center rounded-md border border-border bg-secondary/80 px-3 text-sm font-semibold text-foreground"
                                >
                                  {line.standardWeightG ? `${formatWeight(line.standardWeightG)} g` : '—'}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`new-qty-${i}`}>ຈຳນວນ</Label>
                                <Input
                                  id={`new-qty-${i}`}
                                  className="num"
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={line.quantity}
                                  onChange={(e) => setNew(i, { quantity: e.target.value })}
                                  onBlur={(e) => setNew(i, { quantity: String(qty(e.target.value)) })}
                                />
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
                              <div className="min-w-0 sm:col-span-1">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`new-cabinet-${i}`}>
                                  ຕູ້ເຄື່ອງ<span className="text-danger"> *</span>
                                </Label>
                                <select
                                  id={`new-cabinet-${i}`}
                                  className={`input ${missingCabinet ? '!border-[var(--warning-border)]' : ''}`}
                                  value={line.cabinetId}
                                  onChange={(e) => setNew(i, { cabinetId: e.target.value })}
                                >
                                  <option value="">— ເລືອກຕູ້ —</option>
                                  {cabinets.map((c) => (
                                    <option key={c.id} value={c.id}>{c.nameLo}</option>
                                  ))}
                                </select>
                              </div>
                              {txnType === 'FREE_EXCHANGE' ? (
                                <div className="sm:col-span-1">
                                  <span className="mb-1 block text-xs font-medium text-muted-foreground">ຄ່າລາຍ</span>
                                  <div className="flex h-10 select-none items-center rounded-md border border-border bg-card px-3 text-xs font-semibold text-success">
                                    ປ່ຽນຟຣີ (0 LAK)
                                  </div>
                                </div>
                              ) : (
                                <div className="min-w-0 sm:col-span-1">
                                  <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`new-pattern-${i}`}>
                                    ຄ່າລາຍ (LAK)<span className="text-danger"> *</span>
                                  </Label>
                                  <NumberInput
                                    id={`new-pattern-${i}`}
                                    decimals={0}
                                    className={`input num ${missingPatternFee ? '!border-[var(--warning-border)]' : ''}`}
                                    placeholder="0"
                                    value={line.patternFee}
                                    onValueChange={(v) => setNew(i, { patternFee: v })}
                                  />
                                </div>
                              )}
                              {linePreview && (
                                <div className="flex flex-wrap gap-5 pb-2 text-xs text-muted-foreground sm:col-span-2">
                                  <span>ຄ່າຫຍຸບ: <strong className="num text-foreground">{formatLak(linePreview.humpFee)} LAK</strong></span>
                                  <span>ຄ່າປ່ຽນຄຳແທ່ງ: <strong className="num text-foreground">{formatLak(linePreview.barConvertFee)} LAK</strong></span>
                                  <span>ຄ່າລາຍ: <strong className="num text-foreground">{formatLak(linePreview.patternFee)} LAK</strong></span>
                                </div>
                              )}
                            </div>
                            {invalidNewWeight && newCheck?.errorLo && (
                              <p role="alert" className="text-xs font-medium text-danger">
                                {newCheck.errorLo}
                              </p>
                            )}
                            {!invalidNewWeight && ready && (missingCabinet || missingPatternFee) && (
                              <p className="text-xs font-medium text-[var(--warning)]">
                                {missingCabinet && missingPatternFee
                                  ? 'ກະລຸນາເລືອກຕູ້ເຄື່ອງ ແລະ ປ້ອນຄ່າລາຍ (LAK)'
                                  : missingCabinet
                                    ? 'ກະລຸນາເລືອກຕູ້ເຄື່ອງ'
                                    : 'ກະລຸນາປ້ອນຄ່າລາຍ (LAK)'}
                              </p>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  ຄ່າຫຍຸບ ແລະ ຄ່າປ່ຽນຄຳແທ່ງ ດຶງຈາກຕາຕະລາງ ຄ່າປ່ຽນ ອັດຕະໂນມັດ
                  {txnType === 'FREE_EXCHANGE' && ' — ປ່ຽນຟຣີ: ຄ່າປ່ຽນທັງໝົດ = 0'}
                </p>
              </section>
            )}

            {/* ── Step 3: ຄຳເກົ່າຄົງເຫຼືອ ── */}
            {step === 3 && (
              <section className="space-y-3" aria-label="ຄຳເກົ່າຄົງເຫຼືອ">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-sm font-semibold text-foreground">ຄຳເກົ່າຄົງເຫຼືອ</h3>
                    {remainingLines.length > 1 && (
                      <Badge variant="gold" className="num text-[11px] font-semibold">
                        {remainingLines.length} ລາຍການ
                      </Badge>
                    )}
                    {remainingLines.length > 0 && preview && (
                      <Badge variant="gold" className="num text-[11px] font-semibold">
                        ລວມລາຄາຊື້ຄືນ: {formatLak(preview.shopBuybackPrice)} LAK
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={handleAddRemaining}
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
                    ເພີ່ມຄົງເຫຼືອ
                  </Button>
                </div>

                {newExceedsActualOld && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ນ້ຳໜັກລວມຄຳໃໝ່ (<strong className="num">{formatWeight(newWeightSumDec.toFixed())} g</strong>) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (<strong className="num">{formatWeight(oldActualWeightSumDec.toFixed())} g</strong>) — ກະລຸນາກັບໄປຫຼຸດນ້ຳໜັກຄຳໃໝ່ໃນຂັ້ນຕອນທີ 2
                    </AlertDescription>
                  </Alert>
                )}

                {!newExceedsActualOld && differenceNum > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gold)]/40 bg-accent px-4 py-3 text-xs">
                    <span className="text-foreground">
                      ຍັງມີນ້ຳໜັກຄົງເຫຼືອ <strong className="num text-[var(--gold-text)]">{formatWeight(preview!.difference)} g</strong> ທີ່ຍັງບໍ່ທັນໄດ້ບັນທຶກ
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={fillRemainingDifference}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      ຕື່ມ {formatWeight(preview!.difference)} g ໃຫ້ສົມດຸນ
                    </Button>
                  </div>
                )}

                {remainingLines.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 p-8 text-center">
                    <p className="text-sm text-muted-foreground">
                      ບໍ່ມີຄຳເກົ່າຄົງເຫຼືອ — ຖ້າປ່ຽນຄົບຕາມເກນແລ້ວ ສາມາດກົດ &quot;ຖັດໄປ&quot; ໄປຂັ້ນຕອນສະຫຼຸບໄດ້ເລີຍ
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={handleAddRemaining}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      ເພີ່ມຄຳເກົ່າຄົງເຫຼືອ
                    </Button>
                  </div>
                ) : (
                  <div ref={remainingListRef} className="space-y-3">
                    {(() => {
                      let readyIdx = -1;
                      return remainingLines.map((line, i) => {
                        const ready = isRemainingLineReady(line);
                        if (ready) readyIdx += 1;
                        const remPreview = ready ? preview?.remainingLines?.[readyIdx] : undefined;
                        return (
                          <div
                            key={i}
                            className={`space-y-3 rounded-xl border bg-secondary/60 p-4 transition-colors duration-150 ${
                              ready ? 'border-[var(--border-hover)]' : 'border-border'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="gold" className="num font-bold">#{i + 1}</Badge>
                                <Badge variant={ready ? 'success' : 'warning'}>
                                  {ready ? 'ພ້ອມຄຳນວນ' : 'ປ້ອນນ້ຳໜັກ'}
                                </Badge>
                              </div>
                              <div className="flex items-center gap-2">
                                {remPreview ? (
                                  <span className="num text-xs font-bold text-foreground">
                                    ລາຄາຊື້ຄືນ: {formatLak(remPreview.shopBuybackPrice)} LAK
                                  </span>
                                ) : ready && isPreviewing ? (
                                  <span className="live-dot text-[11px]">ກຳລັງຄຳນວນລາຄາ...</span>
                                ) : null}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                                  aria-label={`ລຶບຄົງເຫຼືອແຖວທີ ${i + 1}`}
                                  onClick={() => setRemainingLines((p) => p.filter((_, idx) => idx !== i))}
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="min-w-0">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`rem-weight-${i}`}>ນ້ຳໜັກ (g)</Label>
                                <NumberInput
                                  id={`rem-weight-${i}`}
                                  decimals={3}
                                  className="input num font-semibold"
                                  placeholder="0.000"
                                  value={line.weightG}
                                  onValueChange={(v) => setRemaining(i, { weightG: v })}
                                />
                              </div>
                              <div className="min-w-0">
                                <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`rem-qty-${i}`}>ຈຳນວນ</Label>
                                <Input
                                  id={`rem-qty-${i}`}
                                  className="num"
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={line.quantity}
                                  onChange={(e) => setRemaining(i, { quantity: e.target.value })}
                                  onBlur={(e) => setRemaining(i, { quantity: String(qty(e.target.value)) })}
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-muted-foreground">ເກນມາດຕະຖານ:</span>
                              {(
                                (goldKindFor((oldLines.find(isOldLineReady) ?? oldLines[0])?.goldTypeId ?? '') === 'BAR'
                                  ? BAR_TIER_PRESETS
                                  : JEWELRY_TIER_PRESETS) as readonly string[]
                              ).map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setRemaining(i, { weightG: preset })}
                                  className={`num cursor-pointer rounded-md border px-2 py-0.5 text-[11px] transition-colors duration-150 ${
                                    line.weightG === preset
                                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                                      : 'border-border bg-card text-muted-foreground hover:border-[var(--border-hover)] hover:text-foreground'
                                  }`}
                                >
                                  {preset}g
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  ລະບົບດຶງນ້ຳໜັກຄົງເຫຼືອ (ເກນເກົ່າ − ຄຳໃໝ່) ແລະ ລາຄາຊື້ຄືນອັດຕະໂນມັດ — ສາມາດແກ້ໄຂ ຫຼື ແຍກເກນໄດ້ຕາມຕ້ອງການ
                </p>
              </section>
            )}

            {/* ── Step 4: ການຈ່າຍເງິນ & ສະຫຼຸບ ── */}
            {step === 4 && (
              <div className="space-y-5">
                <section aria-label="ການຈ່າຍເງິນ">
                  {isZeroPayable ? (
                    <Alert variant="success">
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <AlertDescription className="text-xs">
                        ມູນຄ່າສຸດທິເທົ່າກັບ 0 LAK — ບໍ່ຕ້ອງຈ່າຍ ຫຼື ຮັບເງິນເພີ່ມ
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <>
                      <MultiPayment
                        lines={payments}
                        onChange={setPayments}
                        owedLak={absOwedLak}
                        direction={paymentDirection}
                        cashSource="wallet"
                        cashIntegerOnly
                        skipFundsCheck
                        settlementMode="waive-sub-500"
                        hideInputRateHints
                        labelLo={
                          isIncomingPayment
                            ? 'ຮັບເງິນຈາກລູກຄ້າ — ສົດ / ໂອນ (ແຍກແຖວໄດ້)'
                            : 'ຈ່າຍເງິນໃຫ້ລູກຄ້າ — ສົດ / ໂອນ (ແຍກແຖວໄດ້)'
                        }
                      />
                      {preview !== null && hasPaymentShortfall && paymentLines.length > 0 && (
                        <Alert variant="warning" className="mt-3">
                          <AlertDescription className="text-xs">
                            ຍອດຍັງຂາດ <strong className="num">{formatLak(String(paymentRemaining))} LAK</strong> — ກະລຸນາປ້ອນຈຳນວນເງິນໃຫ້ຄົບກ່ອນບັນທຶກ
                          </AlertDescription>
                        </Alert>
                      )}
                    </>
                  )}
                </section>

                <Card aria-label="ສະຫຼຸບການຄຳນວນ" className="rounded-xl border border-border bg-card shadow-sm">
                  <CardContent className="p-4 sm:p-5">
                    <div className="flex items-center justify-between border-b border-border pb-2.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-text)]">
                        ສະຫຼຸບການຄຳນວນ (§5.2)
                      </span>
                      <span className="live-dot text-[11px]">
                        {isPreviewing ? 'ກຳລັງຄຳນວນ...' : 'ຄຳນວນສົດ'}
                      </span>
                    </div>

                    <div className="my-4 flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {isIncomingPayment
                            ? 'ລູກຄ້າຕ້ອງຈ່າຍເພີ່ມໃຫ້ຮ້ານ'
                            : isZeroPayable
                              ? 'ມູນຄ່າສຸດທິ'
                              : 'ລວມເງິນຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'}
                        </div>
                        <div className="num mt-0.5 font-serif text-3xl font-bold tracking-tight text-foreground">
                          {preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : '0 LAK'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/60 p-3 sm:grid-cols-5">
                      <div>
                        <div className="text-[11px] text-muted-foreground">ລາຄາຊື້ຄືນໜ້າຮ້ານ</div>
                        <div className="num mt-0.5 text-sm font-semibold text-foreground">
                          {preview ? formatLak(preview.shopBuybackPrice) : '0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">ຄ່າອ່ອນ</div>
                        <div className="num mt-0.5 text-sm font-semibold text-foreground">
                          {preview ? formatLak(preview.softGoldFee) : '0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">ຄ່າຫຍຸບ</div>
                        <div className="num mt-0.5 text-sm font-semibold text-foreground">
                          {preview ? formatLak(preview.humpFee) : '0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">ຄ່າປ່ຽນຄຳແທ່ງ</div>
                        <div className="num mt-0.5 text-sm font-semibold text-foreground">
                          {preview ? formatLak(preview.barConvertFee) : '0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">ຄ່າລາຍ</div>
                        <div className="num mt-0.5 text-sm font-semibold text-foreground">
                          {preview ? formatLak(preview.patternFee) : '0'}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Alert
                  role="status"
                  variant={
                    !preview
                      ? 'default'
                      : !newExceedsActualOld && preview.isBalanced
                        ? 'success'
                        : 'destructive'
                  }
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <AlertDescription className="flex items-center gap-1.5 text-xs">
                    {!newExceedsActualOld && preview?.isBalanced && (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    {!preview
                      ? 'ກະລຸນາປ້ອນລາຍການຄຳເກົ່າໃນຂັ້ນຕອນທີ 1'
                      : newExceedsActualOld && !preview.newExceedsActualOld
                        ? `ນ້ຳໜັກລວມຄຳໃໝ່ (${formatWeight(newActualWeightSumDec.toFixed(), 2)} g) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (${formatWeight(oldActualWeightSumDec.toFixed())} g) — ນ້ຳໜັກຄຳໃໝ່ຕ້ອງບໍ່ເກີນຄຳເກົ່າ`
                        : preview.isBalanced
                          ? 'ນ້ຳໜັກສົມດຸນ — ບັນທຶກໄດ້'
                          : preview.messageLo}
                  </AlertDescription>
                  {!newExceedsActualOld && differenceNum > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      onClick={fillRemainingDifference}
                    >
                      + ຕື່ມຄົງເຫຼືອ {formatWeight(preview!.difference)} g
                    </Button>
                  )}
                </Alert>
              </div>
            )}
          </div>
        </div>
      </Dialog>

      {/* ── History Table ── */}
      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <CardTitle className="font-serif text-base font-semibold text-foreground">History ປ່ຽນເປັນເງິນ</CardTitle>
          <span className="num text-xs text-muted-foreground">
            {filteredRows.length === rows.length
              ? `${rows.length} ລາຍການ`
              : `${filteredRows.length} / ${rows.length} ລາຍການ`}
          </span>
        </CardHeader>
        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາ ລະຫັດ (EX-...) / ເບີໂທລູກຄ້າ..."
          statusSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="ກອງຕາມສະຖານະ"
                className="filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">ທຸກສະຖານະ</option>
                <option value="PENDING">ລໍຖ້າອະນຸມັດ</option>
                <option value="COMPLETED">ສຳເລັດ</option>
                <option value="REJECTED">ປະຕິເສດ</option>
                <option value="CANCELLED">ຍົກເລີກ</option>
              </select>
              <select
                aria-label="ກອງຕາມທຸລະກຳ"
                className="filter-select"
                value={txnTypeFilter}
                onChange={(e) => setTxnTypeFilter(e.target.value)}
              >
                <option value="">ທຸກທຸລະກຳ</option>
                <option value="EXCHANGE_TO_CASH">ປ່ຽນເປັນເງິນ</option>
                <option value="FREE_EXCHANGE">ປ່ຽນຟຣີ</option>
              </select>
              {(statusFilter || txnTypeFilter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('');
                    setTxnTypeFilter('');
                  }}
                >
                  ລ້າງຕົວກອງ
                </Button>
              )}
            </div>
          }
        />
        <div tabIndex={0} role="region" aria-label="History ປ່ຽນເປັນເງິນ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead>ທຸລະກຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກເກົ່າ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກໃໝ່</TableHead>
                <TableHead className="text-right">ລວມເງິນທີ່ຕ້ອງຈ່າຍ</TableHead>
                <TableHead className="text-right">ຍອດຄ້າງຈ່າຍ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={11}
                isLoading={history.isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={filteredRows.length === 0}
                emptyText={
                  searchFilter.hasActiveFilter || statusFilter || txnTypeFilter
                    ? 'ບໍ່ພົບລາຍການທີ່ກອງ'
                    : 'ຍັງບໍ່ມີລາຍການ'
                }
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const oldG = row.oldLines.reduce((s, l) => s + Number(l.weightG) * l.quantity, 0);
                const newG = row.newLines.reduce((s, l) => s + Number(l.weightG) * l.quantity, 0);
                const canAct = canManageRow(row);
                const hasOutstanding = Number(row.outstandingAmount) > 0;
                const showUpdated = Boolean(row.updatedBy && row.updatedBy !== row.createdBy);

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-semibold text-foreground">{row.code}</TableCell>
                    <TableCell className="num whitespace-nowrap text-xs">{formatDateTime(row.createdAt)}</TableCell>
                    <TableCell className="num">{row.customer.phone}</TableCell>
                    <TableCell>
                      <Badge variant={row.txnType === 'FREE_EXCHANGE' ? 'secondary' : 'gold'} className="rounded-md text-[11px]">
                        {row.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                      </Badge>
                    </TableCell>
                    <TableCell className="num text-right">{formatWeight(String(oldG))}</TableCell>
                    <TableCell className="num text-right">{formatWeight(String(newG))}</TableCell>
                    <TableCell className="num text-right font-semibold text-foreground">{formatLak(row.totalPayable)}</TableCell>
                    <TableCell className="num text-right">
                      {hasOutstanding ? (
                        <Badge variant="destructive" className="num rounded-md font-semibold">
                          {formatLak(row.outstandingAmount)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">{formatLak(row.outstandingAmount)}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {STATUS_LABEL[row.status]?.lo ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-foreground">{row.createdBy ?? '—'}</div>
                      {showUpdated && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">ແກ້ໄຂ: {row.updatedBy}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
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
                            ຊຳລະຄ້າງ
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => setViewingRow(row)}
                        >
                          ເບິ່ງ
                        </Button>
                        {row.status === 'PENDING' && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-[var(--gold-text)] hover:bg-accent hover:text-[var(--gold-text)]"
                            onClick={() => startEdit(row)}
                          >
                            ແກ້ໄຂ
                          </Button>
                        )}
                        {row.status === 'PENDING' && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            onClick={() => {
                              setCancellingRow(row);
                              setCancelReason('');
                            }}
                          >
                            ຍົກເລີກ
                          </Button>
                        )}
                        {(row.status === 'PENDING' || row.status === 'REJECTED' || row.status === 'CANCELLED') && canAct && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            onClick={() => setDeletingRow(row)}
                          >
                            ລຶບ
                          </Button>
                        )}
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

      {/* ── View Detail Dialog ── */}
      <Dialog
        open={Boolean(viewingDetail)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດປ່ຽນເປັນເງິນ — ${viewingDetail?.code ?? ''}`}
        subtitle={
          viewingDetail
            ? `${viewingDetail.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'} · ເບີໂທ ${viewingDetail.customer.phone}`
            : undefined
        }
        size="xl"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {viewingDetail && (
                <>
                  ສ້າງເມື່ອ:{' '}
                  <span className="num font-medium text-foreground">
                    {formatDateTime(viewingDetail.createdAt)}
                  </span>
                  {' · '}ຜູ້ບັນທຶກ:{' '}
                  <span className="font-medium text-foreground">{viewingDetail.createdBy ?? '—'}</span>
                  {viewingDetail.updatedBy && viewingDetail.updatedBy !== viewingDetail.createdBy && (
                    <>
                      {' · '}ອະນຸມັດ/ແກ້ໄຂ:{' '}
                      <span className="font-medium text-foreground">{viewingDetail.updatedBy}</span>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {viewingDetail &&
                (viewingDetail.status === 'APPROVED' || viewingDetail.status === 'COMPLETED') &&
                Number(viewingDetail.outstandingAmount) > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = viewingDetail;
                      setViewingRow(null);
                      setSettlingRow(target);
                      setSettlePayments(newPaymentLines());
                    }}
                  >
                    ຊຳລະຄ້າງ
                  </Button>
                )}
              {viewingDetail &&
                viewingDetail.status === 'PENDING' &&
                canManageRow(viewingDetail) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = viewingDetail;
                      setViewingRow(null);
                      startEdit(target);
                    }}
                  >
                    ແກ້ໄຂ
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
          const oldQtyTotal = viewingDetail.oldLines.reduce((s, l) => s + l.quantity, 0);
          const oldActualTotalDec = viewingDetail.oldLines.reduce(
            (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
            dec(0),
          );
          const oldStdTotalDec = viewingDetail.oldLines.reduce(
            (s, l) => s.plus(dec(l.standardWeightG ?? l.weightG).mul(l.quantity)),
            dec(0),
          );

          const newQtyTotal = viewingDetail.newLines.reduce((s, l) => s + l.quantity, 0);
          const newWeightTotalDec = viewingDetail.newLines.reduce(
            (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
            dec(0),
          );
          const newStdTotalDec = viewingDetail.newLines.reduce(
            (s, l) => s.plus(dec(l.standardWeightG ?? l.weightG).mul(l.quantity)),
            dec(0),
          );
          const newHumpTotalDec = viewingDetail.newLines.reduce(
            (s, l) => s.plus(dec(l.humpFee ?? 0).mul(l.quantity)),
            dec(0),
          );
          const newBarFeeTotalDec = viewingDetail.newLines.reduce(
            (s, l) => s.plus(dec(l.barConvertFee ?? 0).mul(l.quantity)),
            dec(0),
          );
          const newPatternTotalDec = viewingDetail.newLines.reduce(
            (s, l) => s.plus(dec(l.patternFee ?? 0).mul(l.quantity)),
            dec(0),
          );
          const newFeeGrandTotalDec = newHumpTotalDec
            .plus(newBarFeeTotalDec)
            .plus(newPatternTotalDec);

          const remLines = viewingDetail.remainingLines ?? [];
          const remQtyTotal = remLines.reduce((s, l) => s + l.quantity, 0);
          const remWeightTotalDec = remLines.reduce(
            (s, l) => s.plus(dec(l.weightG).mul(l.quantity)),
            dec(0),
          );
          const remBuybackTotalDec = remLines.reduce(
            (s, l) => s.plus(dec(l.shopBuybackPrice)),
            dec(0),
          );

          const detailPayments = viewingDetail.payments ?? [];
          const paymentLakTotalDec = detailPayments.reduce(
            (s, p) => s.plus(dec(p.amountLak)),
            dec(0),
          );
          const paymentChangeTotalDec = detailPayments.reduce(
            (s, p) => s.plus(dec(p.changeLak)),
            dec(0),
          );

          const payableDec = dec(viewingDetail.totalPayable);
          const isIncoming = payableDec.lt(0);
          const paidVal = viewingDetail.paidAmount ?? '0';
          const hasOutstanding = Number(viewingDetail.outstandingAmount) > 0;
          const audits = [...(viewingDetail.audits ?? [])].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          );

          return (
            <div className="space-y-4 text-sm">
              {detailLoading && (
                <p className="text-xs text-muted-foreground">ກຳລັງໂຫຼດລາຍລະອຽດ...</p>
              )}
              {viewingDetail.rejectReason && (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">
                    ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{viewingDetail.rejectReason}</b>
                  </AlertDescription>
                </Alert>
              )}

              {/* 1. ຂໍ້ມູນທົ່ວໄປ */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-secondary/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="text-[11px] text-muted-foreground">ລະຫັດ / ວັນທີສ້າງ</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-foreground">
                    {viewingDetail.code}
                  </div>
                  <div className="num mt-0.5 text-xs text-muted-foreground">
                    {formatDateTime(viewingDetail.createdAt)}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted-foreground">ລູກຄ້າ &amp; ທຸລະກຳ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-foreground">
                    {viewingDetail.customer.phone}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <Badge variant="outline" className="rounded bg-card px-2 py-0 text-[11px] font-medium">
                      {viewingDetail.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                    </Badge>
                    {viewingDetail.shapeCondition && (
                      <Badge variant="secondary" className="rounded px-2 py-0 text-[11px]">
                        ຮູບປະພັນ: {viewingDetail.shapeCondition === 'DAMAGED' ? 'ເສຍ' : 'ດີ'}
                      </Badge>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted-foreground">ສະຫຼຸບນ້ຳໜັກ</div>
                  <div className="num mt-0.5 text-xs text-foreground">
                    ເກົ່າຈິງ: <strong>{formatWeight(oldActualTotalDec)} g</strong>
                    <span className="text-muted-foreground"> (std {formatWeight(oldStdTotalDec)} g)</span>
                  </div>
                  <div className="num mt-0.5 text-xs text-foreground">
                    ໃໝ່: <strong>{formatWeight(newWeightTotalDec)} g</strong>
                    {' · '}ຄົງເຫຼືອ: <strong>{formatWeight(remWeightTotalDec)} g</strong>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted-foreground">ສະຖານະ</div>
                  <div className="mt-1">
                    <Badge variant={statusBadgeVariant(viewingDetail.status)}>
                      {STATUS_LABEL[viewingDetail.status]?.lo ?? viewingDetail.status}
                    </Badge>
                  </div>
                  {viewingDetail.approvedAt && (
                    <div className="num mt-1 text-[11px] text-muted-foreground">
                      ອະນຸມັດ: {formatDateTime(viewingDetail.approvedAt)}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. ສະຫຼຸບຍອດເງິນ & ຄ່າທຳນຽມ */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                    <div className="text-xs text-muted-foreground">
                      {isIncoming ? 'ລູກຄ້າຈ່າຍເພີ່ມໃຫ້ຮ້ານ' : 'ລວມເງິນຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'}
                    </div>
                    <div className="num mt-1 font-serif text-lg font-bold text-[var(--gold-text)]">
                      {formatLak(payableDec.abs())} LAK
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                    <div className="text-xs text-muted-foreground">
                      {isIncoming ? 'ຮັບແລ້ວ' : 'ຈ່າຍແລ້ວ'}
                    </div>
                    <div className="num mt-1 font-serif text-lg font-bold text-success">
                      {formatLak(paidVal)} LAK
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/60 p-3.5">
                    <div className="text-xs text-muted-foreground">ຍອດຄ້າງຈ່າຍ</div>
                    <div
                      className={`num mt-1 font-serif text-lg font-bold ${
                        hasOutstanding ? 'text-danger' : 'text-foreground'
                      }`}
                    >
                      {formatLak(viewingDetail.outstandingAmount)} LAK
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-3 text-xs sm:grid-cols-5">
                  <div>
                    <span className="block text-[11px] text-muted-foreground">ລາຄາຊື້ຄືນຄົງເຫຼືອ</span>
                    <strong className="num mt-0.5 block font-semibold text-foreground">
                      {formatLak(remBuybackTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted-foreground">ຄ່າອ່ອນ</span>
                    <strong className="num mt-0.5 block font-semibold text-foreground">
                      {formatLak(viewingDetail.softGoldFee ?? '0')} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted-foreground">ຄ່າຫຍຸບ</span>
                    <strong className="num mt-0.5 block font-semibold text-foreground">
                      {formatLak(newHumpTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted-foreground">ຄ່າປ່ຽນຄຳແທ່ງ</span>
                    <strong className="num mt-0.5 block font-semibold text-foreground">
                      {formatLak(newBarFeeTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted-foreground">ຄ່າລາຍ</span>
                    <strong className="num mt-0.5 block font-semibold text-foreground">
                      {formatLak(newPatternTotalDec)} LAK
                    </strong>
                  </div>
                </div>
              </div>

              {/* 3. ຕາຕະລາງ ລາຍການຄຳເກົ່າ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                    <Gem className="h-4 w-4 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
                    ລາຍການຄຳເກົ່າ
                  </div>
                  <span className="num text-xs text-muted-foreground">
                    {viewingDetail.oldLines.length} ລາຍການ · {formatWeight(oldActualTotalDec)} g
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>ປະເພດຄຳ</TableHead>
                        <TableHead>ລາຍການຄຳ</TableHead>
                        <TableHead className="text-right">ນ້ຳໜັກຈິງ (g)</TableHead>
                        <TableHead className="text-right">ເກນ standard (g)</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">ລວມຈິງ (g)</TableHead>
                        <TableHead className="text-right">ລວມ standard (g)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewingDetail.oldLines.map((l, idx) => {
                        const stdW = l.standardWeightG ?? l.weightG;
                        const rowActual = dec(l.weightG).mul(l.quantity);
                        const rowStd = dec(stdW).mul(l.quantity);
                        return (
                          <TableRow key={l.id}>
                            <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell className="font-medium text-foreground">
                              {l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                            </TableCell>
                            <TableCell>{l.goldItem?.nameLo ?? '—'}</TableCell>
                            <TableCell className="num text-right">{formatWeight(l.weightG)}</TableCell>
                            <TableCell className="num text-right">{formatWeight(stdW)}</TableCell>
                            <TableCell className="num text-right">{l.quantity}</TableCell>
                            <TableCell className="num text-right font-medium text-foreground">
                              {formatWeight(rowActual)}
                            </TableCell>
                            <TableCell className="num text-right font-medium text-foreground">
                              {formatWeight(rowStd)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="font-semibold text-foreground hover:bg-transparent">
                        <TableCell colSpan={5}>ລວມຄຳເກົ່າທັງໝົດ</TableCell>
                        <TableCell className="num text-right">{oldQtyTotal}</TableCell>
                        <TableCell className="num text-right">
                          {formatWeight(oldActualTotalDec)} g
                        </TableCell>
                        <TableCell className="num text-right">
                          {formatWeight(oldStdTotalDec)} g
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              </div>

              {/* 4. ຕາຕະລາງ ລາຍການຄຳໃໝ່ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                    <Package className="h-4 w-4 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
                    ລາຍການຄຳໃໝ່
                  </div>
                  <span className="num text-xs text-muted-foreground">
                    {viewingDetail.newLines.length} ລາຍການ · {formatWeight(newWeightTotalDec)} g
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>ລາຍການ (SKU)</TableHead>
                        <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                        <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                        <TableHead className="text-right">ເກນ standard (g)</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                        <TableHead className="text-right">ຄ່າຫຍຸບ</TableHead>
                        <TableHead className="text-right">ຄ່າປ່ຽນແທ່ງ</TableHead>
                        <TableHead className="text-right">ຄ່າລາຍ</TableHead>
                        <TableHead className="text-right">ລວມຄ່າປ່ຽນ (LAK)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {viewingDetail.newLines.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={11} className="py-4 text-center text-muted-foreground">
                            ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)
                          </TableCell>
                        </TableRow>
                      ) : (
                        viewingDetail.newLines.map((l, idx) => {
                          const stdW = l.standardWeightG ?? l.weightG;
                          const rowWeight = dec(stdW).mul(l.quantity);
                          const rowHump = dec(l.humpFee ?? 0).mul(l.quantity);
                          const rowBar = dec(l.barConvertFee ?? 0).mul(l.quantity);
                          const rowPattern = dec(l.patternFee ?? 0).mul(l.quantity);
                          const rowFeeTotal = rowHump.plus(rowBar).plus(rowPattern);
                          return (
                            <TableRow key={l.id}>
                              <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                              <TableCell className="font-medium text-foreground">
                                {l.goldSku?.fullSkuName ?? 'SKU'}
                              </TableCell>
                              <TableCell>{l.cabinet?.nameLo ?? '—'}</TableCell>
                              <TableCell className="num text-right">{formatWeight(truncateWeight2(l.weightG))}</TableCell>
                              <TableCell className="num text-right">{formatWeight(stdW)}</TableCell>
                              <TableCell className="num text-right">{l.quantity}</TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatWeight(rowWeight)}
                              </TableCell>
                              <TableCell className="num text-right">{formatLak(rowHump)}</TableCell>
                              <TableCell className="num text-right">{formatLak(rowBar)}</TableCell>
                              <TableCell className="num text-right">{formatLak(rowPattern)}</TableCell>
                              <TableCell className="num text-right font-medium text-foreground">
                                {formatLak(rowFeeTotal)}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                    {viewingDetail.newLines.length > 0 && (
                      <TableFooter>
                        <TableRow className="font-semibold text-foreground hover:bg-transparent">
                          <TableCell colSpan={5}>ລວມຄຳໃໝ່ທັງໝົດ</TableCell>
                          <TableCell className="num text-right">{newQtyTotal}</TableCell>
                          <TableCell className="num text-right">
                            {formatWeight(newStdTotalDec)} g
                          </TableCell>
                          <TableCell className="num text-right">{formatLak(newHumpTotalDec)}</TableCell>
                          <TableCell className="num text-right">{formatLak(newBarFeeTotalDec)}</TableCell>
                          <TableCell className="num text-right">{formatLak(newPatternTotalDec)}</TableCell>
                          <TableCell className="num text-right">
                            {formatLak(newFeeGrandTotalDec)} LAK
                          </TableCell>
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              </div>

              {/* 5. ຕາຕະລາງ ຄຳເກົ່າຄົງເຫຼືອ */}
              {remLines.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                      <Coins className="h-4 w-4 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
                      ຄຳເກົ່າຄົງເຫຼືອ
                    </div>
                    <span className="num text-xs text-muted-foreground">
                      {remLines.length} ລາຍການ · {formatWeight(remWeightTotalDec)} g
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10">#</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                          <TableHead className="text-right">ຈຳນວນ</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                          <TableHead className="text-right">ລາຄາຊື້ຄືນ (LAK)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {remLines.map((l, idx) => (
                          <TableRow key={l.id}>
                            <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell className="num text-right">{formatWeight(l.weightG)}</TableCell>
                            <TableCell className="num text-right">{l.quantity}</TableCell>
                            <TableCell className="num text-right font-medium text-foreground">
                              {formatWeight(dec(l.weightG).mul(l.quantity))}
                            </TableCell>
                            <TableCell className="num text-right font-medium text-foreground">
                              {formatLak(l.shopBuybackPrice)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="font-semibold text-foreground hover:bg-transparent">
                          <TableCell colSpan={2}>ລວມຄຳເກົ່າຄົງເຫຼືອ</TableCell>
                          <TableCell className="num text-right">{remQtyTotal}</TableCell>
                          <TableCell className="num text-right">
                            {formatWeight(remWeightTotalDec)} g
                          </TableCell>
                          <TableCell className="num text-right">
                            {formatLak(remBuybackTotalDec)} LAK
                          </TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                </div>
              )}

              {/* 6. ຕາຕະລາງ ລາຍລະອຽດການຈ່າຍເງິນ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                    <CreditCard className="h-4 w-4 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
                    ລາຍລະອຽດການຈ່າຍເງິນ
                  </div>
                  <span className="num text-xs text-muted-foreground">
                    {detailPayments.length} ຊ່ອງທາງ
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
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
                          <TableCell colSpan={6} className="py-4 text-center text-muted-foreground">
                            ບໍ່ມີຂໍ້ມູນການຈ່າຍເງິນ
                          </TableCell>
                        </TableRow>
                      ) : (
                        detailPayments.map((p, idx) => (
                          <TableRow key={p.id}>
                            <TableCell className="num text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell>
                              {p.method === 'BANK' ? 'ໂອນຜ່ານທະນາຄານ' : 'ເງິນສົດ'}
                              {p.method === 'BANK' && (
                                <span className="text-muted-foreground"> — {p.bankAccount?.nameLo ?? '—'}</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="rounded px-2 py-0.5 text-[11px] font-semibold">
                                {p.currency}
                              </Badge>
                            </TableCell>
                            <TableCell className="num text-right font-medium">
                              {formatByCurrency(p.amount, p.currency)}
                            </TableCell>
                            <TableCell className="num text-right font-medium text-foreground">
                              {formatLak(p.amountLak)}
                            </TableCell>
                            <TableCell className="num text-right">{formatLak(p.changeLak)}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                    {detailPayments.length > 0 && (
                      <TableFooter>
                        <TableRow className="font-semibold text-foreground hover:bg-transparent">
                          <TableCell colSpan={4}>ລວມການຊຳລະ</TableCell>
                          <TableCell className="num text-right">
                            {formatLak(paymentLakTotalDec)} LAK
                          </TableCell>
                          <TableCell className="num text-right">
                            {formatLak(paymentChangeTotalDec)} LAK
                          </TableCell>
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              </div>

              {/* 7. ຕາຕະລາງ ປະຫວັດການດຳເນີນການ */}
              <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
                    <Clock className="h-4 w-4 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
                    ປະຫວັດການດຳເນີນການ
                  </div>
                  <span className="num text-xs text-muted-foreground">
                    {detailLoading ? 'ກຳລັງໂຫຼດ...' : `${audits.length} ລາຍການ`}
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ວັນທີ / ເວລາ</TableHead>
                        <TableHead>ເຫດການ</TableHead>
                        <TableHead>ຜູ້ດຳເນີນການ</TableHead>
                        <TableHead>ລາຍລະອຽດ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailLoading && audits.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-4 text-center text-muted-foreground">
                            ກຳລັງໂຫຼດປະຫວັດ...
                          </TableCell>
                        </TableRow>
                      ) : audits.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-4 text-center text-muted-foreground">
                            ຍັງບໍ່ມີປະຫວັດການດຳເນີນການ
                          </TableCell>
                        </TableRow>
                      ) : (
                        audits.map((a) => (
                          <TableRow key={a.id}>
                            <TableCell className="num text-muted-foreground">{formatDateTime(a.createdAt)}</TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="rounded px-2 py-0.5 text-[11px] font-medium">
                                {AUDIT_ACTION_LABEL[a.action] ?? a.action}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-medium text-foreground">
                              {a.actor?.fullName ?? '—'}
                            </TableCell>
                            <TableCell className="whitespace-normal text-foreground">{a.summary ?? '—'}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* ── Cancel Dialog ── */}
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
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            ຕ້ອງການຍົກເລີກລາຍການ <b className="font-mono text-foreground">{cancellingRow?.code}</b> ແທ້ບໍ່?
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="exchange-cancel-reason">ເຫດຜົນ (ທາງເລືອກ)</Label>
            <Input
              id="exchange-cancel-reason"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </div>
      </Dialog>

      {/* ── Delete Dialog ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => setDeletingRow(null)}
        title={`ລຶບລາຍການ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeletingRow(null)}>
              ຍົກເລີກ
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
        <p className="text-sm text-muted-foreground">
          ຕ້ອງການລຶບລາຍການ <b className="font-mono text-foreground">{deletingRow?.code}</b> ແທ້ບໍ່?
        </p>
      </Dialog>

      {/* ── Settle Outstanding Dialog ── */}
      <Dialog
        open={Boolean(settlingRow)}
        onClose={() => setSettlingRow(null)}
        title={`ຊຳລະຍອດຄ້າງ — ${settlingRow?.code ?? ''}`}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSettlingRow(null)}>
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              disabled={
                settleMutation.isPending ||
                !hasOpenShift ||
                settlePaymentLines.length === 0 ||
                !settleBankReady ||
                (!settleIsIncoming && Boolean(settleInsufficientError))
              }
              onClick={() => settlingRow && settleMutation.mutate(settlingRow.id)}
            >
              {settleMutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຊຳລະ'}
            </Button>
          </div>
        }
      >
        {settlingRow && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/60 p-3 text-sm">
              ຍອດຄ້າງຊຳລະ: <strong className="num text-foreground">{formatLak(settlingRow.outstandingAmount)} LAK</strong>
            </div>
            <MultiPayment
              lines={settlePayments}
              onChange={setSettlePayments}
              owedLak={settlingRow.outstandingAmount}
              direction={settleIsIncoming ? 'in' : 'out'}
              cashSource="wallet"
              cashIntegerOnly
              settlementMode="waive-sub-500"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}

function useScrollOnAdd(
  length: number,
  flagRef: MutableRefObject<boolean>,
  listRef: RefObject<HTMLDivElement | null>,
  focusIdPrefix: string,
) {
  useEffect(() => {
    if (!flagRef.current) return;
    flagRef.current = false;
    const container = listRef.current;
    if (!container) return;
    requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      const lastIndex = length - 1;
      document.getElementById(`${focusIdPrefix}-${lastIndex}`)?.focus({ preventScroll: true });
    });
  }, [length, flagRef, listRef, focusIdPrefix]);
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant={ok ? 'success' : 'secondary'} className="num text-[11px]">
      <span aria-hidden="true">{ok ? '✓' : '•'}</span>
      {label}
    </Badge>
  );
}
