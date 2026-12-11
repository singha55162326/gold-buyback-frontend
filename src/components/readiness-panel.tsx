'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

type CheckLevel = 'ok' | 'warn' | 'blocked';

interface ReadinessCheck {
  key: string;
  labelLo: string;
  level: CheckLevel;
  detailLo: string;
  actionLo: string | null;
  href: string | null;
}

interface Readiness {
  level: CheckLevel;
  checks: ReadinessCheck[];
  checkedAt: string;
}

const TONE: Record<
  CheckLevel,
  { dot: string; variant: BadgeProps['variant']; lo: string }
> = {
  ok: { dot: 'bg-[var(--success-dot)]', variant: 'success', lo: 'ພ້ອມ' },
  warn: { dot: 'bg-[var(--warning-dot)]', variant: 'warning', lo: 'ຄວນຕັ້ງເພີ່ມ' },
  blocked: { dot: 'bg-[var(--danger-dot)]', variant: 'destructive', lo: 'ຍັງໃຊ້ງານບໍ່ໄດ້' },
};

/**
 * "ຄວາມພ້ອມຂອງລະບົບ" — the setup checklist, on the Dashboard.
 *
 * Every item here is something that fails silently at the counter if unset: a
 * price board nobody entered, an exchange rate from last month, a WhatsApp
 * channel with no recipients. Each line carries the screen that fixes it, so
 * finding the problem and fixing it are one click apart.
 *
 * When everything passes it collapses to a single green line — a healthy shop
 * should not have to read a checklist every morning.
 */
export function ReadinessPanel() {
  const [expanded, setExpanded] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['system', 'readiness'],
    queryFn: () => api.get<Readiness>('/system/readiness'),
    refetchInterval: 120_000,
    retry: false,
  });

  if (isLoading || !data) return null;

  const problems = data.checks.filter((c) => c.level !== 'ok');
  const allGood = problems.length === 0;
  // A clean system shows one line; anything unresolved opens itself.
  const open = expanded || !allGood;
  const tone = TONE[data.level];

  return (
    <Card className="overflow-hidden rounded-xl" data-fade>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-secondary/50"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
          <span className="truncate text-base font-semibold text-foreground">ຄວາມພ້ອມຂອງລະບົບ</span>
          <Badge variant={tone.variant} className="shrink-0">
            {allGood ? 'ພ້ອມໃຊ້ງານຄົບ' : `${problems.length} ລາຍການຕ້ອງເບິ່ງ`}
          </Badge>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-[var(--gold-text)] transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {data.checks.map((check) => {
            const t = TONE[check.level];
            return (
              <li key={check.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
                <span className={`h-2 w-2 shrink-0 rounded-full ${t.dot}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{check.labelLo}</span>
                  <span className="block text-xs text-muted-foreground">{check.detailLo}</span>
                </span>

                {check.actionLo && check.href ? (
                  <Button asChild variant="outline" size="sm" className="shrink-0">
                    <Link href={check.href}>{check.actionLo}</Link>
                  </Button>
                ) : check.actionLo ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{check.actionLo}</span>
                ) : (
                  <Badge variant={t.variant} className="shrink-0">
                    {t.lo}
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
