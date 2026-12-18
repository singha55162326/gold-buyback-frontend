'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { getStoredUser } from '@/lib/api';
import { ValuerEditGuard } from '@/components/valuer-form-shell';
import { creditApi, creditKeys, type CreditStatus } from '@/services/credit.service';
import { CreditForm } from '../../_components/credit-form';

const STATUS_LABEL: Record<CreditStatus, string> = {
  PENDING: 'ລໍຖ້າອະນຸມັດ',
  APPROVED: 'ອະນຸມັດແລ້ວ',
  REJECTED: 'ປະຕິເສດ',
  COMPLETED: 'ສຳເລັດ',
  CANCELLED: 'ຍົກເລີກ',
};

export default function EditCreditPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const user = mounted ? getStoredUser() : null;
  const canCreate =
    user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const {
    data: detail,
    isLoading,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: creditKeys.detail(id),
    queryFn: () => creditApi.getOne(id),
    enabled: mounted && Boolean(id) && canCreate,
    retry: false,
  });

  if (!mounted) {
    return (
      <ValuerEditGuard
        isLoading
        isError={false}
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
      />
    );
  }

  if (!canCreate) {
    return (
      <ValuerEditGuard
        isLoading={false}
        isError={false}
        notEditableReason="ບັນຊີຂອງທ່ານບໍ່ມີສິດແກ້ໄຂລາຍການສິນເຊື່ອ (ສະເພາະ Valuer, Manager ຫຼື Admin)"
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
      />
    );
  }

  const loadingState = isLoading || (Boolean(id) && canCreate && isPending && !isError);

  if (!id || loadingState || isError || !detail) {
    return (
      <ValuerEditGuard
        isLoading={loadingState}
        isError={isError || !id || (!loadingState && !detail)}
        error={error}
        onRetry={() => void refetch()}
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
      />
    );
  }

  const canManageRow =
    detail.createdById === user?.id || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  let notEditableReason: string | null = null;
  if (detail.status !== 'PENDING') {
    const statusText = STATUS_LABEL[detail.status] ?? detail.status;
    notEditableReason = `ລາຍການ ${detail.code} ຢູ່ໃນສະຖານະ "${statusText}" — ສາມາດແກ້ໄຂໄດ້ສະເພາະລາຍການທີ່ລໍຖ້າອະນຸມັດ (PENDING) ເທົ່ານັ້ນ`;
  } else if (!canManageRow) {
    notEditableReason =
      'ທ່ານບໍ່ມີສິດແກ້ໄຂລາຍການທີ່ຜູ້ອື່ນສ້າງ (ສະເພາະຜູ້ບັນທຶກ, Manager ຫຼື Admin)';
  }

  if (notEditableReason) {
    return (
      <ValuerEditGuard
        isLoading={false}
        isError={false}
        notEditableReason={notEditableReason}
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
      />
    );
  }

  return <CreditForm key={detail.id} mode="edit" initialData={detail} />;
}
