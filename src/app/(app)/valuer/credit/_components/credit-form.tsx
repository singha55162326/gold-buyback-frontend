'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { Phone, Plus, RotateCcw, X } from 'lucide-react';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatRate, formatWeight, gramsToBaht } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { clean, isDecimal, isPhone, isPositive } from '@/lib/validate';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/toast';
import { NumberInput } from '@/components/number-input';
import {
  MultiPayment,
  newPaymentLines,
  paymentPayload,
  useWalletChangeFundsError,
  type PaymentLine,
  type Rates,
} from '@/components/multi-payment';
import { QueryErrorNotice } from '@/components/query-state';
import { SkuCombobox } from '@/components/sku-combobox';
import {
  ValuerFormShell,
  ValuerReceiptCard,
  ValuerSectionCard,
  type ValuerReadinessItem,
  type ValuerStepStatus,
} from '@/components/valuer-form-shell';
import {
  calcCreditReceiptSummary,
  CREDIT_CHANGE_LIMITS,
  creditApi,
  creditKeys,
  toCleanDecimalInput,
  validateCreditReceipts,
  type CreditDetail,
  type CreditLinePayload,
} from '@/services/credit.service';

interface Sku {
  id: string;
  goldItemId: string;
  nameLo: string;
  weightG: string;
  fullSkuName: string;
  goldItem?: { id: string; code: string; nameLo: string } | null;
}

interface PriceBoardLine {
  tierCode: string;
  labelLo: string;
  category: 'JEWELRY' | 'BAR';
  displayWeightG: string;
  exchangeWeightG: string;
  sellPrice: string;
  buybackPrice: string;
}

interface CurrentPriceBoard {
  id: string;
  price1Baht: string;
  effectiveAt: string;
  lines: PriceBoardLine[];
}

interface Cabinet {
  id: string;
  nameLo: string;
}

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

interface CreditFormLine {
  goldSkuId: string;
  goldItemId: string;
  cabinetId: string;
  weightG: string;
  quantity: number;
  patternFee: string;
  sellPrice: string;
}

export interface CreditFormProps {
  mode: 'create' | 'edit';
  initialData?: CreditDetail;
}

const REALTIME_KEYS = ['credit', 'cash', 'notifications'] as const;
const DOWN_PAYMENT_PRESETS = [0, 10, 20, 30, 50] as const;

const emptyLine = (cabinetId = ''): CreditFormLine => ({
  goldSkuId: '',
  goldItemId: '',
  cabinetId,
  weightG: '',
  quantity: 1,
  patternFee: '',
  sellPrice: '',
});

const categoryForSku = (sku: Sku | undefined): 'BAR' | 'JEWELRY' =>
  sku?.goldItem?.code === 'GOLD_BAR' ? 'BAR' : 'JEWELRY';

const findMatchingSku = (skus: Sku[], goldItemId: string, weightG: string): Sku | undefined => {
  if (!goldItemId || !weightG) return undefined;
  try {
    const targetW = dec(clean(weightG));
    if (!targetW.isFinite() || targetW.lte(0)) return undefined;
    return skus.find((s) => s.goldItemId === goldItemId && dec(s.weightG).eq(targetW));
  } catch {
    return undefined;
  }
};

/**
 * ຄິດໄລ່ລາຄາຂາຍຕໍ່ 1 ຊິ້ນ ອີງຕາມຕາຕະລາງ Product (`/pricing/current`):
 *  - ຈັບຄູ່ນ້ຳໜັກຕົງກັບຂັ້ນໃນໝວດ (JEWELRY ຫຼື BAR) ທັງ `displayWeightG` ແລະ `exchangeWeightG`
 *  - ຖ້າ > 15 g (1 ບາດ) ແລະ ຫານ 15 ລົງໂຕ ຫຼື ມີເສດຕົງກັບຂັ້ນໃນຕາຕະລາງ -> ຄິດຕາມຈຳນວນບາດ + ເສດ
 */
const resolveProductSellPricePerPiece = (
  pricing: CurrentPriceBoard | undefined,
  category: 'BAR' | 'JEWELRY',
  weightStr: string,
) => {
  if (!pricing) return null;
  const cleaned = clean(weightStr);
  if (!isPositive(cleaned)) return null;
  try {
    const w = dec(cleaned);
    if (!w.isFinite() || w.lte(0)) return null;
    const catLines = pricing.lines.filter((l) => l.category === category);
    const exact = catLines.find(
      (l) => dec(l.displayWeightG).eq(w) || dec(l.exchangeWeightG).eq(w),
    );
    if (exact) return dec(exact.sellPrice);

    if (w.gt(15)) {
      const oneBahtLine = catLines.find((l) => dec(l.displayWeightG).eq(15));
      if (oneBahtLine) {
        const wholeBaht = w.div(15).floor();
        const remainder = w.minus(wholeBaht.mul(15));
        if (remainder.eq(0)) {
          return wholeBaht.mul(dec(oneBahtLine.sellPrice));
        }
        const remTier = catLines.find(
          (l) => dec(l.displayWeightG).eq(remainder) || dec(l.exchangeWeightG).eq(remainder),
        );
        if (remTier) {
          return wholeBaht.mul(dec(oneBahtLine.sellPrice)).plus(dec(remTier.sellPrice));
        }
      }
    }
    return null;
  } catch {
    return null;
  }
};

