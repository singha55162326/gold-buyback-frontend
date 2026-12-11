'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { NumberInput } from '@/components/number-input';
import { TableStateRow } from '@/components/query-state';
import { PriceChart, type PricePoint } from '@/components/price-chart';
import { Dialog } from '@/components/dialog';
import { formatLak, formatWeight, formatDate, formatDateTime } from '@/lib/format';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface PriceLine {
  tierCode: string;
  labelLo: string;
  category: 'JEWELRY' | 'BAR';
  displayWeightG: string;
  exchangeWeightG: string;
  sellPrice: string;
  buybackPrice: string;
  steps: { a: string; b: string; c: string; d: string } | null;
}

interface CurrentBoard {
  id: string;
  price1Baht: string;
  effectiveAt: string;
  lines: PriceLine[];
}

interface HistoryRow {
  id: string;
  date: string;
  price1Baht: string;
  updatedBy: string;
  note: string | null;
  /** ລາຄາຂອງແຕ່ລະນ້ຳໜັກ ຢູ່ເວລານັ້ນ — ເກັບທຸກຄັ້ງທີ່ລາຄາປ່ຽນ. */
  lines: Array<{
    tierCode: string;
    labelLo: string;
    category: 'JEWELRY' | 'BAR';
    displayWeightG: string;
    sellPrice: string;
    buybackPrice: string;
  }>;
}

/**
 * TOR §3.1 — ຈັດການ Products (ຕັ້ງລາຄາ & ສູດຄິດໄລ່).
 *
 * The A/B/C/D board is computed by the API when the price is saved; this page
 * shows the stored board returned by /pricing/current.
 */
