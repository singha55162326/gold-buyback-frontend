'use client';

import { Dialog } from '@/components/dialog';
import { formatByCurrency, formatDateTime } from '@/lib/format';
import { METHOD_LABEL, type IncomeExpenseRow } from '../types';
import { EditIcon, TrashIcon } from './icons';

export interface IncomeExpenseDetailModalProps {
  row: IncomeExpenseRow | null;
  onClose: () => void;
  isAdmin: boolean;
  onEdit: (row: IncomeExpenseRow) => void;
  onDelete: (row: IncomeExpenseRow) => void;
}

export function IncomeExpenseDetailModal({
  row,
  onClose,
  isAdmin,
  onEdit,
  onDelete,
}: IncomeExpenseDetailModalProps) {
  const isIncome = row?.kind === 'INCOME';

  return (
    <Dialog
      open={Boolean(row)}
      onClose={onClose}
      title="ລາຍລະອຽດລາຍການຮັບ-ຈ່າຍ"
      size="md"
      footer={
        <>
          {isAdmin && row && (
            <div className="flex items-center gap-2 mr-auto">
              <button
                type="button"
                className="btn-secondary text-xs cursor-pointer"
                onClick={() => {
                  onClose();
                  onEdit(row);
                }}
              >
                <EditIcon className="h-3.5 w-3.5" />
                <span>ແກ້ໄຂ</span>
              </button>
              <button
                type="button"
                className="btn-danger text-xs cursor-pointer"
                onClick={() => {
                  onClose();
                  onDelete(row);
                }}
              >
                <TrashIcon className="h-3.5 w-3.5" />
                <span>ລຶບ</span>
              </button>
            </div>
          )}
          <button type="button" className="btn-secondary cursor-pointer" onClick={onClose}>
            ປິດ
          </button>
        </>
      }
    >
      {row && (
        <div className="space-y-4">
          <div
            className={`p-4 rounded-xl border border-line border-l-4 bg-recessed flex flex-wrap items-center justify-between gap-3 ${
              isIncome ? 'border-l-emerald-500' : 'border-l-rose-500'
            }`}
          >
            <div>
              <span className="text-xs text-muted block mb-1">ຈຳນວນເງິນ</span>
              <div className={`num text-2xl font-bold ${isIncome ? 'text-success' : 'text-danger'}`}>
                {isIncome ? '(+) ' : '(−) '}
                {formatByCurrency(row.amount, row.currency)}{' '}
                <span className="text-sm font-semibold">{row.currency}</span>
              </div>
            </div>
            <span className={isIncome ? 'status-success' : 'status-danger'}>
              {isIncome ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-xs text-muted block mb-1">ລະຫັດລາຍການ</span>
              <span className="font-mono text-xs font-semibold text-fg-strong select-all">
                {row.code}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-xs text-muted block mb-1">ວັນທີ &amp; ເວລາ</span>
              <span className="font-medium text-fg-strong">{formatDateTime(row.createdAt)}</span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-xs text-muted block mb-1">ລາຍການ (ໝວດ)</span>
              <span className="font-medium text-fg-strong">{row.category.nameLo}</span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface">
              <span className="text-xs text-muted block mb-1">ຊ່ອງທາງການຊຳລະ</span>
              <span className="font-medium text-fg-strong">
                {METHOD_LABEL[row.method] ?? row.method}
                {row.bankAccount?.nameLo ? ` · ${row.bankAccount.nameLo}` : ''}
              </span>
            </div>
            <div className="p-3 rounded-lg border border-line bg-surface sm:col-span-2">
              <span className="text-xs text-muted block mb-1">ຜູ້ບັນທຶກ</span>
              <span className="font-medium text-fg-strong">{row.createdBy || '—'}</span>
            </div>
          </div>

          <div>
            <span className="label">ໝາຍເຫດ</span>
            <div className="p-3 rounded-lg border border-line bg-surface text-sm whitespace-pre-wrap min-h-[52px]">
              {row.note || <span className="text-muted italic">ບໍ່ມີໝາຍເຫດ</span>}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
