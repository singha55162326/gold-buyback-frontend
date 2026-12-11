'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dec } from '@kpv/domain';
import { api } from '@/lib/api';
import { TableStateRow } from '@/components/query-state';
import { formatDateTime, formatLak, formatWeight } from '@/lib/format';
import { Dialog } from '@/components/dialog';
import { Pagination, usePagination } from './pagination';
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

export interface AuditRow {
  id: string;
  action: string;
  summary: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  actor: { fullName: string; username: string } | null;
}

export type ResolvedAuditRow = AuditRow & {
  weightLabel: string;
  resolvedBefore: Record<string, unknown> | null;
  beforeVal: unknown;
  beforeFormatted: string;
  afterVal: unknown;
  afterFormatted: string;
  kind: unknown;
};

const ACTION_LO: Record<string, string> = {
  CREATE: 'ເພີ່ມ',
  UPDATE: 'ແກ້ໄຂ',
  DELETE: 'ລຶບ',
  APPROVE: 'ອະນຸມັດ',
  REJECT: 'ປະຕິເສດ',
  COMPLETE: 'ສຳເລັດ',
  LOGIN: 'ເຂົ້າລະບົບ',
  LOGOUT: 'ອອກຈາກລະບົບ',
};

const TIER_LABELS: Record<string, string> = {
  JW_BAHT_1: 'ຮູບປະພັນ - 1 ບາດ',
  JW_SALEUNG_2: 'ຮູບປະພັນ - 2 ສະຫຼຶງ',
  JW_SALEUNG_1: 'ຮູບປະພັນ - 1 ສະຫຼຶງ',
  JW_HUN_5: 'ຮູບປະພັນ - 5 ຫຸນ',
  JW_HUN_3: 'ຮູບປະພັນ - 3 ຫຸນ',
  JW_HUN_2: 'ຮູບປະພັນ - 2 ຫຸນ',
  JW_HUN_1: 'ຮູບປະພັນ - 1 ຫຸນ',
  BAR_BAHT_1: 'ຄຳແທ່ງ - 1 ບາດ',
  BAR_SALEUNG_2: 'ຄຳແທ່ງ - 2 ສະຫຼຶງ',
  BAR_SALEUNG_1: 'ຄຳແທ່ງ - 1 ສະຫຼຶງ',
  BAR_GRAM_1: 'ຄຳແທ່ງ - 1g',
};

/** Fields that are technical/internal and not meaningful for general users */
const HIDDEN_FIELDS = new Set([
  'id',
  '_id',
  'createdById',
  'updatedById',
  'approvedById',
  'actorId',
  'entityId',
  'password',
  'hash',
  'token',
  'tier',
  'tierLabel',
]);

/** User-friendly field labels in Lao */
const FRIENDLY_FIELD_LABELS: Record<string, string> = {
  value: 'ລາຄາ',
  kind: 'ຮູບແບບ',
  tierCode: 'ນ້ຳໜັກ SKU',
  tierLabel: 'ຊື້ນ້ຳໜັກ',
  weightG: 'ນ້ຳໜັກ (g)',
  feeGoodShape: 'ຄ່າປ່ຽນຮູບປະພັນດີ',
  feeDamagedShape: 'ຄ່າປ່ຽນເສຍຮູບ',
  barToJewelry: 'ຄຳແທ່ງ → ຮູບປະພັນ',
  barToBar: 'ຄຳແທ່ງ → ຄຳແທ່ງ',
  effectiveAt: 'ວັນທີມີຜົນບັງຄັບໃຊ້',
  createdAt: 'ວັນທີສ້າງ',
  updatedAt: 'ວັນທີອັບເດດ',
  deletedAt: 'ວັນທີລຶບ',
  status: 'ສະຖານະ',
  price: 'ລາຄາ',
  fee: 'ຄ່າທຳນຽມ',
  amount: 'ຈຳນວນເງິນ',
  weight: 'ນ້ຳໜັກ',
  note: 'ໝາຍເຫດ',
  summary: 'ສະຫຼຸບ',
  fullName: 'ຊື່ເຕັມ',
  username: 'ຊື່ຜູ້ໃຊ້',
  category: 'ໝວດໝູ່',
  rate: 'ອັດຕາແລກປ່ຽນ',
  cost: 'ຕົ້ນທຶນ',
};

const LAK_FEE_FIELDS = new Set([
  'feeGoodShape',
  'feeDamagedShape',
  'barToJewelry',
  'barToBar',
]);

