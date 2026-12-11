'use client';

import { Dialog } from '@/components/dialog';
import { formatLak, formatWeight, gramsToBaht } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { computeOldTypeRates, type TypeBalance } from '../types';

interface TypeBalanceViewModalProps {
  balance: TypeBalance | null;
  onClose: () => void;
}

export function TypeBalanceViewModal({ balance, onClose }: TypeBalanceViewModalProps) {
  if (!balance) return null;

  const { pricePerG, pricePerBaht } = computeOldTypeRates(
    balance.closingWeightG,
    balance.closingCost,
  );

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={`ລາຍລະອຽດປະເພດຄຳ — ${balance.goldType.nameLo}`}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          ປິດ
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-xl border border-border bg-secondary/50 p-3.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">ປະເພດຄຳ:</span>
            <span className="font-semibold text-foreground">{balance.goldType.nameLo}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">ນ້ຳໜັກຄົງເຫຼືອ:</span>
            <span className="num font-medium text-[var(--gold-text)]">
              {formatWeight(balance.closingWeightG)} g ({gramsToBaht(balance.closingWeightG)} ບາດ)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ນໍ້າໜັກ (g) ຕັ້ງຕົ້ນ</span>
            <span className="num text-base font-semibold">
              {formatWeight(balance.openingWeightG)} g
            </span>
            <span className="num block text-xs text-muted-foreground">{formatLak(balance.openingCost)} LAK</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ເຂົ້າ (IN) ມື້ນີ້</span>
            <span className="num text-base font-semibold text-success">
              +{formatWeight(balance.inG)} g
            </span>
            <span className="num block text-xs text-muted-foreground">+{formatLak(balance.priceIn)} LAK</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ອອກ (OUT) ມື້ນີ້</span>
            <span className="num text-base font-semibold text-danger">
              -{formatWeight(balance.outG)} g
            </span>
            <span className="num block text-xs text-muted-foreground">-{formatLak(balance.priceOut)} LAK</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ຕົ້ນທຶນຄົງເຫຼືອ (LAK)</span>
            <span className="num text-base font-semibold text-[var(--gold-text)]">
              {formatLak(balance.closingCost)}
            </span>
            <span className="block text-xs text-muted-foreground">LAK</span>
          </Card>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ລາຄາ/g</span>
            <span className="num text-base font-semibold text-[var(--gold-text)]">
              {pricePerG ? formatLak(pricePerG.toFixed()) : '—'}
            </span>
            <span className="block text-xs text-muted-foreground">LAK / g</span>
          </Card>
          <Card className="rounded-xl p-3 shadow-xs">
            <span className="block text-xs text-muted-foreground">ລາຄາ/ບາດ</span>
            <span className="num text-base font-semibold text-[var(--gold-text)]">
              {pricePerBaht ? formatLak(pricePerBaht.toFixed()) : '—'}
            </span>
            <span className="block text-xs text-muted-foreground">ລາຄາ/g × 15</span>
          </Card>
        </div>
      </div>
    </Dialog>
  );
}

