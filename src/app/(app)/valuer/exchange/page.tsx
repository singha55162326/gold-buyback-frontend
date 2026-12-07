'use client';

import { type MutableRefObject, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency } from '@/lib/format';
import { NumberInput } from '@/components/number-input';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { statusClass } from '@/lib/status';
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
          <button type="button" className="btn-primary" onClick={openCreateForm}>
            + ສ້າງລາຍການປ່ຽນເປັນເງິນ
          </button>
        }
      />
      {goldTypesFailed && <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />}
      {goldItemsFailed && <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />}
      {skusFailed && <QueryErrorNotice error={skusError} onRetry={() => void refetchSkus()} />}
      {cabinetsFailed && <QueryErrorNotice error={cabinetsError} onRetry={() => void refetchCabinets()} />}
      {banksFailed && <QueryErrorNotice error={banksError} onRetry={() => void refetchBanks()} />}

      {error && !showForm && (
        <div id="exchange-error" role="alert" className="notice status-danger">{error}</div>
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
              <button type="button" className="btn-secondary cursor-pointer" onClick={resetForm}>
                ຍົກເລີກ
              </button>
              {step > 1 && (
                <button
                  type="button"
                  className="btn-secondary cursor-pointer"
                  onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                >
                  ← ກັບຄືນ
                </button>
              )}
              {step < 4 ? (
                <button
                  type="button"
                  className="btn-primary min-w-[150px] cursor-pointer"
                  disabled={!canAdvanceStep}
                  onClick={() => {
                    if (!canAdvanceStep) return;
                    setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s));
                  }}
                >
                  ຖັດໄປ →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary min-w-[190px] cursor-pointer"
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
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* ── Sticky Top: 4-Step Bar + Live Mini-Summary Strip ── */}
          <div className="shrink-0 space-y-3 border-b border-line bg-recessed px-5 py-3.5 sm:px-6">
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
                            ? 'border-[var(--border-active)] bg-[var(--gold-tint)]'
                            : s.done
                              ? 'border-[var(--success-border)] bg-[var(--success-bg)]/40 hover:border-[var(--border-hover)]'
                              : 'border-line bg-surface hover:border-[var(--border-hover)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            active
                              ? 'bg-[var(--gold)] text-canvas'
                              : s.done
                                ? 'border border-[var(--success-border)] bg-[var(--success-bg)] text-success'
                                : 'border border-line bg-recessed text-muted'
                          }`}
                        >
                          {s.done && !active ? (
                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          ) : (
                            s.num
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`truncate text-xs font-bold ${active ? 'text-gold' : 'text-fg-strong'}`}>
                              {s.title}
                            </span>
                            {s.warn && !active && (
                              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[var(--gold)]" />
                            )}
                          </div>
                          <div className="num truncate text-[11px] text-muted">{s.meta}</div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {/* Compact Live Mini-Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-muted">
                  ຄຳເກົ່າຈິງ: <strong className="num text-fg-strong">{preview ? `${formatWeight(preview.actualOldWeightG)} g` : `${formatWeight(oldActualWeightSumDec.toFixed())} g`}</strong>
                </span>
                <span className="text-muted">
                  ເກນເກົ່າ: <strong className="num text-fg-strong">{preview ? `${formatWeight(preview.standardOldWeightG)} g` : `${formatWeight(String(oldStdWeightSum))} g`}</strong>
                </span>
                <span className="text-muted">
                  ຄຳໃໝ່: <strong className="num text-fg-strong">{preview ? `${formatWeight(preview.totalNewWeightG)} g` : `${formatWeight(String(newWeightSum))} g`}</strong>
                </span>
                <span className="text-muted">
                  ຄົງເຫຼືອ: <strong className="num text-fg-strong">{preview ? `${formatWeight(preview.totalRemainingWeightG)} g` : `${formatWeight(String(remainingWeightSum))} g`}</strong>
                </span>
                {newExceedsActualOld ? (
                  <span className="status-danger">
                    ຄຳໃໝ່ເກີນຄຳເກົ່າ{newExceedsActualOldAmount ? ` ${newExceedsActualOldAmount} g` : ''}
                  </span>
                ) : preview && (
                  <span className={preview.isBalanced ? 'status-success' : 'status-danger'}>
                    {preview.isBalanced
                      ? 'ສົມດຸນ'
                      : differenceNum > 0
                        ? `ຂາດ ${formatWeight(preview.difference)} g`
                        : `ເກີນ ${formatWeight(String(Math.abs(differenceNum)))} g`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isPreviewing && <span className="live-dot text-[11px]">ກຳລັງຄຳນວນ...</span>}
                <span className="text-muted">
                  {isIncomingPayment ? 'ລູກຄ້າຈ່າຍເພີ່ມ:' : 'ຍອດສຸດທິ:'}{' '}
                  <strong className="num text-sm font-bold text-gold">
                    {preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : '0 LAK'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* ── Scrollable Step Body ── */}
          <div className="nav-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            {error && (
              <div id="exchange-error-modal" role="alert" className="notice status-danger mb-4 text-xs">
                {error}
              </div>
            )}

            {!hasOpenShift && (
              <div role="alert" className="notice status-warning mb-4 text-xs">
                ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນຈຶ່ງຈະບັນທຶກລາຍການໄດ້
              </div>
            )}

            {/* ── Step 1: ຂໍ້ມູນລູກຄ້າ & ຄຳເກົ່າ ── */}
            {step === 1 && (
              <div className="space-y-5">
                <section className="space-y-2.5" aria-label="ຂໍ້ມູນລູກຄ້າ ແລະ ທຸລະກຳ">
                  <div className="grid gap-3.5 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <div className="mb-1 flex items-center justify-between">
                        <label className="label mb-0 text-xs" htmlFor="phone">ເບີໂທ (8 ໂຕ)</label>
                        <span className={`num text-[11px] font-semibold ${phoneValid ? 'text-success' : 'text-muted'}`}>
                          {phone.length}/8
                        </span>
                      </div>
                      <input
                        id="phone"
                        className="input num font-medium tracking-wide"
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="20XXXXXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <span className="label mb-1 text-xs">ທຸລະກຳ</span>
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
                                  ? 'border-[var(--border-active)] bg-[var(--gold-tint)] text-gold'
                                  : 'recessed text-fg hover:border-[var(--border-hover)]'
                              }`}
                            >
                              {labelLo}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <span className="label mb-1 text-xs">ຮູບປະພັນ</span>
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
                                  ? 'border-[var(--border-active)] bg-[var(--gold-tint)] text-gold'
                                  : 'recessed text-fg hover:border-[var(--border-hover)]'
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

                <div className="divider" aria-hidden="true" />

                <section className="space-y-3" aria-label="ລາຍການຄຳເກົ່າ">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-fg-strong">ລາຍການຄຳເກົ່າ</h3>
                      {oldLines.length > 1 && (
                        <span className="num badge bg-[var(--gold-tint)] text-[11px] font-semibold text-gold">
                          {oldLines.length} ລາຍການ
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn-secondary h-8 min-h-[32px] shrink-0 cursor-pointer px-3 text-xs"
                      onClick={handleAddOld}
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-gold" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      ເພີ່ມຄຳເກົ່າ
                    </button>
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
                          className={`recessed space-y-3 rounded-2xl p-4 transition-colors duration-150 ${
                            submittable ? 'border-[var(--border-hover)]' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-[var(--row-line)] pb-2">
                            <div className="flex items-center gap-2">
                              <span className="badge bg-[var(--gold-tint)] font-bold text-gold">#{i + 1}</span>
                              <span
                                className={
                                  invalidWeight
                                    ? 'status-danger'
                                    : submittable
                                      ? 'status-success'
                                      : 'status-warning'
                                }
                              >
                                {invalidWeight
                                  ? 'ບໍ່ຕົງຕາມເງືອນໄຂ'
                                  : submittable
                                    ? 'ພ້ອມຄຳນວນ'
                                    : missingGoldItem
                                      ? 'ເລືອກລາຍການຄຳ'
                                      : 'ປ້ອນໃຫ້ຄົບ'}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn-ghost h-7 min-h-[28px] cursor-pointer px-2 text-xs text-danger"
                              disabled={oldLines.length === 1}
                              aria-label={`ລຶບຄຳເກົ່າແຖວທີ ${i + 1}`}
                              onClick={() => setOldLines((p) => p.filter((_, idx) => idx !== i))}
                            >
                              ✕
                            </button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            <div className="min-w-0">
                              <label className="label mb-1 text-xs" htmlFor={`old-type-${i}`}>ປະເພດຄຳ</label>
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
                              <label className="label mb-1 text-xs" htmlFor={`old-item-${i}`}>
                                ລາຍການຄຳ{requiresItem && <span className="text-danger"> *</span>}
                              </label>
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
                              <label className="label mb-1 text-xs" htmlFor={`old-weight-${i}`}>ນ້ຳໜັກຈິງ (g)</label>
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
                              <label className="label mb-1 text-xs" htmlFor={`old-qty-${i}`}>ຈຳນວນ</label>
                              <input
                                id={`old-qty-${i}`}
                                className="input num"
                                type="number"
                                min={1}
                                step={1}
                                value={line.quantity}
                                onChange={(e) => setOld(i, { quantity: e.target.value })}
                                onBlur={(e) => setOld(i, { quantity: String(qty(e.target.value)) })}
                              />
                            </div>
                            <div className="min-w-0">
                              <span className="label mb-1 block text-xs">ເກນ standard (ອັດຕະໂນມັດ)</span>
                              <div
                                id={`old-std-${i}`}
                                className="input num flex items-center font-semibold text-fg-strong select-none bg-recessed"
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
                  <p className="text-xs text-muted">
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
                    <h3 className="text-sm font-semibold text-fg-strong">ລາຍການຄຳໃໝ່</h3>
                    {newLines.length > 1 && (
                      <span className="num badge bg-[var(--gold-tint)] text-[11px] font-semibold text-gold">
                        {newLines.length} ລາຍການ
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary h-8 min-h-[32px] shrink-0 cursor-pointer px-3 text-xs"
                    onClick={handleAddNew}
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-gold" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    ເພີ່ມຄຳໃໝ່
                  </button>
                </div>

                {newExceedsActualOld && (
                  <div role="alert" className="notice status-danger text-xs">
                    ນ້ຳໜັກລວມຄຳໃໝ່ (<strong className="num">{formatWeight(newActualWeightSumDec.toFixed(), 2)} g</strong>) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (<strong className="num">{formatWeight(oldActualWeightSumDec.toFixed())} g</strong>) — ນ້ຳໜັກຄຳໃໝ່ຕ້ອງບໍ່ເກີນຄຳເກົ່າ ຈຶ່ງຈະໄປຂັ້ນຕອນຕໍ່ໄປໄດ້
                  </div>
                )}

                {newLines.length === 0 ? (
                  <div className="recessed flex flex-col items-center justify-center gap-2 rounded-2xl p-8 text-center">
                    <p className="text-sm text-muted">ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)</p>
                    <button type="button" className="btn-secondary cursor-pointer text-xs" onClick={handleAddNew}>
                      + ເພີ່ມລາຍການຄຳໃໝ່
                    </button>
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
                            className={`recessed space-y-3 rounded-2xl p-4 transition-colors duration-150 ${
                              submittable ? 'border-[var(--border-hover)]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-[var(--row-line)] pb-2">
                              <div className="flex items-center gap-2">
                                <span className="badge bg-[var(--gold-tint)] font-bold text-gold">#{i + 1}</span>
                                <span
                                  className={
                                    invalidNewWeight || barBlocked
                                      ? 'status-danger'
                                      : submittable
                                        ? 'status-success'
                                        : 'status-warning'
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
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {linePreview && (
                                  <span className="num text-xs font-bold text-fg-strong">
                                    ຄ່າປ່ຽນ {formatLak(String(lineFeeTotal))} LAK
                                  </span>
                                )}
                                <button
                                  type="button"
                                  className="btn-ghost h-7 min-h-[28px] cursor-pointer px-2 text-xs text-danger"
                                  disabled={newLines.length === 1 && remainingLines.length === 0}
                                  aria-label={`ລຶບຄຳໃໝ່ແຖວທີ ${i + 1}`}
                                  onClick={() => setNewLines((p) => p.filter((_, idx) => idx !== i))}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                              <div className="min-w-0 lg:col-span-2">
                                <label className="label mb-1 text-xs" htmlFor={`new-sku-${i}`}>
                                  ລາຍການ (SKU)
                                  {disallowBarSkus && (
                                    <span className="ml-1.5 text-[11px] font-normal text-muted">
                                      (ສະເພາະຮູບປະພັນ)
                                    </span>
                                  )}
                                </label>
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
                                <label className="label mb-1 text-xs" htmlFor={`new-weight-${i}`}>ນ້ຳໜັກ (g)</label>
                                <NumberInput
                                  id={`new-weight-${i}`}
                                  decimals={2}
                                  readOnly
                                  aria-readonly="true"
                                  tabIndex={-1}
                                  className="input num font-semibold bg-recessed text-fg-strong cursor-not-allowed select-none"
                                  placeholder="0.00"
                                  value={line.weightG}
                                  onValueChange={() => {}}
                                />
                              </div>
                              <div className="min-w-0">
                                <span className="label mb-1 block text-xs">ເກນ standard (ອັດຕະໂນມັດ)</span>
                                <div
                                  id={`new-std-${i}`}
                                  className="input num flex items-center font-semibold text-fg-strong select-none bg-recessed"
                                >
                                  {line.standardWeightG ? `${formatWeight(line.standardWeightG)} g` : '—'}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <label className="label mb-1 text-xs" htmlFor={`new-qty-${i}`}>ຈຳນວນ</label>
                                <input
                                  id={`new-qty-${i}`}
                                  className="input num"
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
                                <label className="label mb-1 text-xs" htmlFor={`new-cabinet-${i}`}>
                                  ຕູ້ເຄື່ອງ<span className="text-danger"> *</span>
                                </label>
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
                                  <span className="label mb-1 text-xs">ຄ່າລາຍ</span>
                                  <div className="input flex items-center text-xs font-semibold text-success select-none">
                                    ປ່ຽນຟຣີ (0 LAK)
                                  </div>
                                </div>
                              ) : (
                                <div className="min-w-0 sm:col-span-1">
                                  <label className="label mb-1 text-xs" htmlFor={`new-pattern-${i}`}>
                                    ຄ່າລາຍ (LAK)<span className="text-danger"> *</span>
                                  </label>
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
                                <div className="flex flex-wrap gap-5 pb-2 text-xs text-muted sm:col-span-2">
                                  <span>ຄ່າຫຍຸບ: <strong className="num text-fg">{formatLak(linePreview.humpFee)} LAK</strong></span>
                                  <span>ຄ່າປ່ຽນຄຳແທ່ງ: <strong className="num text-fg">{formatLak(linePreview.barConvertFee)} LAK</strong></span>
                                  <span>ຄ່າລາຍ: <strong className="num text-fg">{formatLak(linePreview.patternFee)} LAK</strong></span>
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
                <p className="text-xs text-muted">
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
                    <h3 className="text-sm font-semibold text-fg-strong">ຄຳເກົ່າຄົງເຫຼືອ</h3>
                    {remainingLines.length > 1 && (
                      <span className="num badge bg-[var(--gold-tint)] text-[11px] font-semibold text-gold">
                        {remainingLines.length} ລາຍການ
                      </span>
                    )}
                    {remainingLines.length > 0 && preview && (
                      <span className="num badge border border-[var(--border-active)] bg-[var(--gold-tint)] text-[11px] font-semibold text-gold">
                        ລວມລາຄາຊື້ຄືນ: {formatLak(preview.shopBuybackPrice)} LAK
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary h-8 min-h-[32px] shrink-0 cursor-pointer px-3 text-xs"
                    onClick={handleAddRemaining}
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-gold" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    ເພີ່ມຄົງເຫຼືອ
                  </button>
                </div>

                {newExceedsActualOld && (
                  <div role="alert" className="notice status-danger text-xs">
                    ນ້ຳໜັກລວມຄຳໃໝ່ (<strong className="num">{formatWeight(newWeightSumDec.toFixed())} g</strong>) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (<strong className="num">{formatWeight(oldActualWeightSumDec.toFixed())} g</strong>) — ກະລຸນາກັບໄປຫຼຸດນ້ຳໜັກຄຳໃໝ່ໃນຂັ້ນຕອນທີ 2
                  </div>
                )}

                {!newExceedsActualOld && differenceNum > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-active)] bg-[var(--gold-tint)] px-4 py-3 text-xs">
                    <span className="text-fg">
                      ຍັງມີນ້ຳໜັກຄົງເຫຼືອ <strong className="num text-gold">{formatWeight(preview!.difference)} g</strong> ທີ່ຍັງບໍ່ທັນໄດ້ບັນທຶກ
                    </span>
                    <button
                      type="button"
                      onClick={fillRemainingDifference}
                      className="btn-primary !h-8 !min-h-0 cursor-pointer !px-3 text-xs"
                    >
                      + ຕື່ມ {formatWeight(preview!.difference)} g ໃຫ້ສົມດຸນ
                    </button>
                  </div>
                )}

                {remainingLines.length === 0 ? (
                  <div className="recessed flex flex-col items-center justify-center gap-2 rounded-2xl p-8 text-center">
                    <p className="text-sm text-muted">
                      ບໍ່ມີຄຳເກົ່າຄົງເຫຼືອ — ຖ້າປ່ຽນຄົບຕາມເກນແລ້ວ ສາມາດກົດ &quot;ຖັດໄປ&quot; ໄປຂັ້ນຕອນສະຫຼຸບໄດ້ເລີຍ
                    </p>
                    <button type="button" className="btn-secondary cursor-pointer text-xs" onClick={handleAddRemaining}>
                      + ເພີ່ມຄຳເກົ່າຄົງເຫຼືອ
                    </button>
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
                            className={`recessed space-y-3 rounded-2xl p-4 transition-colors duration-150 ${
                              ready ? 'border-[var(--border-hover)]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-[var(--row-line)] pb-2">
                              <div className="flex items-center gap-2">
                                <span className="badge bg-[var(--gold-tint)] font-bold text-gold">#{i + 1}</span>
                                <span className={ready ? 'status-success' : 'status-warning'}>
                                  {ready ? 'ພ້ອມຄຳນວນ' : 'ປ້ອນນ້ຳໜັກ'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {remPreview ? (
                                  <span className="num text-xs font-bold text-fg-strong">
                                    ລາຄາຊື້ຄືນ: {formatLak(remPreview.shopBuybackPrice)} LAK
                                  </span>
                                ) : ready && isPreviewing ? (
                                  <span className="live-dot text-[11px]">ກຳລັງຄຳນວນລາຄາ...</span>
                                ) : null}
                                <button
                                  type="button"
                                  className="btn-ghost h-7 min-h-[28px] cursor-pointer px-2 text-xs text-danger"
                                  aria-label={`ລຶບຄົງເຫຼືອແຖວທີ ${i + 1}`}
                                  onClick={() => setRemainingLines((p) => p.filter((_, idx) => idx !== i))}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="min-w-0">
                                <label className="label mb-1 text-xs" htmlFor={`rem-weight-${i}`}>ນ້ຳໜັກ (g)</label>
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
                                <label className="label mb-1 text-xs" htmlFor={`rem-qty-${i}`}>ຈຳນວນ</label>
                                <input
                                  id={`rem-qty-${i}`}
                                  className="input num"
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
                              <span className="text-[11px] text-muted">ເກນມາດຕະຖານ:</span>
                              {(
                                (goldKindFor((oldLines.find(isOldLineReady) ?? oldLines[0])?.goldTypeId ?? '') === 'BAR'
                                  ? BAR_TIER_PRESETS
                                  : JEWELRY_TIER_PRESETS) as readonly string[]
                              ).map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setRemaining(i, { weightG: preset })}
                                  className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] num transition-colors duration-150 ${
                                    line.weightG === preset
                                      ? 'border-[var(--border-active)] bg-[var(--gold-tint)] font-semibold text-gold'
                                      : 'border-line bg-transparent text-muted hover:border-[var(--border-hover)] hover:text-fg'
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
                <p className="text-xs text-muted">
                  ລະບົບດຶງນ້ຳໜັກຄົງເຫຼືອ (ເກນເກົ່າ − ຄຳໃໝ່) ແລະ ລາຄາຊື້ຄືນອັດຕະໂນມັດ — ສາມາດແກ້ໄຂ ຫຼື ແຍກເກນໄດ້ຕາມຕ້ອງການ
                </p>
              </section>
            )}

            {/* ── Step 4: ການຈ່າຍເງິນ & ສະຫຼຸບ ── */}
            {step === 4 && (
              <div className="space-y-5">
                <section aria-label="ການຈ່າຍເງິນ">
                  {isZeroPayable ? (
                    <div className="notice status-success flex items-center gap-2 text-xs">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                      <span>ມູນຄ່າສຸດທິເທົ່າກັບ 0 LAK — ບໍ່ຕ້ອງຈ່າຍ ຫຼື ຮັບເງິນເພີ່ມ</span>
                    </div>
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
                        <div role="alert" className="notice status-warning mt-3 text-xs">
                          ຍອດຍັງຂາດ <strong className="num">{formatLak(String(paymentRemaining))} LAK</strong> — ກະລຸນາປ້ອນຈຳນວນເງິນໃຫ້ຄົບກ່ອນບັນທຶກ
                        </div>
                      )}
                    </>
                  )}
                </section>

                <section aria-label="ສະຫຼຸບການຄຳນວນ" className="summary-card rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between border-b border-[var(--row-line)] pb-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gold">
                      ສະຫຼຸບການຄຳນວນ (§5.2)
                    </span>
                    <span className="live-dot text-[11px]">
                      {isPreviewing ? 'ກຳລັງຄຳນວນ...' : 'ຄຳນວນສົດ'}
                    </span>
                  </div>

                  <div className="my-4 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-xs text-muted">
                        {isIncomingPayment
                          ? 'ລູກຄ້າຕ້ອງຈ່າຍເພີ່ມໃຫ້ຮ້ານ'
                          : isZeroPayable
                            ? 'ມູນຄ່າສຸດທິ'
                            : 'ລວມເງິນຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'}
                      </div>
                      <div className="num mt-0.5 text-3xl font-bold tracking-tight text-gold-gradient">
                        {preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : '0 LAK'}
                      </div>
                    </div>
                  </div>

                  <div className="recessed grid grid-cols-2 gap-3 rounded-xl p-3 sm:grid-cols-5">
                    <div>
                      <div className="text-[11px] text-muted">ລາຄາຊື້ຄືນໜ້າຮ້ານ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                        {preview ? formatLak(preview.shopBuybackPrice) : '0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted">ຄ່າອ່ອນ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                        {preview ? formatLak(preview.softGoldFee) : '0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted">ຄ່າຫຍຸບ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                        {preview ? formatLak(preview.humpFee) : '0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted">ຄ່າປ່ຽນຄຳແທ່ງ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                        {preview ? formatLak(preview.barConvertFee) : '0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted">ຄ່າລາຍ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                        {preview ? formatLak(preview.patternFee) : '0'}
                      </div>
                    </div>
                  </div>
                </section>

                <div
                  role="status"
                  className={`notice flex flex-wrap items-center justify-between gap-2 text-xs ${
                    !preview
                      ? 'recessed border border-line text-muted'
                      : !newExceedsActualOld && preview.isBalanced
                        ? 'status-success'
                        : 'status-danger'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {!newExceedsActualOld && preview?.isBalanced && (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    )}
                    {!preview
                      ? 'ກະລຸນາປ້ອນລາຍການຄຳເກົ່າໃນຂັ້ນຕອນທີ 1'
                      : newExceedsActualOld && !preview.newExceedsActualOld
                        ? `ນ້ຳໜັກລວມຄຳໃໝ່ (${formatWeight(newActualWeightSumDec.toFixed(), 2)} g) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (${formatWeight(oldActualWeightSumDec.toFixed())} g) — ນ້ຳໜັກຄຳໃໝ່ຕ້ອງບໍ່ເກີນຄຳເກົ່າ`
                        : preview.isBalanced
                          ? 'ນ້ຳໜັກສົມດຸນ — ບັນທຶກໄດ້'
                          : preview.messageLo}
                  </span>
                  {!newExceedsActualOld && differenceNum > 0 && (
                    <button
                      type="button"
                      onClick={fillRemainingDifference}
                      className="btn-secondary !h-7 !min-h-0 cursor-pointer !px-2.5 text-[11px]"
                    >
                      + ຕື່ມຄົງເຫຼືອ {formatWeight(preview!.difference)} g
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Dialog>

      {/* ── History Table ── */}
      <div data-fade className="card">
        <div className="card-header">
          <h2 className="card-title">History ປ່ຽນເປັນເງິນ</h2>
          <span className="num text-xs text-muted">
            {filteredRows.length === rows.length
              ? `${rows.length} ລາຍການ`
              : `${filteredRows.length} / ${rows.length} ລາຍການ`}
          </span>
        </div>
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
                <button
                  type="button"
                  className="filter-clear text-xs"
                  onClick={() => {
                    setStatusFilter('');
                    setTxnTypeFilter('');
                  }}
                >
                  ລ້າງຕົວກອງ
                </button>
              )}
            </div>
          }
        />
        <div className="table-wrap" tabIndex={0} role="region" aria-label="History ປ່ຽນເປັນເງິນ">
          <table className="table">
            <thead>
              <tr>
                <th>ລະຫັດລາຍການ</th>
                <th>ວັນທີ</th>
                <th>ເບີໂທ</th>
                <th>ທຸລະກຳ</th>
                <th className="text-right">ນ້ຳໜັກເກົ່າ</th>
                <th className="text-right">ນ້ຳໜັກໃໝ່</th>
                <th className="text-right">ລວມເງິນທີ່ຕ້ອງຈ່າຍ</th>
                <th className="text-right">ຍອດຄ້າງຈ່າຍ</th>
                <th>ສະຖານະ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={row.id}>
                    <td className="font-mono text-xs font-semibold text-fg-strong">{row.code}</td>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td className="num">{row.customer.phone}</td>
                    <td>{row.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}</td>
                    <td className="num text-right">{formatWeight(String(oldG))}</td>
                    <td className="num text-right">{formatWeight(String(newG))}</td>
                    <td className="num text-right font-medium">{formatLak(row.totalPayable)}</td>
                    <td className="num text-right">{formatLak(row.outstandingAmount)}</td>
                    <td>
                      <span className={statusClass(row.status)}>
                        {STATUS_LABEL[row.status]?.lo ?? row.status}
                      </span>
                    </td>
                    <td>
                      <div className="text-xs font-medium text-fg">{row.createdBy ?? '—'}</div>
                      {showUpdated && (
                        <div className="mt-0.5 text-[11px] text-muted">ແກ້ໄຂ: {row.updatedBy}</div>
                      )}
                    </td>
                    <td className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                        {(row.status === 'APPROVED' || row.status === 'COMPLETED') && hasOutstanding && (
                          <button
                            type="button"
                            className="btn-secondary !h-8 !min-h-0 !px-2.5 text-xs"
                            onClick={() => {
                              setSettlingRow(row);
                              setSettlePayments(newPaymentLines());
                            }}
                          >
                            ຊຳລະຄ້າງ
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-ghost px-2 py-1 text-xs"
                          onClick={() => setViewingRow(row)}
                        >
                          ເບິ່ງ
                        </button>
                        {row.status === 'PENDING' && canAct && (
                          <button
                            type="button"
                            className="btn-ghost px-2 py-1 text-xs text-gold"
                            onClick={() => startEdit(row)}
                          >
                            ແກ້ໄຂ
                          </button>
                        )}
                        {row.status === 'PENDING' && canAct && (
                          <button
                            type="button"
                            className="btn-ghost px-2 py-1 text-xs text-danger"
                            onClick={() => {
                              setCancellingRow(row);
                              setCancelReason('');
                            }}
                          >
                            ຍົກເລີກ
                          </button>
                        )}
                        {(row.status === 'PENDING' || row.status === 'REJECTED' || row.status === 'CANCELLED') && canAct && (
                          <button
                            type="button"
                            className="btn-ghost px-2 py-1 text-xs text-danger"
                            onClick={() => setDeletingRow(row)}
                          >
                            ລຶບ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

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
            <div className="text-xs text-muted">
              {viewingDetail && (
                <>
                  ສ້າງເມື່ອ:{' '}
                  <span className="num font-medium text-fg">
                    {formatDateTime(viewingDetail.createdAt)}
                  </span>
                  {' · '}ຜູ້ບັນທຶກ:{' '}
                  <span className="font-medium text-fg">{viewingDetail.createdBy ?? '—'}</span>
                  {viewingDetail.updatedBy && viewingDetail.updatedBy !== viewingDetail.createdBy && (
                    <>
                      {' · '}ອະນຸມັດ/ແກ້ໄຂ:{' '}
                      <span className="font-medium text-fg">{viewingDetail.updatedBy}</span>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {viewingDetail &&
                (viewingDetail.status === 'APPROVED' || viewingDetail.status === 'COMPLETED') &&
                Number(viewingDetail.outstandingAmount) > 0 && (
                  <button
                    type="button"
                    className="btn-secondary cursor-pointer"
                    onClick={() => {
                      const target = viewingDetail;
                      setViewingRow(null);
                      setSettlingRow(target);
                      setSettlePayments(newPaymentLines());
                    }}
                  >
                    ຊຳລະຄ້າງ
                  </button>
                )}
              {viewingDetail &&
                viewingDetail.status === 'PENDING' &&
                canManageRow(viewingDetail) && (
                  <button
                    type="button"
                    className="btn-secondary cursor-pointer"
                    onClick={() => {
                      const target = viewingDetail;
                      setViewingRow(null);
                      startEdit(target);
                    }}
                  >
                    ແກ້ໄຂ
                  </button>
                )}
              <button
                type="button"
                className="btn-primary cursor-pointer"
                onClick={() => setViewingRow(null)}
              >
                ປິດ
              </button>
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
                <p className="text-xs text-muted">ກຳລັງໂຫຼດລາຍລະອຽດ...</p>
              )}
              {viewingDetail.rejectReason && (
                <div className="notice status-danger text-xs">
                  ເຫດຜົນປະຕິເສດ / ຍົກເລີກ: <b>{viewingDetail.rejectReason}</b>
                </div>
              )}

              {/* 1. ຂໍ້ມູນທົ່ວໄປ */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-recessed p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="text-[11px] text-muted">ລະຫັດ / ວັນທີສ້າງ</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-fg-strong">
                    {viewingDetail.code}
                  </div>
                  <div className="num mt-0.5 text-xs text-muted">
                    {formatDateTime(viewingDetail.createdAt)}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted">ລູກຄ້າ &amp; ທຸລະກຳ</div>
                  <div className="num mt-0.5 text-sm font-semibold text-fg-strong">
                    {viewingDetail.customer.phone}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded border border-line bg-surface px-2 py-0.5 font-medium text-fg">
                      {viewingDetail.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                    </span>
                    {viewingDetail.shapeCondition && (
                      <span className="rounded border border-line bg-surface px-2 py-0.5 text-muted">
                        ຮູບປະພັນ: {viewingDetail.shapeCondition === 'DAMAGED' ? 'ເສຍ' : 'ດີ'}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted">ສະຫຼຸບນ້ຳໜັກ</div>
                  <div className="num mt-0.5 text-xs text-fg">
                    ເກົ່າຈິງ: <strong className="text-fg-strong">{formatWeight(oldActualTotalDec)} g</strong>
                    <span className="text-muted"> (std {formatWeight(oldStdTotalDec)} g)</span>
                  </div>
                  <div className="num mt-0.5 text-xs text-fg">
                    ໃໝ່: <strong className="text-fg-strong">{formatWeight(newWeightTotalDec)} g</strong>
                    {' · '}ຄົງເຫຼືອ: <strong className="text-fg-strong">{formatWeight(remWeightTotalDec)} g</strong>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-muted">ສະຖານະ</div>
                  <div className="mt-1">
                    <span className={statusClass(viewingDetail.status)}>
                      {STATUS_LABEL[viewingDetail.status]?.lo ?? viewingDetail.status}
                    </span>
                  </div>
                  {viewingDetail.approvedAt && (
                    <div className="num mt-1 text-[11px] text-muted">
                      ອະນຸມັດ: {formatDateTime(viewingDetail.approvedAt)}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. ສະຫຼຸບຍອດເງິນ & ຄ່າທຳນຽມ */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-recessed/60 p-3.5">
                    <div className="text-xs text-muted">
                      {isIncoming ? 'ລູກຄ້າຈ່າຍເພີ່ມໃຫ້ຮ້ານ' : 'ລວມເງິນຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'}
                    </div>
                    <div className="num mt-1 text-lg font-bold text-gold">
                      {formatLak(payableDec.abs())} LAK
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-recessed/60 p-3.5">
                    <div className="text-xs text-muted">
                      {isIncoming ? 'ຮັບແລ້ວ' : 'ຈ່າຍແລ້ວ'}
                    </div>
                    <div className="num mt-1 text-lg font-bold text-success">
                      {formatLak(paidVal)} LAK
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-recessed/60 p-3.5">
                    <div className="text-xs text-muted">ຍອດຄ້າງຈ່າຍ</div>
                    <div
                      className={`num mt-1 text-lg font-bold ${
                        hasOutstanding ? 'text-danger' : 'text-fg-strong'
                      }`}
                    >
                      {formatLak(viewingDetail.outstandingAmount)} LAK
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-3 text-xs sm:grid-cols-5">
                  <div>
                    <span className="block text-[11px] text-muted">ລາຄາຊື້ຄືນຄົງເຫຼືອ</span>
                    <strong className="num mt-0.5 block font-semibold text-fg-strong">
                      {formatLak(remBuybackTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted">ຄ່າອ່ອນ</span>
                    <strong className="num mt-0.5 block font-semibold text-fg-strong">
                      {formatLak(viewingDetail.softGoldFee ?? '0')} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted">ຄ່າຫຍຸບ</span>
                    <strong className="num mt-0.5 block font-semibold text-fg-strong">
                      {formatLak(newHumpTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted">ຄ່າປ່ຽນຄຳແທ່ງ</span>
                    <strong className="num mt-0.5 block font-semibold text-fg-strong">
                      {formatLak(newBarFeeTotalDec)} LAK
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-muted">ຄ່າລາຍ</span>
                    <strong className="num mt-0.5 block font-semibold text-fg-strong">
                      {formatLak(newPatternTotalDec)} LAK
                    </strong>
                  </div>
                </div>
              </div>

              {/* 3. ຕາຕະລາງ ລາຍການຄຳເກົ່າ */}
              <div className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                    <svg
                      className="h-4 w-4 shrink-0 text-[var(--gold-icon)]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M6 3h12l4 6-10 13L2 9z" />
                      <path d="M2 9h20" />
                    </svg>
                    ລາຍການຄຳເກົ່າ
                  </div>
                  <span className="num text-xs text-muted">
                    {viewingDetail.oldLines.length} ລາຍການ · {formatWeight(oldActualTotalDec)} g
                  </span>
                </div>
                <div className="table-wrap rounded-lg border border-line bg-surface">
                  <table className="table text-xs">
                    <thead>
                      <tr>
                        <th className="w-10">#</th>
                        <th>ປະເພດຄຳ</th>
                        <th>ລາຍການຄຳ</th>
                        <th className="text-right">ນ້ຳໜັກຈິງ (g)</th>
                        <th className="text-right">ເກນ standard (g)</th>
                        <th className="text-right">ຈຳນວນ</th>
                        <th className="text-right">ລວມຈິງ (g)</th>
                        <th className="text-right">ລວມ standard (g)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingDetail.oldLines.map((l, idx) => {
                        const stdW = l.standardWeightG ?? l.weightG;
                        const rowActual = dec(l.weightG).mul(l.quantity);
                        const rowStd = dec(stdW).mul(l.quantity);
                        return (
                          <tr key={l.id}>
                            <td className="num text-muted">{idx + 1}</td>
                            <td className="font-medium text-fg-strong">
                              {l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                            </td>
                            <td>{l.goldItem?.nameLo ?? '—'}</td>
                            <td className="num text-right">{formatWeight(l.weightG)}</td>
                            <td className="num text-right">{formatWeight(stdW)}</td>
                            <td className="num text-right">{l.quantity}</td>
                            <td className="num text-right font-medium text-fg-strong">
                              {formatWeight(rowActual)}
                            </td>
                            <td className="num text-right font-medium text-fg-strong">
                              {formatWeight(rowStd)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                        <td colSpan={5} className="border-b-0">ລວມຄຳເກົ່າທັງໝົດ</td>
                        <td className="num border-b-0 text-right">{oldQtyTotal}</td>
                        <td className="num border-b-0 text-right">
                          {formatWeight(oldActualTotalDec)} g
                        </td>
                        <td className="num border-b-0 text-right">
                          {formatWeight(oldStdTotalDec)} g
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* 4. ຕາຕະລາງ ລາຍການຄຳໃໝ່ */}
              <div className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                    <svg
                      className="h-4 w-4 shrink-0 text-[var(--gold-icon)]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                      <path d="m3.3 7 8.7 5 8.7-5" />
                      <path d="M12 22V12" />
                    </svg>
                    ລາຍການຄຳໃໝ່
                  </div>
                  <span className="num text-xs text-muted">
                    {viewingDetail.newLines.length} ລາຍການ · {formatWeight(newWeightTotalDec)} g
                  </span>
                </div>
                <div className="table-wrap rounded-lg border border-line bg-surface">
                  <table className="table text-xs">
                    <thead>
                      <tr>
                        <th className="w-10">#</th>
                        <th>ລາຍການ (SKU)</th>
                        <th>ຕູ້ເຄື່ອງ</th>
                        <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                        <th className="text-right">ເກນ standard (g)</th>
                        <th className="text-right">ຈຳນວນ</th>
                        <th className="text-right">ນ້ຳໜັກລວມ (g)</th>
                        <th className="text-right">ຄ່າຫຍຸບ</th>
                        <th className="text-right">ຄ່າປ່ຽນແທ່ງ</th>
                        <th className="text-right">ຄ່າລາຍ</th>
                        <th className="text-right">ລວມຄ່າປ່ຽນ (LAK)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingDetail.newLines.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="py-4 text-center text-muted">
                            ບໍ່ມີລາຍການຄຳໃໝ່ (ປ່ຽນຄຳເກົ່າເປັນເງິນທັງໝົດ)
                          </td>
                        </tr>
                      ) : (
                        viewingDetail.newLines.map((l, idx) => {
                          const stdW = l.standardWeightG ?? l.weightG;
                          const rowWeight = dec(stdW).mul(l.quantity);
                          const rowHump = dec(l.humpFee ?? 0).mul(l.quantity);
                          const rowBar = dec(l.barConvertFee ?? 0).mul(l.quantity);
                          const rowPattern = dec(l.patternFee ?? 0).mul(l.quantity);
                          const rowFeeTotal = rowHump.plus(rowBar).plus(rowPattern);
                          return (
                            <tr key={l.id}>
                              <td className="num text-muted">{idx + 1}</td>
                              <td className="font-medium text-fg-strong">
                                {l.goldSku?.fullSkuName ?? 'SKU'}
                              </td>
                              <td>{l.cabinet?.nameLo ?? '—'}</td>
                              <td className="num text-right">{formatWeight(truncateWeight2(l.weightG))}</td>
                              <td className="num text-right">{formatWeight(stdW)}</td>
                              <td className="num text-right">{l.quantity}</td>
                              <td className="num text-right font-medium text-fg-strong">
                                {formatWeight(rowWeight)}
                              </td>
                              <td className="num text-right">{formatLak(rowHump)}</td>
                              <td className="num text-right">{formatLak(rowBar)}</td>
                              <td className="num text-right">{formatLak(rowPattern)}</td>
                              <td className="num text-right font-medium text-fg-strong">
                                {formatLak(rowFeeTotal)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {viewingDetail.newLines.length > 0 && (
                      <tfoot>
                        <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                          <td colSpan={5} className="border-b-0">ລວມຄຳໃໝ່ທັງໝົດ</td>
                          <td className="num border-b-0 text-right">{newQtyTotal}</td>
                          <td className="num border-b-0 text-right">
                            {formatWeight(newStdTotalDec)} g
                          </td>
                          <td className="num border-b-0 text-right">{formatLak(newHumpTotalDec)}</td>
                          <td className="num border-b-0 text-right">{formatLak(newBarFeeTotalDec)}</td>
                          <td className="num border-b-0 text-right">{formatLak(newPatternTotalDec)}</td>
                          <td className="num border-b-0 text-right">
                            {formatLak(newFeeGrandTotalDec)} LAK
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* 5. ຕາຕະລາງ ຄຳເກົ່າຄົງເຫຼືອ */}
              {remLines.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                      <svg
                        className="h-4 w-4 shrink-0 text-[var(--gold-icon)]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 8v8M8 12h8" />
                      </svg>
                      ຄຳເກົ່າຄົງເຫຼືອ
                    </div>
                    <span className="num text-xs text-muted">
                      {remLines.length} ລາຍການ · {formatWeight(remWeightTotalDec)} g
                    </span>
                  </div>
                  <div className="table-wrap rounded-lg border border-line bg-surface">
                    <table className="table text-xs">
                      <thead>
                        <tr>
                          <th className="w-10">#</th>
                          <th className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</th>
                          <th className="text-right">ຈຳນວນ</th>
                          <th className="text-right">ນ້ຳໜັກລວມ (g)</th>
                          <th className="text-right">ລາຄາຊື້ຄືນ (LAK)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {remLines.map((l, idx) => (
                          <tr key={l.id}>
                            <td className="num text-muted">{idx + 1}</td>
                            <td className="num text-right">{formatWeight(l.weightG)}</td>
                            <td className="num text-right">{l.quantity}</td>
                            <td className="num text-right font-medium text-fg-strong">
                              {formatWeight(dec(l.weightG).mul(l.quantity))}
                            </td>
                            <td className="num text-right font-medium text-fg-strong">
                              {formatLak(l.shopBuybackPrice)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                          <td colSpan={2} className="border-b-0">ລວມຄຳເກົ່າຄົງເຫຼືອ</td>
                          <td className="num border-b-0 text-right">{remQtyTotal}</td>
                          <td className="num border-b-0 text-right">
                            {formatWeight(remWeightTotalDec)} g
                          </td>
                          <td className="num border-b-0 text-right">
                            {formatLak(remBuybackTotalDec)} LAK
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* 6. ຕາຕະລາງ ລາຍລະອຽດການຈ່າຍເງິນ */}
              <div className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                    <svg
                      className="h-4 w-4 shrink-0 text-[var(--gold-icon)]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                    ລາຍລະອຽດການຈ່າຍເງິນ
                  </div>
                  <span className="num text-xs text-muted">
                    {detailPayments.length} ຊ່ອງທາງ
                  </span>
                </div>
                <div className="table-wrap rounded-lg border border-line bg-surface">
                  <table className="table text-xs">
                    <thead>
                      <tr>
                        <th className="w-10">#</th>
                        <th>ຮູບແບບຈ່າຍ</th>
                        <th>ສະກຸນເງິນ</th>
                        <th className="text-right">ຈຳນວນ</th>
                        <th className="text-right">= LAK</th>
                        <th className="text-right">ເງິນທອນ (LAK)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailPayments.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-muted">
                            ບໍ່ມີຂໍ້ມູນການຈ່າຍເງິນ
                          </td>
                        </tr>
                      ) : (
                        detailPayments.map((p, idx) => (
                          <tr key={p.id}>
                            <td className="num text-muted">{idx + 1}</td>
                            <td>
                              {p.method === 'BANK' ? 'ໂອນຜ່ານທະນາຄານ' : 'ເງິນສົດ'}
                              {p.method === 'BANK' && (
                                <span className="text-muted"> — {p.bankAccount?.nameLo ?? '—'}</span>
                              )}
                            </td>
                            <td>
                              <span className="rounded border border-line bg-recessed px-2 py-0.5 text-[11px] font-semibold text-fg">
                                {p.currency}
                              </span>
                            </td>
                            <td className="num text-right font-medium">
                              {formatByCurrency(p.amount, p.currency)}
                            </td>
                            <td className="num text-right font-medium text-fg-strong">
                              {formatLak(p.amountLak)}
                            </td>
                            <td className="num text-right">{formatLak(p.changeLak)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {detailPayments.length > 0 && (
                      <tfoot>
                        <tr className="border-t border-line bg-recessed/60 font-semibold text-fg-strong">
                          <td colSpan={4} className="border-b-0">ລວມການຊຳລະ</td>
                          <td className="num border-b-0 text-right">
                            {formatLak(paymentLakTotalDec)} LAK
                          </td>
                          <td className="num border-b-0 text-right">
                            {formatLak(paymentChangeTotalDec)} LAK
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* 7. ຕາຕະລາງ ປະຫວັດການດຳເນີນການ */}
              <div className="space-y-2.5 rounded-xl border border-line bg-recessed/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-gold">
                    <svg
                      className="h-4 w-4 shrink-0 text-[var(--gold-icon)]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <polyline points="12 7 12 12 15 14" />
                    </svg>
                    ປະຫວັດການດຳເນີນການ
                  </div>
                  <span className="num text-xs text-muted">
                    {detailLoading ? 'ກຳລັງໂຫຼດ...' : `${audits.length} ລາຍການ`}
                  </span>
                </div>
                <div className="table-wrap rounded-lg border border-line bg-surface">
                  <table className="table text-xs">
                    <thead>
                      <tr>
                        <th>ວັນທີ / ເວລາ</th>
                        <th>ເຫດການ</th>
                        <th>ຜູ້ດຳເນີນການ</th>
                        <th>ລາຍລະອຽດ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailLoading && audits.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-muted">
                            ກຳລັງໂຫຼດປະຫວັດ...
                          </td>
                        </tr>
                      ) : audits.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-muted">
                            ຍັງບໍ່ມີປະຫວັດການດຳເນີນການ
                          </td>
                        </tr>
                      ) : (
                        audits.map((a) => (
                          <tr key={a.id}>
                            <td className="num text-muted">{formatDateTime(a.createdAt)}</td>
                            <td>
                              <span className="rounded border border-line bg-recessed px-2 py-0.5 text-[11px] font-medium text-fg">
                                {AUDIT_ACTION_LABEL[a.action] ?? a.action}
                              </span>
                            </td>
                            <td className="font-medium text-fg-strong">
                              {a.actor?.fullName ?? '—'}
                            </td>
                            <td className="whitespace-normal text-fg">{a.summary ?? '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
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
            <button type="button" className="btn-secondary" onClick={() => setCancellingRow(null)}>
              ປິດ
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={cancelMutation.isPending}
              onClick={() =>
                cancellingRow && cancelMutation.mutate({ id: cancellingRow.id, reason: cancelReason })
              }
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            ຕ້ອງການຍົກເລີກລາຍການ <b className="font-mono text-fg">{cancellingRow?.code}</b> ແທ້ບໍ່?
          </p>
          <div>
            <label className="label" htmlFor="exchange-cancel-reason">ເຫດຜົນ (ທາງເລືອກ)</label>
            <input
              id="exchange-cancel-reason"
              className="input"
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
            <button type="button" className="btn-secondary" onClick={() => setDeletingRow(null)}>
              ຍົກເລີກ
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-muted">
          ຕ້ອງການລຶບລາຍການ <b className="font-mono text-fg">{deletingRow?.code}</b> ແທ້ບໍ່?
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
            <button type="button" className="btn-secondary" onClick={() => setSettlingRow(null)}>
              ຍົກເລີກ
            </button>
            <button
              type="button"
              className="btn-primary"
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
            </button>
          </div>
        }
      >
        {settlingRow && (
          <div className="space-y-4">
            <div className="recessed rounded-xl p-3 text-sm">
              ຍອດຄ້າງຊຳລະ: <strong className="num text-fg-strong">{formatLak(settlingRow.outstandingAmount)} LAK</strong>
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
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
        ok
          ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-success'
          : 'border-line bg-recessed text-muted'
      }`}
    >
      <span aria-hidden="true">{ok ? '✓' : '•'}</span>
      {label}
    </span>
  );
}
