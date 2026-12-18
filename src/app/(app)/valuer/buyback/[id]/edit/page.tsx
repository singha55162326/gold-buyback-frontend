'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, getStoredUser } from '@/lib/api';
import { ValuerEditGuard } from '@/components/valuer-form-shell';
import {
  BuybackForm,
  canManageBuybackRow,
  type BuybackDetail,
  type BuybackStatus,
} from '../../_components/buyback-form';

const STATUS_LABEL_LO: Record<BuybackStatus, string> = {
  DRAFT: 'ຮ່າງ',
  PENDING: 'ລໍຖ້າອະນຸມັດ',
  APPROVED: 'ອະນຸມັດແລ້ວ — ລໍຖ້າຢືນຢັນ',
  REJECTED: 'ປະຕິເສດ',
  COMPLETED: 'ສຳເລັດ',
  CANCELLED: 'ຍົກເລີກ',
};

export default function EditBuybackPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const user = getStoredUser();

  const {
    data: detail,
    isLoading,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['buyback', 'detail', id],
    queryFn: () => api.get<BuybackDetail>(`/buyback/${id}`),
    enabled: Boolean(id),
    retry: false,
  });

  const loading = isLoading || (Boolean(id) && isPending && !isError);

  let notEditableReason: string | null = null;
  if (!loading && !isError) {
    if (!detail) {
      notEditableReason = 'ບໍ່ພົບຂໍ້ມູນລາຍການ Buyback ທີ່ຕ້ອງການແກ້ໄຂ';
    } else if (detail.status !== 'PENDING') {
      const statusText = STATUS_LABEL_LO[detail.status] ?? detail.status;
      notEditableReason = `ລາຍການ ${detail.code} ຢູ່ໃນສະຖານະ "${statusText}" — ສາມາດແກ້ໄຂໄດ້ສະເພາະລາຍການທີ່ລໍຖ້າອະນຸມັດ (PENDING) ເທົ່ານັ້ນ`;
    } else if (!canManageBuybackRow(detail, user)) {
      notEditableReason = `ທ່ານບໍ່ມີສິດແກ້ໄຂລາຍການ ${detail.code} — ສາມາດແກ້ໄຂໄດ້ສະເພາະຜູ້ສ້າງລາຍການ, ຜູ້ຈັດການ ຫຼື ຜູ້ບໍລິຫານ`;
    }
  }

  if (loading || isError || notEditableReason || !detail) {
    return (
      <ValuerEditGuard
        isLoading={loading}
        isError={isError}
        error={error}
        onRetry={() => void refetch()}
        notEditableReason={notEditableReason}
        backHref="/valuer/buyback"
        backLabel="ກັບໄປປະຫວັດ Buyback"
        loadingLabel="ກຳລັງໂຫຼດຂໍ້ມູນ Buyback..."
      />
    );
  }

  return <BuybackForm key={detail.id} mode="edit" initialData={detail} />;
}
