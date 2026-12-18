'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Droplets,
  Phone,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatWeight, gramsToBaht } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { useToast } from '@/components/toast';
import { NumberInput } from '@/components/number-input';
import { GoldItemIdCombobox } from '@/components/gold-item-combobox';
import {
  MultiPayment,
  calcTotalLak,
  newPaymentLines,
  paymentPayload,
  type PaymentLine,
  type Rates,
} from '@/components/multi-payment';
import type { BuybackAuditItem } from '@/components/buyback-timeline';
import { QueryErrorNotice } from '@/components/query-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ValuerFormShell,
  ValuerReceiptCard,
  ValuerSectionCard,
  type ValuerReadinessItem,
  type ValuerStepStatus,
} from '@/components/valuer-form-shell';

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

interface BankAccount {
  id: string;
  code: string;
  nameLo: string;
}

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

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

export interface BuybackPayment {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string | null;
  currency: string;
  amount: string;
  amountLak: string;
  changeLak: string;
  bankAccount?: { nameLo: string } | null;
}

export type BuybackStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface BuybackLineRow {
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

export interface BuybackRow {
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

export interface BuybackDetail extends BuybackRow {
  audits?: BuybackAuditItem[];
}

export const BUYBACK_REALTIME_KEYS = ['buyback', 'cash', 'notifications'] as const;

export function canManageBuybackRow(
  row: Pick<BuybackRow, 'createdById'>,
  user: ReturnType<typeof getStoredUser> = getStoredUser(),
): boolean {
  return (
    user?.role === 'ADMIN' ||
    user?.role === 'MANAGER' ||
    !row.createdById ||
    row.createdById === user?.id
  );
}

const emptyLine = (goldTypeId = ''): FormLine => ({
  goldTypeId,
  goldItemId: '',
  weightG: '',
  quantity: '1',
  goldPercent: '',
  deduction: '',
});

/** ຈຳນວນທີ່ພິມຍັງບໍ່ຄົບ ນັບເປັນ 1. */
const qty = (value: string) => Math.max(1, Math.trunc(Number(value) || 0) || 1);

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
) =>
  isLineReady(l, isBoiled) &&
  (!requiresGoldItem(goldTypeCode, isBoiled) || Boolean(l.goldItemId.trim()));

function buildInitialLines(initialData?: BuybackDetail): FormLine[] {
  if (!initialData) return [emptyLine()];
  if (initialData.lines?.length) {
    return initialData.lines.map((l) => ({
      goldTypeId: l.goldTypeId ?? initialData.goldTypeId ?? '',
      goldItemId: l.goldItemId ?? '',
      weightG: String(Number(l.weightG)),
      quantity: String(l.quantity),
      goldPercent: l.goldPercent ? String(Number(l.goldPercent)) : '',
      deduction: '',
    }));
  }
  return [
    {
      goldTypeId: initialData.goldTypeId ?? '',
      goldItemId: initialData.goldItemId ?? '',
      weightG: String(Number(initialData.weightG)),
      quantity: String(initialData.quantity),
      goldPercent: initialData.goldPercent ? String(Number(initialData.goldPercent)) : '',
      deduction: '',
    },
  ];
}

function buildInitialPayments(initialData?: BuybackDetail): PaymentLine[] {
  if (!initialData?.payments?.length) return newPaymentLines();
  return initialData.payments.map((p) => ({
    method: p.method,
    bankAccountId: p.bankAccountId ?? undefined,
    currency: p.currency as PaymentLine['currency'],
    amount: String(Number(p.amount)),
  }));
}

function serializeFormState(
  phone: string,
  source: 'KPV' | 'OTHER_SHOP',
  lines: FormLine[],
  payments: PaymentLine[],
  boiledGoldTypeId: string,
): string {
  return JSON.stringify({
    phone: phone.trim(),
    source,
    lines: lines.map((l) => ({
      goldTypeId: source === 'OTHER_SHOP' ? l.goldTypeId || boiledGoldTypeId : l.goldTypeId,
      goldItemId: l.goldItemId,
      weightG: l.weightG.trim(),
      quantity: l.quantity.trim(),
      goldPercent: l.goldPercent.trim(),
    })),
    payments: payments.map((p) => ({
      method: p.method,
      bankAccountId: p.bankAccountId ?? '',
      currency: p.currency,
      amount: p.amount.trim(),
    })),
  });
}

export interface BuybackFormProps {
  mode: 'create' | 'edit';
  initialData?: BuybackDetail;
}

/**
 * TOR §5.1 — Buyback full-page workstation form (create & edit).
 *
 * The live preview comes from `/buyback/preview` so every §5.1 lookup branch
 * and live price snapshot is evaluated authoritatively on the server.
 */
export function BuybackForm({ mode, initialData }: BuybackFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  useRealtimeInvalidate(BUYBACK_REALTIME_KEYS);

  const initialPhone = useMemo(() => initialData?.customer.phone ?? '', [initialData]);
  const initialSource = useMemo<'KPV' | 'OTHER_SHOP'>(
    () => initialData?.source ?? 'KPV',
    [initialData],
  );
  const initialLines = useMemo(() => buildInitialLines(initialData), [initialData]);
  const initialPayments = useMemo(() => buildInitialPayments(initialData), [initialData]);

  const [phone, setPhone] = useState(initialPhone);
  const [source, setSource] = useState<'KPV' | 'OTHER_SHOP'>(initialSource);
  // ບິນດຽວ Add ລາຍການຄຳໄດ້ຫຼາຍແຖວ (TOR §5.1 ຕາມທີ່ລູກຄ້າແຈ້ງ).
  const [lines, setLines] = useState<FormLine[]>(initialLines);
  // ສົດ ແລະ ໂອນ ແຍກແຖວກັນ: one buyback may be paid part cash, part transfer.
  const [payments, setPayments] = useState<PaymentLine[]>(initialPayments);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRedirecting, setSavedRedirecting] = useState(false);

  const scrollToBottomRef = useRef(false);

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

  const {
    isError: banksFailed,
    error: banksError,
    refetch: refetchBanks,
  } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<BankAccount[]>('/catalog/bank-accounts'),
  });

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

  // ເມື່ອກົດເພີ່ມແຖວຄຳ, ເລື່ອນໄປທີ່ແຖວໃໝ່ ແລະ focus ຊ່ອງທຳອິດອັດຕະໂນມັດ.
  useEffect(() => {
    if (!scrollToBottomRef.current) return;
    scrollToBottomRef.current = false;
    requestAnimationFrame(() => {
      const lastIndex = lines.length - 1;
      const cardEl = document.getElementById(`buyback-line-card-${lastIndex}`);
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      cardEl?.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
      const targetId =
        isBoiled && boiledGoldType ? `line-weight-${lastIndex}` : `line-type-${lastIndex}`;
      document.getElementById(targetId)?.focus({ preventScroll: true });
    });
  }, [lines.length, isBoiled, boiledGoldType]);

  const setLine = (i: number, patch: Partial<FormLine>) =>
    setLines((p) => p.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const handleAddLine = () => {
    scrollToBottomRef.current = true;
    setLines((p) => [...p, emptyLine(isBoiled && boiledGoldType ? boiledGoldType.id : '')]);
  };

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

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = {
        phone,
        source,
        lines: readyLines,
        payments: paymentPayload(payments),
      };
      return mode === 'edit' && initialData
        ? api.patch(`/buyback/${initialData.id}`, body)
        : api.post('/buyback', body);
    },
    onSuccess: () => {
      setSavedRedirecting(true);
      toast.success('ດຳເນີນການສຳເລັດ');
      void queryClient.invalidateQueries({ queryKey: ['buyback'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      router.push('/valuer/buyback');
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  // ແຕ່ລະແຖວຈ່າຍຕ້ອງຄົບ: ແຖວໂອນ ຕ້ອງເລືອກທະນາຄານ ກ່ອນບັນທຶກໄດ້.
  // ບໍ່ຕ້ອງກວດຍອດ ກະເປົ໋າເງິນສົດ (To Day) / Module Bank ຢູ່ໜ້າສ້າງ Buyback ເພາະ Payment ເປັນຜູ້ຕັດສິນໃຈອະນຸມັດ.
  const paymentLines = paymentPayload(payments);
  const bankLegReady = paymentLines.every((l) => l.method !== 'BANK' || Boolean(l.bankAccountId));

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

  const boiledId = boiledGoldType?.id ?? '';
  const initialSnapshot = useMemo(
    () =>
      serializeFormState(initialPhone, initialSource, initialLines, initialPayments, boiledId),
    [initialPhone, initialSource, initialLines, initialPayments, boiledId],
  );
  const currentSnapshot = useMemo(
    () => serializeFormState(phone, source, lines, payments, boiledId),
    [phone, source, lines, payments, boiledId],
  );
  const isDirty = !savedRedirecting && currentSnapshot !== initialSnapshot;

  const linesComplete = allLinesValid && Boolean(preview && Number(preview.payableAmount) > 0);

  const step1Status: ValuerStepStatus = phoneValid ? 'complete' : 'current';
  const step2Status: ValuerStepStatus = linesComplete
    ? 'complete'
    : !allLinesValid && readyLines.length > 0
      ? 'error'
      : phoneValid
        ? 'current'
        : 'pending';

  const readiness: ValuerReadinessItem[] = [
    { ok: hasOpenShift, label: hasOpenShift ? 'ກະເປີດຢູ່' : 'ຍັງບໍ່ເປີດກະ' },
    { ok: phoneValid, label: `ເບີໂທ ${phone.length}/8` },
    { ok: linesComplete, label: `ຄຳ ${submittableCount}/${lines.length} ແຖວ` },
    { ok: paymentReady, label: 'ການຈ່າຍເງິນ' },
  ];

  const totalShopBuybackPrice = useMemo(() => {
    if (!preview) return 0;
    if (isBoiled) return Number(preview.shopBuybackPrice) || 0;
    return preview.lines.reduce(
      (sum, l) => sum + (Number(l.shopBuybackPrice) || 0) * l.quantity,
      0,
    );
  }, [preview, isBoiled]);

  const totalDeduction = useMemo(() => {
    if (!preview) return 0;
    return preview.lines.reduce((sum, l) => sum + (Number(l.deduction) || 0) * l.quantity, 0);
  }, [preview]);

  const submitLabel = mode === 'edit' ? 'ບັນທຶກການແກ້ໄຂ' : 'ຢືນຢັນສ້າງ Buyback';
  const isSubmitting = saveMutation.isPending || savedRedirecting;

  const handleSubmit = () => {
    if (!canSave || isSubmitting) return;
    saveMutation.mutate();
  };

  const banners = (
    <>
      {goldTypesFailed && (
        <QueryErrorNotice error={goldTypesError} onRetry={() => void refetchGoldTypes()} />
      )}
      {goldItemsFailed && (
        <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />
      )}
      {banksFailed && (
        <QueryErrorNotice error={banksError} onRetry={() => void refetchBanks()} />
      )}
      {error && (
        <Alert id="buyback-form-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {mode === 'edit' && (
        <Alert variant="warning">
          <AlertDescription className="text-xs">
            ກຳລັງແກ້ໄຂລາຍການ Buyback (ສະຖານະ PENDING) — ລາຄາຈະຖືກຄຳນວນໃໝ່ຕາມກະດານປັດຈຸບັນ
          </AlertDescription>
        </Alert>
      )}
    </>
  );

  const leftColumn = (
    <>
      {/* Section 1: ຂໍ້ມູນລູກຄ້າ & ແຫຼ່ງຄຳ */}
      <ValuerSectionCard
        id="buyback-customer"
        stepNumber={1}
        title="ຂໍ້ມູນລູກຄ້າ & ແຫຼ່ງຄຳ"
        status={step1Status}
      >
        <div className="grid gap-4 sm:grid-cols-12 sm:items-start">
          <div className="sm:col-span-5">
            <div className="mb-1.5 flex items-center justify-between">
              <Label className="text-xs font-medium text-muted-foreground" htmlFor="phone">
                ເບີໂທລູກຄ້າ
              </Label>
              <span
                className={`num text-[11px] font-medium ${
                  phoneValid ? 'text-[var(--success)]' : 'text-muted-foreground'
                }`}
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
            {phone.length > 0 && !phoneValid && (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                ຍັງຂາດອີກ {8 - phone.length} ໂຕ
              </p>
            )}
          </div>

          <div className="sm:col-span-7">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
              ແຫຼ່ງທີ່ມາຂອງຄຳ
            </span>
            <div
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              role="radiogroup"
              aria-label="ແຫຼ່ງທີ່ມາຂອງຄຳ"
            >
              <button
                type="button"
                role="radio"
                aria-checked={source === 'KPV'}
                onClick={() => handleSourceChange('KPV')}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                  source === 'KPV'
                    ? 'border-primary/50 bg-accent/55'
                    : 'border-border bg-card hover:border-[var(--border-hover)] hover:bg-secondary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Sparkles
                      className="h-3.5 w-3.5 shrink-0 text-[var(--gold-text)]"
                      aria-hidden="true"
                    />
                    ຄຳຮ້ານ KPV
                  </span>
                  {source === 'KPV' && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  ຄຳດີ · ຄຳຫຍຸບ · ຄຳແທ່ງ
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={source === 'OTHER_SHOP'}
                onClick={() => handleSourceChange('OTHER_SHOP')}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                  source === 'OTHER_SHOP'
                    ? 'border-primary/50 bg-accent/55'
                    : 'border-border bg-card hover:border-[var(--border-hover)] hover:bg-secondary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Droplets
                      className="h-3.5 w-3.5 shrink-0 text-[var(--gold-text)]"
                      aria-hidden="true"
                    />
                    ຄຳຮ້ານອື່ນ (ຄຳຕົ້ມ)
                  </span>
                  {source === 'OTHER_SHOP' && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  ຄິດຕາມ %ຄຳ
                </p>
              </button>
            </div>
          </div>
        </div>
      </ValuerSectionCard>

      {/* Section 2: ລາຍການຄຳຮັບຊື້ຄືນ */}
      <ValuerSectionCard
        id="buyback-lines"
        stepNumber={2}
        title="ລາຍການຄຳຮັບຊື້ຄືນ"
        status={step2Status}
        flushBody
        headerRight={
          <>
            {lines.length > 1 && (
              <span className="num text-xs font-medium text-muted-foreground">
                {lines.length} ລາຍການ
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer transition-colors duration-150"
              onClick={handleAddLine}
            >
              <Plus className="h-3.5 w-3.5 text-[var(--gold-text)]" aria-hidden="true" />
              ເພີ່ມລາຍການຄຳ
            </Button>
          </>
        }
      >
        <div data-testid="buyback-lines-list" className="divide-y divide-border/70">
          {lines.map((line, i) => {
            const pIdx = previewIndexByFormLine.get(i);
            const linePreview = pIdx !== undefined ? preview?.lines?.[pIdx] : undefined;
            const lineTypeCode = goldTypeCodeOf(line.goldTypeId);
            const isHump = !isBoiled && lineTypeCode === 'HUMP';
            const isBar = lineTypeCode === 'BAR';
            const needsGoldItem = requiresGoldItem(lineTypeCode, isBoiled);
            const missingGoldItem = needsGoldItem && !line.goldItemId.trim();
            const weightNum = Number(line.weightG);
            const bahtText = weightNum > 0 ? gramsToBaht(line.weightG) : null;
            const lineDeduction = linePreview ? Number(linePreview.deduction) || 0 : 0;

            return (
              <div
                key={i}
                id={`buyback-line-card-${i}`}
                className="px-5 py-4 sm:px-6"
              >
                {/* Compact Row Header Strip */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="num font-semibold text-muted-foreground">#{i + 1}</span>
                    {bahtText && bahtText !== '—' && (
                      <span className="num font-medium text-[var(--gold-text)]">
                        ≈ {bahtText} ບາດ
                      </span>
                    )}
                    {linePreview?.branch && (
                      <span className="hidden truncate text-muted-foreground sm:inline">
                        · {linePreview.branch}
                      </span>
                    )}
                    {isHump && linePreview && (
                      <span
                        className={`num font-medium ${
                          lineDeduction > 0 ? 'text-[var(--warning)]' : 'text-muted-foreground'
                        }`}
                      >
                        · ຫັກຄ່າຄຳອ່ອນ:{' '}
                        {lineDeduction > 0 ? `-${formatLak(linePreview.deduction)}` : '0'} LAK/ຊິ້ນ
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`num text-sm font-semibold ${
                        linePreview ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {linePreview ? `${formatLak(linePreview.payableAmount)} LAK` : '0 LAK'}
                    </span>
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 cursor-pointer text-muted-foreground transition-colors duration-150 hover:bg-[var(--danger-bg)] hover:text-danger"
                        aria-label={`ລຶບແຖວທີ ${i + 1}`}
                        onClick={() => setLines((p) => p.filter((_, idx) => idx !== i))}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Row 1: Type & Item */}
                <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label
                      className="mb-1.5 block text-xs text-muted-foreground"
                      htmlFor={`line-type-${i}`}
                    >
                      ປະເພດຄຳ
                    </Label>
                    <select
                      id={`line-type-${i}`}
                      className="input"
                      value={line.goldTypeId}
                      disabled={isBoiled && Boolean(boiledGoldType)}
                      onChange={(e) => {
                        const nextTypeId = e.target.value;
                        const nextCode = goldTypes.find((t) => t.id === nextTypeId)?.code;
                        const currentItemIsBar =
                          goldItems.find((item) => item.id === line.goldItemId)?.code ===
                          'GOLD_BAR';
                        setLine(i, {
                          goldTypeId: nextTypeId,
                          ...(nextCode === 'BAR' ||
                          ((nextCode === 'GOOD' || nextCode === 'HUMP') && currentItemIsBar)
                            ? { goldItemId: '' }
                            : {}),
                        });
                      }}
                    >
                      {(!isBoiled || !boiledGoldType) && (
                        <option value="">— ເລືອກປະເພດຄຳ —</option>
                      )}
                      {selectableGoldTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {isBoiled && t.code === 'BOILED' ? `${t.nameLo} (ອັດຕະໂນມັດ)` : t.nameLo}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label
                      className="mb-1.5 block text-xs text-muted-foreground"
                      htmlFor={`line-item-${i}`}
                    >
                      ລາຍການສິນຄ້າ
                      {needsGoldItem && (
                        <span className="ml-1 text-danger" aria-hidden="true">
                          *
                        </span>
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
                      <p className="mt-1 text-[11px] font-medium text-[var(--warning)]">
                        ກະລຸນາເລືອກລາຍການສິນຄ້າ
                      </p>
                    )}
                  </div>
                </div>

                {/* Row 2: Weight, Qty (+ % Gold for BOILED) */}
                <div
                  className={`grid grid-cols-1 gap-3 ${
                    isBoiled ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  <div>
                    <Label
                      className="mb-1.5 block text-xs text-muted-foreground"
                      htmlFor={`line-weight-${i}`}
                    >
                      ນ້ຳໜັກ (g)
                    </Label>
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
                    <Label
                      className="mb-1.5 block text-xs text-muted-foreground"
                      htmlFor={`line-qty-${i}`}
                    >
                      ຈຳນວນ (ຊິ້ນ)
                    </Label>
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

                  {isBoiled && (
                    <div>
                      <Label
                        className="mb-1.5 block text-xs text-muted-foreground"
                        htmlFor={`line-pct-${i}`}
                      >
                        %ຄຳ (0-100)
                      </Label>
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
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!allLinesValid && readyLines.length > 0 && (
          <div className="border-t border-border/70 px-5 py-3.5 sm:px-6">
            <Alert variant="warning">
              <AlertDescription className="text-xs">
                ມີແຖວທີ່ຍັງປ້ອນຂໍ້ມູນບໍ່ຄົບ — ກະລຸນາປ້ອນໃຫ້ຄົບທຸກແຖວ ຫຼື ລຶບແຖວທີ່ບໍ່ໃຊ້ອອກກ່ອນບັນທຶກ
              </AlertDescription>
            </Alert>
          </div>
        )}
      </ValuerSectionCard>
    </>
  );

  const rightColumn = (
    <div id="buyback-payment" className="scroll-mt-24">
      <ValuerReceiptCard
        title="ສະຫຼຸບຍອດ Buyback"
        badge={
          <span className="live-dot text-[11px]">
            {isPreviewing ? 'ກຳລັງຄຳນວນ...' : 'ຄຳນວນສົດ'}
          </span>
        }
        summaryContent={
          <div aria-label="ຜົນການຄຳນວນ" className="space-y-4">
            {/* Hero Grand Total */}
            <div>
              <div className="text-xs font-medium text-muted-foreground">ຍອດຕ້ອງຈ່າຍ</div>
              <div className="num mt-1 font-serif text-3xl font-bold tracking-tight text-foreground">
                {preview ? `${formatLak(preview.payableAmount)} LAK` : '0 LAK'}
              </div>
            </div>

            {/* Clean Hairline Breakdown */}
            <dl className="divide-y divide-border/60 border-t border-border/70 text-xs">
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground">ນ້ຳໜັກລວມ</dt>
                <dd className="num font-medium text-foreground">
                  {preview
                    ? `${formatWeight(preview.totalWeightG)} g (≈ ${gramsToBaht(preview.totalWeightG)} ບາດ)`
                    : '0 g (≈ 0 ບາດ)'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground">ຈຳນວນ</dt>
                <dd className="num font-medium text-foreground">
                  {preview
                    ? `${preview.totalQuantity} ຊິ້ນ (${readyLines.length}/${lines.length} ແຖວ)`
                    : `0 ຊິ້ນ (${readyLines.length}/${lines.length} ແຖວ)`}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground">
                  {isBoiled ? 'ລາຄາອ້າງອີງ (1 ບາດ)' : 'ລາຄາຮັບຊື້ຮ້ານ'}
                </dt>
                <dd className="num font-medium text-foreground">
                  {preview ? `${formatLak(totalShopBuybackPrice)} LAK` : '0 LAK'}
                </dd>
              </div>
              {totalDeduction > 0 && (
                <div className="flex items-baseline justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">ຄ່າຫັກລວມ</dt>
                  <dd className="num font-semibold text-[var(--warning)]">
                    -{formatLak(totalDeduction)} LAK
                  </dd>
                </div>
              )}
              {preview && (
                <div className="flex items-baseline justify-between gap-3 pt-2">
                  <dt className="shrink-0 text-muted-foreground">ສູດຄຳນວນ</dt>
                  <dd className="truncate text-right text-[11px] font-medium text-[var(--gold-text)]">
                    {preview.lines.length === 1
                      ? preview.branch
                      : `ລວມທັງໝົດ ${preview.lines.length} ລາຍການ`}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        }
        paymentContent={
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
              <h3 className="font-serif text-sm font-semibold text-foreground">ການຈ່າຍເງິນ</h3>
            }
          />
        }
        readiness={readiness}
        submitLabel={submitLabel}
        submittingLabel="ກຳລັງບັນທຶກ..."
        canSubmit={canSave && !savedRedirecting}
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
        submitAriaDescribedBy={error ? 'buyback-form-error' : undefined}
      />
    </div>
  );

  return (
    <ValuerFormShell
      module="buyback"
      mode={mode}
      editCode={initialData?.code}
      title={mode === 'edit' ? 'ແກ້ໄຂລາຍການ Buyback' : 'ສ້າງລາຍການ Buyback'}
      backHref="/valuer/buyback"
      backLabel="ປະຫວັດ Buyback"
      isDirty={isDirty}
      banners={banners}
      leftColumn={leftColumn}
      rightColumn={rightColumn}
      mobileSummaryLabel="ຍອດຕ້ອງຈ່າຍ"
      mobileSummaryValue={preview ? `${formatLak(preview.payableAmount)} LAK` : '0 LAK'}
      mobileSubmitLabel={submitLabel}
      mobileCanSubmit={canSave && !savedRedirecting}
      mobileSubmitting={isSubmitting}
      onMobileSubmit={handleSubmit}
    />
  );
}
