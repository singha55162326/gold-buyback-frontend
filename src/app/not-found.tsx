'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useFadeIn } from '@/lib/use-fade-in';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

/**
 * ບໍ່ພົບໜ້າ (404).
 */
export default function NotFound() {
  useFadeIn();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <Card data-fade className="w-full max-w-sm border-border bg-card text-center shadow-sm">
        <CardContent className="p-8">
          <div className="num font-serif text-5xl font-bold text-primary">404</div>

          <h1 className="mt-3 font-serif text-xl font-bold text-foreground">ບໍ່ພົບໜ້ານີ້</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            ທີ່ຢູ່ອາດພິມຜິດ ຫຼື ໜ້ານີ້ຖືກຍ້າຍໄປແລ້ວ
          </p>

          <Button asChild className="mt-6 w-full">
            <Link href="/dashboard">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              ກັບໄປ Dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
