'use client';

import { Dialog } from '@/components/dialog';
import { formatDate } from '@/lib/format';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { useDeleteStockOldRecord } from '@/lib/stock-old-api';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { LedgerRow } from '../types';

interface MovementDeleteModalProps {
  row: LedgerRow | null;
  onClose: () => void;
}

export function MovementDeleteModal({ row, onClose }: MovementDeleteModalProps) {
  const toast = useToast();

  const deleteMutation = useDeleteStockOldRecord({
    onSuccess: () => {
      toast.success('ລຶບລາຍການສຳເລັດ');
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'ບໍ່ສາມາດລຶບລາຍການໄດ້');
    },
  });

  if (!row) return null;

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={`ຢືນຢັນການລຶບລາຍການ — ${row.movement?.code ?? row.typeLabel}`}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={deleteMutation.isPending}
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(row)}
          >
            {deleteMutation.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-foreground">
          ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການ{' '}
          <strong className="font-semibold text-foreground">{row.movement?.code ?? row.typeLabel}</strong>{' '}
          ({formatDate(row.businessDate)})?
        </p>
        {row.movementId && (
          <Alert variant="warning" className="text-xs">
            <p className="mb-0.5 font-semibold">⚠️ ແຈ້ງເຕືອນລາຍການເຄື່ອນໄຫວສາງ:</p>
            <p>
              ລາຍການນີ້ເປັນສ່ວນໜຶ່ງຂອງໃບບິນເຄື່ອນໄຫວສາງ (Stock Movement). ການລຶບຈະລຶບໃບບິນ ແລະ ລາຍການຍ່ອຍທັງໝົດທີ່ຢູ່ໃນໃບບິນດຽວກັນອອກຈາກລະບົບ.
            </p>
          </Alert>
        )}
        <Alert variant="destructive" className="space-y-1 text-xs">
          <p className="font-semibold">⚠️ ຜົນກະທົບຕໍ່ລະບົບ:</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>ຍອດສິນຄ້າໃນສາງ (Stock OLD) ຈະຖືກປັບປຸງຄືນໂດຍອັດຕະໂນມັດ.</li>
            <li>ບັນຊີ AP/AR (GOLD) ແລະ ປະຫວັດ Stock ຈະຖືກປັບຍອດຄືນ.</li>
          </ul>
        </Alert>
      </div>
    </Dialog>
  );
}

