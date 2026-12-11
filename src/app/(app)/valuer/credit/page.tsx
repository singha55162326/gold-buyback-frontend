'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatLak, formatRate, formatWeight, formatDateTime, formatByCurrency, gramsToBaht } from '@/lib/format';
import { useRealtimeInvalidate } from '@/lib/realtime';
import {
  Check,
  Eye,
  Pencil,
  Phone,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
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
import { clean, isDecimal, isPhone, isPositive } from '@/lib/validate';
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
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { useHistoryRange } from '@/components/date-range';
import { OrderFilterBar, useOrderSearchFilter } from '@/components/order-filter-bar';
import { Pagination, usePagination } from '@/components/pagination';
import { Dialog } from '@/components/dialog';
import { SkuCombobox } from '@/components/sku-combobox';
import {
  calcCreditReceiptSummary,
  CREDIT_CHANGE_LIMITS,
  creditApi,
  creditKeys,
  toCleanDecimalInput,
  validateCreditReceipts,
  type CreditDetail,
  type CreditLinePayload,
  type CreditRow,
  type CreditStatus,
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
interface Cabinet { id: string; nameLo: string }
interface Shift { id: string; status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED' }

interface CreditFormLine {
  goldSkuId: string;
  goldItemId: string;
  cabinetId: string;
  weightG: string;
  quantity: number;
  patternFee: string;
  sellPrice: string;
}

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

const STATUS_LABEL: Record<CreditStatus, { lo: string }> = {
  PENDING: { lo: 'ລໍຖ້າອະນຸມັດ' },
  APPROVED: { lo: 'ອະນຸມັດແລ້ວ' },
  REJECTED: { lo: 'ປະຕິເສດ' },
  COMPLETED: { lo: 'ສຳເລັດ' },
  CANCELLED: { lo: 'ຍົກເລີກ' },
};

const REALTIME_KEYS = ['credit', 'cash', 'notifications'] as const;
const DOWN_PAYMENT_PRESETS = [0, 10, 20, 30, 50] as const;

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

function ReadinessPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant={ok ? 'success' : 'secondary'} className="num text-[11px]">
      {label}
    </Badge>
  );
}

/**
 * TOR §5.3 — ລາຍການສິນເຊື່ອ (Gold Credit / Installment).
 *
 *   ຍອດເງິນສິນເຊື່ອຕິດໜີ້ = ລາຄາຂາຍ − ເງິນວາງດາວ
 *
 * The API converts receipts at Price Rate Sell and caps LAK change from
 * foreign notes at 1,000 THB / 100 USD (§5.3).
 */
export default function CreditPage() {
  const queryClient = useQueryClient();
  useRealtimeInvalidate(REALTIME_KEYS);
  const toast = useToast();
  const user = getStoredUser();

  const canCreate = user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canCancelAsPayment = user?.role === 'PAYMENT' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  // Form modal state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [lines, setLines] = useState<CreditFormLine[]>([emptyLine()]);
  const [downPayment, setDownPayment] = useState('');
  const [payments, setPayments] = useState<PaymentLine[]>(newPaymentLines());
  const [formError, setFormError] = useState<string | null>(null);

  const linesListRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollNewLineRef = useRef(false);

  // History filters & action dialogs
  const [statusFilter, setStatusFilter] = useState<string>('');
  const searchFilter = useOrderSearchFilter();
  const [viewingRow, setViewingRow] = useState<CreditRow | null>(null);
  const [cancellingRow, setCancellingRow] = useState<CreditRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deletingRow, setDeletingRow] = useState<CreditRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!shouldScrollNewLineRef.current) return;
    shouldScrollNewLineRef.current = false;
    const container = linesListRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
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
    error: ratesError,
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

  const skuById = useMemo(() => new Map(skus.map((s) => [s.id, s])), [skus]);

  // ຖ້າເປີດຟອມແກ້ໄຂກ່ອນລາຍການ SKU ໂຫຼດສຳເລັດ ໃຫ້ຈັບຄູ່ goldSkuId ອັດຕະໂນມັດເມື່ອຂໍ້ມູນມາຮອດ.
  useEffect(() => {
    if (!showForm || skus.length === 0) return;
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
  }, [showForm, skus]);

  // ຖ້າຕາຕະລາງ Product โຫຼດມາຊ້າຫຼັງເລືອກ SKU ໃນໂໝດສ້າງໃໝ່ ໃຫ້ຕື່ມລາຄາຂາຍອັດຕະໂນມັດ.
  useEffect(() => {
    if (!showForm || editingId || !pricing || skus.length === 0) return;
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
  }, [showForm, editingId, pricing, skus]);

  const {
    data: cabinets = [],
    isError: cabinetsFailed,
    error: cabinetsError,
    refetch: refetchCabinets,
  } = useQuery({
    queryKey: ['catalog', 'cabinets'],
    queryFn: () => api.get<Cabinet[]>('/catalog/cabinets'),
  });

  // Load full range (`all=true`) once and filter client-side for instant status/search response.
  const history = useHistoryRange<CreditRow>(creditKeys.all, '/credit');
  const credits = history.rows;
  const creditsFailed = history.isError;
  const creditsError = history.error;
  const refetchCredits = history.refetch;

  const {
    data: viewedDetail,
    isFetching: detailLoading,
    isError: detailFailed,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: creditKeys.detail(viewingRow?.id),
    queryFn: () => creditApi.getOne(viewingRow!.id),
    enabled: Boolean(viewingRow),
    retry: false,
  });

  const filteredRows = useMemo(() => {
    const q = searchFilter.searchTerm.trim().toLowerCase();
    return credits.filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.customer.phone.toLowerCase().includes(q);
    });
  }, [credits, statusFilter, searchFilter.searchTerm]);

  const pager = usePagination(filteredRows);

  const canManageRow = (row: CreditRow) =>
    row.createdById === user?.id || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setPhone('');
    setLines([emptyLine()]);
    setDownPayment('');
    setPayments(newPaymentLines());
    setFormError(null);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const startEdit = (row: CreditRow) => {
    const downLines: PaymentLine[] = (row.receipts ?? [])
      .filter((r) => r.isDownPayment)
      .map((r) => ({
        method: r.method,
        bankAccountId: r.bankAccountId ?? undefined,
        currency: r.currency,
        amount: toCleanDecimalInput(r.amount),
      }));

    const editLines: CreditFormLine[] =
      row.lines && row.lines.length > 0
        ? row.lines.map((l) => {
            const itemId = l.goldItemId ?? l.goldItem?.id ?? '';
            const cleanW = toCleanDecimalInput(l.weightG);
            const matchedSku = findMatchingSku(skus, itemId, cleanW);
            const cleanPattern = toCleanDecimalInput(l.patternFee);
            return {
              goldSkuId: matchedSku?.id ?? '',
              goldItemId: itemId,
              cabinetId: l.cabinetId ?? l.cabinet?.id ?? row.cabinetId ?? '',
              weightG: cleanW,
              quantity: l.quantity,
              patternFee: cleanPattern && Number(cleanPattern) > 0 ? cleanPattern : '',
              sellPrice: toCleanDecimalInput(l.sellPrice),
            };
          })
        : (() => {
            const itemId = row.goldItemId ?? row.goldItem?.id ?? '';
            const cleanW = toCleanDecimalInput(row.weightG);
            const matchedSku = findMatchingSku(skus, itemId, cleanW);
            const rawUnitPattern =
              row.patternFee && row.quantity > 0
                ? dec(row.patternFee).div(row.quantity).toFixed(0)
                : '';
            return [
              {
                goldSkuId: matchedSku?.id ?? '',
                goldItemId: itemId,
                cabinetId: row.cabinetId ?? row.cabinet?.id ?? '',
                weightG: cleanW,
                quantity: row.quantity,
                patternFee: rawUnitPattern && Number(rawUnitPattern) > 0 ? rawUnitPattern : '',
                sellPrice: toCleanDecimalInput(row.sellPrice),
              },
            ];
          })();

    setEditingId(row.id);
    setPhone(row.customer.phone);
    setLines(editLines);
    setDownPayment(toCleanDecimalInput(row.downPayment));
    setPayments(downLines.length > 0 ? downLines : newPaymentLines());
    setFormError(null);
    setShowForm(true);
  };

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

  const invalidate = (includeLedgerAndCash = false) => {
    void queryClient.invalidateQueries({ queryKey: creditKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (includeLedgerAndCash) {
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
    }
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
    showForm && !isZeroDownPayment && downReceiptCheck.ok,
    'ເງິນທອນສິນເຊື່ອ (LAK)',
  );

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
      resetForm();
      toast.success('ດຳເນີນການສຳເລັດ');
      invalidate(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setFormError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate(false);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => creditApi.cancel(id, reason),
    onSuccess: () => {
      setCancellingRow(null);
      setCancelReason('');
      setCancelError(null);
      toast.success('ຍົກເລີກລາຍການສຳເລັດ');
      invalidate(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຍົກເລີກບໍ່ສຳເລັດ';
      setCancelError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => creditApi.remove(id),
    onSuccess: () => {
      setDeletingRow(null);
      setDeleteError(null);
      toast.success('ລຶບລາຍການສຳເລັດ');
      invalidate(false);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      setDeleteError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
      if (e instanceof ApiError && e.status === 409) invalidate(false);
    },
  });

  const canSave =
    (editingId ? true : hasOpenShift) &&
    phoneValid &&
    allLinesValid &&
    outstanding !== null &&
    downReceiptCheck.ok &&
    !downChangeWalletError;

  const detailRow: CreditDetail | CreditRow | null = viewedDetail ?? viewingRow;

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

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການສິນເຊື່ອ"
        subtitle="ຂາຍຄຳແບບວາງດາວ — ຍອດຕິດໜີ້ບັນທຶກເປັນ AR (Cash) ຫຼັງ payment ອະນຸມັດ (TOR §5.3)"
        actions={
          canCreate ? (
            <Button type="button" onClick={openCreateForm}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              ສ້າງລາຍການສິນເຊື່ອ
            </Button>
          ) : undefined
        }
      />

      {shiftFailed && <QueryErrorNotice error={shiftError} onRetry={() => void refetchShift()} />}
      {!shiftFailed && !hasOpenShift && (
        <Alert role="status" variant="warning">
          <AlertDescription>
            ກະຍັງບໍ່ໄດ້ເປີດ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນສ້າງລາຍການສິນເຊື່ອ
          </AlertDescription>
        </Alert>
      )}

      {skusFailed && <QueryErrorNotice error={skusError} onRetry={() => void refetchSkus()} />}
      {pricingFailed && <QueryErrorNotice error={pricingError} onRetry={() => void refetchPricing()} />}
      {cabinetsFailed && <QueryErrorNotice error={cabinetsError} onRetry={() => void refetchCabinets()} />}
      {ratesFailed && <QueryErrorNotice error={ratesError} onRetry={() => void refetchRates()} />}

      {/* ── Split Modal ຟອມສ້າງ / ແກ້ໄຂ ລາຍການສິນເຊື່ອ ── */}
      <Dialog
        open={showForm && canCreate}
        onClose={() => {
          if (!saveMutation.isPending) resetForm();
        }}
        title={editingId ? 'ແກ້ໄຂລາຍການສິນເຊື່ອ' : 'ສ້າງລາຍການສິນເຊື່ອ'}
        subtitle="ຂາຍຄຳແບບວາງດາວ (ຮອງຮັບຫຼາຍລາຍການຄຳ) — ຄຳນວນຍອດຕິດໜີ້ ແລະ ຮັບເງິນວາງດາວ (TOR §5.3)"
        size="2xl"
        flushBody
        footer={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" aria-label="ສະຖານະຄວາມພ້ອມ">
              <ReadinessPill
                ok={Boolean(editingId) || hasOpenShift}
                label={editingId ? 'ໂໝດແກ້ໄຂ' : hasOpenShift ? 'ກະເປີດຢູ່' : 'ຍັງບໍ່ເປີດກະ'}
              />
              <ReadinessPill ok={phoneValid} label={`ເບີໂທ ${phone.length}/8`} />
              <ReadinessPill
                ok={allLinesValid}
                label={`ຄຳ ${readyLines.length}/${lines.length} ແຖວ`}
              />
              <ReadinessPill
                ok={downPaymentValid && !downExceedsSell && downReceiptCheck.ok && !downChangeWalletError}
                label={isZeroDownPayment ? 'ບໍ່ດາວ (0 LAK)' : 'ຮັບເງິນວາງດາວ'}
              />
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={saveMutation.isPending}
                onClick={resetForm}
              >
                ຍົກເລີກ
              </Button>
              <Button
                type="button"
                className="min-w-[210px]"
                aria-describedby={formError ? 'credit-modal-error' : undefined}
                disabled={!canSave || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {saveMutation.isPending
                  ? 'ກຳລັງບັນທຶກ...'
                  : editingId
                  ? 'ບັນທຶກການແກ້ໄຂ'
                  : 'ຢືນຢັນສ້າງສິນເຊື່ອ'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          {/* ==========================================================
               LEFT COLUMN (7 cols): Step 1 (Customer) + Step 2 (Multi-line Gold & Down Payment)
               ========================================================== */}
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-border">
            {formError && (
              <Alert id="credit-modal-error" variant="destructive" className="shrink-0">
                <AlertDescription className="text-xs">{formError}</AlertDescription>
              </Alert>
            )}

            {editingId && (
              <Alert variant="warning" className="shrink-0">
                <AlertDescription className="text-xs">
                  ກຳລັງແກ້ໄຂລາຍການສິນເຊື່ອ (ສະຖານະ PENDING) — ອັດຕາແລກປ່ຽນຈະຖືກຄຳນວນຕາມປັດຈຸບັນ
                </AlertDescription>
              </Alert>
            )}

            {!editingId && !hasOpenShift && (
              <Alert variant="warning" className="shrink-0">
                <AlertDescription className="text-xs">
                  ກະຍັງບໍ່ໄດ້ເປີດ — ກະລຸນາກົດ &quot;ເປີດກະ&quot; ກ່ອນສ້າງລາຍການສິນເຊື່ອ
                </AlertDescription>
              </Alert>
            )}

            {ratesFailed && (
              <Alert variant="warning" className="flex shrink-0 items-center justify-between gap-2">
                <AlertDescription className="text-xs">
                  ໂຫຼດອັດຕາແລກປ່ຽນບໍ່ສຳເລັດ — ສາມາດຮັບ LAK ໄດ້ ແຕ່ຕ້ອງໂຫຼດອັດຕາໃໝ່ຫາກຮັບ THB/USD
                </AlertDescription>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0 px-2.5 text-[11px]"
                  onClick={() => void refetchRates()}
                >
                  ໂຫຼດຄືນ
                </Button>
              </Alert>
            )}

            {/* ── ຂັ້ນຕອນ 1: ຂໍ້ມູນລູກຄ້າ ── */}
            <section className="shrink-0 space-y-3" aria-labelledby="credit-step-1">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                >
                  1
                </span>
                <h3 id="credit-step-1" className="font-serif text-sm font-semibold text-foreground">
                  ຂໍ້ມູນລູກຄ້າ
                </h3>
              </div>

              <div className="sm:max-w-xs">
                <div className="mb-1.5 flex items-center justify-between">
                  <Label className="text-xs text-muted-foreground" htmlFor="phone">
                    ເບີໂທລູກຄ້າ (8 ໂຕ) <span className="text-danger">*</span>
                  </Label>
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
                <p className={`mt-1 text-[11px] ${phoneValid ? 'text-success' : 'text-muted-foreground'}`}>
                  {phone.length === 0
                    ? 'ຕົວຢ່າງ: 20555123 (8 ໂຕ)'
                    : phoneValid
                    ? 'ເບີໂທຖືກຕ້ອງແລ້ວ'
                    : `ຍັງຂາດອີກ ${8 - phone.length} ໂຕ`}
                </p>
              </div>
            </section>

            <Separator className="shrink-0" />

            {/* ── ຂັ້ນຕອນ 2: ລາຍການຄຳ (ຫຼາຍແຖວ) & ເງິນວາງດາວ ── */}
            <section
              className={lines.length > 1 ? 'flex min-h-0 flex-1 flex-col gap-3.5' : 'shrink-0 space-y-3.5'}
              aria-labelledby="credit-step-2"
            >
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                  >
                    2
                  </span>
                  <h3 id="credit-step-2" className="font-serif text-sm font-semibold text-foreground">
                    ລາຍການຄຳ ແລະ ລາຄາຂາຍ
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
                role={lines.length > 1 ? 'region' : undefined}
                aria-label={lines.length > 1 ? 'ລາຍການຄຳສິນເຊື່ອ' : undefined}
                className={
                  lines.length > 1
                    ? 'nav-scroll max-h-[340px] min-h-0 flex-1 space-y-3 overflow-y-auto pr-1.5 lg:min-h-[200px] lg:max-h-none'
                    : 'space-y-3'
                }
              >
                {lines.map((line, i) => {
                  const lineReady = isLineReady(line);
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

                  return (
                    <div
                      key={i}
                      className={`rounded-xl border bg-secondary/60 p-3.5 transition-colors duration-150 ${
                        lineReady ? 'border-[var(--border-hover)]' : 'border-border'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="gold" className="num font-bold">#{i + 1}</Badge>
                          <Badge variant={lineReady ? 'success' : 'warning'}>
                            {lineReady ? 'ຂໍ້ມູນຄົບ' : 'ປ້ອນໃຫ້ຄົບ'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="num text-sm font-bold text-foreground">
                            {isPositive(cleanSp) ? `${formatLak(cleanSp)} LAK` : '0 LAK'}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            disabled={lines.length === 1}
                            aria-label={`ລຶບແຖວທີ ${i + 1}`}
                            onClick={() => handleRemoveLine(i)}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {/* Row 1: SKU & Cabinet (Both Required) */}
                      <div className="mb-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-sku-${i}`}>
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
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-cabinet-${i}`}>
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
                              <option key={c.id} value={c.id}>{c.nameLo}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Row 2: Weight/piece, Qty, Pattern Fee, Line Sell Price */}
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                        <div className="sm:col-span-3">
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <Label className="text-xs text-muted-foreground" htmlFor={`line-weight-${i}`}>
                              ນ້ຳໜັກ/ຊິ້ນ (g) <span className="text-danger">*</span>
                            </Label>
                            {bahtText && bahtText !== '—' && (
                              <span className="num text-[10px] font-semibold text-[var(--gold-text)]">
                                ≈ {bahtText} ບາດ
                              </span>
                            )}
                          </div>
                          <NumberInput
                            decimals={2}
                            id={`line-weight-${i}`}
                            readOnly
                            aria-readonly="true"
                            className="input num cursor-not-allowed select-none bg-secondary/60 font-semibold text-foreground"
                            placeholder="0.00"
                            value={line.weightG}
                            onValueChange={() => {}}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <Label className="mb-1 block text-xs text-muted-foreground" htmlFor={`line-qty-${i}`}>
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

                        <div className="sm:col-span-3">
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <Label className="text-xs text-muted-foreground" htmlFor={`line-pattern-${i}`}>
                              ຄ່າລາຍ (LAK)
                            </Label>
                            {line.quantity > 1 && linePatternFee.gt(0) && (
                              <span className="num text-[10px] font-semibold text-[var(--gold-text)]">
                                ລວມ {formatLak(linePatternTotal.toFixed(0))}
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

                        <div className="sm:col-span-4">
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <Label className="text-xs text-muted-foreground" htmlFor={`line-sell-${i}`}>
                              ລາຄາຂາຍແຖວນີ້ (LAK) <span className="text-danger">*</span>
                            </Label>
                            {productUnitSell !== null && (
                              <span className="num text-[10px] font-semibold text-[var(--gold-text)]">
                                {line.quantity > 1
                                  ? `${formatLak(productUnitSell.plus(linePatternFee).toFixed(0))} × ${line.quantity}`
                                  : linePatternFee.gt(0)
                                  ? 'Product + ຄ່າລາຍ'
                                  : 'ອີງຕາມ Product'}
                              </span>
                            )}
                          </div>
                          <NumberInput
                            decimals={0}
                            id={`line-sell-${i}`}
                            readOnly
                            aria-readonly="true"
                            className="input num cursor-not-allowed select-none bg-secondary/60 font-semibold text-foreground"
                            placeholder="0"
                            unit="LAK"
                            value={line.sellPrice}
                            onValueChange={() => {}}
                          />
                          {isPositive(cleanW) && !pricing && (
                            <p className="mt-1 text-[10px] text-warning">
                              ຍັງບໍ່ມີລາຄາໃນ Product — ກະລຸນາຕັ້ງລາຄາ Product ກ່ອນ
                            </p>
                          )}
                          {isPositive(cleanW) && pricing && productUnitSell === null && (
                            <p className="mt-1 text-[10px] text-warning">
                              ນ້ຳໜັກບໍ່ກົງຂັ້ນລາຄາໃນ Product
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!allLinesValid && readyLines.length > 0 && (
                <Alert variant="warning" className="shrink-0">
                  <AlertDescription className="text-xs">
                    ມີແຖວທີ່ຍັງປ້ອນຂໍ້ມູນບໍ່ຄົບ — ກະລຸນາເລືອກລາຍການ SKU, ຕູ້ເຄື່ອງ, ນ້ຳໜັກ ແລະ ລາຄາຂາຍໃຫ້ຄົບທຸກແຖວ
                  </AlertDescription>
                </Alert>
              )}

              {/* Down Payment Block */}
              <div className="shrink-0 space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs text-muted-foreground" htmlFor="downPayment">
                    ເງິນວາງດາວທັງໝົດ (LAK) <span className="text-danger">*</span>
                  </Label>
                  {downPercentLabel !== null && (
                    <span className="num text-[11px] font-semibold text-[var(--gold-text)]">
                      {downPercentLabel}% ຂອງລາຄາຂາຍລວມ ({formatLak(lineTotals.sellPrice)} LAK)
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-12 sm:items-center">
                  <div className="sm:col-span-6">
                    <NumberInput
                      decimals={0}
                      id="downPayment"
                      className={`input input-lg num font-semibold ${downExceedsSell ? 'border-[var(--danger-border)]' : ''}`}
                      placeholder="0"
                      unit="LAK"
                      value={downPayment}
                      onValueChange={setDownPayment}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:col-span-6">
                    {DOWN_PAYMENT_PRESETS.map((pct) => (
                      <Button
                        key={pct}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!lineTotals.hasSellPrice}
                        onClick={() => applyDownPaymentPreset(pct)}
                        className="num h-8 px-2.5 text-[11px] hover:border-primary hover:bg-primary/5 hover:text-primary"
                      >
                        {pct === 0 ? '0% (ບໍ່ດາວ)' : `${pct}%`}
                      </Button>
                    ))}
                  </div>
                </div>

                {downExceedsSell && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">
                      ເງິນວາງດາວ ({formatLak(cleanDownPayment)} LAK) ຕ້ອງບໍ່ເກີນລາຄາຂາຍລວມ ({formatLak(lineTotals.sellPrice)} LAK)
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </section>
          </div>

          {/* ==========================================================
               RIGHT COLUMN (5 cols): Live AR Summary + Step 3 (Down Payment Receipt)
               ========================================================== */}
          <div className="nav-scroll flex flex-col justify-between bg-secondary/40 p-5 sm:p-6 lg:col-span-5 lg:min-h-0 lg:overflow-y-auto">
            <div className="space-y-5">
              {/* ── ສະຫຼຸບຍອດສິນເຊື່ອ (Receipt-Style Summary Card) ── */}
              <Card aria-label="ຜົນການຄຳນວນສິນເຊື່ອ" className="rounded-xl border border-border bg-card shadow-sm">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-text)]">
                      ສະຫຼຸບການຄຳນວນ (§5.3)
                    </span>
                    <span className="live-dot text-[11px]">ຄຳນວນສົດ</span>
                  </div>

                  <div className="my-4">
                    <div className="text-xs text-muted-foreground">
                      ຍອດເງິນສິນເຊື່ອຕິດໜີ້ (AR Cash)
                    </div>
                    <div className="num mt-0.5 font-serif text-3xl font-bold tracking-tight text-foreground">
                      {outstanding === null ? '—' : `${formatLak(outstanding)} LAK`}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      ສູດ: ລາຄາຂາຍລວມ − ເງິນວາງດາວ
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-secondary/60 p-3">
                    <div>
                      <div className="text-[11px] text-muted-foreground">ລາຄາຂາຍລວມ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {lineTotals.hasSellPrice ? formatLak(lineTotals.sellPrice) : '0'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">
                        {Number(lineTotals.patternFee) > 0
                          ? `ລວມຄ່າລາຍ ${formatLak(lineTotals.patternFee)}`
                          : `${readyLines.length}/${lines.length} ລາຍການ`}
                      </div>
                    </div>
                    <div className="border-l border-border pl-2.5">
                      <div className="text-[11px] text-muted-foreground">ເງິນວາງດາວ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {downPaymentValid ? formatLak(cleanDownPayment) : '0'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">
                        {downPercentLabel !== null ? `${downPercentLabel}%` : 'LAK'}
                      </div>
                    </div>
                    <div className="border-l border-border pl-2.5">
                      <div className="text-[11px] text-muted-foreground">ນ້ຳໜັກລວມ</div>
                      <div className="num mt-0.5 text-sm font-semibold text-foreground">
                        {Number(lineTotals.weightG) > 0 ? `${formatWeight(lineTotals.weightG)} g` : '0 g'}
                      </div>
                      <div className="num text-[10px] text-muted-foreground">
                        {lineTotals.quantity} ຊິ້ນ
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ── ຂັ້ນຕອນ 3: ຮັບເງິນວາງດາວ ── */}
              <section className="space-y-3" aria-labelledby="credit-step-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                    >
                      3
                    </span>
                    <h3 id="credit-step-3" className="font-serif text-sm font-semibold text-foreground">
                      Receive — ເງິນວາງດາວ
                    </h3>
                  </div>

                  {rates && (
                    <div className="num flex flex-wrap items-center gap-1.5 text-[10px]">
                      <Badge variant="secondary" className="num text-[10px]">1 THB = {formatRate(rates.thbSellRate)}</Badge>
                      <Badge variant="secondary" className="num text-[10px]">1 USD = {formatRate(rates.usdSellRate)}</Badge>
                    </div>
                  )}
                </div>

                {isZeroDownPayment ? (
                  <Alert variant="success">
                    <AlertDescription className="text-xs">
                      ເງິນວາງດາວ 0 LAK — ຍອດຕິດໜີ້ເຕັມ 100% ({lineTotals.hasSellPrice ? `${formatLak(lineTotals.sellPrice)} LAK` : '0 LAK'}) ບໍ່ຕ້ອງຮັບເງິນໜ້າຮ້ານ
                    </AlertDescription>
                  </Alert>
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
                      labelLo="ຊ່ອງທາງຮັບເງິນ (Price Rate Sell)"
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
                            className={`num font-semibold ${
                              downReceiptCheck.ok ? 'text-success' : 'text-warning'
                            }`}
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

                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      ຍອດຮັບ (LAK) ຕ້ອງ ≥ ເງິນວາງດາວ · LAK ສາມາດຮັບເກີນເພື່ອທອນເປັນ LAK ໄດ້ · ເງິນທອນ THB ≤ 1,000 THB, USD ≤ 100 USD
                    </p>
                  </>
                )}
              </section>
            </div>
          </div>
        </div>
      </Dialog>

      <Card data-fade className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-4">
          <CardTitle className="font-serif text-base font-semibold text-foreground">History ສິນເຊື່ອ</CardTitle>
          <span className="num text-xs text-muted-foreground">{filteredRows.length} ລາຍການ</span>
        </CardHeader>

        <OrderFilterBar
          history={history}
          search={searchFilter}
          searchPlaceholder="ຄົ້ນຫາລະຫັດ (CR-...) ຫຼື ເບີໂທ..."
          statusSlot={
            <select
              aria-label="ກອງຕາມສະຖານະ"
              className="input h-[38px] !w-auto min-w-[160px] cursor-pointer text-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">ທຸກສະຖານະ</option>
              <option value="PENDING">{STATUS_LABEL.PENDING.lo}</option>
              <option value="COMPLETED">{STATUS_LABEL.COMPLETED.lo}</option>
              <option value="REJECTED">{STATUS_LABEL.REJECTED.lo}</option>
              <option value="CANCELLED">{STATUS_LABEL.CANCELLED.lo}</option>
            </select>
          }
        />

        <div tabIndex={0} role="region" aria-label="History ສິນເຊື່ອ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ເບີໂທ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ຈຳນວນ</TableHead>
                <TableHead className="text-right">ລາຄາຂາຍ</TableHead>
                <TableHead className="text-right">ເງິນວາງດາວ</TableHead>
                <TableHead className="text-right">ຍອດຕິດໜີ້ / ຄ້າງຮັບ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={12}
                isError={creditsFailed}
                error={creditsError}
                isEmpty={filteredRows.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => void refetchCredits()}
              />
              {pager.pageItems.map((row) => {
                const canAct = canManageRow(row);

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-semibold text-foreground">{row.code}</TableCell>
                    <TableCell className="num whitespace-nowrap text-xs">{formatDateTime(row.createdAt)}</TableCell>
                    <TableCell className="num">{row.customer.phone}</TableCell>
                    <TableCell className="num text-right">{formatWeight(row.weightG)}</TableCell>
                    <TableCell className="num text-right">{row.quantity}</TableCell>
                    <TableCell className="num sell-price text-right">{formatLak(row.sellPrice)}</TableCell>
                    <TableCell className="num text-right">{formatLak(row.downPayment)}</TableCell>
                    <TableCell className="num text-right font-semibold text-foreground">{formatLak(row.outstanding)}</TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {STATUS_LABEL[row.status]?.lo ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.createdBy ?? '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.updatedBy ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                        <div className="flex items-center gap-0.5">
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
                          {row.status === 'PENDING' && canCreate && canAct && (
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
                          {row.status === 'PENDING' && (canAct || canCancelAsPayment) && (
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
                                setCancelError(null);
                              }}
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                          {(row.status === 'PENDING' || row.status === 'REJECTED' || row.status === 'CANCELLED') &&
                            canCreate &&
                            canAct && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                                title="ລຶບລາຍການ"
                                aria-label={`ລຶບ ${row.code}`}
                                onClick={() => {
                                  setDeletingRow(row);
                                  setDeleteError(null);
                                }}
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

      {/* ── Dialog ລາຍລະອຽດສິນເຊື່ອ (Pop-up Modal) ── */}
      <Dialog
        open={Boolean(detailRow)}
        onClose={() => setViewingRow(null)}
        title={`ລາຍລະອຽດສິນເຊື່ອ — ${detailRow?.code ?? ''}`}
        subtitle={detailRow ? `ເບີໂທ ${detailRow.customer.phone}` : undefined}
        size="lg"
        dismissOnScrim
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {detailRow && (
                <>
                  ສ້າງເມື່ອ: <span className="num font-medium text-foreground">{formatDateTime(detailRow.createdAt)}</span>
                  {' · '}ຜູ້ບັນທຶກ: <span className="font-medium text-foreground">{detailRow.createdBy ?? '—'}</span>
                  {detailRow.updatedBy && detailRow.updatedBy !== detailRow.createdBy && (
                    <> · ແກ້ໄຂ/ອະນຸມັດ: <span className="font-medium text-foreground">{detailRow.updatedBy}</span></>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {detailRow && detailRow.status === 'PENDING' && canCreate && canManageRow(detailRow) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = detailRow;
                    setViewingRow(null);
                    startEdit(target);
                  }}
                >
                  ແກ້ໄຂ
                </Button>
              )}
              <Button type="button" onClick={() => setViewingRow(null)}>
                ປິດ
              </Button>
            </div>
          </div>
        }
      >
        {detailRow && (
          <div className="space-y-4 text-sm">
            {detailFailed && (
              <QueryErrorNotice error={detailError} onRetry={() => void refetchDetail()} />
            )}

            <div className="grid gap-3 rounded-xl border border-border bg-secondary/60 p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">ລາຄາຂາຍ / ວາງດາວ</div>
                <div className="num font-semibold text-foreground">
                  {formatLak(detailRow.sellPrice)} LAK
                </div>
                {Number(detailRow.patternFee ?? 0) > 0 && (
                  <div className="num text-xs text-[var(--gold-text)]">
                    ຄ່າລາຍລວມ {formatLak(detailRow.patternFee!)} LAK
                  </div>
                )}
                <div className="num text-xs text-muted-foreground">
                  ວາງດາວ {formatLak(detailRow.downPayment)} LAK
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ຮັບແລ້ວ / ຄ້າງຮັບ</div>
                <div className="num font-medium text-foreground">
                  {formatLak(detailRow.paidAmount ?? '0')} LAK
                </div>
                <div className="num text-xs font-semibold text-foreground">
                  ຄ້າງ {formatLak(detailRow.outstanding)} LAK
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">ສະຖານະ</div>
                <div className="mt-1">
                  <Badge variant={statusBadgeVariant(detailRow.status)}>
                    {STATUS_LABEL[detailRow.status]?.lo ?? detailRow.status}
                  </Badge>
                </div>
                {detailRow.approvedAt && (
                  <div className="num mt-1 text-[11px] text-muted-foreground">
                    ອະນຸມັດ: {formatDateTime(detailRow.approvedAt)}
                  </div>
                )}
                {detailRow.settledAt && (
                  <div className="num text-[11px] text-muted-foreground">
                    ຊຳຣະຄົບ: {formatDateTime(detailRow.settledAt)}
                  </div>
                )}
              </div>
            </div>

            {detailRow.rejectReason && (
              <Alert variant="destructive">
                <AlertDescription className="text-xs">
                  ເຫດຜົນ: {detailRow.rejectReason}
                </AlertDescription>
              </Alert>
            )}

            {/* Gold Items List */}
            <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
              <h3 className="text-xs font-semibold text-[var(--gold-text)]">
                ລາຍການຄຳໃນບິນ ({(detailRow.lines?.length ?? 0) || 1} ລາຍການ)
              </h3>
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>#</TableHead>
                      <TableHead>ລາຍການຄຳ</TableHead>
                      <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                      <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                      <TableHead className="text-right">ຈຳນວນ</TableHead>
                      <TableHead className="text-right">ຄ່າລາຍ (LAK)</TableHead>
                      <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(detailRow.lines && detailRow.lines.length > 0
                      ? detailRow.lines
                      : [
                          {
                            id: detailRow.id,
                            goldItemId: detailRow.goldItemId ?? '',
                            cabinetId: detailRow.cabinetId,
                            weightG: detailRow.weightG,
                            quantity: detailRow.quantity,
                            patternFee:
                              detailRow.patternFee && detailRow.quantity > 0
                                ? dec(detailRow.patternFee).div(detailRow.quantity).toFixed()
                                : '0',
                            sellPrice: detailRow.sellPrice,
                            sortOrder: 0,
                            goldItem: detailRow.goldItem,
                            cabinet: detailRow.cabinet,
                          },
                        ]
                    ).map((l, idx) => (
                      <TableRow key={l.id}>
                        <TableCell className="num text-xs text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="font-medium text-foreground">{l.goldItem.nameLo}</TableCell>
                        <TableCell className="text-muted-foreground">{l.cabinet?.nameLo ?? '—'}</TableCell>
                        <TableCell className="num text-right">{formatWeight(l.weightG)}</TableCell>
                        <TableCell className="num text-right">{l.quantity}</TableCell>
                        <TableCell className="num text-right">{formatLak(l.patternFee ?? '0')}</TableCell>
                        <TableCell className="num sell-price text-right">{formatLak(l.sellPrice)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="font-semibold text-foreground hover:bg-transparent">
                      <TableCell colSpan={3}>ລວມທັງໝົດ</TableCell>
                      <TableCell className="num text-right">{formatWeight(detailRow.weightG)} g</TableCell>
                      <TableCell className="num text-right">{detailRow.quantity}</TableCell>
                      <TableCell className="num text-right">{formatLak(detailRow.patternFee ?? '0')}</TableCell>
                      <TableCell className="num sell-price text-right">{formatLak(detailRow.sellPrice)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-border bg-secondary/60 p-4">
              <h3 className="text-xs font-semibold text-[var(--gold-text)]">ປະຫວັດການຮັບເງິນ (ວາງດາວ ແລະ ຄ່າງວດ)</h3>
              {detailLoading && !(detailRow.receipts?.length) ? (
                <div className="text-xs text-muted-foreground">ກຳລັງໂຫຼດ...</div>
              ) : (detailRow.receipts ?? []).length === 0 ? (
                <div className="text-xs text-muted-foreground">ບໍ່ມີລາຍການຮັບເງິນ</div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>ປະເພດ</TableHead>
                        <TableHead>ຊ່ອງທາງ</TableHead>
                        <TableHead className="text-right">ຈຳນວນ</TableHead>
                        <TableHead className="text-right">ທຽບເທົ່າ LAK</TableHead>
                        <TableHead className="text-right">ເງິນທອນ LAK</TableHead>
                        <TableHead>ວັນທີ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(detailRow.receipts ?? []).map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{r.isDownPayment ? 'ເງິນວາງດາວ' : 'ຄ່າງວດ'}</TableCell>
                          <TableCell>
                            {r.method === 'CASH' ? 'ເງິນສົດ' : `ໂອນ${r.bankAccount?.nameLo ? ` · ${r.bankAccount.nameLo}` : ''}`}
                          </TableCell>
                          <TableCell className="num text-right">
                            {formatByCurrency(r.amount, r.currency)} {r.currency}
                          </TableCell>
                          <TableCell className="num text-right">{formatLak(r.amountLak)}</TableCell>
                          <TableCell className="num text-right">
                            {Number(r.changeLak) > 0 ? formatLak(r.changeLak) : '0'}
                          </TableCell>
                          <TableCell className="num text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {viewedDetail?.audits && viewedDetail.audits.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[var(--gold-text)]">ປະຫວັດການດຳເນີນງານ</h3>
                <div className="space-y-1.5 text-xs">
                  {viewedDetail.audits.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/60 px-3 py-2">
                      <div>
                        <span className="font-medium text-foreground">{a.summary ?? a.action}</span>
                        {a.actor?.fullName && (
                          <span className="text-muted-foreground"> · {a.actor.fullName}</span>
                        )}
                      </div>
                      <span className="num text-muted-foreground">{formatDateTime(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* ── Dialog ຍົກເລີກ ── */}
      <Dialog
        open={Boolean(cancellingRow)}
        onClose={() => {
          if (cancelMutation.isPending) return;
          setCancellingRow(null);
          setCancelError(null);
        }}
        title={`ຍົກເລີກລາຍການ ${cancellingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={cancelMutation.isPending}
              onClick={() => {
                setCancellingRow(null);
                setCancelError(null);
              }}
            >
              ປິດ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() =>
                cancellingRow &&
                cancelMutation.mutate({ id: cancellingRow.id, reason: cancelReason })
              }
            >
              {cancelMutation.isPending ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {cancelError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{cancelError}</AlertDescription>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">ເຫດຜົນ (ຖ້າມີ)</Label>
            <Input
              id="cancel-reason"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="ລະບຸເຫດຜົນ..."
            />
          </div>
        </div>
      </Dialog>

      {/* ── Dialog ລຶບ ── */}
      <Dialog
        open={Boolean(deletingRow)}
        onClose={() => {
          if (deleteMutation.isPending) return;
          setDeletingRow(null);
          setDeleteError(null);
        }}
        title={`ຢືນຢັນລຶບ ${deletingRow?.code ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => {
                setDeletingRow(null);
                setDeleteError(null);
              }}
            >
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deletingRow && deleteMutation.mutate(deletingRow.id)}
            >
              {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ລຶບລາຍການ'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{deleteError}</AlertDescription>
            </Alert>
          )}
          <p className="text-sm text-foreground">
            ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການ <b className="font-mono">{deletingRow?.code}</b>?
          </p>
        </div>
      </Dialog>
    </div>
  );
}
