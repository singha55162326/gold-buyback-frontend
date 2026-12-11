'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatByCurrency } from '@/lib/format';
import { Dialog } from '@/components/dialog';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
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
          <Button
            type="button"
            variant="secondary"
            disabled={remove.isPending}
            onClick={onClose}
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending || !row}
            onClick={() => row && remove.mutate(row.id)}
          >
            {remove.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
          </Button>
        </>
      }
    >
      {row && (
        <div className="space-y-3 text-sm">
          <p className="text-foreground">
            ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການນີ້? ລະບົບຈະປັບປຸງຍອດເງິນໃນ{' '}
            <strong>{row.method === 'BANK' ? 'Module Bank' : 'Module Cash'}</strong>{' '}
            ຄືນອັດຕະໂນມັດ.
          </p>
          <div className="space-y-1.5 rounded-xl border border-border bg-secondary/50 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">ລະຫັດ:</span>
              <span className="font-mono font-semibold text-foreground">{row.code}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">ລາຍການ:</span>
              <span className="font-medium text-foreground">{row.category.nameLo}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">ຊ່ອງທາງ:</span>
              <span className="text-foreground">
                {METHOD_LABEL[row.method] ?? row.method}
                {row.bankAccount?.nameLo ? ` · ${row.bankAccount.nameLo}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-1.5">
              <span className="text-muted-foreground">ຈຳນວນເງິນ:</span>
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
