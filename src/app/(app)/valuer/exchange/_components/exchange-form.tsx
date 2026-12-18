'use client';

import {
  type MutableRefObject,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Plus,
  Scale,
  X,
} from 'lucide-react';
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
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { useToast } from '@/components/toast';
import { NumberInput } from '@/components/number-input';
import { QueryErrorNotice } from '@/components/query-state';
import { GoldItemIdCombobox } from '@/components/gold-item-combobox';
import { SkuCombobox } from '@/components/sku-combobox';
import {
  calcTotalLak,
  MultiPayment,
  newPaymentLines,
  paymentPayload,
} from '@/components/multi-payment';
import type { PaymentLine, Rates } from '@/components/multi-payment';
import {
  ValuerFormShell,
  ValuerReceiptCard,
  ValuerSectionCard,
  type ValuerReadinessItem,
  type ValuerStepStatus,
} from '@/components/valuer-form-shell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type ExchangeStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export interface ExchangePayment {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string | null;
  currency: string;
  amount: string;
  amountLak: string;
  changeLak: string;
  bankAccount?: { nameLo: string } | null;
}

export interface ExchangeRow {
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

export interface ExchangeDetail extends ExchangeRow {
  audits?: Array<{
    id: string;
    action: string;
    summary: string | null;
    createdAt: string;
    actor?: { fullName: string } | null;
  }>;
}

export const EXCHANGE_STATUS_LABEL: Record<ExchangeStatus, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ' },
  REJECTED: { lo: 'ປະຕິເສດ' },
  COMPLETED: { lo: 'ສຳເລັດ' },
  CANCELLED: { lo: 'ຍົກເລີກ' },
};

export function canManageExchangeRow(
  row: Pick<ExchangeRow, 'createdById'>,
  user: ReturnType<typeof getStoredUser>,
): boolean {
  return (
    user?.role === 'ADMIN' ||
    user?.role === 'MANAGER' ||
    !row.createdById ||
    row.createdById === user?.id
  );
}

interface GoldType {
  id: string;
  code: string;
  nameLo: string;
}
interface GoldItem {
  id: string;
  code?: string;
  nameLo: string;
}
interface Sku {
  id: string;
  fullSkuName: string;
  weightG: string;
  category?: SkuGoldCategory;
  goldItem?: { code?: string };
}
interface Cabinet {
  id: string;
  nameLo: string;
}
interface BankAccount {
  id: string;
  code: string;
  nameLo: string;
}
interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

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

const emptyOld = (): OldLine => ({
  goldTypeId: '',
  goldItemId: '',
  weightG: '',
  quantity: '1',
  standardWeightG: '',
});

const emptyNew = (): NewLine => ({
  goldSkuId: '',
  cabinetId: '',
  weightG: '',
  standardWeightG: '',
  quantity: '1',
  patternFee: '',
});

