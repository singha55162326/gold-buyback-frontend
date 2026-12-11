'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api } from '@/lib/api';
import { formatByCurrency } from '@/lib/format';
import { clean } from '@/lib/validate';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowUpOutflowIcon } from './icons';
import { IncomeExpenseEntryFields } from './income-expense-create-fields';
import { useIncomeExpenseCreate } from './use-income-expense-create';
import type { Bank, BankBalanceRow, CashBalanceRow } from '../types';

export interface RecordExpenseModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Dedicated modal for recording an Expense (ເງິນອອກ) entry with live Cash/Bank balance checks.
 */
export function RecordExpenseModal({ open, onClose }: RecordExpenseModalProps) {
  const banksQuery = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<Bank[]>('/catalog/bank-accounts'),
    enabled: open,
  });
  const banks = banksQuery.data ?? [];

  const cashBalancesQuery = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<CashBalanceRow[]>('/cash/balances'),
    enabled: open,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const cashBalances = cashBalancesQuery.data ?? [];

  const bankBalancesQuery = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalanceRow[]>('/cash/bank/balances'),
    enabled: open,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const bankBalances = bankBalancesQuery.data ?? [];

  // Placeholder first so we can pass payments into balance check without circular dependency
  const form = useIncomeExpenseCreate({
    kind: 'EXPENSE',
    open,
    onClose,
  });

  const insufficientExpenseError = useMemo(() => {
    const cashTotals: Record<string, ReturnType<typeof dec>> = {};
    const bankTotals: Record<string, ReturnType<typeof dec>> = {};

    for (const p of form.payments) {
      const cleaned = clean(p.amount);
      if (!cleaned) continue;
      try {
        const amt = dec(cleaned);
        if (amt.isFinite() && amt.gt(0)) {
          if (p.method === 'CASH') {
            cashTotals[p.currency] = (cashTotals[p.currency] ?? dec(0)).plus(amt);
          } else if (p.method === 'BANK' && p.bankAccountId) {
            const key = `${p.bankAccountId}:${p.currency}`;
            bankTotals[key] = (bankTotals[key] ?? dec(0)).plus(amt);
          }
        }
      } catch {
        // Ignore invalid partial numeric input while typing
      }
    }

    for (const [cur, total] of Object.entries(cashTotals)) {
      const cb = cashBalances.find((c) => c.currency === cur);
      const avail = dec(cb?.balance ?? '0');
      if (total.gt(avail)) {
        return `ເງິນສົດ ${cur} ໃນຮ້ານ (Module Cash) ບໍ່ພໍສຳລັບລາຍຈ່າຍ (ມີເຫຼືອ ${formatByCurrency(avail, cur)} ${cur}, ຕ້ອງການຈ່າຍ ${formatByCurrency(total, cur)} ${cur})`;
      }
    }

    for (const [key, total] of Object.entries(bankTotals)) {
      const [bankAccountId, cur] = key.split(':');
      const bb = bankBalances.find((b) => b.bankAccountId === bankAccountId && b.currency === cur);
      const avail = dec(bb?.actual ?? '0');
      const bankName = bb?.bankNameLo ?? banks.find((b) => b.id === bankAccountId)?.nameLo ?? 'ທະນາຄານ';
      if (total.gt(avail)) {
        return `ຍອດເງິນ ${cur} ໃນບັນຊີ ${bankName} (Module Bank) ບໍ່ພໍສຳລັບລາຍຈ່າຍ (ມີເຫຼືອ ${formatByCurrency(avail, cur)} ${cur}, ຕ້ອງການຈ່າຍ ${formatByCurrency(total, cur)} ${cur})`;
      }
    }

    return null;
  }, [form.payments, cashBalances, bankBalances, banks]);

  const canSubmit = form.canSave && !insufficientExpenseError && !form.mutation.isPending;

  return (
    <Dialog
      open={open}
      onClose={form.handleClose}
      title="ບັນທຶກລາຍຈ່າຍ (ເງິນອອກ)"
      subtitle="ຫັກຍອດເງິນອອກຈາກ Module Cash ຫຼື Module Bank"
      size="lg"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={form.mutation.isPending}
            onClick={form.handleClose}
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            variant="expense"
            disabled={!canSubmit}
            onClick={() => {
              if (insufficientExpenseError) {
                form.setError(insufficientExpenseError);
                return;
              }
              form.mutation.mutate();
            }}
          >
            <ArrowUpOutflowIcon className="h-4 w-4" />
            <span>{form.mutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຍຈ່າຍ'}</span>
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {banksQuery.isError && (
          <QueryErrorNotice error={banksQuery.error} onRetry={() => void banksQuery.refetch()} />
        )}
        <IncomeExpenseEntryFields
          kind="EXPENSE"
          idPrefix="expense"
          banner={
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border border-l-[3px] border-l-[var(--danger-dot)] bg-secondary/50 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger">
                  <ArrowUpOutflowIcon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-foreground">ລາຍການຈ່າຍເງິນອອກ (Expense)</div>
                  <div className="text-xs text-muted-foreground">ກວດສອບຍອດເງິນຄົງເຫຼືອໃນ Cash ແລະ Bank ອັດຕະໂນມັດ</div>
                </div>
              </div>
              <Badge variant="destructive">− ຫັກຍອດເງິນ</Badge>
            </div>
          }
          categoryId={form.categoryId}
          onCategoryChange={form.setCategoryId}
          categoriesQuery={form.categoriesQuery}
          categories={form.categories}
          note={form.note}
          onNoteChange={form.setNote}
          payments={form.payments}
          onPaymentsChange={form.setPayments}
          totalsByCurrency={form.totalsByCurrency}
          missingHints={form.missingHints}
          insufficientError={insufficientExpenseError}
          error={form.error}
        />
      </div>
    </Dialog>
  );
}
