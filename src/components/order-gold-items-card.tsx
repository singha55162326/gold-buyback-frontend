'use client';

import { formatWeight } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export interface GoldBillLine {
  id: string;
  weightG: string;
  quantity: number;
  note?: string | null;
  goldItem?: { nameLo: string } | null;
}

interface OrderGoldItemsCardProps {
  lines?: GoldBillLine[];
  fallbackItemName?: string | null;
  totalWeightG: string;
  totalQuantity: number;
}

/**
 * ຕາຕະລາງ ລາຍການຄຳໃນບິນ ພ້ອມແຖວສະຫຼຸບ ລວມນ້ຳໜັກ ແລະ ລວມຈຳນວນ.
 */
export function OrderGoldItemsCard({
  lines,
  fallbackItemName,
  totalWeightG,
  totalQuantity,
}: OrderGoldItemsCardProps) {
  const hasLines = Boolean(lines && lines.length > 0);
  const itemCount = hasLines ? lines!.length : 1;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <svg
            className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
            />
          </svg>
          ລາຍການຄຳໃນບິນ
        </div>
        <Badge variant="secondary" className="num text-xs">
          {itemCount} ລາຍການ
        </Badge>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>ລາຍການ</TableHead>
              <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
              <TableHead className="text-right">ຈຳນວນ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!hasLines ? (
              <TableRow>
                <TableCell className="font-medium text-foreground">{fallbackItemName ?? '—'}</TableCell>
                <TableCell className="num text-right">{formatWeight(totalWeightG)}</TableCell>
                <TableCell className="num text-right">{totalQuantity}</TableCell>
              </TableRow>
            ) : (
              lines!.map((line) => (
                <TableRow key={line.id}>
                  <TableCell>
                    <span className="font-medium text-foreground">{line.goldItem?.nameLo ?? '—'}</span>
                    {line.note && <span className="block text-xs text-muted-foreground">{line.note}</span>}
                  </TableCell>
                  <TableCell className="num text-right">{formatWeight(line.weightG)}</TableCell>
                  <TableCell className="num text-right">{line.quantity}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className="font-semibold text-foreground">ລວມທັງໝົດ</TableCell>
              <TableCell className="num text-right font-semibold text-[var(--gold-text)]">
                <span className="mr-1.5 text-xs font-normal text-muted-foreground">ລວມນ້ຳໜັກ:</span>
                {formatWeight(totalWeightG)} g
              </TableCell>
              <TableCell className="num text-right font-semibold text-foreground">
                <span className="mr-1.5 text-xs font-normal text-muted-foreground">ລວມຈຳນວນ:</span>
                {totalQuantity} ອັນ
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