const NUMERIC_COMPARE_FIELDS = new Set([
  'value',
  'price',
  'fee',
  'amount',
  'weightG',
  'feeGoodShape',
  'feeDamagedShape',
  'barToJewelry',
  'barToBar',
]);

function sameNumericValue(a: unknown, b: unknown): boolean {
  if (a === undefined || a === null || b === undefined || b === null) return false;
  const sa = String(a).trim();
  const sb = String(b).trim();
  if (!sa || !sb) return false;
  try {
    return dec(sa).eq(dec(sb));
  } catch {
    return false;
  }
}

export function getFriendlyFieldLabel(key: string): string {
  if (FRIENDLY_FIELD_LABELS[key]) return FRIENDLY_FIELD_LABELS[key];
  return key.replace(/([A-Z])/g, ' $1').toLowerCase();
}

export function getAuditItemLabel(row: AuditRow): string {
  const after = row.after as Record<string, unknown> | null;
  const before = row.before as Record<string, unknown> | null;

  if (typeof after?.tierLabel === 'string' && after.tierLabel) return after.tierLabel;
  if (typeof before?.tierLabel === 'string' && before.tierLabel) return before.tierLabel;

  const tierCode = (after?.tierCode ?? before?.tierCode) as string | undefined;
  if (tierCode && TIER_LABELS[tierCode]) {
    return TIER_LABELS[tierCode];
  }

  const weightG = after?.weightG ?? before?.weightG;
  if (weightG !== undefined && weightG !== null && String(weightG).trim() !== '') {
    return `ຄຳແທ່ງ - ${formatWeight(String(weightG))} g`;
  }

  if (row.summary) {
    const match = row.summary.match(/(?:ອັບເດດຄ່າຫັກຊື້ຄືນ|ຄ່າຫັກ|ລາຄາລົບອອກ)\s*(.+)/);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  return '—';
}

export function formatDeductionAuditValue(val: unknown, kind?: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  const num = Number(val);
  if (isNaN(num)) return String(val);
  if (kind === 'PERCENT') {
    return `${num} %`;
  }
  if (kind === 'AMOUNT') {
    return `${formatLak(String(val))} ກີບ`;
  }
  if (num > 0 && num <= 100) {
    return `${num} %`;
  }
  return `${formatLak(String(val))} ກີບ`;
}

/** Formats values in changed fields table into human-readable text */
export function formatFriendlyFieldValue(
  key: string,
  val: unknown,
  context?: Record<string, unknown>,
): string {
  if (val === undefined || val === null || val === '') return '—';

  // Conversion fees are always LAK amounts
  if (LAK_FEE_FIELDS.has(key)) {
    return `${formatLak(String(val))} ກີບ`;
  }

  // Weight in grams
  if (key === 'weightG') {
    return `${formatWeight(String(val))} g`;
  }

  // Value / Price / Fees
  if (key === 'value' || key === 'price' || key === 'fee' || key === 'amount') {
    const kind = context?.entity === 'SoftGoldFeeSnapshot' ? 'AMOUNT' : context?.kind;
    return formatDeductionAuditValue(val, kind);
  }

  // Kind / Calculation method
  if (key === 'kind') {
    if (val === 'PERCENT') return 'ຫັກອອກ (%)';
    if (val === 'AMOUNT') return 'ລາຄາລົບອອກ (ກີບ)';
    return String(val);
  }

  // Tier code
  if (key === 'tierCode' && typeof val === 'string' && TIER_LABELS[val]) {
    return TIER_LABELS[val];
  }

  // Dates
  if ((key.endsWith('At') || key.endsWith('Date')) && typeof val === 'string') {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return formatDateTime(val);
    }
  }

  if (typeof val === 'boolean') {
    return val ? 'ແມ່ນ / ເປີດໃຊ້' : 'ບໍ່ແມ່ນ / ປິດ';
  }

  if (typeof val === 'object') {
    return JSON.stringify(val);
  }

  return String(val);
}

interface ChangedField {
  key: string;
  label: string;
  from: unknown;
  to: unknown;
  fromFormatted: string;
  toFormatted: string;
}

