'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatByCurrency } from '@/lib/format';
import { Dialog } from '@/components/dialog';
import { useToast } from '@/components/toast';
import { METHOD_LABEL, type IncomeExpenseRow } from '../types';

export interface IncomeExpenseDeleteModalProps {
  row: IncomeExpenseRow | null;
  onClose: () => void;
}

export function IncomeExpenseDeleteModal({ row, onClose }: IncomeExpenseDeleteModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/finance/income-expense/${id}`),
    onSuccess: () => {
      toast.success('ລຶບສຳເລັດ');
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'deleted'] });
    },
    onError: (e) => {
      toast.error('ລຶບບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ເກີດຂໍ້ຜິດພາດ');
    },
  });

  return (
    <Dialog
      open={Boolean(row)}
      onClose={() => {
        if (!remove.isPending) onClose();
      }}
      title="ຢືນຢັນການລຶບລາຍການ"
      size="md"
      footer={
        <>
          <button
            type="button"
            className="btn-secondary cursor-pointer"
            disabled={remove.isPending}
            onClick={onClose}
          >
            ຍົກເລີກ
          </button>
          <button
            type="button"
            className="btn-danger cursor-pointer"
            disabled={remove.isPending || !row}
            onClick={() => row && remove.mutate(row.id)}
          >
            {remove.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
          </button>
        </>
      }
    >
      {row && (
        <div className="space-y-3 text-sm">
          <p className="text-fg">
            ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການນີ້? ລະບົບຈະປັບປຸງຍອດເງິນໃນ{' '}
            <strong>{row.method === 'BANK' ? 'Module Bank' : 'Module Cash'}</strong>{' '}
            ຄືນອັດຕະໂນມັດ.
          </p>
          <div className="rounded-xl border border-line bg-recessed p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted">ລະຫັດ:</span>
              <span className="font-mono font-semibold text-fg-strong">{row.code}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">ລາຍການ:</span>
              <span className="font-medium text-fg-strong">{row.category.nameLo}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">ຊ່ອງທາງ:</span>
              <span className="text-fg-strong">
                {METHOD_LABEL[row.method] ?? row.method}
                {row.bankAccount?.nameLo ? ` · ${row.bankAccount.nameLo}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-1.5">
              <span className="text-muted">ຈຳນວນເງິນ:</span>
              <span
                className={`num font-bold ${
                  row.kind === 'INCOME' ? 'text-success' : 'text-danger'
                }`}
              >
                {row.kind === 'INCOME' ? '(+) ' : '(−) '}
                {formatByCurrency(row.amount, row.currency)} {row.currency}
              </span>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
