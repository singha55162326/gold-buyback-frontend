'use client';

import { Dialog } from '@/components/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowDownInflowIcon } from './icons';
import { IncomeExpenseEntryFields } from './income-expense-create-fields';
import { useIncomeExpenseCreate } from './use-income-expense-create';

export interface RecordIncomeModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Dedicated modal for recording an Income (ເງິນເຂົ້າ) entry via Cash or Bank.
 */
export function RecordIncomeModal({ open, onClose }: RecordIncomeModalProps) {
  const form = useIncomeExpenseCreate({
    kind: 'INCOME',
    open,
    onClose,
  });

  return (
    <Dialog
      open={open}
      onClose={form.handleClose}
      title="ບັນທຶກລາຍຮັບ (ເງິນເຂົ້າ)"
      subtitle="ເພີ່ມຍອດເງິນເຂົ້າສູ່ Module Cash ຫຼື Module Bank"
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
            variant="income"
            disabled={!form.canSave || form.mutation.isPending}
            onClick={() => form.mutation.mutate()}
          >
            <ArrowDownInflowIcon className="h-4 w-4" />
            <span>{form.mutation.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຍຮັບ'}</span>
          </Button>
        </>
      }
    >
      <IncomeExpenseEntryFields
        kind="INCOME"
        idPrefix="income"
        banner={
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border border-l-[3px] border-l-[var(--success-dot)] bg-secondary/50 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--success-border)] bg-[var(--success-bg)] text-success">
                <ArrowDownInflowIcon className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-foreground">ລາຍການຮັບເງິນເຂົ້າ (Income)</div>
                <div className="text-xs text-muted-foreground">ສາມາດຮັບຫຼາຍຊ່ອງທາງ ແລະ ຫຼາຍສະກຸນເງິນພ້ອມກັນໄດ້</div>
              </div>
            </div>
            <Badge variant="success">+ ເພີ່ມຍອດເງິນ</Badge>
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
        error={form.error}
      />
    </Dialog>
  );
}