const parsePatternFeeLak = (raw: string) => {
  const cleaned = clean(raw);
  if (!cleaned || !isDecimal(cleaned)) return dec(0);
  try {
    const value = dec(cleaned);
    return value.isFinite() && !value.isNegative() ? value : dec(0);
  } catch {
    return dec(0);
  }
};

/**
 * ຄິດໄລ່ລາຄາຂາຍແຖວນີ້ (LAK): (ລາຄາ Product/ຊິ້ນ + ຄ່າລາຍ/ຊິ້ນ) × ຈຳນວນ.
 */
const calcLineSellPrice = (
  pricing: CurrentPriceBoard | undefined,
  sku: Sku | undefined,
  weightG: string,
  quantity: number,
  patternFee: string,
): string => {
  const unitSell = resolveProductSellPricePerPiece(pricing, categoryForSku(sku), weightG);
  if (!unitSell) return '';
  return unitSell.plus(parsePatternFeeLak(patternFee)).mul(quantity).toFixed(0);
};

const isLineReady = (line: CreditFormLine): boolean =>
  Boolean(line.goldItemId) &&
  Boolean(line.cabinetId) &&
  isPositive(clean(line.weightG)) &&
  Number.isInteger(line.quantity) &&
  line.quantity >= 1 &&
  isPositive(clean(line.sellPrice));

function buildInitialLines(initialData?: CreditDetail): CreditFormLine[] {
  if (!initialData) return [emptyLine()];

  if (initialData.lines && initialData.lines.length > 0) {
    return initialData.lines.map((l) => {
      const itemId = l.goldItemId ?? l.goldItem?.id ?? '';
      const cleanW = toCleanDecimalInput(l.weightG);
      const cleanPattern = toCleanDecimalInput(l.patternFee);
      return {
        goldSkuId: '',
        goldItemId: itemId,
        cabinetId: l.cabinetId ?? l.cabinet?.id ?? initialData.cabinetId ?? '',
        weightG: cleanW,
        quantity: l.quantity,
        patternFee: cleanPattern && Number(cleanPattern) > 0 ? cleanPattern : '',
        sellPrice: toCleanDecimalInput(l.sellPrice),
      };
    });
  }

  const itemId = initialData.goldItemId ?? initialData.goldItem?.id ?? '';
  const cleanW = toCleanDecimalInput(initialData.weightG);
  const rawUnitPattern =
    initialData.patternFee && initialData.quantity > 0
      ? dec(initialData.patternFee).div(initialData.quantity).toFixed(0)
      : '';

  return [
    {
      goldSkuId: '',
      goldItemId: itemId,
      cabinetId: initialData.cabinetId ?? initialData.cabinet?.id ?? '',
      weightG: cleanW,
      quantity: initialData.quantity,
      patternFee: rawUnitPattern && Number(rawUnitPattern) > 0 ? rawUnitPattern : '',
      sellPrice: toCleanDecimalInput(initialData.sellPrice),
    },
  ];
}

function buildInitialPayments(initialData?: CreditDetail): PaymentLine[] {
  if (!initialData) return newPaymentLines();
  const downLines: PaymentLine[] = (initialData.receipts ?? [])
    .filter((r) => r.isDownPayment)
    .map((r) => ({
      method: r.method,
      bankAccountId: r.bankAccountId ?? undefined,
      currency: r.currency,
      amount: toCleanDecimalInput(r.amount),
    }));
  return downLines.length > 0 ? downLines : newPaymentLines();
}

function serializeCreditSnapshot(
  phone: string,
  lines: CreditFormLine[],
  downPayment: string,
  payments: PaymentLine[],
): string {
  return JSON.stringify({
    phone,
    lines: lines.map((l) => ({
      goldItemId: l.goldItemId,
      cabinetId: l.cabinetId,
      weightG: clean(l.weightG),
      quantity: l.quantity,
      patternFee: clean(l.patternFee),
      sellPrice: clean(l.sellPrice),
    })),
    downPayment: clean(downPayment),
    payments: payments.map((p) => ({
      method: p.method,
      bankAccountId: p.bankAccountId ?? '',
      currency: p.currency,
      amount: clean(p.amount),
    })),
  });
}

/**
 * TOR §5.3 — ຟອມເຕັມໜ້າສຳລັບສ້າງ ແລະ ແກ້ໄຂ ລາຍການສິນເຊື່ອ (Gold Credit / Installment).
 *
 *   ຍອດເງິນສິນເຊື່ອຕິດໜີ້ = ລາຄາຂາຍ − ເງິນວາງດາວ
 */
