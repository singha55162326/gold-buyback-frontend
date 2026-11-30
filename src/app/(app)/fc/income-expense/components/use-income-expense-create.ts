'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { clean } from '@/lib/validate';
import { newPaymentLines, paymentPayload, type PaymentLine } from '@/components/multi-payment';
import { useToast } from '@/components/toast';
import { calcPaymentTotalsByCurrency, type Category, type IncomeExpenseKind } from '../types';

export function useIncomeExpenseCreate({
  kind,
  open,
  onClose,
  insufficientFundsError = null,
}: {
  kind: IncomeExpenseKind;
  open: boolean;
  onClose: () => void;
  insufficientFundsError?: string | null;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [categoryId, setCategoryId] = useState('');
  // One transaction may be settled part ສົດ and part ໂອນ, across currencies.
  const [payments, setPayments] = useState<PaymentLine[]>(newPaymentLines);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCategoryId('');
      setPayments(newPaymentLines());
      setNote('');
      setError(null);
    }
  }, [open]);

  const categoriesQuery = useQuery({
    queryKey: ['finance', 'ie-categories', kind],
    queryFn: () => api.get<Category[]>(`/finance/income-expense/categories?kind=${kind}`),
    enabled: open,
  });
  const categories = categoriesQuery.data ?? [];

  const hasAnyAmount = paymentPayload(payments).length > 0;
  const missingBankLeg = payments.some((l) => l.method === 'BANK' && Boolean(clean(l.amount)) && !l.bankAccountId);
  const canSave = Boolean(categoryId && hasAnyAmount && !missingBankLeg && !insufficientFundsError);

  const missingHints: string[] = [];
  if (!categoryId) missingHints.push('ເລືອກລາຍການ');
  if (!hasAnyAmount) missingHints.push('ປ້ອນຈຳນວນເງິນໃຫຍ່ກວ່າ 0');
  if (missingBankLeg) missingHints.push('ເລືອກທະນາຄານສຳລັບແຖວໂອນ');

  const totalsByCurrency = useMemo(() => calcPaymentTotalsByCurrency(payments), [payments]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!canSave || insufficientFundsError) {
        throw new Error(insufficientFundsError || 'ບໍ່ສາມາດບັນທຶກໄດ້ (ຂໍ້ມູນບໍ່ຖືກຕ້ອງ ຫຼື ເງິນບໍ່ພໍ)');
      }
      return api.post('/finance/income-expense', {
        categoryId,
        payments: paymentPayload(payments),
        note: note.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success(kind === 'INCOME' ? 'ບັນທຶກລາຍຮັບສຳເລັດ' : 'ບັນທຶກລາຍຈ່າຍສຳເລັດ');
      setPayments(newPaymentLines());
      setNote('');
      setCategoryId('');
      setError(null);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const handleClose = () => {
    if (mutation.isPending) return;
    setError(null);
    onClose();
  };

  return {
    categoryId,
    setCategoryId,
    payments,
    setPayments,
    note,
    setNote,
    error,
    setError,
    categoriesQuery,
    categories,
    canSave,
    missingHints,
    totalsByCurrency,
    mutation,
    handleClose,
  };
}
