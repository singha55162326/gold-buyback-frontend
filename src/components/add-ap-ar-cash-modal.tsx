'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api, ApiError } from '@/lib/api';
import { clean, isPositive } from '@/lib/validate';
import { formatByCurrency } from '@/lib/format';
import { Dialog } from './dialog';
import { NumberInput } from './number-input';
import { QueryErrorNotice } from './query-state';
import { useToast } from './toast';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Partner {
  id: string;
  code: string;
  nameLo: string;
  tracksCashApAr?: boolean;
}

interface Category {
  id: string;
  nameLo: string;
  side?: string | null;
}

export interface AddApArCashModalProps {
  open: boolean;
  onClose: () => void;
  side: 'AP' | 'AR';
}

/**
 * Modal form for creating an AP Cash or AR Cash ledger entry (TOR §9.3 / §9.4).
 * Records an unpaid obligation (accrual) — cash/bank only moves upon settlement.
 */
export function AddApArCashModal({ open, onClose, side }: AddApArCashModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [partnerId, setPartnerId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [currency, setCurrency] = useState<'LAK' | 'THB' | 'USD'>('LAK');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const {
    data: allPartners = [],
    isLoading: partnersLoading,
    isError: partnersFailed,
    error: partnersError,
    refetch: refetchPartners,
  } = useQuery({
    queryKey: ['catalog', 'partners', 'cash-apar'],
    queryFn: () => api.get<Partner[]>('/catalog/partners?tracksCashApAr=true'),
    enabled: open,
  });

  const partners = allPartners.filter((p) => p.tracksCashApAr !== false);

  const {
    data: categories = [],
    isLoading: categoriesLoading,
    isError: categoriesFailed,
    error: categoriesError,
    refetch: refetchCategories,
  } = useQuery({
    queryKey: ['finance', 'ap-ar-categories', side],
    queryFn: () => api.get<Category[]>(`/finance/ap-ar/categories?side=${side}`),
    enabled: open,
  });

  const resetForm = () => {
    setPartnerId('');
    setCategoryId('');
    setCurrency('LAK');
    setAmount('');
    setNote('');
    setError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const add = useMutation({
    mutationFn: () =>
      api.post(`/finance/ap-ar/${side}/entries`, {
        partnerId,
        categoryId,
        currency,
        amount: clean(amount),
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      const formattedAmt = formatByCurrency(clean(amount), currency);
      const partner = partners.find((p) => p.id === partnerId);
      toast.success(
        `ເພີ່ມລາຍການ ${side} (Cash) ສຳເລັດ`,
        `${formattedAmt} ${currency}${partner ? ` · ${partner.nameLo}` : ''}`,
      );
      void queryClient.invalidateQueries({ queryKey: ['finance', 'ap-ar', side] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      handleClose();
    },
    onError: (e) => {
      const msg = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(msg);
      toast.error('ບໍ່ສຳເລັດ', msg);
    },
  });

  const isFormValid =
    Boolean(partnerId) &&
    Boolean(categoryId) &&
    isPositive(amount) &&
    !add.isPending;

  const titleLo =
    side === 'AP'
      ? 'ເພີ່ມລາຍການ AP (Cash) — ໜີ້ຕ້ອງສົ່ງ'
      : 'ເພີ່ມລາຍການ AR (Cash) — ໜີ້ຕ້ອງຮັບ';

  const partnerLabel = side === 'AP' ? 'Supplier / ຊ່າງ / ຄູ່ຄ້າ' : 'Supplier / ລູກຄ້າ';

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      size="md"
      title={titleLo}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            disabled={add.isPending}
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={!isFormValid}
            onClick={() => add.mutate()}
          >
            {add.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (isFormValid) add.mutate();
        }}
        className="space-y-4"
      >
        {error && (
          <Alert id="modal-apar-error" variant="destructive" className="text-sm">
            {error}
          </Alert>
        )}

        {partnersFailed && (
          <QueryErrorNotice error={partnersError} onRetry={() => void refetchPartners()} />
        )}
        {categoriesFailed && (
          <QueryErrorNotice error={categoriesError} onRetry={() => void refetchCategories()} />
        )}

        {/* Info banner explaining accrual semantics */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/60 p-3 text-xs">
          <span className="text-muted-foreground">
            {side === 'AP'
              ? 'ບັນທຶກຍອດໜີ້ຄ້າງຈ່າຍເງິນສົດ (AP) — ຍັງບໍ່ຕັດເງິນຈາກລິ້ນຊັກ/ທະນາຄານ ຈົນກວ່າຈະກົດຊຳຣະ'
              : 'ບັນທຶກຍອດໜີ້ຄ້າງຮັບເງິນສົດ (AR) — ຍັງບໍ່ເພີ່ມເງິນເຂົ້າລິ້ນຊັກ/ທະນາຄານ ຈົນກວ່າຈະກົດຮັບເງິນ'}
          </span>
          <Badge variant={side === 'AP' ? 'destructive' : 'success'} className="shrink-0 text-[11px]">
            {side} Cash
          </Badge>
        </div>

        {/* Partner selection */}
        <div className="space-y-1.5">
          <Label htmlFor="cash-modal-partner">
            {partnerLabel} <span className="text-destructive">*</span>
          </Label>
          <select
            id="cash-modal-partner"
            className="input w-full"
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            disabled={partnersLoading || add.isPending}
            required
            autoFocus
          >
            <option value="">
              {partnersLoading ? 'ກຳລັງໂຫຼດ...' : `— ເລືອກ ${partnerLabel} —`}
            </option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nameLo}
              </option>
            ))}
          </select>
        </div>

        {/* Category selection */}
        <div className="space-y-1.5">
          <Label htmlFor="cash-modal-category">
            ປະເພດລາຍການ <span className="text-destructive">*</span>
          </Label>
          <select
            id="cash-modal-category"
            className="input w-full"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={categoriesLoading || add.isPending}
            required
          >
            <option value="">
              {categoriesLoading ? 'ກຳລັງໂຫຼດ...' : '— ເລືອກປະເພດລາຍການ —'}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameLo}
              </option>
            ))}
          </select>
        </div>

        {/* Currency and Amount */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-1">
            <Label htmlFor="cash-modal-currency">
              ສະກຸນເງິນ <span className="text-destructive">*</span>
            </Label>
            <select
              id="cash-modal-currency"
              className="input w-full font-medium"
              value={currency}
              onChange={(e) => {
                const next = e.target.value as 'LAK' | 'THB' | 'USD';
                setCurrency(next);
                if (next === 'LAK' && amount.includes('.')) {
                  setAmount(amount.split('.')[0]);
                }
              }}
              disabled={add.isPending}
            >
              <option value="LAK">LAK (₭)</option>
              <option value="THB">THB (฿)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="cash-modal-amount">
              ຈຳນວນເງິນ ({currency}) <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <NumberInput
                id="cash-modal-amount"
                className="input num tabular-nums w-full pr-14 text-right font-semibold"
                decimals={currency === 'LAK' ? 0 : 2}
                value={amount}
                placeholder={currency === 'LAK' ? '0' : '0.00'}
                onValueChange={setAmount}
                disabled={add.isPending}
                aria-describedby={error ? 'modal-apar-error' : undefined}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-muted-foreground">
                {currency}
              </span>
            </div>
            {isPositive(amount) && (
              <p className="num tabular-nums mt-1 text-right text-xs font-medium text-[var(--gold-text)]">
                ຍອດລວມ: {formatByCurrency(dec(clean(amount)), currency)} {currency}
              </p>
            )}
          </div>
        </div>

        {/* Note */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="cash-modal-note">
              ໝາຍເຫດ (Note)
            </Label>
            <span className="num tabular-nums text-[11px] text-muted-foreground">{note.length}/500</span>
          </div>
          <Textarea
            id="cash-modal-note"
            rows={2}
            maxLength={500}
            className="min-h-[68px] resize-none"
            placeholder="ໝາຍເຫດເພີ່ມເຕີມ (ຖ້າມີ)..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={add.isPending}
          />
        </div>
      </form>
    </Dialog>
  );
}
