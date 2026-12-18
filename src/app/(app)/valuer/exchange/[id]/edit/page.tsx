'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, getStoredUser } from '@/lib/api';
import { ValuerEditGuard } from '@/components/valuer-form-shell';
import {
  canManageExchangeRow,
  EXCHANGE_STATUS_LABEL,
  ExchangeForm,
  type ExchangeDetail,
} from '../../_components/exchange-form';

export default function EditExchangePage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    data: detail,
    isLoading,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['exchange', 'detail', id],
    queryFn: () => api.get<ExchangeDetail>(`/exchange/${id}`),
    enabled: Boolean(id),
    retry: false,
  });

  const user = mounted ? getStoredUser() : null;
  const effectiveLoading = !mounted || isLoading || (Boolean(id) && isPending && !isError);

  let notEditableReason: string | null = null;
  if (!effectiveLoading && !isError) {
    if (!id || !detail) {
      notEditableReason = 'ບໍ່ພົບຂໍ້ມູນລາຍການປ່ຽນເປັນເງິນທີ່ຕ້ອງການແກ້ໄຂ';
    } else if (detail.status !== 'PENDING') {
      const statusLo = EXCHANGE_STATUS_LABEL[detail.status]?.lo ?? detail.status;
      notEditableReason = `ລາຍການ ${detail.code} ຢູ່ໃນສະຖານະ "${statusLo}" — ສາມາດແກ້ໄຂໄດ້ສະເພາະລາຍການທີ່ລໍຖ້າອະນຸມັດ (PENDING) ເທົ່ານັ້ນ`;
    } else if (!canManageExchangeRow(detail, user)) {
      notEditableReason =
        'ທ່ານບໍ່ມີສິດແກ້ໄຂລາຍການນີ້ — ສາມາດແກ້ໄຂໄດ້ສະເພາະຜູ້ບັນທຶກລາຍການ, ຜູ້ຈັດການ ຫຼື ແອັດມິນ';
    }
  }

  if (effectiveLoading || isError || notEditableReason || !detail) {
    return (
      <ValuerEditGuard
        isLoading={effectiveLoading}
        isError={isError}
        error={error}
        onRetry={() => void refetch()}
        notEditableReason={notEditableReason}
        backHref="/valuer/exchange"
        backLabel="ກັບຄືນລາຍການປ່ຽນເປັນເງິນ"
        loadingLabel="ກຳລັງໂຫຼດຂໍ້ມູນລາຍການປ່ຽນເປັນເງິນ..."
      />
    );
  }

  return <ExchangeForm key={detail.id} mode="edit" initialData={detail} />;
}
