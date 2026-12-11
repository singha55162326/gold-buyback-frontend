'use client';

import { dec, GRAMS_PER_BAHT } from '@kpv/domain';
import { formatGrams } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export interface GoldPartnerSummaryRow {
  partnerId: string;
  partnerCode: string;
  partnerNameLo: string;
  side: 'AP' | 'AR';
  broughtForwardG: string;
  increasesG: string;
  decreasesG: string;
  currentG: string;
}

function safeDec(value: string | null | undefined) {
  if (!value) return dec(0);
  try {
    return dec(value);
  } catch {
    return dec(0);
  }
}

/**
 * ພາບລວມສະຫຼຸບ ຍອດປັດຈຸບັນ (g) ແຍກຕາມແຫຼ່ງ Supplier (§8.2 / §8.3).
 *
 * ຄລິກທີ່ກາດຂອງແຫຼ່ງໃດໜຶ່ງເພື່ອກອງຕາຕະລາງປະຫວັດດ້ານລຸ່ມສະເພາະແຫຼ່ງນັ້ນ.
 */
export function SupplierGoldSummaryDashboard({
  side,
  partners,
  isLoading = false,
  isError = false,
  selectedPartnerId,
  onSelectPartner,
}: {
  side: 'AP' | 'AR';
  partners: GoldPartnerSummaryRow[];
  isLoading?: boolean;
  isError?: boolean;
  selectedPartnerId: string;
  onSelectPartner: (partnerId: string) => void;
}) {
  if (isError) return null;

  if (isLoading && partners.length === 0) {
    return (
      <section aria-label="ສະຫຼຸບຍອດປັດຈຸບັນ (g) ຕາມແຫຼ່ງ Supplier" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-5 w-36 rounded-full" />
        </div>
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <Card
              key={i}
              className="flex flex-col gap-3 rounded-xl p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-5"
            >
              <div className="flex items-center gap-3 lg:w-[250px] xl:w-[280px]">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
              <Skeleton className="h-12 flex-1 rounded-xl" />
              <div className="space-y-2 lg:w-[220px] xl:w-[250px]">
                <Skeleton className="h-6 w-36 lg:ml-auto" />
                <Skeleton className="h-1.5 w-full rounded-full" />
              </div>
            </Card>
          ))}
        </div>
      </section>
    );
  }

  const totalCurrent = partners.reduce((sum, p) => sum.plus(safeDec(p.currentG)), dec(0));
  const totalPositive = partners.reduce((sum, p) => {
    const c = safeDec(p.currentG);
    return c.gt(0) ? sum.plus(c) : sum;
  }, dec(0));

  return (
    <section aria-label="ສະຫຼຸບຍອດປັດຈຸບັນ (g) ຕາມແຫຼ່ງ Supplier" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <svg
              className="h-4 w-4 text-[var(--gold)]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 21h18M4 21V7a1 1 0 011-1h5v15M14 21V11a1 1 0 011-1h4a1 1 0 011 1v10M7.5 10h.01M7.5 14h.01M17 14h.01"
              />
            </svg>
            ສະຫຼຸບຍອດປັດຈຸບັນ (g) ຕາມແຫຼ່ງ Supplier
          </span>
          <Badge variant="secondary" className="tabular-nums font-normal">{partners.length} ແຫຼ່ງ</Badge>
          <Badge variant="gold" className="num tabular-nums">
            ລວມ {formatGrams(totalCurrent, 2)} g · {formatGrams(totalCurrent.div(GRAMS_PER_BAHT), 2)} ບາດ
          </Badge>
        </div>

        {selectedPartnerId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-primary"
            onClick={() => onSelectPartner('')}
          >
            ສະແດງທຸກແຫຼ່ງ
          </Button>
        )}
      </div>

      {partners.length === 0 ? (
        <Card className="rounded-xl px-5 py-6 text-center text-sm text-muted-foreground">
          ຍັງບໍ່ມີຂໍ້ມູນແຫຼ່ງ Supplier ສຳລັບ {side} (GOLD)
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {partners.map((row) => {
            const isSelected = selectedPartnerId === row.partnerId;
            const current = safeDec(row.currentG);
            const hasPositiveShare = totalPositive.gt(0) && current.gt(0);
            const sharePct = hasPositiveShare
              ? current.div(totalPositive).mul(100).toDecimalPlaces(1).toFixed()
              : '0';
            const barWidthPct = hasPositiveShare
              ? Math.min(100, Math.max(4, Number(sharePct)))
              : 0;

            const valueToneClass = current.gt(0)
              ? 'text-[var(--gold-text)]'
              : current.lt(0)
                ? 'text-[var(--danger)]'
                : 'text-foreground';

            return (
              <button
                key={`${row.partnerId}-${row.side}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectPartner(isSelected ? '' : row.partnerId)}
                title="ຄລິກເພື່ອກອງປະຫວັດຕາມແຫຼ່ງ Supplier ນີ້"
                className={`flex w-full cursor-pointer flex-col gap-3.5 rounded-xl border bg-card p-4 text-left shadow-sm transition-colors duration-150 hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-5 ${
                  isSelected ? 'border-[var(--gold)] ring-2 ring-[var(--gold)]/30' : 'border-border'
                }`}
              >
                {/* ຊື່ແຫຼ່ງ Supplier ແລະ ລະຫັດ */}
                <div className="flex shrink-0 items-center justify-between gap-3 lg:w-[250px] xl:w-[280px]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--gold)]/30 bg-accent text-[var(--gold-text)]"
                      aria-hidden="true"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
                        />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {row.partnerNameLo}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">{row.partnerCode}</div>
                    </div>
                  </div>

                  {isSelected ? (
                    <Badge variant="gold" className="shrink-0 text-[11px]">
                      ກຳລັງກອງ
                    </Badge>
                  ) : (
                    <Badge
                      variant={row.side === 'AP' ? 'destructive' : 'success'}
                      className="shrink-0 text-[11px]"
                    >
                      {row.side}
                    </Badge>
                  )}
                </div>

                {/* ລາຍລະອຽດການເຄື່ອນໄຫວ: ຍົກມາ / (+) g / (−) g */}
                <div className="grid flex-1 grid-cols-3 gap-2 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-xs sm:gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted-foreground">ຍອດຍົກມາ (g)</div>
                    <div className="num tabular-nums mt-0.5 font-medium text-foreground">
                      {formatGrams(row.broughtForwardG, 2)}
                    </div>
                  </div>
                  <div className="min-w-0 border-l border-border pl-2.5 sm:pl-3">
                    <div className="text-[11px] text-muted-foreground">ເພີ່ມ (+) g</div>
                    <div className="num tabular-nums mt-0.5 font-medium text-[var(--success)]">
                      {formatGrams(row.increasesG, 2)}
                    </div>
                  </div>
                  <div className="min-w-0 border-l border-border pl-2.5 sm:pl-3">
                    <div className="text-[11px] text-muted-foreground">ຫຼຸດ (−) g</div>
                    <div className="num tabular-nums mt-0.5 font-medium text-[var(--danger)]">
                      {formatGrams(row.decreasesG, 2)}
                    </div>
                  </div>
                </div>

                {/* ຍອດປັດຈຸບັນ (g) ແລະ ອັດຕາສ່ວນ */}
                <div className="shrink-0 space-y-1.5 lg:w-[220px] xl:w-[250px]">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>ຍອດປັດຈຸບັນ (g)</span>
                    {hasPositiveShare && <span className="num tabular-nums font-medium">{sharePct}%</span>}
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className={`num tabular-nums text-xl font-bold tracking-tight sm:text-2xl ${valueToneClass}`}>
                      {formatGrams(row.currentG, 2)}{' '}
                      <span className="text-xs font-semibold text-muted-foreground sm:text-sm">g</span>
                    </div>
                    <div className="num tabular-nums text-xs text-muted-foreground">
                      {formatGrams(current.div(GRAMS_PER_BAHT), 2)} ບາດ
                    </div>
                  </div>
                  <div
                    aria-hidden="true"
                    className="h-1.5 w-full overflow-hidden rounded-full border border-border bg-secondary"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--gold)] transition-all duration-300"
                      style={{ width: `${barWidthPct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
