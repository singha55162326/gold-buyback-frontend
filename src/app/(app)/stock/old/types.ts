import { dec, GRAMS_PER_BAHT, type Decimal } from '@kpv/domain';
import type { TypeBalance, SkuBalance } from '@/components/stock-movement-dialog';

/**
 * ລາຄາ/g = ຕົ້ນທຶນຄົງເຫຼືອ / ນໍ້າໜັກ(g) ຄົງເຫຼືອ, ລາຄາ/ບາດ = ລາຄາ/g * 15 (ແຍກຕາມປະເພດຄຳ).
 */
export function computeOldTypeRates(
  closingWeightG: string,
  closingCost: string,
): { pricePerG: Decimal | null; pricePerBaht: Decimal | null } {
  const weight = dec(closingWeightG || 0);
  const cost = dec(closingCost || 0);
  if (weight.lte(0)) {
    return { pricePerG: null, pricePerBaht: null };
  }
  const pricePerG = cost.div(weight);
  return {
    pricePerG,
    pricePerBaht: pricePerG.mul(GRAMS_PER_BAHT),
  };
}

export interface Wac {
  oldWeightG: string;
  oldCost: string;
  pricePerG?: string;
}

export interface MovementLine {
  id: string;
  goldSkuId?: string | null;
  goldTypeId?: string | null;
  goldItemId?: string | null;
  oldCategory?: 'JEWELRY' | 'BAR' | null;
  weightG: string;
  quantity: number;
  goldG: string;
  cost: string;
  goldSku?: { id: string; fullSkuName: string; weightG: string } | null;
  goldType?: { id: string; nameLo: string } | null;
  goldItem?: { id: string; nameLo: string } | null;
}

export interface MovementData {
  id: string;
  code: string;
  scope: 'NEW' | 'OLD';
  type: 'IN' | 'OUT' | 'TRANSFER';
  partnerId?: string | null;
  partner?: { id: string; nameLo: string; code: string; direction: string } | null;
  transformType?: 'DYE' | 'ETCH' | 'MELT' | null;
  goldPercent?: string | null;
  expectedReturnG?: string | null;
  totalQuantity: number;
  totalGoldG: string;
  totalCost: string;
  pricePerG: string;
  pricePerBaht: string;
  laborFeeThb: string;
  note?: string | null;
  status: string;
  createdAt: string;
  lines: MovementLine[];
}

export interface LedgerRow {
  id: string;
  movementId?: string | null;
  goldTypeId?: string;
  businessDate: string;
  partnerLabel: string | null;
  typeLabel: string;
  goldInG: string;
  goldOutG: string;
  weightG: string;
  priceIn: string;
  priceOut: string;
  cost: string;
  goldType: { id?: string; nameLo: string };
  /** ຜູ້ບັນທຶກລາຍການນີ້. */
  createdBy: string;
  createdAt?: string;
  movement?: MovementData | null;
}

export interface SkuOption {
  id: string;
  fullSkuName: string;
  weightG: string;
}

export interface GoldTypeOption {
  id: string;
  nameLo: string;
}

export interface GoldItemOption {
  id: string;
  nameLo: string;
}

export interface PartnerOption {
  id: string;
  nameLo: string;
  code: string;
  direction: string;
}

export interface FormEditLine {
  goldSkuId: string;
  goldTypeId: string;
  goldItemId: string;
  oldCategory: 'JEWELRY' | 'BAR' | '';
  weightG: string;
  quantity: string;
}

export const TRANSFORM_LABEL: Record<'DYE' | 'ETCH' | 'MELT', string> = {
  DYE: 'ຍ້ອມ',
  ETCH: 'ກັດ',
  MELT: 'ຫຼອມ',
};

export function safeDec(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return dec(0);
  try {
    const d = dec(value);
    return d.isFinite() ? d : dec(0);
  } catch {
    return dec(0);
  }
}

export function compareBalancesByClosingDesc(a: TypeBalance, b: TypeBalance): number {
  const wCmp = safeDec(b.closingWeightG).cmp(safeDec(a.closingWeightG));
  if (wCmp !== 0) return wCmp;
  return (a.goldType?.nameLo ?? '').localeCompare(b.goldType?.nameLo ?? '', 'lo');
}

export type GroupedLedgerRow = LedgerRow & {
  groupedCount: number;
  goldTypesSummary: string;
};

/** Group ledger rows belonging to the same stock movement into a single consolidated row. */
export function groupOldLedgerRows(history: LedgerRow[]): GroupedLedgerRow[] {
  const groups: GroupedLedgerRow[] = [];
  const movementMap = new Map<string, LedgerRow[]>();
  const order: Array<{ key: string; isMovement: boolean; singleRow?: LedgerRow }> = [];

  for (const row of history) {
    if (row.movementId) {
      if (!movementMap.has(row.movementId)) {
        movementMap.set(row.movementId, []);
        order.push({ key: row.movementId, isMovement: true });
      }
      movementMap.get(row.movementId)!.push(row);
    } else {
      order.push({ key: row.id, isMovement: false, singleRow: row });
    }
  }

  for (const item of order) {
    if (!item.isMovement && item.singleRow) {
      groups.push({
        ...item.singleRow,
        groupedCount: 1,
        goldTypesSummary: item.singleRow.goldType?.nameLo ?? '—',
      });
    } else if (item.isMovement) {
      const rows = movementMap.get(item.key) ?? [];
      if (rows.length === 0) continue;
      if (rows.length === 1) {
        groups.push({
          ...rows[0],
          groupedCount: 1,
          goldTypesSummary: rows[0].goldType?.nameLo ?? '—',
        });
        continue;
      }

      const first = rows[0];
      let totalGoldIn = dec(0);
      let totalGoldOut = dec(0);
      let totalPriceIn = dec(0);
      let totalPriceOut = dec(0);
      const uniqueTypes = new Set<string>();

      for (const r of rows) {
        totalGoldIn = totalGoldIn.plus(safeDec(r.goldInG));
        totalGoldOut = totalGoldOut.plus(safeDec(r.goldOutG));
        totalPriceIn = totalPriceIn.plus(safeDec(r.priceIn));
        totalPriceOut = totalPriceOut.plus(safeDec(r.priceOut));
        if (r.goldType?.nameLo) {
          uniqueTypes.add(r.goldType.nameLo);
        }
      }

      const typesList = Array.from(uniqueTypes);
      const goldTypesSummary =
        typesList.length > 0 ? typesList.join(', ') : (first.goldType?.nameLo ?? '—');

      groups.push({
        ...first,
        goldInG: totalGoldIn.toFixed(),
        goldOutG: totalGoldOut.toFixed(),
        priceIn: totalPriceIn.toFixed(),
        priceOut: totalPriceOut.toFixed(),
        goldType: {
          ...first.goldType,
          nameLo: goldTypesSummary,
        },
        groupedCount: rows.length,
        goldTypesSummary,
      });
    }
  }

  return groups;
}

export type { TypeBalance, SkuBalance };

