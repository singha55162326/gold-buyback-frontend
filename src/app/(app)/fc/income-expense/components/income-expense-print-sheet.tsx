'use client';

import { PrintSheet } from '@/components/print-sheet';
import { formatByCurrency, formatDateTime } from '@/lib/format';
import { METHOD_LABEL, type IncomeExpenseRow } from '../types';

export interface IncomeExpensePrintSheetProps {
  open: boolean;
  onClose: () => void;
  from: string;
  to: string;
  rows: IncomeExpenseRow[];
  totals: {
    incomes: Array<{ currency: string; amount: string }>;
    expenses: Array<{ currency: string; amount: string }>;
  };
}

export function IncomeExpensePrintSheet({
  open,
  onClose,
  from,
  to,
  rows,
  totals,
}: IncomeExpensePrintSheetProps) {
  return (
    <PrintSheet open={open} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>ໃບລາຍງານລາຍຮັບ-ລາຍຈ່າຍ (Income &amp; Expense)</h2>
          <div className="text-xs">ຮ້ານຄຳພູວົງ · KHAMPHOUVONG</div>
        </div>
        <div className="text-right text-xs">
          ຊ່ວງວັນທີ: <b>{from === to ? from : `${from} – ${to}`}</b>
          <br />
          ພິມເມື່ອ: {formatDateTime(new Date())}
        </div>
      </div>

      <div className="my-4 p-3 rounded border border-current/20 text-xs flex flex-wrap items-center justify-between gap-2">
        <div>
          <b>ຈຳນວນລາຍການ: </b>
          {rows.length.toLocaleString('en-US')} ລາຍການ
        </div>
        <div className="flex flex-wrap gap-4">
          <div>
            <b>ລາຍຮັບລວມ: </b>
            {totals.incomes.length > 0
              ? totals.incomes
                  .map((inc) => `${formatByCurrency(inc.amount, inc.currency)} ${inc.currency}`)
                  .join(' · ')
              : '0'}
          </div>
          <div>
            <b>ລາຍຈ່າຍລວມ: </b>
            {totals.expenses.length > 0
              ? totals.expenses
                  .map((exp) => `${formatByCurrency(exp.amount, exp.currency)} ${exp.currency}`)
                  .join(' · ')
              : '0'}
          </div>
        </div>
      </div>

      <table className="table">
        <thead>
          <tr>
            <th className="w-10">ລ/ດ</th>
            <th>ລະຫັດ</th>
            <th>ວັນທີ-ເວລາ</th>
            <th>ປະເພດ</th>
            <th>ລາຍການ</th>
            <th>ຊ່ອງທາງ</th>
            <th>ສະກຸນ</th>
            <th className="text-right">ຈຳນວນເງິນ</th>
            <th>ໝາຍເຫດ</th>
            <th>ຜູ້ບັນທຶກ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isIncome = row.kind === 'INCOME';
            return (
              <tr key={row.id}>
                <td>{idx + 1}</td>
                <td className="font-mono">{row.code}</td>
                <td>{formatDateTime(row.createdAt)}</td>
                <td>{isIncome ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}</td>
                <td>{row.category.nameLo}</td>
                <td>
                  {METHOD_LABEL[row.method] ?? row.method}
                  {row.bankAccount?.nameLo ? ` (${row.bankAccount.nameLo})` : ''}
                </td>
                <td>{row.currency}</td>
                <td className="text-right num font-semibold">
                  {isIncome ? '(+) ' : '(−) '}
                  {formatByCurrency(row.amount, row.currency)}
                </td>
                <td>{row.note ?? '—'}</td>
                <td>{row.createdBy || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="sheet-sign">
        <div>ຜູ້ລາຍງານ / Cashier</div>
        <div>ຜູ້ກວດກາບັນຊີ / Accountant</div>
        <div>ຜູ້ຈັດການຮ້ານ / Manager</div>
      </div>
    </PrintSheet>
  );
}