const emptyRemaining = (): RemainingLine => ({
  weightG: '',
  quantity: '1',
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
const OLD_JEWELRY_TIER_PRESETS = ['15', '7.5', '3.75', '1.87', '1.12', '0.75', '0.37'] as const;
const JEWELRY_TIER_PRESETS = ['15', '7.5', '3.75', '1.875', '1.125', '0.75', '0.375'] as const;
const BAR_TIER_PRESETS = ['15', '7.5', '3.75', '1'] as const;

function mapInitialOldLines(detail: ExchangeDetail): OldLine[] {
  if (!detail.oldLines.length) return [emptyOld()];
  return detail.oldLines.map((l) => {
    const typeId = l.goldTypeId ?? l.goldType?.id ?? '';
    const isBarLine = l.goldType?.code === 'BAR';
    return {
      goldTypeId: typeId,
      goldItemId: isBarLine ? '' : (l.goldItemId ?? l.goldItem?.id ?? ''),
      weightG: String(Number(l.weightG)),
      quantity: String(l.quantity),
      standardWeightG: l.standardWeightG
        ? String(Number(l.standardWeightG))
        : String(Number(l.weightG)),
    };
  });
}

function mapInitialNewLines(detail: ExchangeDetail, skus: Sku[]): NewLine[] {
  if (!detail.newLines.length) return [];
  return detail.newLines.map((l) => {
    const skuId = l.goldSkuId ?? l.goldSku?.id ?? '';
    const matchedSku = skus.find((s) => s.id === skuId);
    const skuCategory: SkuGoldCategory = matchedSku
      ? skuCategoryOf(matchedSku)
      : (l.goldSku?.category ?? 'JEWELRY');
    const sourceWeight = matchedSku?.weightG ?? l.goldSku?.weightG ?? l.weightG;
    const displayWeight = formatSkuDisplayWeight2(sourceWeight) || String(Number(l.weightG));
    const derivedStd = deriveNewStandardWeight(skuCategory, sourceWeight);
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
        detail.txnType === 'FREE_EXCHANGE'
          ? ''
          : l.patternFee !== undefined &&
              l.patternFee !== null &&
              String(l.patternFee).trim() !== ''
            ? String(Number(l.patternFee))
            : '',
    };
  });
}

function mapInitialRemainingLines(detail: ExchangeDetail): RemainingLine[] {
  return (detail.remainingLines ?? []).map((l) => ({
    weightG: String(Number(l.weightG)),
    quantity: String(l.quantity),
  }));
}

function mapInitialPayments(detail: ExchangeDetail): PaymentLine[] {
  if (!detail.payments?.length) return newPaymentLines();
  return detail.payments.map((p) => ({
    method: p.method,
    bankAccountId: p.bankAccountId ?? undefined,
    currency: p.currency as PaymentLine['currency'],
    amount: String(Number(p.amount)),
  }));
}

function makeFormSnapshot(state: {
  phone: string;
  txnType: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE';
  shapeCondition: 'GOOD' | 'DAMAGED';
  oldLines: OldLine[];
  newLines: NewLine[];
  remainingLines: RemainingLine[];
  payments: PaymentLine[];
}): string {
  return JSON.stringify({
    phone: state.phone,
    txnType: state.txnType,
    shapeCondition: state.shapeCondition,
    oldLines: state.oldLines,
    newLines: state.newLines,
    remainingLines: state.remainingLines,
    payments: state.payments.map((p) => ({
      method: p.method,
      bankAccountId: p.bankAccountId ?? '',
      currency: p.currency,
      amount: p.amount,
    })),
  });
}

export interface ExchangeFormProps {
  mode: 'create' | 'edit';
  initialData?: ExchangeDetail;
}

/**
 * TOR §5.2 — Unified 2-Column Gold Exchange Workstation (Create & Edit).
 *
 * Replaces the legacy 4-step modal wizard: all three gold sections stay
 * visible and directly editable on the left column while live weight balance,
 * fee breakdown, and payment settlement stay sticky on the right column.
 */
export function ExchangeForm({ mode, initialData }: ExchangeFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();

  const isEdit = mode === 'edit' && Boolean(initialData);

  const initialPhone = isEdit && initialData ? initialData.customer.phone : '';
  const initialTxnType: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE' =
    isEdit && initialData && initialData.txnType === 'FREE_EXCHANGE'
      ? 'FREE_EXCHANGE'
      : 'EXCHANGE_TO_CASH';
  const initialShapeCondition: 'GOOD' | 'DAMAGED' =
    isEdit && initialData && initialData.shapeCondition === 'DAMAGED' ? 'DAMAGED' : 'GOOD';

  const [phone, setPhone] = useState(initialPhone);
  const [txnType, setTxnType] = useState<'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE'>(initialTxnType);
  const [shapeCondition, setShapeCondition] = useState<'GOOD' | 'DAMAGED'>(initialShapeCondition);
  const [oldLines, setOldLines] = useState<OldLine[]>(() =>
    isEdit && initialData ? mapInitialOldLines(initialData) : [emptyOld()],
  );
  const [newLines, setNewLines] = useState<NewLine[]>(() =>
    isEdit && initialData ? mapInitialNewLines(initialData, []) : [emptyNew()],
  );
  const [remainingLines, setRemainingLines] = useState<RemainingLine[]>(() =>
    isEdit && initialData ? mapInitialRemainingLines(initialData) : [],
  );
  const [payments, setPayments] = useState<PaymentLine[]>(() =>
    isEdit && initialData ? mapInitialPayments(initialData) : newPaymentLines(),
  );

  const [baselineSnapshot, setBaselineSnapshot] = useState<string>(() =>
    makeFormSnapshot({
      phone: initialPhone,
      txnType: initialTxnType,
      shapeCondition: initialShapeCondition,
      oldLines: isEdit && initialData ? mapInitialOldLines(initialData) : [emptyOld()],
      newLines: isEdit && initialData ? mapInitialNewLines(initialData, []) : [emptyNew()],
      remainingLines: isEdit && initialData ? mapInitialRemainingLines(initialData) : [],
      payments: isEdit && initialData ? mapInitialPayments(initialData) : newPaymentLines(),
    }),
  );
  const [isSubmitted, setIsSubmitted] = useState(false);

  const oldListRef = useRef<HTMLDivElement | null>(null);
  const newListRef = useRef<HTMLDivElement | null>(null);
  const remainingListRef = useRef<HTMLDivElement | null>(null);
  const scrollOldRef = useRef(false);
  const scrollNewRef = useRef(false);
  const scrollRemainingRef = useRef(false);
  const skipAutoRemainingRef = useRef(isEdit);
  const lastOldNewSigRef = useRef('');
  const editSkusReconciledRef = useRef(false);
  const editGoldTypesReconciledRef = useRef(false);
  const userTouchedFormRef = useRef(false);

  const [preview, setPreview] = useState<Preview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAllFees, setShowAllFees] = useState(false);

  const { data: shift } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  const {
    data: goldTypes = [],
    isError: goldTypesFailed,
    error: goldTypesError,
    refetch: refetchGoldTypes,
  } = useQuery({
    queryKey: ['catalog', 'gold-types'],
    queryFn: () => api.get<GoldType[]>('/catalog/gold-types?stockOnly=true'),
  });
  const {
    data: goldItems = [],
    isLoading: goldItemsLoading,
    isError: goldItemsFailed,
    error: goldItemsError,
    refetch: refetchGoldItems,
  } = useQuery({
    queryKey: ['catalog', 'gold-items'],
    queryFn: () => api.get<GoldItem[]>('/catalog/gold-items'),
  });
  const {
    data: skus = [],
    isLoading: skusLoading,
    isError: skusFailed,
    error: skusError,
    refetch: refetchSkus,
  } = useQuery({
    queryKey: ['skus'],
    queryFn: () => api.get<Sku[]>('/skus'),
  });
  const {
    data: cabinets = [],
    isError: cabinetsFailed,
    error: cabinetsError,
    refetch: refetchCabinets,
  } = useQuery({
    queryKey: ['catalog', 'cabinets'],
    queryFn: () => api.get<Cabinet[]>('/catalog/cabinets'),
  });
  const {
    isError: banksFailed,
    error: banksError,
    refetch: refetchBanks,
  } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<BankAccount[]>('/catalog/bank-accounts'),
  });
  const { data: rates } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
  });

  // In edit mode, reconcile new-line SKU display/standard weights once `skus` arrive
  // (before the user edits anything), keeping saved remainingLines and dirty state clean.
  useEffect(() => {
    if (!isEdit || !initialData || editSkusReconciledRef.current || skus.length === 0) return;
    editSkusReconciledRef.current = true;
    if (userTouchedFormRef.current) return;
    const reconciledNew = mapInitialNewLines(initialData, skus);
    skipAutoRemainingRef.current = true;
    setNewLines(reconciledNew);
    setBaselineSnapshot((prev) => {
      try {
        const parsed = JSON.parse(prev) as {
          phone: string;
          txnType: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE';
          shapeCondition: 'GOOD' | 'DAMAGED';
          oldLines: OldLine[];
          newLines: NewLine[];
          remainingLines: RemainingLine[];
          payments: PaymentLine[];
        };
        return makeFormSnapshot({ ...parsed, newLines: reconciledNew });
      } catch {
        return prev;
      }
    });
  }, [isEdit, initialData, skus]);

  // In edit mode, reconcile old-line BAR goldItemId cleanup once `goldTypes` arrive.
  useEffect(() => {
    if (!isEdit || !initialData || editGoldTypesReconciledRef.current || goldTypes.length === 0) {
      return;
    }
    editGoldTypesReconciledRef.current = true;
    if (userTouchedFormRef.current) return;
    const barIds = new Set(goldTypes.filter((t) => t.code === 'BAR').map((t) => t.id));
    const reconciledOld = mapInitialOldLines(initialData).map((line) =>
      barIds.has(line.goldTypeId) && line.goldItemId ? { ...line, goldItemId: '' } : line,
    );
    setOldLines(reconciledOld);
    setBaselineSnapshot((prevSnap) => {
      try {
        const parsed = JSON.parse(prevSnap) as {
          phone: string;
          txnType: 'EXCHANGE_TO_CASH' | 'FREE_EXCHANGE';
          shapeCondition: 'GOOD' | 'DAMAGED';
          oldLines: OldLine[];
          newLines: NewLine[];
          remainingLines: RemainingLine[];
          payments: PaymentLine[];
        };
        return makeFormSnapshot({ ...parsed, oldLines: reconciledOld });
      } catch {
        return prevSnap;
      }
    });
  }, [isEdit, initialData, goldTypes]);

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

  const goldKindFor = useCallback(
    (goldTypeId: string): Exclude<ExchangeGoldKind, 'BOILED'> | null => {
      const code = goldTypes.find((t) => t.id === goldTypeId)?.code;
      if (code === 'GOOD' || code === 'HUMP' || code === 'BAR') return code;
      return null;
    },
    [goldTypes],
  );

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
    [oldLines, goldKindFor],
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
          goldItemId: isBarLine ? undefined : l.goldItemId || undefined,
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
        patternFee: txnType === 'FREE_EXCHANGE' ? undefined : l.patternFee.trim() || undefined,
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
    if (parsed.oldLines.length === 0) {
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
  }, [previewKey]);

  // ຖ້າຜູ້ໃຊ້ກັບໄປປ່ຽນຄຳເກົ່າເປັນ ຄຳດີ/ຄຳຫຍຸບ ແລ້ວມີ SKU ຄຳແທ່ງຄ້າງຢູ່ → ລ້າງອອກອັດຕະໂນມັດ ແລະ ແຈ້ງເຕືອນ.
  useEffect(() => {
    if (!disallowBarSkus || skus.length === 0) return;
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
  }, [disallowBarSkus, skus, newLines, toast]);

  const markTouched = () => {
    userTouchedFormRef.current = true;
  };

  const setOld = (i: number, patch: Partial<OldLine>) => {
    markTouched();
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
  };

  const setNew = (i: number, patch: Partial<NewLine>) => {
    markTouched();
    setNewLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };

  const setRemaining = (i: number, patch: Partial<RemainingLine>) => {
    markTouched();
    setRemainingLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };

  const handleAddOld = () => {
    markTouched();
    scrollOldRef.current = true;
    setOldLines((p) => [...p, emptyOld()]);
  };

  const handleAddNew = () => {
    markTouched();
    scrollNewRef.current = true;
    setNewLines((p) => [...p, emptyNew()]);
  };

  const handleAddRemaining = () => {
    markTouched();
    scrollRemainingRef.current = true;
    setRemainingLines((p) => [...p, emptyRemaining()]);
  };

  const fillRemainingDifference = () => {
    if (!preview) return;
    const diff = Number(preview.difference);
    if (!Number.isFinite(diff) || diff <= 0) return;

    markTouched();
    const firstOld = oldLines.find(isOldLineReady) ?? oldLines[0];
    const primaryKind = goldKindFor(firstOld?.goldTypeId ?? '') ?? 'HUMP';
    const linesToFill = buildAutoRemainingLines(preview.difference, primaryKind);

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
  const exceedsActualOldLocal =
    oldActualWeightSumDec.gt(0) && newActualWeightSumDec.gt(oldActualWeightSumDec);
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
    if ((isEdit && !userTouchedFormRef.current) || skipAutoRemainingRef.current) {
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
  }, [
    isEdit,
    oldNewSignature,
    oldStdWeightSumDec,
    newWeightSumDec,
    exceedsActualOldLocal,
    oldLines,
    goldTypes,
  ]);

  useScrollOnAdd(oldLines.length, scrollOldRef, oldListRef, 'old-type');
  useScrollOnAdd(newLines.length, scrollNewRef, newListRef, 'new-sku');
  useScrollOnAdd(remainingLines.length, scrollRemainingRef, remainingListRef, 'rem-weight');

  const payableNum = preview ? Number(preview.totalPayable) : 0;
  const isIncomingPayment = payableNum < 0;
  const isZeroPayable = preview !== null && Math.abs(payableNum) < 0.0001;
  const absOwedLak = preview ? String(Math.abs(payableNum)) : undefined;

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
      const rate =
        l.currency === 'THB' ? Number(rates?.thbBuybackRate ?? 0) : Number(rates?.usdBuybackRate ?? 0);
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
  const canSave =
    hasOpenShift &&
    phoneValid &&
    allLinesValid &&
    !newExceedsActualOld &&
    !isPreviewing &&
    preview?.isBalanced === true &&
    paymentReady;

  const currentSnapshot = useMemo(
    () =>
      makeFormSnapshot({
        phone,
        txnType,
        shapeCondition,
        oldLines,
        newLines,
        remainingLines,
        payments,
      }),
    [phone, txnType, shapeCondition, oldLines, newLines, remainingLines, payments],
  );
  const isDirty = !isSubmitted && currentSnapshot !== baselineSnapshot;

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = {
        ...previewPayload,
        phone,
        payments: isZeroPayable ? [] : paymentPayload(payments),
      };
      return isEdit && initialData
        ? api.patch(`/exchange/${initialData.id}`, body)
        : api.post('/exchange', body);
    },
    onSuccess: () => {
      setIsSubmitted(true);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['exchange'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('ດຳເນີນການສຳເລັດ');
      router.push('/valuer/exchange');
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const isSubmitting = saveMutation.isPending || isSubmitted;

  const handleSubmit = () => {
    if (!canSave || isSubmitting) return;
    saveMutation.mutate();
  };

  // Compute section statuses for Section Cards
  const anyOldInvalidWeight = oldLines.some((line) => {
    const kind = goldKindFor(line.goldTypeId);
    if (!kind || Number(line.weightG) <= 0) return false;
    return !deriveOldStandardWeight(kind, line.weightG).valid;
  });
  const anyNewInvalid = newLines.some((line) => {
    if (isNewLineBarBlocked(line)) return true;
    const selectedSku = skus.find((s) => s.id === line.goldSkuId);
    if (!selectedSku || Number(selectedSku.weightG) <= 0) return false;
    return !deriveNewStandardWeight(skuCategoryOf(selectedSku), selectedSku.weightG).valid;
  });

  const customerStepStatus: ValuerStepStatus = phoneValid ? 'complete' : 'current';

  const oldStepStatus: ValuerStepStatus = anyOldInvalidWeight
    ? 'error'
    : allOldValid
      ? 'complete'
      : 'current';

  const newStepStatus: ValuerStepStatus =
    newExceedsActualOld || anyNewInvalid
      ? 'error'
      : allNewValid && (newLines.length > 0 || remainingLines.length > 0) && allOldValid
        ? 'complete'
        : oldStepStatus === 'complete'
          ? 'current'
          : 'pending';

  const remainingStepStatus: ValuerStepStatus =
    !newExceedsActualOld && preview !== null && !preview.isBalanced
      ? 'error'
      : !newExceedsActualOld && preview?.isBalanced === true && allRemainingValid
        ? 'complete'
        : newStepStatus === 'complete'
          ? 'current'
          : 'pending';

  const validOldCount = oldLines.filter(isOldLineSubmittable).length;
  const validNewCount = newLines.filter(isNewLineSubmittable).length;

  const readiness: ValuerReadinessItem[] = [
    { ok: hasOpenShift, label: hasOpenShift ? 'ກະເປີດຢູ່' : 'ຍັງບໍ່ເປີດກະ' },
    { ok: phoneValid, label: `ເບີໂທ ${phone.length}/8` },
    { ok: allOldValid, label: `ຄຳເກົ່າ ${validOldCount}/${oldLines.length}` },
    {
      ok: allNewValid && !newExceedsActualOld,
      label: newLines.length === 0 ? 'ຄຳໃໝ່ 0' : `ຄຳໃໝ່ ${validNewCount}/${newLines.length}`,
    },
    {
      ok: !newExceedsActualOld && allLinesValid && preview?.isBalanced === true,
      label: 'ນ້ຳໜັກສົມດຸນ',
    },
    { ok: paymentReady, label: isZeroPayable ? '0 LAK' : 'ການຈ່າຍເງິນ' },
  ];

  const primaryOldKind = goldKindFor((oldLines.find(isOldLineReady) ?? oldLines[0])?.goldTypeId ?? '');
  const displayedStdOldG = preview ? preview.standardOldWeightG : String(oldStdWeightSum);
  const displayedNewStdG = preview ? preview.totalNewWeightG : String(newWeightSum);
  const displayedRemG = preview ? preview.totalRemainingWeightG : String(remainingWeightSum);

  const breakdownRows = [
    {
      key: 'shopBuybackPrice',
      label: 'ລາຄາຊື້ຄືນໜ້າຮ້ານ',
      value: preview ? preview.shopBuybackPrice : '0',
      numValue: preview ? Number(preview.shopBuybackPrice) : 0,
      alwaysShow: remainingLines.length > 0,
    },
    {
      key: 'softGoldFee',
      label: 'ຄ່າອ່ອນ',
      value: preview ? preview.softGoldFee : '0',
      numValue: preview ? Number(preview.softGoldFee) : 0,
      alwaysShow: false,
    },
    {
      key: 'humpFee',
      label: 'ຄ່າຫຍຸບ',
      value: preview ? preview.humpFee : '0',
      numValue: preview ? Number(preview.humpFee) : 0,
      alwaysShow: false,
    },
    {
      key: 'barConvertFee',
      label: 'ຄ່າປ່ຽນຄຳແທ່ງ',
      value: preview ? preview.barConvertFee : '0',
      numValue: preview ? Number(preview.barConvertFee) : 0,
      alwaysShow: false,
    },
    {
      key: 'patternFee',
      label: 'ຄ່າລາຍ',
      value: preview ? preview.patternFee : '0',
      numValue: preview ? Number(preview.patternFee) : 0,
      alwaysShow: false,
    },
  ];
  const defaultVisibleBreakdownRows = breakdownRows.filter((r) => r.alwaysShow || r.numValue !== 0);
  const hasHiddenBreakdownRows = defaultVisibleBreakdownRows.length < breakdownRows.length;
  const displayedBreakdownRows = showAllFees ? breakdownRows : defaultVisibleBreakdownRows;

  const mobileSummaryLabel = isIncomingPayment
    ? 'ລູກຄ້າຈ່າຍຮ້ານ'
    : isZeroPayable
      ? 'ບໍ່ມີຍອດຊຳລະ'
      : 'ຮ້ານຈ່າຍລູກຄ້າ';
  const mobileSummaryValue = preview
    ? `${formatLak(String(Math.abs(payableNum)))} LAK`
    : '0 LAK';

  const banners = (
    <>
      {goldTypesFailed && (
        <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />
      )}
      {goldItemsFailed && (
        <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />
      )}
      {skusFailed && <QueryErrorNotice error={skusError} onRetry={() => void refetchSkus()} />}
      {cabinetsFailed && (
        <QueryErrorNotice error={cabinetsError} onRetry={() => void refetchCabinets()} />
      )}
      {banksFailed && <QueryErrorNotice error={banksError} onRetry={() => void refetchBanks()} />}

      {!hasOpenShift && (
        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="text-xs">
            ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນຈຶ່ງຈະບັນທຶກລາຍການໄດ້
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert id="exchange-form-error" variant="destructive">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}
    </>
  );

  const leftColumn = (
    <>
      {/* ── Card 1: ຂໍ້ມູນລູກຄ້າ & ທຸລະກຳ ── */}
      <ValuerSectionCard
        id="exchange-customer"
        stepNumber={1}
        title="ຂໍ້ມູນລູກຄ້າ & ທຸລະກຳ"
        status={customerStepStatus}
      >
        <div className="grid gap-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <div className="mb-1.5 flex items-center justify-between">
              <Label className="text-xs text-muted-foreground" htmlFor="phone">
                ເບີໂທ (8 ໂຕ)
              </Label>
              <span
                className={`num text-[11px] font-semibold ${
                  phoneValid ? 'text-[var(--success)]' : 'text-muted-foreground'
                }`}
              >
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
              onChange={(e) => {
                markTouched();
                setPhone(e.target.value.replace(/\D/g, ''));
              }}
            />
          </div>

          <div className="sm:col-span-5">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
              ປະເພດທຸລະກຳ
            </span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ປະເພດທຸລະກຳ">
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
                    onClick={() => {
                      markTouched();
                      setTxnType(val);
                    }}
                    className={`h-10 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary/20'
                        : 'border-border bg-secondary/40 text-foreground hover:border-[var(--border-hover)]'
                    }`}
                  >
                    {labelLo}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-3">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
              ຮູບປະພັນ
            </span>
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
                    onClick={() => {
                      markTouched();
                      setShapeCondition(val);
                    }}
                    className={`h-10 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary/20'
                        : 'border-border bg-secondary/40 text-foreground hover:border-[var(--border-hover)]'
                    }`}
                  >
                    {labelLo}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ValuerSectionCard>

      {/* ── Card 2: ລາຍການຄຳເກົ່າ ── */}
      <ValuerSectionCard
        id="exchange-old"
        stepNumber={2}
        title="ລາຍການຄຳເກົ່າ"
        status={oldStepStatus}
        flushBody
        headerRight={
          <>
            {oldLines.length > 1 && (
              <span className="num text-xs font-medium text-muted-foreground">
                {oldLines.length} ລາຍການ
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 cursor-pointer transition-colors duration-150"
              onClick={handleAddOld}
            >
              <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
              ເພີ່ມຄຳເກົ່າ
            </Button>
          </>
        }
      >
        <div ref={oldListRef} className="divide-y divide-border/70">
          {oldLines.map((line, i) => {
            const kind = goldKindFor(line.goldTypeId);
            const isBar = kind === 'BAR';
            const requiresItem = requiresOldGoldItem(line);
            const missingGoldItem = requiresItem && !line.goldItemId;
            const oldCheck =
              kind && Number(line.weightG) > 0
                ? deriveOldStandardWeight(kind, line.weightG)
                : null;
            const invalidWeight = Boolean(oldCheck && !oldCheck.valid);
            const tierPresets = (
              isBar ? BAR_TIER_PRESETS : OLD_JEWELRY_TIER_PRESETS
            ) as readonly string[];

            return (
              <div key={i} className="space-y-3.5 px-5 py-4 sm:px-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="num font-semibold text-muted-foreground">#{i + 1}</span>
                    <span className="text-border" aria-hidden="true">
                      ·
                    </span>
                    <span
                      id={`old-std-${i}`}
                      className={`num ${
                        line.standardWeightG
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {line.standardWeightG
                        ? `ເກນ ${formatWeight(line.standardWeightG)} g`
                        : 'ເກນ —'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 cursor-pointer text-muted-foreground hover:bg-[var(--danger-bg)] hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={oldLines.length === 1}
                    aria-label={`ລຶບຄຳເກົ່າແຖວທີ ${i + 1}`}
                    onClick={() => {
                      markTouched();
                      setOldLines((p) => p.filter((_, idx) => idx !== i));
                    }}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <Label
                        className="mb-1 block text-xs text-muted-foreground"
                        htmlFor={`old-type-${i}`}
                      >
                        ປະເພດຄຳ
                      </Label>
                      <select
                        id={`old-type-${i}`}
                        className="input"
                        value={line.goldTypeId}
                        onChange={(e) => setOld(i, { goldTypeId: e.target.value })}
                      >
                        <option value="">— ເລືອກປະເພດຄຳ —</option>
                        {selectableGoldTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nameLo}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <Label
                        className="mb-1 block text-xs text-muted-foreground"
                        htmlFor={`old-item-${i}`}
                      >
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
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <Label
                        className="mb-1 block text-xs text-muted-foreground"
                        htmlFor={`old-weight-${i}`}
                      >
                        ນ້ຳໜັກຈິງ (g)
                      </Label>
                      <NumberInput
                        id={`old-weight-${i}`}
                        decimals={2}
                        className={`input num font-semibold ${
                          invalidWeight ? '!border-[var(--danger-border)]' : ''
                        }`}
                        placeholder="0.00"
                        value={line.weightG}
                        onValueChange={(v) => setOld(i, { weightG: v })}
                      />
                      {kind && (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {tierPresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setOld(i, { weightG: preset })}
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
                      )}
                    </div>

                    <div className="min-w-0">
                      <Label
                        className="mb-1 block text-xs text-muted-foreground"
                        htmlFor={`old-qty-${i}`}
                      >
                        ຈຳນວນ
                      </Label>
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
      </ValuerSectionCard>

      {/* ── Card 3: ລາຍການຄຳໃໝ່ ── */}
      <ValuerSectionCard
        id="exchange-new"
        stepNumber={3}
        title="ລາຍການຄຳໃໝ່"
        status={newStepStatus}
        flushBody
        headerRight={
          <>
            {newLines.length > 1 && (
              <span className="num text-xs font-medium text-muted-foreground">
                {newLines.length} ລາຍການ
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 cursor-pointer transition-colors duration-150"
              onClick={handleAddNew}
            >
              <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
              ເພີ່ມຄຳໃໝ່
            </Button>
          </>
        }
      >
        {newExceedsActualOld && (
          <div className="border-b border-border/70 px-5 py-3.5 sm:px-6">
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription className="text-xs">
                ນ້ຳໜັກລວມຄຳໃໝ່ (
                <strong className="num">
                  {formatWeight(newActualWeightSumDec.toFixed(), 2)} g
                </strong>
                ) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (
                <strong className="num">
                  {formatWeight(oldActualWeightSumDec.toFixed())} g
                </strong>
                )
                {newExceedsActualOldAmount ? (
                  <>
                    {' '}
                    (<span className="num">+{newExceedsActualOldAmount} g</span>)
                  </>
                ) : null}{' '}
                — ນ້ຳໜັກຄຳໃໝ່ຕ້ອງບໍ່ເກີນຄຳເກົ່າ
              </AlertDescription>
            </Alert>
          </div>
        )}

        {newLines.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
            <p className="text-xs text-muted-foreground">ບໍ່ມີຄຳໃໝ່ (ປ່ຽນເປັນເງິນທັງໝົດ)</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer transition-colors duration-150"
              onClick={handleAddNew}
            >
              <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
              ເພີ່ມຄຳໃໝ່
            </Button>
          </div>
        ) : (
          <div ref={newListRef} className="divide-y divide-border/70">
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
                const nonZeroFeeParts = linePreview
                  ? [
                      Number(linePreview.humpFee) > 0
                        ? `ຄ່າຫຍຸບ ${formatLak(linePreview.humpFee)} LAK`
                        : null,
                      Number(linePreview.barConvertFee) > 0
                        ? `ຄ່າປ່ຽນແທ່ງ ${formatLak(linePreview.barConvertFee)} LAK`
                        : null,
                      Number(linePreview.patternFee) > 0
                        ? `ຄ່າລາຍ ${formatLak(linePreview.patternFee)} LAK`
                        : null,
                    ].filter((part): part is string => Boolean(part))
                  : [];

                return (
                  <div key={i} className="space-y-3.5 px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="num font-semibold text-muted-foreground">#{i + 1}</span>
                        {(line.weightG || line.standardWeightG) && (
                          <>
                            <span className="text-border" aria-hidden="true">
                              ·
                            </span>
                            <span id={`new-weight-${i}`} className="num text-muted-foreground">
                              ນ້ຳໜັກ{' '}
                              <strong className="font-medium text-foreground">
                                {line.weightG ? `${formatWeight(line.weightG, 2)} g` : '—'}
                              </strong>
                            </span>
                            <span className="text-border" aria-hidden="true">
                              ·
                            </span>
                            <span id={`new-std-${i}`} className="num text-muted-foreground">
                              ເກນ{' '}
                              <strong className="font-medium text-foreground">
                                {line.standardWeightG
                                  ? `${formatWeight(line.standardWeightG)} g`
                                  : '—'}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {linePreview && (
                          <span
                            className="num text-xs font-semibold text-foreground"
                            title={
                              nonZeroFeeParts.length > 0 ? nonZeroFeeParts.join(' · ') : undefined
                            }
                          >
                            ຄ່າປ່ຽນ {formatLak(String(lineFeeTotal))} LAK
                          </span>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 cursor-pointer text-muted-foreground hover:bg-[var(--danger-bg)] hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                          disabled={newLines.length === 1 && remainingLines.length === 0}
                          aria-label={`ລຶບຄຳໃໝ່ແຖວທີ ${i + 1}`}
                          onClick={() => {
                            markTouched();
                            setNewLines((p) => p.filter((_, idx) => idx !== i));
                          }}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <Label
                            className="mb-1 block text-xs text-muted-foreground"
                            htmlFor={`new-sku-${i}`}
                          >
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
                          <Label
                            className="mb-1 block text-xs text-muted-foreground"
                            htmlFor={`new-cabinet-${i}`}
                          >
                            ຕູ້ເຄື່ອງ<span className="text-danger"> *</span>
                          </Label>
                          <select
                            id={`new-cabinet-${i}`}
                            className={`input ${
                              ready && missingCabinet ? '!border-[var(--warning-border)]' : ''
                            }`}
                            value={line.cabinetId}
                            onChange={(e) => setNew(i, { cabinetId: e.target.value })}
                          >
                            <option value="">— ເລືອກຕູ້ —</option>
                            {cabinets.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nameLo}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <Label
                            className="mb-1 block text-xs text-muted-foreground"
                            htmlFor={`new-qty-${i}`}
                          >
                            ຈຳນວນ
                          </Label>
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

                        {txnType === 'FREE_EXCHANGE' ? (
                          <div className="min-w-0">
                            <span className="mb-1 block text-xs font-medium text-muted-foreground">
                              ຄ່າລາຍ (LAK)
                            </span>
                            <div className="flex h-10 select-none items-center rounded-md border border-border/70 bg-secondary/40 px-3 text-xs font-medium text-[var(--success)]">
                              ປ່ຽນຟຣີ (0 LAK)
                            </div>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <Label
                              className="mb-1 block text-xs text-muted-foreground"
                              htmlFor={`new-pattern-${i}`}
                            >
                              ຄ່າລາຍ (LAK)<span className="text-danger"> *</span>
                            </Label>
                            <NumberInput
                              id={`new-pattern-${i}`}
                              decimals={0}
                              className={`input num ${
                                ready && missingPatternFee ? '!border-[var(--warning-border)]' : ''
                              }`}
                              placeholder="0"
                              value={line.patternFee}
                              onValueChange={(v) => setNew(i, { patternFee: v })}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {nonZeroFeeParts.length > 0 && (
                      <p className="num text-[11px] text-muted-foreground">
                        {nonZeroFeeParts.join(' · ')}
                      </p>
                    )}

                    {barBlocked && (
                      <p role="alert" className="text-xs font-medium text-danger">
                        ຫ້າມເລືອກຄຳແທ່ງ — ຄຳເກົ່າເປັນຄຳດີ ຫຼື ຄຳຫຍຸບ
                      </p>
                    )}
                    {invalidNewWeight && newCheck?.errorLo && (
                      <p role="alert" className="text-xs font-medium text-danger">
                        {newCheck.errorLo}
                      </p>
                    )}
                    {!invalidNewWeight && !barBlocked && ready && (missingCabinet || missingPatternFee) && (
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
      </ValuerSectionCard>

      {/* ── Card 4: ຄຳເກົ່າຄົງເຫຼືອ ── */}
      <ValuerSectionCard
        id="exchange-remaining"
        stepNumber={4}
        title="ຄຳເກົ່າຄົງເຫຼືອ"
        status={remainingStepStatus}
        flushBody
        headerRight={
          <>
            {!newExceedsActualOld && differenceNum > 0 && preview && (
              <Button
                type="button"
                size="sm"
                className="shrink-0 cursor-pointer transition-colors duration-150"
                onClick={fillRemainingDifference}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                ຕື່ມສ່ວນຕ່າງ {formatWeight(preview.difference)} g
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 cursor-pointer transition-colors duration-150"
              onClick={handleAddRemaining}
            >
              <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
              ເພີ່ມ
            </Button>
          </>
        }
      >
        {/* Single Live Weight Balance Bar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 bg-secondary/35 px-5 py-3 text-xs sm:px-6 ${
            remainingLines.length > 0 || newExceedsActualOld ? 'border-b border-border/70' : ''
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Scale className="h-3.5 w-3.5 shrink-0 text-[var(--gold-text)]" aria-hidden="true" />
            <span className="text-muted-foreground">
              ເກນເກົ່າ{' '}
              <strong className="num text-foreground">{formatWeight(displayedStdOldG)} g</strong>
            </span>
            <span className="text-muted-foreground" aria-hidden="true">
              =
            </span>
            <span className="text-muted-foreground">
              ຄຳໃໝ່{' '}
              <strong className="num text-foreground">{formatWeight(displayedNewStdG)} g</strong>
              {' + '}
              ຄົງເຫຼືອ{' '}
              <strong className="num text-foreground">{formatWeight(displayedRemG)} g</strong>
            </span>
          </div>

          <div>
            {newExceedsActualOld ? (
              <Badge variant="destructive" className="num">
                ຄຳໃໝ່ເກີນ{newExceedsActualOldAmount ? ` +${newExceedsActualOldAmount} g` : ''}
              </Badge>
            ) : preview ? (
              <Badge
                variant={preview.isBalanced ? 'success' : 'destructive'}
                className="num gap-1"
              >
                {preview.isBalanced ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    <span>ສົມດຸນ</span>
                  </>
                ) : differenceNum > 0 ? (
                  `ຂາດ ${formatWeight(preview.difference)} g`
                ) : (
                  `ເກີນ ${formatWeight(String(Math.abs(differenceNum)))} g`
                )}
              </Badge>
            ) : (
              <Badge variant="secondary">ລໍຖ້າຄຳເກົ່າ</Badge>
            )}
          </div>
        </div>

        {newExceedsActualOld && (
          <div
            className={`px-5 py-3.5 sm:px-6 ${
              remainingLines.length > 0 ? 'border-b border-border/70' : ''
            }`}
          >
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription className="text-xs">
                ນ້ຳໜັກລວມຄຳໃໝ່ (
                <strong className="num">
                  {formatWeight(newActualWeightSumDec.toFixed(), 2)} g
                </strong>
                ) ເກີນນ້ຳໜັກລວມຄຳເກົ່າ (
                <strong className="num">{formatWeight(oldActualWeightSumDec.toFixed())} g</strong>)
                — ກະລຸນາຫຼຸດນ້ຳໜັກຄຳໃໝ່ໃນສ່ວນທີ 3
              </AlertDescription>
            </Alert>
          </div>
        )}

        {remainingLines.length > 0 && (
          <>
            <div ref={remainingListRef} className="divide-y divide-border/70">
              {(() => {
                let readyIdx = -1;
                return remainingLines.map((line, i) => {
                  const ready = isRemainingLineReady(line);
                  if (ready) readyIdx += 1;
                  const remPreview = ready ? preview?.remainingLines?.[readyIdx] : undefined;
                  const remPresets = (
                    primaryOldKind === 'BAR' ? BAR_TIER_PRESETS : JEWELRY_TIER_PRESETS
                  ) as readonly string[];

                  return (
                    <div key={i} className="space-y-3 px-5 py-4 sm:px-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-xs font-semibold text-muted-foreground">
                          #{i + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          {remPreview ? (
                            <span className="num text-xs font-semibold text-foreground">
                              {formatLak(remPreview.shopBuybackPrice)} LAK
                            </span>
                          ) : ready && isPreviewing ? (
                            <span className="live-dot text-[11px]">ກຳລັງຄຳນວນ...</span>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 cursor-pointer text-muted-foreground hover:bg-[var(--danger-bg)] hover:text-danger"
                            aria-label={`ລຶບຄົງເຫຼືອແຖວທີ ${i + 1}`}
                            onClick={() => {
                              markTouched();
                              setRemainingLines((p) => p.filter((_, idx) => idx !== i));
                            }}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <Label
                            className="mb-1 block text-xs text-muted-foreground"
                            htmlFor={`rem-weight-${i}`}
                          >
                            ນ້ຳໜັກ (g)
                          </Label>
                          <NumberInput
                            id={`rem-weight-${i}`}
                            decimals={3}
                            className="input num font-semibold"
                            placeholder="0.000"
                            value={line.weightG}
                            onValueChange={(v) => setRemaining(i, { weightG: v })}
                          />
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {remPresets.map((preset) => (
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

                        <div className="min-w-0">
                          <Label
                            className="mb-1 block text-xs text-muted-foreground"
                            htmlFor={`rem-qty-${i}`}
                          >
                            ຈຳນວນ
                          </Label>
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
                    </div>
                  );
                });
              })()}
            </div>

            {preview && (
              <div className="flex items-center justify-between border-t border-border/70 bg-secondary/25 px-5 py-2.5 text-xs sm:px-6">
                <span className="text-muted-foreground">ລວມລາຄາຊື້ຄືນຄຳຄົງເຫຼືອ</span>
                <strong className="num font-semibold text-[var(--gold-text)]">
                  {formatLak(preview.shopBuybackPrice)} LAK
                </strong>
              </div>
            )}
          </>
        )}
      </ValuerSectionCard>
    </>
  );

  const balanceBadge = newExceedsActualOld ? (
    <Badge variant="destructive" className="text-[11px]">
      ຍັງບໍ່ສົມດຸນ
    </Badge>
  ) : !preview ? (
    <Badge variant="secondary" className="text-[11px]">
      ລໍຖ້າຄຳນວນ
    </Badge>
  ) : preview.isBalanced ? (
    <Badge variant="success" className="gap-1 text-[11px]">
      <Check className="h-3 w-3" strokeWidth={2.75} aria-hidden="true" />
      <span>ສົມດຸນ</span>
    </Badge>
  ) : (
    <Badge variant="destructive" className="text-[11px]">
      ຍັງບໍ່ສົມດຸນ
    </Badge>
  );

  const rightColumn = (
    <div id="exchange-payment" className="scroll-mt-24">
      <ValuerReceiptCard
        title="ສະຫຼຸບ & ຈ່າຍເງິນ"
        badge={balanceBadge}
        summaryContent={
          <div className="space-y-4">
            {/* Hero Directional Grand Total */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  {isIncomingPayment ? (
                    <>
                      <ArrowDownLeft
                        className="h-3.5 w-3.5 text-[var(--success)]"
                        aria-hidden="true"
                      />
                      <span>ລູກຄ້າຈ່າຍຮ້ານ</span>
                    </>
                  ) : isZeroPayable ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[var(--success)]"
                        aria-hidden="true"
                      />
                      <span>ບໍ່ມີຍອດຊຳລະ</span>
                    </>
                  ) : (
                    <>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-[var(--gold-text)]"
                        aria-hidden="true"
                      />
                      <span>ຮ້ານຈ່າຍລູກຄ້າ</span>
                    </>
                  )}
                </span>
                {isPreviewing && <span className="live-dot text-[11px]">ກຳລັງຄຳນວນ...</span>}
              </div>
              <div className="num mt-1 font-serif text-3xl font-bold tracking-tight text-foreground">
                {preview ? `${formatLak(String(Math.abs(payableNum)))} LAK` : '0 LAK'}
              </div>
            </div>

            {/* Smart Fee Breakdown */}
            <div className="border-t border-border/70 pt-3">
              {displayedBreakdownRows.length > 0 ? (
                <dl className="space-y-2 text-xs">
                  {displayedBreakdownRows.map((row) => (
                    <div key={row.key} className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">{row.label}</dt>
                      <dd className="num font-semibold text-foreground">
                        {formatLak(row.value)} LAK
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground">ຄ່າທຳນຽມທັງໝົດ 0 LAK</p>
              )}

              {hasHiddenBreakdownRows && (
                <button
                  type="button"
                  onClick={() => setShowAllFees((v) => !v)}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground underline-offset-2 transition-colors duration-150 hover:text-foreground hover:underline"
                >
                  {showAllFees ? 'ຊ່ອນຄ່າ 0' : `ສະແດງທຸກລາຍການ (${breakdownRows.length})`}
                </button>
              )}
            </div>

            {/* Balance Error Alert (only when unbalanced or exceeding old weight) */}
            {preview && (!preview.isBalanced || newExceedsActualOld) && (
              <Alert role="alert" variant="destructive" className="py-2.5">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="text-xs">
                  {newExceedsActualOld && !preview.newExceedsActualOld
                    ? `ນ້ຳໜັກຄຳໃໝ່ (${formatWeight(newActualWeightSumDec.toFixed(), 2)} g) ເກີນຄຳເກົ່າ (${formatWeight(oldActualWeightSumDec.toFixed())} g)`
                    : preview.messageLo}
                </AlertDescription>
              </Alert>
            )}
          </div>
        }
        paymentContent={
          <div className="space-y-3">
            {isZeroPayable ? (
              <Alert variant="success">
                <Check className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="text-xs">
                  ບໍ່ມີຍອດຊຳລະ (0 LAK) — ບໍ່ຕ້ອງຈ່າຍ ຫຼື ຮັບເງິນເພີ່ມ
                </AlertDescription>
              </Alert>
            ) : (
              <>
                <MultiPayment
                  compact
                  lines={payments}
                  onChange={(next) => {
                    markTouched();
                    setPayments(next);
                  }}
                  owedLak={absOwedLak}
                  direction={paymentDirection}
                  cashSource="wallet"
                  cashIntegerOnly
                  skipFundsCheck
                  settlementMode="waive-sub-500"
                  hideInputRateHints
                  headerSlot={
                    <h3 className="font-serif text-sm font-semibold text-foreground">
                      {isIncomingPayment ? 'ຮັບເງິນຈາກລູກຄ້າ' : 'ຈ່າຍເງິນໃຫ້ລູກຄ້າ'}
                    </h3>
                  }
                />
                {preview !== null && hasPaymentShortfall && paymentLines.length > 0 && (
                  <Alert variant="warning">
                    <AlertDescription className="text-xs">
                      ຍອດຍັງຂາດ{' '}
                      <strong className="num">{formatLak(String(paymentRemaining))} LAK</strong> —
                      ກະລຸນາປ້ອນຈຳນວນເງິນໃຫ້ຄົບກ່ອນບັນທຶກ
                    </AlertDescription>
                  </Alert>
                )}
                {!isIncomingPayment && lakExceedsPayable && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ຍອດຈ່າຍ LAK ເກີນມູນຄ່າທີ່ຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ — ກະລຸນາກວດສອບຈຳນວນເງິນ
                    </AlertDescription>
                  </Alert>
                )}
                {!isIncomingPayment && !lakExceedsPayable && mixedLakInvalid && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ຍອດສະກຸນເງິນຕ່າງປະເທດຄົບຍອດແລ້ວ — ບໍ່ຕ້ອງໃສ່ຍອດ LAK ເພີ່ມ
                    </AlertDescription>
                  </Alert>
                )}
              </>
            )}
          </div>
        }
        readiness={readiness}
        submitLabel={isEdit ? 'ບັນທຶກການແກ້ໄຂ' : 'ບັນທຶກລາຍການ'}
        canSubmit={canSave && !isSubmitted}
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
        submitAriaDescribedBy={error ? 'exchange-form-error' : undefined}
      />
    </div>
  );

  return (
    <ValuerFormShell
      module="exchange"
      mode={mode}
      editCode={initialData?.code}
      title={isEdit ? 'ແກ້ໄຂລາຍການປ່ຽນເປັນເງິນ' : 'ສ້າງລາຍການປ່ຽນເປັນເງິນ'}
      backHref="/valuer/exchange"
      backLabel="ລາຍການປ່ຽນເປັນເງິນ"
      isDirty={isDirty}
      banners={banners}
      leftColumn={leftColumn}
      rightColumn={rightColumn}
      mobileSummaryLabel={mobileSummaryLabel}
      mobileSummaryValue={mobileSummaryValue}
      mobileSubmitLabel={isEdit ? 'ບັນທຶກການແກ້ໄຂ' : 'ບັນທຶກລາຍການ'}
      mobileCanSubmit={canSave && !isSubmitted}
      mobileSubmitting={isSubmitting}
      onMobileSubmit={handleSubmit}
    />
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
      const lastIndex = length - 1;
      const target = document.getElementById(`${focusIdPrefix}-${lastIndex}`);
      if (target) {
        const prefersReduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'nearest' });
        target.focus({ preventScroll: true });
      }
    });
  }, [length, flagRef, listRef, focusIdPrefix]);
}
