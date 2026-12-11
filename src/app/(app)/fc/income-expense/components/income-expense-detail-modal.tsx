'use client';

import { Dialog } from '@/components/dialog';
import { formatByCurrency, formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
            <div className="mr-auto flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onEdit(row);
                }}
              >
                <EditIcon className="h-3.5 w-3.5" />
                <span>ແກ້ໄຂ</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  onClose();
                  onDelete(row);
                }}
              >
                <TrashIcon className="h-3.5 w-3.5" />
                <span>ລຶບ</span>
              </Button>
            </div>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            ປິດ
          </Button>
        </>
      }
    >
      {row && (
        <div className="space-y-4">
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border border-l-[3px] bg-secondary/50 p-4 ${
              isIncome ? 'border-l-[var(--success-dot)]' : 'border-l-[var(--danger-dot)]'
            }`}
          >
            <div>
              <span className="mb-1 block text-xs text-muted-foreground">ຈຳນວນເງິນ</span>
              <div className={`num text-2xl font-bold ${isIncome ? 'text-success' : 'text-danger'}`}>
                {isIncome ? '(+) ' : '(−) '}
                {formatByCurrency(row.amount, row.currency)}{' '}
                <span className="text-sm font-semibold">{row.currency}</span>
              </div>
            </div>
            <Badge variant={isIncome ? 'success' : 'destructive'}>
              {isIncome ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-3">
              <span className="mb-1 block text-xs text-muted-foreground">ລະຫັດລາຍການ</span>
              <span className="select-all font-mono text-xs font-semibold text-foreground">
                {row.code}
              </span>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <span className="mb-1 block text-xs text-muted-foreground">ວັນທີ &amp; ເວລາ</span>
              <span className="num font-medium text-foreground">{formatDateTime(row.createdAt)}</span>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <span className="mb-1 block text-xs text-muted-foreground">ລາຍການ (ໝວດ)</span>
              <span className="font-medium text-foreground">{row.category.nameLo}</span>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <span className="mb-1 block text-xs text-muted-foreground">ຊ່ອງທາງການຊຳລະ</span>
              <span className="font-medium text-foreground">
                {METHOD_LABEL[row.method] ?? row.method}
                {row.bankAccount?.nameLo ? ` · ${row.bankAccount.nameLo}` : ''}
              </span>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 sm:col-span-2">
              <span className="mb-1 block text-xs text-muted-foreground">ຜູ້ບັນທຶກ</span>
              <span className="font-medium text-foreground">{row.createdBy || '—'}</span>
            </div>
          </div>

          <div>
            <span className="label">ໝາຍເຫດ</span>
            <div className="min-h-[52px] whitespace-pre-wrap rounded-lg border border-border bg-card p-3 text-sm">
              {row.note || <span className="italic text-muted-foreground">ບໍ່ມີໝາຍເຫດ</span>}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