function getFriendlyChangedFieldsList(row: ResolvedAuditRow, entity?: string): ChangedField[] {
  const before = (row.resolvedBefore ? { ...row.resolvedBefore } : {}) as Record<string, unknown>;
  const after = (row.after ? { ...row.after } : {}) as Record<string, unknown>;

  // If before.value was missing or null in older logs, use resolved predecessor value
  if (before.value === undefined && row.beforeVal !== undefined && row.beforeVal !== null) {
    before.value = row.beforeVal;
  }

  const allKeys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const keys = allKeys.filter((k) => {
    if (HIDDEN_FIELDS.has(k)) return false;
    if (NUMERIC_COMPARE_FIELDS.has(k) && sameNumericValue(before[k], after[k])) return false;
    return JSON.stringify(before[k]) !== JSON.stringify(after[k]);
  });

  return keys.map((key) => {
    const fromVal = before[key];
    const toVal = after[key];
    const context = {
      kind: after.kind ?? before.kind ?? row.kind,
      entity,
    };

    return {
      key,
      label: getFriendlyFieldLabel(key),
      from: fromVal,
      to: toVal,
      fromFormatted: formatFriendlyFieldValue(key, fromVal, context),
      toFormatted: formatFriendlyFieldValue(key, toVal, context),
    };
  });
}

/** Render a before/after pair as the changed fields only. */
function changeDetails(row: ResolvedAuditRow, entity?: string): string {
  const changed = getFriendlyChangedFieldsList(row, entity).map(
    ({ label, fromFormatted, toFormatted }) => `${label}: ${fromFormatted} → ${toFormatted}`,
  );

  return changed.length > 0 ? changed.join(' · ') : (row.summary ?? '—');
}

function formatSummarySnapshot(
  entity: string,
  obj: Record<string, unknown> | null,
  action?: string,
): string {
  if (!obj) return '—';
  if (entity === 'JewelryConversionFee') {
    if (action === 'DELETE' || obj.deletedAt) return 'ລຶບແລ້ວ';
    const good = obj.feeGoodShape;
    const damaged = obj.feeDamagedShape;
    if (good === undefined && damaged === undefined) return '—';
    return `ດີ: ${formatLak(good as string | number | undefined)} / ເສຍ: ${formatLak(damaged as string | number | undefined)}`;
  }
  if (entity === 'BarConversionFee') {
    if (action === 'DELETE' || obj.deletedAt) return 'ລຶບແລ້ວ';
    const toJewelry = obj.barToJewelry;
    const toBar = obj.barToBar;
    if (toJewelry === undefined && toBar === undefined) return '—';
    return `ທ-ຮູບ: ${formatLak(toJewelry as string | number | undefined)} / ທ-ທ: ${formatLak(toBar as string | number | undefined)}`;
  }
  if (entity === 'SoftGoldFeeSnapshot') {
    if (obj.value === undefined || obj.value === null) return '—';
    return `${formatLak(String(obj.value))} ກີບ`;
  }
  return '—';
}

function isSameAuditItem(entity: string, row: AuditRow, candidate: AuditRow): boolean {
  if (entity === 'SoftGoldFeeSnapshot') return true;
  const rowAfter = row.after as Record<string, unknown> | null;
  const rowBefore = row.before as Record<string, unknown> | null;
  const candAfter = candidate.after as Record<string, unknown> | null;
  const candBefore = candidate.before as Record<string, unknown> | null;

  const tierCode = (rowAfter?.tierCode ?? rowBefore?.tierCode) as string | undefined;
  const candTierCode = (candAfter?.tierCode ?? candBefore?.tierCode) as string | undefined;
  if (tierCode && candTierCode) return tierCode === candTierCode;

  const weightG = rowAfter?.weightG ?? rowBefore?.weightG;
  const candWeightG = candAfter?.weightG ?? candBefore?.weightG;
  if (weightG !== undefined && candWeightG !== undefined) {
    return sameNumericValue(weightG, candWeightG);
  }

  const label = getAuditItemLabel(row);
  return label !== '—' && getAuditItemLabel(candidate) === label;
}

/**
 * Change History & Audit Log with View Details Modal (TOR §3.2, §3.4).
 */
