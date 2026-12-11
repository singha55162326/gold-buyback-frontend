'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api, ApiError } from '@/lib/api';
import { formatByCurrency } from '@/lib/format';
import { sanitizeNumeric } from '@/lib/number-input';
import { clean, isPositive } from '@/lib/validate';
import { Dialog } from '@/components/dialog';
import { NumberInput } from '@/components/number-input';
import { QueryErrorNotice } from '@/components/query-state';
import { useToast } from '@/components/toast';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type {
  Bank,
  BankBalanceRow,
  CashBalanceRow,
  Category,
  IncomeExpenseKind,
  IncomeExpenseRow,
  PayCurrency,
} from '../types';
import { ArrowDownInflowIcon, ArrowUpOutflowIcon } from './icons';

export interface IncomeExpenseEditModalProps {
  row: IncomeExpenseRow | null;
  onClose: () => void;
}

export function IncomeExpenseEditModal({ row, onClose }: IncomeExpenseEditModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const open = Boolean(row);

  const [editKind, setEditKind] = useState<IncomeExpenseKind>('EXPENSE');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editMethod, setEditMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [editBankAccountId, setEditBankAccountId] = useState('');
  const [editCurrency, setEditCurrency] = useState<PayCurrency>('LAK');
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!row) return;
    setEditKind(row.kind);
    setEditCategoryId(row.categoryId || row.category?.id || '');
    setEditMethod((row.method as 'CASH' | 'BANK') || 'CASH');
    setEditBankAccountId(row.bankAccountId || row.bankAccount?.id || '');
    setEditCurrency((row.currency as PayCurrency) || 'LAK');
    setEditAmount(row.amount);
    setEditNote(row.note || '');
    setEditError(null);
  }, [row]);

  const editCategoriesQuery = useQuery({
    queryKey: ['finance', 'ie-categories', editKind],
    queryFn: () => api.get<Category[]>(`/finance/income-expense/categories?kind=${editKind}`),
    enabled: open,
  });
  const editCategories = editCategoriesQuery.data ?? [];

  const banksQuery = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<Bank[]>('/catalog/bank-accounts'),
    enabled: open,
  });
  const banks = banksQuery.data ?? [];

  const cashBalancesQuery = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<CashBalanceRow[]>('/cash/balances'),
    enabled: open && editKind === 'EXPENSE',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const cashBalances = cashBalancesQuery.data ?? [];

  const bankBalancesQuery = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalanceRow[]>('/cash/bank/balances'),
    enabled: open && editKind === 'EXPENSE',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const bankBalances = bankBalancesQuery.data ?? [];

  const editAvailableBalance = useMemo(() => {
    if (editKind !== 'EXPENSE') return null;
    if (editMethod === 'CASH') {
      const cb = cashBalances.find((c) => c.currency === editCurrency);
      let avail = dec(cb?.balance ?? '0');
      if (row?.kind === 'EXPENSE' && row.method === 'CASH' && row.currency === editCurrency) {
        avail = avail.plus(dec(clean(row.amount) || '0'));
      }
      return { label: `ເງິນສົດຄົງເຫຼືອ (${editCurrency})`, amount: avail.toFixed() };
    }
    if (editMethod === 'BANK' && editBankAccountId) {
      const bb = bankBalances.find(
        (b) => b.bankAccountId === editBankAccountId && b.currency === editCurrency,
      );
      let avail = dec(bb?.actual ?? '0');
      if (
        row?.kind === 'EXPENSE' &&
        row.method === 'BANK' &&
        row.bankAccountId === editBankAccountId &&
        row.currency === editCurrency
      ) {
        avail = avail.plus(dec(clean(row.amount) || '0'));
      }
      const bankName =
        bb?.bankNameLo ?? banks.find((b) => b.id === editBankAccountId)?.nameLo ?? 'ທະນາຄານ';
      return { label: `ຍອດບັນຊີ ${bankName} (${editCurrency})`, amount: avail.toFixed() };
    }
    return null;
  }, [editKind, editMethod, editCurrency, editBankAccountId, cashBalances, bankBalances, banks, row]);

  let editInsufficientError: string | null = null;
  if (editKind === 'EXPENSE' && isPositive(editAmount) && editAvailableBalance) {
    const amt = dec(clean(editAmount));
    const avail = dec(editAvailableBalance.amount);
    if (amt.gt(avail)) {
      if (editMethod === 'CASH') {
        editInsufficientError = `ເງິນສົດ ${editCurrency} ໃນຮ້ານ (Module Cash) ບໍ່ພໍສຳລັບລາຍຈ່າຍ (ມີເຫຼືອ ${formatByCurrency(avail, editCurrency)} ${editCurrency}, ຕ້ອງການຈ່າຍ ${formatByCurrency(amt, editCurrency)} ${editCurrency})`;
      } else {
        const bankName =
          banks.find((b) => b.id === editBankAccountId)?.nameLo ??
          bankBalances.find((b) => b.bankAccountId === editBankAccountId)?.bankNameLo ??
          'ທະນາຄານ';
        editInsufficientError = `ຍອດເງິນ ${editCurrency} ໃນບັນຊີ ${bankName} (Module Bank) ບໍ່ພໍສຳລັບລາຍຈ່າຍ (ມີເຫຼືອ ${formatByCurrency(avail, editCurrency)} ${editCurrency}, ຕ້ອງການຈ່າຍ ${formatByCurrency(amt, editCurrency)} ${editCurrency})`;
      }
    }
  }

  const canSaveEdit = Boolean(
    editCategoryId &&
      isPositive(editAmount) &&
      (editMethod === 'CASH' || editBankAccountId) &&
      !editInsufficientError,
  );

  const editMissingHints: string[] = [];
  if (!editCategoryId) editMissingHints.push('ເລືອກລາຍການ');
  if (editMethod === 'BANK' && !editBankAccountId) editMissingHints.push('ເລືອກທະນາຄານ');
  if (!isPositive(editAmount)) editMissingHints.push('ປ້ອນຈຳນວນເງິນ > 0');

  const update = useMutation({
    mutationFn: () => {
      if (!row) throw new Error('No row selected');
      if (!canSaveEdit || editInsufficientError) {
        throw new Error(
          editInsufficientError || 'ບໍ່ສາມາດບັນທຶກໄດ້ (ຂໍ້ມູນບໍ່ຖືກຕ້ອງ ຫຼື ເງິນບໍ່ພໍ)',
        );
      }
      return api.patch(`/finance/income-expense/${row.id}`, {
        categoryId: editCategoryId,
        method: editMethod,
        bankAccountId: editMethod === 'BANK' ? editBankAccountId : null,
        currency: editCurrency,
        amount: clean(editAmount),
        note: editNote.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success('ແກ້ໄຂສຳເລັດ');
      setEditError(null);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    },
    onError: (e) => {
      const detail =
        e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ';
      setEditError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const handleClose = () => {
    if (update.isPending) return;
    setEditError(null);
    onClose();
  };

  const formQueryError = [editCategoriesQuery, banksQuery].find((q) => q.isError);

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title={row ? `ແກ້ໄຂລາຍການ ${row.code}` : 'ແກ້ໄຂລາຍການຮັບຈ່າຍ'}
      size="lg"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={update.isPending}
            onClick={handleClose}
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            variant={editKind === 'INCOME' ? 'income' : 'expense'}
            disabled={!canSaveEdit || update.isPending}
            onClick={() => update.mutate()}
          >
            {update.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການແກ້ໄຂ'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {formQueryError && (
          <QueryErrorNotice
            error={formQueryError.error}
            onRetry={() => void formQueryError.refetch()}
          />
        )}

        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border border-l-[3px] bg-secondary/50 p-3 ${
            editKind === 'INCOME' ? 'border-l-[var(--success-dot)]' : 'border-l-[var(--danger-dot)]'
          }`}
        >
          <div className="seg" role="tablist" aria-label="ປະເພດລາຍການແກ້ໄຂ">
            <button
              type="button"
              role="tab"
              aria-selected={editKind === 'INCOME'}
              className="seg-btn cursor-pointer"
              onClick={() => {
                setEditKind('INCOME');
                setEditCategoryId('');
                setEditError(null);
              }}
            >
              <ArrowDownInflowIcon className="h-3.5 w-3.5 text-success" />
              <span>ລາຍຮັບ</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editKind === 'EXPENSE'}
              className="seg-btn cursor-pointer"
              onClick={() => {
                setEditKind('EXPENSE');
                setEditCategoryId('');
                setEditError(null);
              }}
            >
              <ArrowUpOutflowIcon className="h-3.5 w-3.5 text-danger" />
              <span>ລາຍຈ່າຍ</span>
            </button>
          </div>
          <Badge variant={editKind === 'INCOME' ? 'success' : 'destructive'}>
            {editKind === 'INCOME' ? '+ ເງິນເຂົ້າ' : '− ເງິນອອກ'}
          </Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="edit-cat">
              ລາຍການ <span className="text-danger">*</span>
            </label>
            <select
              id="edit-cat"
              className="input cursor-pointer"
              value={editCategoryId}
              onChange={(e) => setEditCategoryId(e.target.value)}
            >
              <option value="">— ເລືອກລາຍການ —</option>
              {row &&
                editCategoryId &&
                !editCategories.some((c) => c.id === editCategoryId) && (
                  <option value={editCategoryId}>{row.category.nameLo}</option>
                )}
              {editCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameLo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="edit-method">
              ຮູບແບບຊຳລະ
            </label>
            <select
              id="edit-method"
              className="input cursor-pointer"
              value={editMethod}
              onChange={(e) => {
                const m = e.target.value as 'CASH' | 'BANK';
                setEditMethod(m);
                if (m === 'CASH') {
                  setEditBankAccountId('');
                } else if (!editBankAccountId && banks.length > 0) {
                  setEditBankAccountId(banks[0].id);
                }
              }}
            >
              <option value="CASH">ເງິນສົດ (CASH)</option>
              <option value="BANK">ເງິນໂອນ (BANK)</option>
            </select>
          </div>

          {editMethod === 'BANK' && (
            <div>
              <label className="label" htmlFor="edit-bank">
                ທະນາຄານ <span className="text-danger">*</span>
              </label>
              <select
                id="edit-bank"
                className="input cursor-pointer"
                value={editBankAccountId}
                onChange={(e) => setEditBankAccountId(e.target.value)}
              >
                <option value="">— ເລືອກທະນາຄານ —</option>
                {row &&
                  editBankAccountId &&
                  !banks.some((b) => b.id === editBankAccountId) &&
                  row.bankAccount && (
                    <option value={editBankAccountId}>{row.bankAccount.nameLo}</option>
                  )}
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameLo}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="label" htmlFor="edit-cur">
              ສະກຸນເງິນ
            </label>
            <select
              id="edit-cur"
              className="input cursor-pointer"
              value={editCurrency}
              onChange={(e) => {
                const nextCur = e.target.value as PayCurrency;
                setEditCurrency(nextCur);
                if (nextCur === 'LAK' && editAmount) {
                  setEditAmount(sanitizeNumeric(editAmount, { decimals: 0 }));
                }
              }}
            >
              <option value="LAK">LAK (ກີບ)</option>
              <option value="THB">THB (ບາດ)</option>
              <option value="USD">USD (ໂດລາ)</option>
            </select>
          </div>

          <div className={editMethod === 'BANK' ? '' : 'sm:col-span-2'}>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="label" htmlFor="edit-amt">
                ຈຳນວນເງິນ <span className="text-danger">*</span>
              </label>
              {editAvailableBalance && (
                <span className="text-xs text-muted mb-1">
                  {editAvailableBalance.label}:{' '}
                  <strong className="num text-fg-strong">
                    {formatByCurrency(editAvailableBalance.amount, editCurrency)} {editCurrency}
                  </strong>
                </span>
              )}
            </div>
            <NumberInput
              id="edit-amt"
              className="input num"
              decimals={editCurrency === 'LAK' ? 0 : 2}
              value={editAmount}
              onValueChange={setEditAmount}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor="edit-note">
              ໝາຍເຫດ
            </label>
            <input
              id="edit-note"
              className="input"
              placeholder="ລະບຸລາຍລະອຽດເພີ່ມເຕີມ..."
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
            />
          </div>
        </div>

        {editInsufficientError && (
          <Alert variant="destructive">
            {editInsufficientError}
          </Alert>
        )}

        {!editInsufficientError && editMissingHints.length > 0 && (
          <div className="text-xs text-muted-foreground">
            ຂໍ້ມູນທີ່ຕ້ອງການ: {editMissingHints.join(' · ')}
          </div>
        )}

        {editError && (
          <Alert variant="destructive">
            {editError}
          </Alert>
        )}
      </div>
    </Dialog>
  );
}