export default function ProductsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [input, setInput] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  // Snapshot row ທີ່ກຳລັງເປີດ pop up modal ເບິ່ງລາຄາຕໍ່ນ້ຳໜັກ.
  const [viewingRow, setViewingRow] = useState<HistoryRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: current, isError: currentFailedRaw, error: currentError, refetch: refetchCurrent } = useQuery({
    queryKey: ['pricing', 'current'],
    queryFn: () => api.get<CurrentBoard>('/pricing/current'),
    retry: false,
  });

  const { data: history = [], isLoading: historyLoading, isError: historyFailed, error: historyError, refetch: refetchHistory } = useQuery({
    queryKey: ['pricing', 'history'],
    queryFn: () => api.get<HistoryRow[]>('/pricing/history?limit=30'),
  });

  /** ຈຸດກຼາບ = ແຖວ 1 ບາດ (15 g) ຂອງແຕ່ລະ snapshot. */
  const chartPoints: PricePoint[] = history
    .map((row) => {
      const oneBaht = row.lines?.find((l) => Number(l.displayWeightG) === 15);
      return oneBaht
        ? { date: row.date, sellPrice: oneBaht.sellPrice, buybackPrice: oneBaht.buybackPrice }
        : null;
    })
    .filter((p): p is PricePoint => p !== null);

  // 404 on /pricing/current means "no price set yet" (empty text), not a failure.
  const currentFailed = currentFailedRaw && !(currentError instanceof ApiError && currentError.status === 404);

  const save = useMutation({
    mutationFn: (price1Baht: string) => api.post('/pricing/set', { price1Baht }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setInput('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['pricing'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const raw = input.replace(/,/g, '').trim();
  const isValidInput = /^\d+(\.\d+)?$/.test(raw) && Number(raw) > 0;

  const rows = current?.lines ?? [];

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການ Products"
        subtitle="ຕັ້ງລາຄາຮູບປະພັນ 1 ບາດ — ລະບົບຄິດໄລ່ລາຄາຂາຍ ແລະ ລາຄາຊື້ຄືນ ທຸກນ້ຳໜັກອັດຕະໂນມັດ (TOR §3.1)"
      />

      {/* Set Pricing */}
      <Card data-fade className="rounded-xl p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-64 flex-1 space-y-1.5">
            <Label htmlFor="price1Baht">
              ລາຄາຂາຍ ຮູບປະພັນ 1 ບາດ (LAK)
            </Label>
            <NumberInput
              id="price1Baht"
              className="input num tabular-nums"
              decimals={0}
              placeholder={current ? formatLak(current.price1Baht) : '45,859,000'}
              value={input}
              aria-describedby={error ? 'price-error' : undefined}
              onValueChange={setInput}
            />
          </div>

          <Button
            variant="default"
            disabled={!isValidInput || save.isPending}
            onClick={() => save.mutate(raw)}
          >
            {save.isPending ? 'ກຳລັງບັນທຶກ...' : 'Set Pricing'}
          </Button>

          <Button variant="secondary" onClick={() => setShowSteps((v) => !v)}>
            {showSteps ? 'ເຊື່ອງສູດ A/B/C/D' : 'ສະແດງສູດ A/B/C/D'}
          </Button>
        </div>

        {error && (
          <Alert id="price-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      {/* Price board */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ຕາຕະລາງລາຄາປັດຈຸບັນ</h2>
          {current && (
            <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
              ອັບເດດລ່າສຸດ {formatDate(current.effectiveAt)}
            </Badge>
          )}
        </div>

        <div tabIndex={0} role="region" aria-label="ຕາຕະລາງລາຄາປັດຈຸບັນ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ໝວດ / ລາຍການ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກປ່ຽນເປັນເງິນ</TableHead>
                {showSteps && (
                  <>
                    <TableHead className="text-right">A</TableHead>
                    <TableHead className="text-right">B</TableHead>
                    <TableHead className="text-right">C</TableHead>
                    <TableHead className="text-right">D</TableHead>
                  </>
                )}
                <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                <TableHead className="text-right">ລາຄາຊື້ຄືນ (LAK)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={showSteps ? 9 : 5}
                isError={currentFailed}
                error={currentError}
                isEmpty={rows.length === 0}
                emptyText="ຍັງບໍ່ມີການຕັ້ງລາຄາ — ປ້ອນລາຄາຂາຍ 1 ບາດ ດ້ານເທິງ ແລ້ວກົດ Set Pricing"
                onRetry={() => void refetchCurrent()}
              />
              {rows.map((line) => (
                <TableRow key={line.tierCode}>
                  <TableCell className="font-medium">{line.labelLo}</TableCell>
                  <TableCell className="num tabular-nums text-right text-muted-foreground">
                    {formatWeight(line.displayWeightG)}
                  </TableCell>
                  <TableCell className="num tabular-nums text-right text-muted-foreground">
                    {formatWeight(line.exchangeWeightG)}
                  </TableCell>
                  {showSteps && (
                    <>
                      <TableCell className="num tabular-nums text-right text-xs text-muted-foreground">
                        {line.steps ? formatLak(line.steps.a) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right text-xs text-muted-foreground">
                        {line.steps ? formatLak(line.steps.b) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right text-xs text-muted-foreground">
                        {line.steps ? formatLak(line.steps.c) : '—'}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right text-xs text-muted-foreground">
                        {line.steps ? formatLak(line.steps.d) : '—'}
                      </TableCell>
                    </>
                  )}
                  <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatLak(line.sellPrice)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-medium">{formatLak(line.buybackPrice)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* ກຼາບລາຄາ ຮູບປະພັນ 1 ບາດ — ຈາກ snapshot ດຽວກັນກັບຕາຕະລາງປະຫວັດ,
          ສະນັ້ນຕົວເລກໃນກຼາບ ກັບ ໃນຕາຕະລາງ ແມ່ນຊຸດດຽວກັນສະເໝີ. */}
      <PriceChart points={chartPoints} />

      {/* History Products — 30 rows (TOR §3.1) */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ປະຫວັດ Products</h2>
          <Badge variant="secondary" className="text-xs font-normal">30 ແຖວລ່າສຸດ</Badge>
        </div>
        <p className="border-b border-border bg-secondary/40 px-5 py-3 text-xs text-muted-foreground">
          ທຸກຄັ້ງທີ່ລາຄາປ່ຽນ — ທັງຈາກການຕັ້ງ ລາຄາຂາຍ 1 ບາດ ແລະ ຈາກການແກ້ ຫັກອອກ (%) /
          ລາຄາລົບອອກ ຢູ່ໜ້າ ຈັດການ ຄ່າຫັກ — ຈະບັນທຶກເປັນແຖວໃໝ່ພ້ອມລາຄາຊື້ຄືນຂອງທຸກນ້ຳໜັກ.
          ກົດ View ເພື່ອເປີດ modal ເບິ່ງລາຄາ snapshot ຂອງເວລານັ້ນ.
        </p>
        <div tabIndex={0} role="region" aria-label="ປະຫວັດ Products">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ ແລະ ເວລາ</TableHead>
                <TableHead className="text-right">ລາຄາຂາຍ 1 ບາດ</TableHead>
                <TableHead className="text-right">ລາຄາຊື້ຄືນ 1 ບາດ</TableHead>
                <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
                <TableHead>ໝາຍເຫດ</TableHead>
                <TableHead className="text-right">ລາຄາທຸກນ້ຳໜັກ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={6}
                isLoading={historyLoading}
                isError={historyFailed}
                error={historyError}
                isEmpty={history.length === 0}
                emptyText="ຍັງບໍ່ມີປະຫວັດ"
                dense
                onRetry={() => void refetchHistory()}
              />
              {history.map((row) => {
                // ລາຄາຊື້ຄືນ 1 ບາດ = ແຖວ 1 ບາດ ຂອງ snapshot ນັ້ນ; ເປັນຕົວເລກ
                // ທີ່ພະນັກງານເບິ່ງຫຼາຍທີ່ສຸດ ຈຶ່ງເອົາຂຶ້ນມາເປັນຖັນ.
                const oneBaht = row.lines?.find((l) => Number(l.displayWeightG) === 15);
                return (
                  <TableRow key={row.id}>
                    <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.date)}</TableCell>
                    <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatLak(row.price1Baht)}</TableCell>
                    <TableCell className="num tabular-nums text-right font-medium">
                      {oneBaht ? formatLak(oneBaht.buybackPrice) : '—'}
                    </TableCell>
                    <TableCell>{row.updatedBy}</TableCell>
                    <TableCell className="text-muted-foreground">{row.note ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-haspopup="dialog"
                        aria-label={`ເບິ່ງລາຄາ snapshot ${formatDateTime(row.date)}`}
                        disabled={(row.lines?.length ?? 0) === 0}
                        onClick={() => setViewingRow(row)}
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>View</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Modal ເບິ່ງລາຄາ snapshot ທຸກນ້ຳໜັກ */}
      <Dialog
        open={viewingRow !== null}
        onClose={() => setViewingRow(null)}
        dismissOnScrim
        size="lg"
        title="ລາຍລະອຽດລາຄາ snapshot"
        footer={
          <Button
            type="button"
            variant="secondary"
            onClick={() => setViewingRow(null)}
          >
            ປິດ
          </Button>
        }
      >
        {viewingRow && (
          <div className="space-y-4">
            {/* ສະຫຼຸບຂໍ້ມູນ Snapshot */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card className="p-3">
                <div className="text-xs text-muted-foreground">ວັນທີ ແລະ ເວລາ</div>
                <div className="num tabular-nums mt-1 text-sm font-medium">{formatDateTime(viewingRow.date)}</div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-muted-foreground">ຜູ້ແກ້ໄຂ</div>
                <div className="mt-1 text-sm font-medium">{viewingRow.updatedBy || '—'}</div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-muted-foreground">ລາຄາຂາຍ 1 ບາດ</div>
                <div className="num tabular-nums mt-1 text-sm font-semibold text-[var(--gold-text)]">{formatLak(viewingRow.price1Baht)} LAK</div>
              </Card>
              <Card className="p-3">
                <div className="text-xs text-muted-foreground">ລາຄາຊື້ຄືນ 1 ບາດ</div>
                <div className="num tabular-nums mt-1 text-sm font-semibold">
                  {(() => {
                    const oneBaht = viewingRow.lines?.find((l) => Number(l.displayWeightG) === 15);
                    return oneBaht ? `${formatLak(oneBaht.buybackPrice)} LAK` : '—';
                  })()}
                </div>
              </Card>
            </div>

            {viewingRow.note && (
              <Alert variant="warning">
                <span className="font-medium">ໝາຍເຫດ:</span> {viewingRow.note}
              </Alert>
            )}

            {/* ຕາຕະລາງລາຄາແຕ່ລະນ້ຳໜັກ */}
            <div
              className="overflow-hidden rounded-xl border border-border bg-card"
              tabIndex={0}
              role="region"
              aria-label={`ລາຄາທຸກນ້ຳໜັກ ${formatDateTime(viewingRow.date)}`}
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ໝວດ / ລາຍການ</TableHead>
                    <TableHead>ປະເພດ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                    <TableHead className="text-right">ລາຄາຂາຍ (LAK)</TableHead>
                    <TableHead className="text-right">ລາຄາຊື້ຄືນ (LAK)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(viewingRow.lines ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                        ບໍ່ມີຂໍ້ມູນລາຄາໃນ snapshot ນີ້
                      </TableCell>
                    </TableRow>
                  ) : (
                    viewingRow.lines.map((line) => {
                      const isOneBaht = Number(line.displayWeightG) === 15;
                      return (
                        <TableRow key={line.tierCode} className={isOneBaht ? 'bg-accent/60 font-medium' : undefined}>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              <span>{line.labelLo}</span>
                              {isOneBaht && (
                                <Badge variant="gold" className="text-[10px]">
                                  1 ບາດ
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="text-[11px] font-normal">
                              {line.category === 'BAR' ? 'ຄຳແທ່ງ' : 'ຮູບປະພັນ'}
                            </Badge>
                          </TableCell>
                          <TableCell className="num tabular-nums text-right text-muted-foreground">{formatWeight(line.displayWeightG)}</TableCell>
                          <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatLak(line.sellPrice)}</TableCell>
                          <TableCell className="num tabular-nums text-right font-medium">{formatLak(line.buybackPrice)}</TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
