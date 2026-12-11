'use client';

import { dec } from '@kpv/domain';
import { Dialog } from '@/components/dialog';
import { formatDate, formatDateTime, formatLak, formatWeight, gramsToBaht } from '@/lib/format';
import { useMovementDetails } from '@/lib/stock-old-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TRANSFORM_LABEL, type LedgerRow } from '../types';

interface MovementViewModalProps {
  row: LedgerRow | null;
  onClose: () => void;
}

export function MovementViewModal({ row, onClose }: MovementViewModalProps) {
  const { data: fullMovement, isLoading: loadingDetails } = useMovementDetails(row?.movementId);

  if (!row) return null;

  const mv = fullMovement ?? row.movement;
  const isIn = mv ? mv.type === 'IN' : dec(row.goldInG).gt(0);
  const totalW = mv ? mv.totalGoldG : isIn ? row.goldInG : row.goldOutG;
  const totalC = mv ? mv.totalCost : isIn ? row.priceIn : row.priceOut;
  const perG = mv?.pricePerG
    ? mv.pricePerG
    : dec(totalW || 0).gt(0)
      ? dec(totalC || 0).div(dec(totalW)).toFixed()
      : '0';

  return (
    <Dialog
      open
      size="lg"
      title={`ລາຍລະອຽດການເຄື່ອນໄຫວສາງ — ${mv?.code ?? row.typeLabel}`}
      onClose={onClose}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          ປິດ
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/40 p-3.5 text-sm sm:grid-cols-3">
          <div>
            <span className="block text-xs text-muted-foreground">ລະຫັດລາຍການ</span>
            <span className="font-mono font-medium">{mv?.code ?? row.typeLabel}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ວັນທີ / ເວລາ</span>
            <span className="num font-medium">
              {row.createdAt ? formatDateTime(row.createdAt) : formatDate(row.businessDate)}
            </span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ປະເພດການເຄື່ອນໄຫວ</span>
            <span className="font-medium text-[var(--gold-text)]">{row.typeLabel}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ແຫຼ່ງທີ່ມາ / ແຫຼ່ງສົ່ງມອບ</span>
            <span className="font-medium">{mv?.partner?.nameLo ?? row.partnerLabel ?? '—'}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ປະເພດຄຳ</span>
            <span className="font-medium">{row.goldType?.nameLo ?? '—'}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ຜູ້ບັນທຶກ</span>
            <span>{row.createdBy}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">ສະຖານະ</span>
            <Badge variant="success" className="mt-0.5">{mv?.status ?? 'COMPLETED'}</Badge>
          </div>
          {mv?.transformType && (
            <div>
              <span className="block text-xs text-muted-foreground">ແປງສະພາບ</span>
              <span className="font-medium">{TRANSFORM_LABEL[mv.transformType] ?? mv.transformType}</span>
            </div>
          )}
          {mv?.goldPercent && dec(mv.goldPercent).gt(0) && (
            <div>
              <span className="block text-xs text-muted-foreground">%ຄຳ / ນ້ຳໜັກຕັດຍອດ AP (GOLD)</span>
              <span className="num font-medium">
                {formatWeight(mv.goldPercent)}%{' '}
                {mv.expectedReturnG ? `(${formatWeight(mv.expectedReturnG)} g)` : ''}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ນ້ຳໜັກຄຳ</span>
            <span className={`num text-base font-semibold ${isIn ? 'text-success' : 'text-danger'}`}>
              {isIn ? '+' : '-'}
              {formatWeight(totalW)} g
            </span>
            <span className="num block text-xs text-muted-foreground">{gramsToBaht(totalW)} ບາດ</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ຈຳນວນລວມ</span>
            <span className="num text-base font-semibold">{mv?.totalQuantity ?? 1} ຊິ້ນ</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ລາຄາ / g</span>
            <span className="num text-base font-semibold">{formatLak(perG)}</span>
            <span className="block text-xs text-muted-foreground">LAK</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ຕົ້ນທຶນລວມ</span>
            <span className="num text-base font-semibold text-[var(--gold-text)]">{formatLak(totalC)}</span>
            <span className="block text-xs text-muted-foreground">LAK</span>
          </Card>
        </div>

        {mv?.note && (
          <div className="rounded-xl border border-border bg-secondary/40 p-3 text-sm">
            <span className="mb-0.5 block text-xs text-muted-foreground">ໝາຍເຫດ</span>
            <p className="text-foreground">{mv.note}</p>
          </div>
        )}

        <div>
          <h4 className="mb-2 text-sm font-semibold">ລາຍການຄຳໃນໃບບິນ</h4>
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>#</TableHead>
                  <TableHead>ປະເພດຄຳ / SKU</TableHead>
                  <TableHead>ລາຍການຄຳ</TableHead>
                  <TableHead>ໝວດ</TableHead>
                  <TableHead className="text-right">ນ້ຳໜັກ/ຊິ້ນ (g)</TableHead>
                  <TableHead className="text-right">ຈຳນວນ</TableHead>
                  <TableHead className="text-right">ນ້ຳໜັກລວມ (g)</TableHead>
                  <TableHead className="text-right">ຕົ້ນທຶນ (LAK)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingDetails && (!mv?.lines || mv.lines.length === 0) ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={8} className="py-4 text-center text-muted-foreground">
                      ກຳລັງໂຫຼດລາຍການຄຳ...
                    </TableCell>
                  </TableRow>
                ) : mv?.lines && mv.lines.length > 0 ? (
                  mv.lines.map((line, idx) => (
                    <TableRow key={line.id || idx}>
                      <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell className="font-medium">
                        {line.goldType?.nameLo ?? line.goldSku?.fullSkuName ?? row.goldType?.nameLo ?? '—'}
                      </TableCell>
                      <TableCell>{line.goldItem?.nameLo ?? '—'}</TableCell>
                      <TableCell>
                        {line.oldCategory === 'JEWELRY'
                          ? 'ຮູບປະພັນ'
                          : line.oldCategory === 'BAR'
                            ? 'ແທ່ງ'
                            : '—'}
                      </TableCell>
                      <TableCell className="num text-right">{formatWeight(line.weightG)}</TableCell>
                      <TableCell className="num text-right">{line.quantity}</TableCell>
                      <TableCell className="num text-right font-semibold text-[var(--gold-text)]">{formatWeight(line.goldG)}</TableCell>
                      <TableCell className="num text-right">{formatLak(line.cost)}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell className="text-xs text-muted-foreground">1</TableCell>
                    <TableCell className="font-medium">{row.goldType?.nameLo ?? '—'}</TableCell>
                    <TableCell>—</TableCell>
                    <TableCell>—</TableCell>
                    <TableCell className="num text-right">{formatWeight(totalW)}</TableCell>
                    <TableCell className="num text-right">1</TableCell>
                    <TableCell className="num text-right font-semibold text-[var(--gold-text)]">{formatWeight(totalW)}</TableCell>
                    <TableCell className="num text-right">{formatLak(totalC)}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