export function AuditView({
  entity,
  titleLo = 'Change History & Audit Log',
  showDeductionColumns,
}: {
  entity: string;
  titleLo?: string;
  showDeductionColumns?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [viewingRow, setViewingRow] = useState<ResolvedAuditRow | null>(null);

  const { data: rows = [], isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey: ['admin', 'audit-log', entity],
    queryFn: () => api.get<AuditRow[]>(`/admin/audit-log/${entity}`),
    enabled: open,
  });

  const isDeduction = showDeductionColumns ?? entity === 'BuybackDeductionRule';
  const isConversionFee = entity === 'JewelryConversionFee' || entity === 'BarConversionFee';
  const isSoftGold = entity === 'SoftGoldFeeSnapshot';
  const showItemColumn = isDeduction || isConversionFee;
  const showValueColumns = isDeduction || isConversionFee || isSoftGold;

  // Compute resolved before/after and weight tier info for all rows
  const resolvedRows = useMemo<ResolvedAuditRow[]>(() => {
    return rows.map((row, index) => {
      const weightLabel = getAuditItemLabel(row);
      const afterObj = row.after as Record<string, unknown> | null;
      const beforeObj = row.before as Record<string, unknown> | null;

      let resolvedBefore = beforeObj ? { ...beforeObj } : null;

      // Fallback for older logs written before `before` snapshots were recorded:
      // find the immediately preceding active version for the same item.
      if (row.action !== 'CREATE' && (!resolvedBefore || Object.keys(resolvedBefore).length === 0)) {
        for (let j = index + 1; j < rows.length; j++) {
          const prevRow = rows[j];
          if (!isSameAuditItem(entity, row, prevRow)) continue;
          const prevAfter = prevRow.after as Record<string, unknown> | null;
          if (prevRow.action === 'DELETE' || prevAfter?.deletedAt) break;
          if (prevAfter) {
            resolvedBefore = { ...prevAfter };
          }
          break;
        }
      }

      if (isDeduction) {
        const afterVal = afterObj?.value;
        const afterKind = afterObj?.kind;
        const beforeVal = resolvedBefore?.value;
        const beforeKind = resolvedBefore?.kind ?? afterKind;

        const beforeFormatted =
          beforeVal !== undefined && beforeVal !== null
            ? formatDeductionAuditValue(beforeVal, beforeKind)
            : '—';
        const afterFormatted =
          afterVal !== undefined && afterVal !== null
            ? formatDeductionAuditValue(afterVal, afterKind)
            : '—';

        return {
          ...row,
          weightLabel,
          resolvedBefore,
          beforeVal,
          beforeFormatted,
          afterVal,
          afterFormatted,
          kind: afterKind ?? beforeKind,
        };
      }

      return {
        ...row,
        weightLabel,
        resolvedBefore,
        beforeVal: resolvedBefore?.value,
        beforeFormatted: formatSummarySnapshot(entity, resolvedBefore),
        afterVal: afterObj?.value,
        afterFormatted: formatSummarySnapshot(entity, afterObj, row.action),
        kind: afterObj?.kind ?? resolvedBefore?.kind,
      };
    });
  }, [rows, entity, isDeduction]);

  // Paging: 10 items at a time
  const pager = usePagination(resolvedRows, 10);

  // Selected row resolution for the modal
  const modalRow = useMemo<ResolvedAuditRow | null>(() => {
    if (!viewingRow) return null;
    return resolvedRows.find((r) => r.id === viewingRow.id) ?? viewingRow;
  }, [viewingRow, resolvedRows]);

  const changedFields = useMemo(() => {
    return modalRow ? getFriendlyChangedFieldsList(modalRow, entity) : [];
  }, [modalRow, entity]);

  return (
    <Card data-fade className="overflow-hidden rounded-xl">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <h2 className="text-sm font-semibold text-foreground">{titleLo}</h2>
        <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'ເຊື່ອງ' : 'ສະແດງ'}
        </Button>
      </div>

      {open && (
        <>
          <div tabIndex={0} role="region" aria-label={titleLo}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ວັນທີ ແລະ ເວລາ</TableHead>
                  {showItemColumn && <TableHead>ນ້ຳໜັກ</TableHead>}
                  <TableHead>ຈັດການ</TableHead>
                  {showValueColumns && (
                    <>
                      <TableHead className="text-right">ຄ່າກ່ອນ</TableHead>
                      <TableHead className="text-right">ຄ່າຫຼັງແກ້</TableHead>
                    </>
                  )}
                  <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableStateRow
                  colSpan={4 + (showItemColumn ? 1 : 0) + (showValueColumns ? 2 : 0)}
                  isLoading={isLoading}
                  isError={isError}
                  error={loadError}
                  isEmpty={rows.length === 0}
                  emptyText="ຍັງບໍ່ມີການປ່ຽນແປງ"
                  onRetry={() => void refetch()}
                />
                {pager.pageItems.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                    {showItemColumn && (
                      <TableCell className="font-medium text-foreground">
                        {row.weightLabel !== '—' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            {row.weightLabel}
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    )}
                    <TableCell>
                      <Badge variant="secondary">
                        {ACTION_LO[row.action] ?? row.action}
                      </Badge>
                    </TableCell>
                    {showValueColumns && (
                      <>
                        <TableCell className="num tabular-nums text-right text-muted-foreground">{row.beforeFormatted}</TableCell>
                        <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                          {row.afterFormatted}
                        </TableCell>
                      </>
                    )}
                    <TableCell className="text-muted-foreground">{row.actor?.fullName ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setViewingRow(row)}
                        aria-label={`ເບິ່ງລາຍລະອຽດ ${row.id}`}
                      >
                        VIEW
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination {...pager} compact />
        </>
      )}

      {/* Modal Dialog for Change Details (Task 2) */}
      <Dialog
        open={Boolean(viewingRow)}
        onClose={() => setViewingRow(null)}
        title="ລາຍລະອຽດການປ່ຽນແປງ"
        size="lg"
        dismissOnScrim={true}
        footer={
          <Button
            type="button"
            variant="secondary"
            onClick={() => setViewingRow(null)}
          >
            ປິດ (Close)
          </Button>
        }
      >
        {modalRow && (
          <div className="space-y-4">
            {/* Meta summary card */}
            <div className="rounded-xl border border-border bg-secondary/50 p-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-muted-foreground">ການດຳເນີນການ</div>
                  <div className="mt-1">
                    <Badge variant="secondary">
                      {ACTION_LO[modalRow.action] ?? modalRow.action}
                    </Badge>
                  </div>
                </div>
                {showItemColumn && (
                  <div>
                    <div className="text-muted-foreground">ນ້ຳໜັກ / ລາຍການ</div>
                    <div className="mt-1 font-semibold text-[var(--gold-text)]">
                      {modalRow.weightLabel}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-muted-foreground">ວັນທີ & ເວລາ</div>
                  <div className="num tabular-nums mt-1 font-medium text-foreground">
                    {formatDateTime(modalRow.createdAt)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">ຜູ້ແກ້ໄຂ</div>
                  <div className="mt-1 font-medium text-foreground">
                    {modalRow.actor?.fullName ?? '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Before vs After Visual Comparison Card */}
            {showValueColumns && (
              <div className="rounded-xl border border-border bg-card p-4">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  ປຽບທຽບລາຄາ / ຄ່າ (Before vs After)
                </div>
                <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr,auto,1fr]">
                  {/* Before */}
                  <div className="rounded-lg border border-border bg-secondary/50 p-3.5 text-center">
                    <div className="mb-1 text-xs font-medium text-muted-foreground">ຄ່າກ່ອນແກ້ໄຂ (Before)</div>
                    <div className="num tabular-nums text-lg font-semibold text-muted-foreground line-through">
                      {modalRow.beforeFormatted}
                    </div>
                  </div>

                  {/* Arrow Indicator */}
                  <div className="flex justify-center text-[var(--gold-text)]">
                    <span className="hidden text-xl font-bold sm:inline">➔</span>
                    <span className="text-xl font-bold sm:hidden">⬇</span>
                  </div>

                  {/* After */}
                  <div className="rounded-lg border border-[var(--gold)]/40 bg-accent/70 p-3.5 text-center">
                    <div className="mb-1 text-xs font-medium text-[var(--gold-text)]">ຄ່າຫຼັງແກ້ໄຂ (After)</div>
                    <div className="num tabular-nums text-xl font-bold text-[var(--gold-text)]">
                      {modalRow.afterFormatted}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Note / Summary */}
            {modalRow.summary && (
              <div className="rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">ຄຳອະທິບາຍ:</span> {modalRow.summary}
              </div>
            )}

            {/* Changed Fields breakdown (Friendly and readable for general users) */}
            {changedFields.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  ລາຍການຂໍ້ມູນທີ່ມີການປ່ຽນແປງ (Changed Details)
                </div>
                <div className="overflow-hidden rounded-xl border border-border bg-card text-xs">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>ລາຍການ / ຂໍ້ມູນ</TableHead>
                        <TableHead>ຄ່າກ່ອນໜ້າ (Before)</TableHead>
                        <TableHead>ຄ່າໃໝ່ (After)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {changedFields.map(({ key, label, fromFormatted, toFormatted }) => (
                        <TableRow key={key}>
                          <TableCell className="font-medium text-foreground">{label}</TableCell>
                          <TableCell className="num tabular-nums text-muted-foreground">{fromFormatted}</TableCell>
                          <TableCell className="num tabular-nums font-medium text-[var(--gold-text)]">{toFormatted}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              !showValueColumns && (
                <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
                  {changeDetails(modalRow, entity)}
                </div>
              )
            )}
          </div>
        )}
      </Dialog>
    </Card>
  );
}
