'use client';

import { useEffect, useState } from 'react';
import { getStoredUser } from '@/lib/api';
import { ValuerEditGuard } from '@/components/valuer-form-shell';
import { CreditForm } from '../_components/credit-form';

export default function NewCreditPage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <ValuerEditGuard
        isLoading
        isError={false}
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
        loadingLabel="ກຳລັງກວດສອບສິດການນຳໃຊ້..."
      />
    );
  }

  const user = getStoredUser();
  const canCreate =
    user?.role === 'VALUER' || user?.role === 'ADMIN' || user?.role === 'MANAGER';

  if (!canCreate) {
    return (
      <ValuerEditGuard
        isLoading={false}
        isError={false}
        notEditableReason="ບັນຊີຂອງທ່ານບໍ່ມີສິດສ້າງລາຍການສິນເຊື່ອ (ສະເພາະ Valuer, Manager ຫຼື Admin)"
        backHref="/valuer/credit"
        backLabel="ກັບໄປໜ້າລາຍການສິນເຊື່ອ"
      />
    );
  }

  return <CreditForm mode="create" />;
}
