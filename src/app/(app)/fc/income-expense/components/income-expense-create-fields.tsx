'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { MultiPayment, paymentPayload, type PaymentLine } from '@/components/multi-payment';
import { QueryErrorNotice } from '@/components/query-state';
import { formatByCurrency } from '@/lib/format';
import { Alert } from '@/components/ui/alert';
import type { Category, IncomeExpenseKind } from '../types';

export function IncomeExpenseEntryFields({
  kind,
  idPrefix,
  banner,
  categoryId,
  onCategoryChange,
  categoriesQuery,
  categories,
  note,
  onNoteChange,
  payments,
  onPaymentsChange,
  totalsByCurrency,
  missingHints,
  insufficientError,
  error,
}: {
  kind: IncomeExpenseKind;
  idPrefix: string;
  banner: React.ReactNode;
  categoryId: string;
  onCategoryChange: (value: string) => void;
  categoriesQuery: UseQueryResult<Category[]>;
  categories: Category[];
  note: string;
  onNoteChange: (value: string) => void;
  payments: PaymentLine[];
  onPaymentsChange: (lines: PaymentLine[]) => void;
  totalsByCurrency: Array<{ currency: string; amount: string }>;
  missingHints: string[];
  insufficientError?: string | null;
  error: string | null;
}) {
  const isIncome = kind === 'INCOME';
  const catId = `${idPrefix}-cat`;
  const noteId = `${idPrefix}-note`;

  return (
    <div className="space-y-4">
      {banner}

      {categoriesQuery.isError && (
        <QueryErrorNotice error={categoriesQuery.error} onRetry={() => void categoriesQuery.refetch()} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={catId}>
            ລາຍການ <span className="text-danger">*</span>
          </label>
          <select
            id={catId}
            className="input cursor-pointer"
            value={categoryId}
            disabled={categoriesQuery.isLoading}
            onChange={(e) => onCategoryChange(e.target.value)}
          >
            <option value="">
              {categoriesQuery.isLoading ? 'ກຳລັງໂຫຼດລາຍການ...' : '— ເລືອກລາຍການ —'}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameLo}
              </option>
            ))}
          </select>
          {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length === 0 && (
            <p className="mt-1 text-xs text-warning">
              ຍັງບໍ່ມີໝວດລາຍການສຳລັບ{isIncome ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'} — ກະລຸນາເພີ່ມໃນເມນູຕັ້ງຄ່າກ່ອນ
            </p>
          )}
        </div>
        <div>
          <label className="label" htmlFor={noteId}>
            ໝາຍເຫດ
          </label>
          <input
            id={noteId}
            className="input"
            placeholder="ລະບຸລາຍລະອຽດເພີ່ມເຕີມ (ຖ້າມີ)..."
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
          />
        </div>
      </div>

      <div className="border-t border-border pt-4">
        <MultiPayment
          lines={payments}
          onChange={onPaymentsChange}
          direction={isIncome ? 'in' : 'out'}
          labelLo={isIncome ? 'ຮັບເງິນ (ສົດ / ໂອນ)' : 'ຈ່າຍເງິນ (ສົດ / ໂອນ)'}
          hideInsufficientNotice
          hideEquivalent
          roundCashLak={false}
        />

        {totalsByCurrency.length > 0 && (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border border-l-[3px] bg-secondary/50 px-3.5 py-2.5 text-xs ${
              isIncome ? 'border-l-[var(--success-dot)]' : 'border-l-[var(--danger-dot)]'
            }`}
          >
            <span className="text-muted-foreground">
              ຍອດລວມທີ່ຈະບັນທຶກ ({paymentPayload(payments).length} ລາຍການ):
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {totalsByCurrency.map((t) => (
                <span
                  key={t.currency}
                  className={`num font-semibold ${isIncome ? 'text-success' : 'text-danger'}`}
                >
                  {isIncome ? '(+) ' : '(−) '}
                  {formatByCurrency(t.amount, t.currency)} {t.currency}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {insufficientError && (
        <Alert variant="destructive">
          {insufficientError}
        </Alert>
      )}

      {!insufficientError && missingHints.length > 0 && (
        <div className="text-xs text-muted-foreground">ຂໍ້ມູນທີ່ຕ້ອງການ: {missingHints.join(' · ')}</div>
      )}

      {error && (
        <Alert id={`${idPrefix}-error`} variant="destructive">
          {error}
        </Alert>
      )}
    </div>
  );
}