export function CreditForm({ mode, initialData }: CreditFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const user = getStoredUser();

  const isEdit = mode === 'edit';
  const editingId = isEdit ? initialData?.id ?? null : null;
  const canCreate = user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const initialValues = useMemo(() => {
    const initialPhone = isEdit && initialData ? initialData.customer.phone : '';
    const initialLines = isEdit && initialData ? buildInitialLines(initialData) : [emptyLine()];
    const initialDown = isEdit && initialData ? toCleanDecimalInput(initialData.downPayment) : '';
    const initialPayments = isEdit && initialData ? buildInitialPayments(initialData) : newPaymentLines();
    return {
      phone: initialPhone,
      lines: initialLines,
      downPayment: initialDown,
      payments: initialPayments,
      snapshot: serializeCreditSnapshot(initialPhone, initialLines, initialDown, initialPayments),
    };
  }, [isEdit, initialData]);

  const [phone, setPhone] = useState(initialValues.phone);
  const [lines, setLines] = useState<CreditFormLine[]>(initialValues.lines);
  const [downPayment, setDownPayment] = useState(initialValues.downPayment);
  const [payments, setPayments] = useState<PaymentLine[]>(initialValues.payments);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const lastLineRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollNewLineRef = useRef(false);

  useEffect(() => {
    if (!shouldScrollNewLineRef.current) return;
    shouldScrollNewLineRef.current = false;
    const el = lastLineRef.current;
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [lines.length]);

  const {
    data: shift,
    isError: shiftFailed,
    error: shiftError,
    refetch: refetchShift,
  } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
  });
  const hasOpenShift = shift?.status === 'OPEN';

  const {
    data: rates,
    isError: ratesFailed,
    refetch: refetchRates,
  } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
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
    data: pricing,
    isError: pricingFailedRaw,
    error: pricingError,
    refetch: refetchPricing,
  } = useQuery({
    queryKey: ['pricing', 'current'],
    queryFn: () => api.get<CurrentPriceBoard>('/pricing/current'),
    retry: false,
  });
  const pricingFailed =
    pricingFailedRaw && !(pricingError instanceof ApiError && pricingError.status === 404);

  const {
    data: cabinets = [],
    isError: cabinetsFailed,
    error: cabinetsError,
    refetch: refetchCabinets,
  } = useQuery({
    queryKey: ['catalog', 'cabinets'],
    queryFn: () => api.get<Cabinet[]>('/catalog/cabinets'),
  });

  const skuById = useMemo(() => new Map(skus.map((s) => [s.id, s])), [skus]);

  // ຖ້າເປີດຟອມແກ້ໄຂກ່ອນລາຍການ SKU ໂຫຼດສຳເລັດ ໃຫ້ຈັບຄູ່ goldSkuId ອັດຕະໂນມັດເມື່ອຂໍ້ມູນມາຮອດ.
  useEffect(() => {
    if (skus.length === 0) return;
    setLines((prev) => {
      let changed = false;
      const next = prev.map((l) => {
        if (l.goldSkuId || !l.goldItemId || !l.weightG) return l;
        const matched = findMatchingSku(skus, l.goldItemId, l.weightG);
        if (!matched) return l;
        changed = true;
        return { ...l, goldSkuId: matched.id };
      });
      return changed ? next : prev;
    });
  }, [skus]);

  // ຖ້າຕາຕະລາງ Product ໂຫຼດມາຊ້າຫຼັງເລືອກ SKU ໃນໂໝດສ້າງໃໝ່ ໃຫ້ຕື່ມລາຄາຂາຍອັດຕະໂນມັດ.
  useEffect(() => {
    if (isEdit || !pricing || skus.length === 0) return;
    setLines((prev) => {
      let changed = false;
      const next = prev.map((l) => {
        if (!l.goldSkuId || l.sellPrice.trim() !== '' || !l.weightG) return l;
        const sku = skus.find((s) => s.id === l.goldSkuId);
        const nextSell = calcLineSellPrice(pricing, sku, l.weightG, l.quantity, l.patternFee);
        if (!nextSell) return l;
        changed = true;
        return { ...l, sellPrice: nextSell };
      });
      return changed ? next : prev;
    });
  }, [isEdit, pricing, skus]);

  const setLine = (index: number, patch: Partial<CreditFormLine>) => {
    setLines((prev) => prev.map((l, idx) => (idx === index ? { ...l, ...patch } : l)));
  };

  const handleAddLine = () => {
    const lastCabinetId = lines[lines.length - 1]?.cabinetId ?? '';
    shouldScrollNewLineRef.current = true;
    setLines((prev) => [...prev, emptyLine(lastCabinetId)]);
  };

  const handleRemoveLine = (index: number) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const readyLines = useMemo(() => lines.filter(isLineReady), [lines]);
  const allLinesValid = lines.length > 0 && readyLines.length === lines.length;

  const lineTotals = useMemo(() => {
    let totalWeight = dec(0);
    let totalQty = 0;
    let totalPatternFee = dec(0);
    let totalSell = dec(0);

    for (const l of lines) {
      const w = clean(l.weightG);
      if (isPositive(w) && Number.isInteger(l.quantity) && l.quantity >= 1) {
        totalWeight = totalWeight.plus(dec(w).mul(l.quantity));
      }
      if (Number.isInteger(l.quantity) && l.quantity >= 1) {
        totalQty += l.quantity;
        totalPatternFee = totalPatternFee.plus(parsePatternFeeLak(l.patternFee).mul(l.quantity));
      }
      const sp = clean(l.sellPrice);
      if (isPositive(sp)) {
        totalSell = totalSell.plus(dec(sp));
      }
    }

    return {
      weightG: totalWeight.toFixed(),
      quantity: totalQty,
      patternFee: totalPatternFee.toFixed(),
      sellPrice: totalSell.toFixed(),
      hasSellPrice: totalSell.gt(0),
    };
  }, [lines]);

  const cleanDownPayment = clean(downPayment);
  const phoneValid = isPhone(phone);
  const sellPriceValid = allLinesValid && lineTotals.hasSellPrice;
  const downPaymentValid = cleanDownPayment !== '' && isDecimal(cleanDownPayment);
  const downExceedsSell =
    lineTotals.hasSellPrice &&
    downPaymentValid &&
    dec(cleanDownPayment).gt(dec(lineTotals.sellPrice));
  const isZeroDownPayment = downPaymentValid && dec(cleanDownPayment).eq(0);

  /** ຍອດເງິນສິນເຊື່ອຕິດໜີ້ = ລາຄາຂາຍລວມ − ເງິນວາງດາວ */
  const outstanding = useMemo(() => {
    if (!sellPriceValid || !downPaymentValid || downExceedsSell) return null;
    return dec(lineTotals.sellPrice).minus(dec(cleanDownPayment)).toFixed();
  }, [sellPriceValid, downPaymentValid, downExceedsSell, lineTotals.sellPrice, cleanDownPayment]);

  const downPercentLabel = useMemo(() => {
    if (!lineTotals.hasSellPrice || !downPaymentValid || downExceedsSell) return null;
    const pct = dec(cleanDownPayment).div(dec(lineTotals.sellPrice)).mul(100);
    return pct.toFixed(1).replace(/\.0$/, '');
  }, [lineTotals.hasSellPrice, downPaymentValid, downExceedsSell, lineTotals.sellPrice, cleanDownPayment]);

  const downReceiptCheck = useMemo(() => {
    if (isZeroDownPayment) {
      return { ok: true, error: null };
    }
    if (!downPaymentValid) {
      return { ok: false, error: null };
    }
    return validateCreditReceipts(payments, cleanDownPayment, rates, {
      allowEmptyWhenZero: true,
      requireCoverOwed: true,
      disallowLakOverpay: false,
    });
  }, [isZeroDownPayment, downPaymentValid, payments, cleanDownPayment, rates]);

  const downReceiptSummary = useMemo(() => {
    if (!downPaymentValid || isZeroDownPayment) return null;
    return calcCreditReceiptSummary(payments, cleanDownPayment, rates);
  }, [downPaymentValid, isZeroDownPayment, payments, cleanDownPayment, rates]);

  const downChangeWalletError = useWalletChangeFundsError(
    downReceiptSummary?.changeLak ?? '0',
    !isZeroDownPayment && downReceiptCheck.ok,
    'ເງິນທອນສິນເຊື່ອ (LAK)',
  );

  const isDirty = useMemo(() => {
    if (submitted) return false;
    return (
      serializeCreditSnapshot(phone, lines, downPayment, payments) !== initialValues.snapshot
    );
  }, [submitted, phone, lines, downPayment, payments, initialValues.snapshot]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: creditKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const linePayloads: CreditLinePayload[] = readyLines.map((l) => ({
        goldItemId: l.goldItemId,
        cabinetId: l.cabinetId,
        weightG: clean(l.weightG),
        quantity: l.quantity,
        patternFee: clean(l.patternFee) || '0',
        sellPrice: clean(l.sellPrice),
      }));
      const payload = {
        phone,
        lines: linePayloads,
        downPayment: cleanDownPayment,
        receipts: isZeroDownPayment ? [] : paymentPayload(payments),
      };
      return editingId ? creditApi.update(editingId, payload) : creditApi.create(payload);
    },
    onSuccess: () => {
      setSubmitted(true);
      setFormError(null);
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidate();
      router.push('/valuer/credit');
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setFormError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate();
    },
  });

  const canSave =
    canCreate &&
    (isEdit ? Boolean(editingId) : hasOpenShift) &&
    phoneValid &&
    allLinesValid &&
    outstanding !== null &&
    downReceiptCheck.ok &&
    !downChangeWalletError;

  const isSubmitting = saveMutation.isPending || submitted;
  const handleSubmit = () => {
    if (!canSave || isSubmitting) return;
    saveMutation.mutate();
  };

  const applyDownPaymentPreset = (pct: number) => {
    if (!lineTotals.hasSellPrice) return;
    if (pct === 0) {
      setDownPayment('0');
      setPayments(newPaymentLines());
      return;
    }
    const nextDown = dec(lineTotals.sellPrice).mul(pct).div(100).toFixed(0);
    setDownPayment(nextDown);
  };

  const step1Status: ValuerStepStatus = phoneValid ? 'complete' : 'current';
  const step2Status: ValuerStepStatus = allLinesValid
    ? 'complete'
    : phoneValid || readyLines.length > 0
      ? 'current'
      : 'pending';
  const step3Status: ValuerStepStatus = downExceedsSell
    ? 'error'
    : downPaymentValid && !downExceedsSell
      ? 'complete'
      : allLinesValid
        ? 'current'
        : 'pending';

  const readiness: ValuerReadinessItem[] = [
    {
      ok: isEdit || hasOpenShift,
      label: 'ເປີດກະ',
    },
    {
      ok: phoneValid,
      label: `ເບີໂທ (${phone.length}/8)`,
    },
    {
      ok: allLinesValid,
      label: `ລາຍການຄຳ (${readyLines.length}/${lines.length})`,
    },
    {
      ok: downPaymentValid && !downExceedsSell && downReceiptCheck.ok && !downChangeWalletError,
      label: downExceedsSell ? 'ເງິນວາງດາວເກີນລາຄາຂາຍ' : 'ຮັບເງິນວາງດາວ',
    },
  ];

  const banners = (
    <>
      {formError && (
        <Alert id="credit-form-error" variant="destructive">
          <AlertDescription className="text-xs">{formError}</AlertDescription>
        </Alert>
      )}

      {isEdit && (
        <Alert variant="warning">
          <AlertDescription className="text-xs">
            ກຳລັງແກ້ໄຂລາຍການສິນເຊື່ອ{initialData?.code ? ` ${initialData.code}` : ''} (ສະຖານະ PENDING) — ອັດຕາແລກປ່ຽນຈະຖືກຄຳນວນຕາມປັດຈຸບັນ
          </AlertDescription>
        </Alert>
      )}

      {!isEdit && shiftFailed && (
        <QueryErrorNotice error={shiftError} onRetry={() => void refetchShift()} />
      )}

      {!isEdit && !shiftFailed && !hasOpenShift && (
        <Alert role="status" variant="warning">
          <AlertDescription className="text-xs">
            ກະຍັງບໍ່ໄດ້ເປີດ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນສ້າງລາຍການສິນເຊື່ອ
          </AlertDescription>
        </Alert>
      )}

      {skusFailed && <QueryErrorNotice error={skusError} onRetry={() => void refetchSkus()} />}
      {pricingFailed && (
        <QueryErrorNotice error={pricingError} onRetry={() => void refetchPricing()} />
      )}
      {cabinetsFailed && (
        <QueryErrorNotice error={cabinetsError} onRetry={() => void refetchCabinets()} />
      )}

      {ratesFailed && (
        <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription className="text-xs">
            ໂຫຼດອັດຕາແລກປ່ຽນບໍ່ສຳເລັດ — ສາມາດຮັບ LAK ໄດ້ ແຕ່ຕ້ອງໂຫຼດອັດຕາໃໝ່ຫາກຮັບ THB/USD
          </AlertDescription>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0 cursor-pointer gap-1.5 px-2.5 text-[11px]"
            onClick={() => void refetchRates()}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>ໂຫຼດຄືນ</span>
          </Button>
        </Alert>
      )}
    </>
  );

  const leftColumn = (
    <>
      {/* ── Section 1: ຂໍ້ມູນລູກຄ້າ & ລາຄາອ້າງອີງ ── */}
      <ValuerSectionCard
        id="credit-customer"
        stepNumber={1}
        title="ຂໍ້ມູນລູກຄ້າ"
        status={step1Status}
      >
        <div className="grid gap-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <div className="mb-1.5 flex items-center justify-between">
              <Label className="text-xs text-muted-foreground" htmlFor="phone">
                ເບີໂທລູກຄ້າ (8 ໂຕ) <span className="text-danger">*</span>
              </Label>
              <span
                className={cn(
                  'num text-[11px] font-semibold',
                  phoneValid ? 'text-success' : 'text-muted-foreground',
                )}
              >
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
          </div>

          <div className="sm:col-span-7">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                ອັດຕາອ້າງອີງ (Price Rate Sell &amp; Product)
              </span>
            </div>
            <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border/70 bg-secondary/35 px-3.5 py-2 text-xs">
              {pricing && (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-muted-foreground">1 ບາດ =</span>
                  <span className="num font-semibold text-[var(--gold-text)]">
                    {formatLak(pricing.price1Baht)} LAK
                  </span>
                </div>
              )}
              {pricing && rates && (
                <span aria-hidden="true" className="hidden h-3.5 w-px bg-border sm:block" />
              )}
              {rates && (
                <>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-muted-foreground">1 THB =</span>
                    <span className="num font-semibold text-foreground">
                      {formatRate(rates.thbSellRate)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-muted-foreground">1 USD =</span>
                    <span className="num font-semibold text-foreground">
                      {formatRate(rates.usdSellRate)}
                    </span>
                  </div>
                </>
              )}
              {!pricing && !rates && (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
          </div>
        </div>
        {phone.length > 0 && !phoneValid && (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            ຍັງຂາດອີກ {8 - phone.length} ໂຕ
          </p>
        )}
      </ValuerSectionCard>

      {/* ── Section 2: ລາຍການຄຳ ── */}
      <ValuerSectionCard
        id="credit-lines"
        stepNumber={2}
        title="ລາຍການຄຳ"
        status={step2Status}
        flushBody
        headerRight={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 cursor-pointer gap-1.5 transition-colors duration-150"
            onClick={handleAddLine}
          >
            <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
            <span>ເພີ່ມລາຍການຄຳ</span>
          </Button>
        }
      >
        <div className="divide-y divide-border/70">
          {lines.map((line, i) => {
            const cleanW = clean(line.weightG);
            const bahtText = isPositive(cleanW) ? gramsToBaht(cleanW) : null;
            const cleanSp = clean(line.sellPrice);
            const selectedSku = line.goldSkuId ? skuById.get(line.goldSkuId) : undefined;
            const productUnitSell = resolveProductSellPricePerPiece(
              pricing,
              categoryForSku(selectedSku),
              line.weightG,
            );
            const linePatternFee = parsePatternFeeLak(line.patternFee);
            const linePatternTotal = linePatternFee.mul(line.quantity);
            const isLast = i === lines.length - 1;
            const sellFormulaCaption =
              productUnitSell !== null
                ? line.quantity > 1
                  ? `${formatLak(productUnitSell.plus(linePatternFee).toFixed(0))} × ${line.quantity}`
                  : linePatternFee.gt(0)
                    ? 'Product + ຄ່າລາຍ'
                    : null
                : null;

            return (
              <div
                key={i}
                ref={isLast ? lastLineRef : undefined}
                className="px-5 py-4 sm:px-6"
              >
                {/* Compact top strip: #index + inline SKU weight readout | computed sell price + delete */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="num text-xs font-semibold text-muted-foreground">
                      #{i + 1}
                    </span>
                    {isPositive(cleanW) && (
                      <span className="num inline-flex items-baseline gap-1.5 text-xs text-foreground">
                        <span className="font-medium">{formatWeight(cleanW)} g</span>
                        {bahtText && bahtText !== '—' && (
                          <span className="text-[11px] text-[var(--gold-text)]">
                            ≈ {bahtText} ບາດ
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex flex-wrap items-baseline justify-end gap-x-2 text-right">
                      <span className="num text-sm font-semibold text-foreground">
                        {isPositive(cleanSp) ? `${formatLak(cleanSp)} LAK` : '0 LAK'}
                      </span>
                      {sellFormulaCaption && (
                        <span className="num text-[11px] text-muted-foreground">
                          {sellFormulaCaption}
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 cursor-pointer text-muted-foreground transition-colors duration-150 hover:bg-[var(--danger-bg)] hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={lines.length === 1}
                      aria-label={`ລຶບແຖວທີ ${i + 1}`}
                      onClick={() => handleRemoveLine(i)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {/* Row 1: SKU & Cabinet */}
                <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label
                      className="mb-1 block text-xs text-muted-foreground"
                      htmlFor={`line-sku-${i}`}
                    >
                      ລາຍການ SKU <span className="text-danger">*</span>
                    </Label>
                    <SkuCombobox
                      id={`line-sku-${i}`}
                      ariaLabel="ລາຍການ SKU"
                      value={line.goldSkuId}
                      options={skus}
                      loading={skusLoading}
                      onSelect={(selected) => {
                        if (!selected) {
                          setLine(i, {
                            goldSkuId: '',
                            goldItemId: '',
                            weightG: '',
                            patternFee: '',
                            sellPrice: '',
                          });
                          return;
                        }
                        const sku = skuById.get(selected.id);
                        if (!sku) return;
                        const nextWeight = toCleanDecimalInput(sku.weightG);
                        setLine(i, {
                          goldSkuId: sku.id,
                          goldItemId: sku.goldItemId,
                          weightG: nextWeight,
                          sellPrice: calcLineSellPrice(
                            pricing,
                            sku,
                            nextWeight,
                            line.quantity,
                            line.patternFee,
                          ),
                        });
                      }}
                    />
                  </div>

                  <div>
                    <Label
                      className="mb-1 block text-xs text-muted-foreground"
                      htmlFor={`line-cabinet-${i}`}
                    >
                      ຕູ້ເຄື່ອງ <span className="text-danger">*</span>
                    </Label>
                    <select
                      id={`line-cabinet-${i}`}
                      required
                      className="input cursor-pointer"
                      value={line.cabinetId}
                      onChange={(e) => setLine(i, { cabinetId: e.target.value })}
                    >
                      <option value="">— ເລືອກຕູ້ເຄື່ອງ —</option>
                      {cabinets.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameLo}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Row 2: Quantity & Pattern Fee */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label
                      className="mb-1 block text-xs text-muted-foreground"
                      htmlFor={`line-qty-${i}`}
                    >
                      ຈຳນວນ (ຊິ້ນ)
                    </Label>
                    <Input
                      id={`line-qty-${i}`}
                      className="num font-semibold"
                      type="number"
                      min={1}
                      step={1}
                      value={line.quantity}
                      onChange={(e) => {
                        const nextQty = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                        setLine(i, {
                          quantity: nextQty,
                          sellPrice: calcLineSellPrice(
                            pricing,
                            selectedSku,
                            line.weightG,
                            nextQty,
                            line.patternFee,
                          ),
                        });
                      }}
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <Label
                        className="text-xs text-muted-foreground"
                        htmlFor={`line-pattern-${i}`}
                      >
                        ຄ່າລາຍ (LAK)
                      </Label>
                      {line.quantity > 1 && linePatternFee.gt(0) && (
                        <span className="num text-[11px] font-medium text-[var(--gold-text)]">
                          ລວມ {formatLak(linePatternTotal.toFixed(0))} LAK
                        </span>
                      )}
                    </div>
                    <NumberInput
                      decimals={0}
                      id={`line-pattern-${i}`}
                      className="input num font-semibold"
                      placeholder="0"
                      unit="LAK"
                      value={line.patternFee}
                      onValueChange={(v) =>
                        setLine(i, {
                          patternFee: v,
                          sellPrice: calcLineSellPrice(
                            pricing,
                            selectedSku,
                            line.weightG,
                            line.quantity,
                            v,
                          ),
                        })
                      }
                    />
                  </div>
                </div>

                {isPositive(cleanW) && !pricing && (
                  <p className="mt-2 text-[11px] text-warning">
                    ຍັງບໍ່ມີລາຄາໃນ Product — ກະລຸນາຕັ້ງລາຄາ Product ກ່ອນ
                  </p>
                )}
                {isPositive(cleanW) && pricing && productUnitSell === null && (
                  <p className="mt-2 text-[11px] text-warning">
                    ນ້ຳໜັກບໍ່ກົງຂັ້ນລາຄາໃນ Product
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {!allLinesValid && readyLines.length > 0 && (
          <div className="border-t border-border/70 px-5 py-3.5 sm:px-6">
            <Alert variant="warning">
              <AlertDescription className="text-xs">
                ມີແຖວທີ່ຍັງປ້ອນຂໍ້ມູນບໍ່ຄົບ — ກະລຸນາເລືອກລາຍການ SKU, ຕູ້ເຄື່ອງ, ນ້ຳໜັກ ແລະ ລາຄາຂາຍໃຫ້ຄົບທຸກແຖວ
              </AlertDescription>
            </Alert>
          </div>
        )}
      </ValuerSectionCard>

      {/* ── Section 3: ເງິນວາງດາວ ── */}
      <ValuerSectionCard
        id="credit-down-payment"
        stepNumber={3}
        title="ເງິນວາງດາວ"
        status={step3Status}
        headerRight={
          downPercentLabel !== null ? (
            <span className="num text-xs font-semibold text-[var(--gold-text)]">
              {downPercentLabel}% ຂອງລາຄາຂາຍ
            </span>
          ) : undefined
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-6">
              <Label className="mb-1.5 block text-xs text-muted-foreground" htmlFor="downPayment">
                ເງິນວາງດາວທັງໝົດ (LAK) <span className="text-danger">*</span>
              </Label>
              <NumberInput
                decimals={0}
                id="downPayment"
                className={cn(
                  'input num font-semibold',
                  downExceedsSell && 'border-[var(--danger-border)]',
                )}
                placeholder="0"
                unit="LAK"
                value={downPayment}
                onValueChange={setDownPayment}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:col-span-6 sm:justify-end">
              {DOWN_PAYMENT_PRESETS.map((pct) => {
                const expectedVal = lineTotals.hasSellPrice
                  ? pct === 0
                    ? '0'
                    : dec(lineTotals.sellPrice).mul(pct).div(100).toFixed(0)
                  : null;
                const isActive =
                  expectedVal !== null &&
                  downPaymentValid &&
                  dec(cleanDownPayment).eq(dec(expectedVal));

                return (
                  <Button
                    key={pct}
                    type="button"
                    variant={isActive ? 'default' : 'outline'}
                    size="sm"
                    disabled={!lineTotals.hasSellPrice}
                    title={pct === 0 ? 'ບໍ່ວາງດາວ (0%)' : `ວາງດາວ ${pct}%`}
                    onClick={() => applyDownPaymentPreset(pct)}
                    className={cn(
                      'num h-10 cursor-pointer px-2.5 text-xs transition-colors duration-150 disabled:cursor-not-allowed',
                      !isActive && 'hover:border-primary hover:bg-primary/5 hover:text-primary',
                    )}
                  >
                    {`${pct}%`}
                  </Button>
                );
              })}
            </div>
          </div>

          {downExceedsSell && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">
                ເງິນວາງດາວ ({formatLak(cleanDownPayment)} LAK) ຕ້ອງບໍ່ເກີນລາຄາຂາຍລວມ (
                {formatLak(lineTotals.sellPrice)} LAK)
              </AlertDescription>
            </Alert>
          )}
        </div>
      </ValuerSectionCard>
    </>
  );

  const rightColumn = (
    <div id="credit-payment" className="scroll-mt-24">
      <ValuerReceiptCard
        title="ສະຫຼຸບ AR & ຮັບເງິນ"
        badge={<span className="live-dot text-[11px]">ຄຳນວນສົດ</span>}
        summaryContent={
          <div className="space-y-4">
            {/* Hero Grand Total AT TOP (no inner bordered box) */}
            <div>
              <div className="text-xs font-medium text-muted-foreground">
                ຍອດເງິນສິນເຊື່ອຕິດໜີ້ (AR)
              </div>
              <div className="num mt-1 font-serif text-3xl font-bold tracking-tight text-foreground">
                {outstanding === null ? '—' : `${formatLak(outstanding)} LAK`}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                ລາຄາຂາຍ − ເງິນວາງດາວ
              </p>
            </div>

            {/* Clean Hairline Breakdown */}
            <dl className="space-y-2 border-t border-border/70 pt-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">ນ້ຳໜັກລວມ</dt>
                <dd className="num font-semibold text-foreground">
                  {Number(lineTotals.weightG) > 0 ? `${formatWeight(lineTotals.weightG)} g` : '0 g'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">ຈຳນວນ</dt>
                <dd className="num font-semibold text-foreground">
                  {lineTotals.quantity} ຊິ້ນ · {readyLines.length}/{lines.length} ແຖວ
                </dd>
              </div>
              {Number(lineTotals.patternFee) > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">ຄ່າລາຍລວມ</dt>
                  <dd className="num font-semibold text-foreground">
                    {formatLak(lineTotals.patternFee)} LAK
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                <dt className="text-muted-foreground">ລາຄາຂາຍລວມ</dt>
                <dd className="num font-semibold text-foreground">
                  {lineTotals.hasSellPrice ? `${formatLak(lineTotals.sellPrice)} LAK` : '0 LAK'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">
                  ເງິນວາງດາວ{downPercentLabel !== null ? ` (${downPercentLabel}%)` : ''}
                </dt>
                <dd className="num font-semibold text-[var(--gold-text)]">
                  {downPaymentValid ? `${formatLak(cleanDownPayment)} LAK` : '0 LAK'}
                </dd>
              </div>
            </dl>
          </div>
        }
        paymentContent={
          <div className="space-y-3">
            {isZeroDownPayment ? (
              <>
                <h3 className="font-serif text-sm font-semibold text-foreground">
                  ຮັບເງິນວາງດາວ
                </h3>
                <Alert variant="success">
                  <AlertDescription className="text-xs">
                    ເງິນວາງດາວ 0 LAK — ຍອດຕິດໜີ້ເຕັມ 100% (
                    {lineTotals.hasSellPrice ? `${formatLak(lineTotals.sellPrice)} LAK` : '0 LAK'})
                    ບໍ່ຕ້ອງຮັບເງິນໜ້າຮ້ານ
                  </AlertDescription>
                </Alert>
              </>
            ) : (
              <>
                <MultiPayment
                  compact
                  lines={payments}
                  onChange={setPayments}
                  owedLak={cleanDownPayment || '0'}
                  direction="in"
                  cashSource="wallet"
                  cashIntegerOnly
                  changeLimits={CREDIT_CHANGE_LIMITS}
                  headerSlot={
                    <h3 className="font-serif text-sm font-semibold text-foreground">
                      ຮັບເງິນວາງດາວ
                    </h3>
                  }
                />

                {downReceiptSummary && Number(downReceiptSummary.totalLak) > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-xs">
                    <div>
                      <span className="block text-[11px] text-muted-foreground">ຍອດຮັບເງິນລວມ</span>
                      <span className="num font-semibold text-foreground">
                        {formatLak(downReceiptSummary.totalLak)} LAK
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[11px] text-muted-foreground">
                        {Number(downReceiptSummary.changeLak) > 0 ? 'ເງິນທອນ (LAK)' : 'ສະຖານະ'}
                      </span>
                      <span
                        className={cn(
                          'num font-semibold',
                          downReceiptCheck.ok ? 'text-success' : 'text-warning',
                        )}
                      >
                        {Number(downReceiptSummary.changeLak) > 0
                          ? `${formatLak(downReceiptSummary.changeLak)} LAK`
                          : Number(downReceiptSummary.remainingLak) > 0
                            ? `ຍັງຂາດ ${formatLak(downReceiptSummary.remainingLak)}`
                            : 'ຄົບຖ້ວນ'}
                      </span>
                    </div>
                  </div>
                )}

                {downReceiptCheck.error && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">{downReceiptCheck.error}</AlertDescription>
                  </Alert>
                )}

                {downChangeWalletError && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">{downChangeWalletError}</AlertDescription>
                  </Alert>
                )}

                <p className="text-[11px] text-muted-foreground">
                  ທອນ THB ≤ 1,000 · USD ≤ 100
                </p>
              </>
            )}
          </div>
        }
        readiness={readiness}
        submitLabel={isEdit ? 'ບັນທຶກການແກ້ໄຂ' : 'ຢືນຢັນສ້າງສິນເຊື່ອ'}
        submittingLabel="ກຳລັງບັນທຶກ..."
        canSubmit={canSave && !submitted}
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
        submitAriaDescribedBy={formError ? 'credit-form-error' : undefined}
      />
    </div>
  );

  return (
    <ValuerFormShell
      module="credit"
      mode={mode}
      editCode={initialData?.code}
      title={isEdit ? 'ແກ້ໄຂລາຍການສິນເຊື່ອ' : 'ສ້າງລາຍການສິນເຊື່ອ'}
      backHref="/valuer/credit"
      backLabel="ລາຍການສິນເຊື່ອ"
      isDirty={isDirty}
      banners={banners}
      leftColumn={leftColumn}
      rightColumn={rightColumn}
      mobileSummaryLabel="ຍອດສິນເຊື່ອຕິດໜີ້ (AR)"
      mobileSummaryValue={outstanding === null ? '—' : `${formatLak(outstanding)} LAK`}
      mobileSubmitLabel={isEdit ? 'ບັນທຶກການແກ້ໄຂ' : 'ຢືນຢັນສ້າງສິນເຊື່ອ'}
      mobileCanSubmit={canSave && !submitted}
      mobileSubmitting={isSubmitting}
      onMobileSubmit={handleSubmit}
    />
  );
}
