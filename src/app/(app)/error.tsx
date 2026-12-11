'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

/**
 * ໜ້າຜິດພາດ — the boundary for everything inside the app shell.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[kpv] render error', error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <Card data-fade className="border-border bg-card shadow-sm">
        <CardContent className="p-7">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>

          <h1 className="mt-4 font-serif text-lg font-bold text-foreground">
            ໜ້ານີ້ເກີດຂໍ້ຜິດພາດ
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            ຂໍ້ມູນຂອງທ່ານບໍ່ໄດ້ຫາຍໄປ. ລອງໂຫຼດຄືນເບິ່ງກ່ອນ.
          </p>

          {error.digest && (
            <p className="mt-3 text-xs text-muted-foreground">
              ລະຫັດອ້າງອີງ <span className="font-mono">{error.digest}</span>
            </p>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={reset}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              ລອງໃໝ່
            </Button>
            <Button asChild variant="secondary">
              <Link href="/dashboard">ກັບໄປ Dashboard</Link>
            </Button>
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            ຖ້າຍັງເປັນອີກ ໃຫ້ແຈ້ງຜູ້ດູແລພ້ອມບອກວ່າທ່ານຢູ່ໜ້າໃດ ແລະ ກົດປຸ່ມຫຍັງ
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
