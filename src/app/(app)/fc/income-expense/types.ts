import { dec } from '@kpv/domain';
import type { PaymentLine } from '@/components/multi-payment';
import { clean } from '@/lib/validate';

export type IncomeExpenseKind = 'INCOME' | 'EXPENSE';
export type PayCurrency = 'LAK' | 'THB' | 'USD';

export interface Category {
  id: string;
  code: string;
  nameLo: string;
  kind: IncomeExpenseKind;
}

export interface Bank {
  id: string;
  nameLo: string;
}

export interface CashBalanceRow {
  currency: PayCurrency;
  balance: string;
}

export interface BankBalanceRow {
  bankAccountId: string;
  currency: PayCurrency;
  actual: string;
  bankNameLo: string;
}

export interface IncomeExpenseRow {
  /** ຜູ້ລົງລາຍການ — ມາຈາກ API. */
  createdBy: string;
  id: string;
  code: string;
  kind: IncomeExpenseKind;
  currency: string;
  amount: string;
  method: string;
  note: string | null;
  createdAt: string;
  categoryId?: string;
  category: { id?: string; nameLo: string };
  bankAccountId?: string | null;
  bankAccount: { id?: string; nameLo: string } | null;
}

export const METHOD_LABEL: Record<string, string> = {
  CASH: 'ເງິນສົດ',
  BANK: 'ເງິນໂອນ',
};

export function formatTimeOnly(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function calcPaymentTotalsByCurrency(
  payments: PaymentLine[],
): Array<{ currency: string; amount: string }> {
  const sums: Record<string, ReturnType<typeof dec>> = {};
  for (const p of payments) {
    const cleaned = clean(p.amount);
    if (!cleaned) continue;
    try {
      const amt = dec(cleaned);
      if (amt.isFinite() && amt.gt(0)) {
        sums[p.currency] = (sums[p.currency] ?? dec(0)).plus(amt);
      }
    } catch {
      // Ignore partial input while typing
    }
  }
  return Object.entries(sums).map(([currency, sum]) => ({ currency, amount: sum.toFixed() }));
}
