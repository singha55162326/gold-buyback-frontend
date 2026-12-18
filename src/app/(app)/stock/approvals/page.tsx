'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { useToast } from '@/components/toast';
import { formatLak, formatWeight, formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { today, type PagedResult } from '@/components/date-range';
import { StockApprovalHistoryTab } from './stock-approval-history-tab';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface MovementLineRow {
  id: string;
  weightG: string;
  quantity: number;
  goldG: string;
  cost?: string;
  goldSku?: { id: string; fullSkuName: string; weightG?: string } | null;
  goldType?: { id: string; nameLo: string } | null;
  goldItem?: { id: string; nameLo: string } | null;
}

interface MovementRow {
  id: string;
  code: string;
  scope: 'NEW' | 'OLD';
  type: 'IN' | 'OUT';
  transformType: string | null;
  goldPercent: string | null;
  expectedReturnG: string | null;
  totalQuantity: number;
  totalGoldG: string;
  totalCost: string;
  pricePerG?: string;
  pricePerBaht?: string;
  status: string;
  note: string | null;
  createdAt: string;
  createdBy: string;
  partner: {
    nameLo: string;
    code: string;
    type?: 'FACTORY' | 'SMITH' | 'SUPPLIER' | 'INTERNAL';
  } | null;
  cabinet: { nameLo: string } | null;
  lines: MovementLineRow[];
}

interface HandoverItemRow {
  id: string;
  weightG?: string;
  quantity?: number;
  goldPercent?: string | null;
  payableAmount?: string;
  buyback?: {
    code: string;
    goldType?: { nameLo: string } | null;
    goldItem?: { nameLo: string } | null;
  } | null;
}

interface HandoverRow {
  id: string;
  code: string;
  roundNo: number | null;
  weightG: string;
  grossWeightG: string | null;
  pureWeightG: string | null;
  glassWeightG: string | null;
  shortfallG?: string | null;
  warehouseCost: string | null;
  status: string;
  note?: string | null;
  createdAt: string;
  createdBy: string;
  goldType: { nameLo: string };
  shift: { user: { fullName: string } };
  items: HandoverItemRow[];
}

type ViewTarget =
  | { kind: 'OUT'; row: MovementRow }
  | { kind: 'HANDOVER'; row: HandoverRow };

const TRANSFORM: Record<string, string> = { DYE: 'ຍ້ອມ', ETCH: 'ກັດ', MELT: 'ຫຼອມ' };

function movementLineLabel(line: MovementLineRow, scope: 'NEW' | 'OLD'): string {
  const parts = [line.goldSku?.fullSkuName, line.goldType?.nameLo, line.goldItem?.nameLo].filter(
    Boolean,
  );
  return parts.join(' · ') || (scope === 'NEW' ? 'ຄຳໃໝ່' : 'ຄຳເກົ່າ');
}

/**
 * ຄິວລໍຖ້າອະນຸມັດ ບໍ່ຄວນຫາຍຕອນຂຶ້ນມື້ໃໝ່ — ຖາມຍ້ອນຫຼັງ 1 ປີ ແລະ ເອົາທຸກແຖວ.
 * (`/stock/movements` ບໍ່ກອງຕາມວັນທີຢູ່ແລ້ວ; ມອບຄຳເປັນລາຍການປະຫວັດ ຈຶ່ງຕ້ອງລະບຸຊ່ວງ.)
 */
const PENDING_RANGE = (() => {
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `from_date=${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}&to_date=${today()}&all=true&status=PENDING`;
})();

/**
 * TOR §7.2 / §7.3 — ອະນຸມັດ Stock OUT ແລະ ການມອບຄຳເຂົ້າສາງ.
 *
 * Stock OUT ຖືກສ້າງເປັນ PENDING ແລະ **ຍັງບໍ່ຕັດຍອດສາງ**; ການຕັດຍອດເກີດຕອນ
 * Admin/Manager ກົດ Approve ຢູ່ໜ້ານີ້ (FACTORY ເປັນຂໍ້ຍົກເວັ້ນ — ໄປລໍຖ້າ
 * ການປະເມີນນ້ຳໜັກກ່ອນ). ການມອບຄຳເຂົ້າສາງ ສາງເປັນຜູ້ຢືນຢັນ.
 */
const LIVE_KEYS = ['approvals', 'stock', 'ledger', 'notifications'] as const;

export default function StockApprovalsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  useRealtimeInvalidate(LIVE_KEYS);
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'HISTORY'>('QUEUE');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ViewTarget | null>(null);

  const role = getStoredUser()?.role;
  const canReviewOut = role === 'ADMIN' || role === 'MANAGER';
  const canReviewHandover = canReviewOut || role === 'WAREHOUSE';

  const movements = useQuery({
    queryKey: ['stock', 'movements', 'PENDING'],
    queryFn: () => api.get<MovementRow[]>('/stock/movements?status=PENDING'),
    enabled: canReviewOut,
  });
  const handovers = useQuery({
    queryKey: ['stock', 'handovers', 'PENDING'],
    queryFn: () => api.get<PagedResult<HandoverRow>>(`/stock/handovers?${PENDING_RANGE}`),
    enabled: canReviewHandover,
  });

  // Stock IN ບໍ່ຕ້ອງອະນຸມັດ — ກອງໄວ້ສະເພາະ OUT ທີ່ລໍຖ້າ.
  const outRows = (movements.data ?? []).filter((m) => m.type === 'OUT');
  const handoverRows = handovers.data?.rows ?? [];

  const q = searchTerm.trim().toLowerCase();
  const filteredOut = useMemo(
    () =>
      !q
        ? outRows
        : outRows.filter((r) =>
            [
              r.code,
              r.partner?.nameLo,
              r.cabinet?.nameLo,
              r.createdBy,
              r.note,
              ...(r.lines ?? []).map((l) => movementLineLabel(l, r.scope)),
            ]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [outRows, q],
  );
  const filteredHandovers = useMemo(
    () =>
      !q
        ? handoverRows
        : handoverRows.filter((r) =>
            [r.code, r.goldType.nameLo, r.shift.user.fullName, r.createdBy, r.note]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [handoverRows, q],
  );

  const review = useMutation({
    mutationFn: (input: { path: string; id: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }) =>
      api.post(`${input.path}/${input.id}/review`, {
        decision: input.decision,
        reason: input.reason,
      }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setViewing(null);
      setRejecting(null);
      setReason('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const actions = (path: string, id: string, viewTarget: ViewTarget) =>
    rejecting === id ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Input
          className="h-8 w-44 text-xs"
          aria-label="ເຫດຜົນ"
          placeholder="ເຫດຜົນ"
          aria-describedby={error ? 'stock-approvals-error' : undefined}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={review.isPending}
          onClick={() => review.mutate({ path, id, decision: 'REJECTED', reason })}
        >
          ຢືນຢັນ Reject
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => setRejecting(null)}>
          ຍົກເລີກ
        </Button>
      </div>
    ) : (
      <div className="flex justify-end gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`ເບິ່ງ ${viewTarget.row.code}`}
          onClick={() => {
            setError(null);
            setViewing(viewTarget);
          }}
        >
          ເບິ່ງ
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={review.isPending}
          aria-describedby={error ? 'stock-approvals-error' : undefined}
          aria-label={`Approve ${id}`}
          onClick={() => review.mutate({ path, id, decision: 'APPROVED' })}
        >
          Approve
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger hover:bg-[var(--danger-bg)]/80 hover:text-danger"
          aria-label={`Reject ${id}`}
          onClick={() => {
            setRejecting(id);
            setReason('');
          }}
        >
          Reject
        </Button>
      </div>
    );

  const outCount = canReviewOut ? outRows.length : 0;
  const handoverCount = canReviewHandover ? handoverRows.length : 0;
  const total = outCount + handoverCount;
  const filteredTotal =
    (canReviewOut ? filteredOut.length : 0) + (canReviewHandover ? filteredHandovers.length : 0);

  return (
    <div className="space-y-6">
      <PageHead
        title={activeTab === 'QUEUE' ? 'ອະນຸມັດ ສາງຄຳ' : 'ປະຫວັດ Approve ສາງຄຳ'}
        subtitle="Stock OUT ລໍຖ້າ Admin/Manager ອະນຸມັດ ແລະ ການມອບຄຳເຂົ້າສາງ ລໍຖ້າສາງຢືນຢັນ (TOR §7.2, §7.3, §4.2)"
        actions={
          <div className="seg" role="tablist" aria-label="ມຸມມອງການ Approve ສາງຄຳ">
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={activeTab === 'QUEUE'}
              onClick={() => setActiveTab('QUEUE')}
            >
              ລໍຖ້າ Approve
              {total > 0 && <span className="seg-count">{total}</span>}
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={activeTab === 'HISTORY'}
              onClick={() => setActiveTab('HISTORY')}
            >
              ປະຫວັດ Approve
            </button>
          </div>
        }
      />

      {activeTab === 'HISTORY' ? (
        <StockApprovalHistoryTab canViewOut={canReviewOut} />
      ) : (
        <>
          {movements.isError && <QueryErrorNotice error={movements.error} onRetry={() => void movements.refetch()} />}
          {handovers.isError && <QueryErrorNotice error={handovers.error} onRetry={() => void handovers.refetch()} />}

          {error && (
            <Alert id="stock-approvals-error" variant="destructive">
              {error}
            </Alert>
          )}

          {total > 0 && (
            <Card data-fade className="flex flex-col gap-3 rounded-xl px-5 py-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="warning" className="num">ລໍຖ້າທັງໝົດ {total} ລາຍການ</Badge>
                {canReviewOut && outCount > 0 && (
                  <Badge variant="secondary" className="num">Stock OUT {outCount}</Badge>
                )}
                {canReviewHandover && handoverCount > 0 && (
                  <Badge variant="secondary" className="num">ມອບຄຳເຂົ້າສາງ {handoverCount}</Badge>
                )}
              </div>
              <div className="flex items-center gap-2 sm:w-80">
                <input
                  type="search"
                  className="filter-date w-full"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ແຫຼ່ງ / ປະເພດຄຳ / ຜູ້ບັນທຶກ..."
                  aria-label="ຄົ້ນຫາລາຍການສາງລໍຖ້າ Approve"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-xs text-primary hover:text-primary"
                    onClick={() => setSearchTerm('')}
                  >
                    ລ້າງ
                  </Button>
                )}
              </div>
            </Card>
          )}

          {(movements.isLoading || handovers.isLoading) && (
            <Card data-fade className="rounded-xl p-10 text-center text-sm text-muted-foreground shadow-xs">ກຳລັງໂຫຼດ...</Card>
          )}

          {total === 0 && !movements.isLoading && !handovers.isLoading && !movements.isError && !handovers.isError && (
            <Card data-fade className="rounded-xl p-10 text-center text-sm text-muted-foreground shadow-xs">ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ</Card>
          )}

          {total > 0 && filteredTotal === 0 && (
            <Card data-fade className="rounded-xl p-10 text-center text-sm text-muted-foreground shadow-xs">
              ບໍ່ພົບລາຍການທີ່ຕົງກັບ “{searchTerm.trim()}”
            </Card>
          )}

          {canReviewOut && filteredOut.length > 0 && (
            <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Stock OUT ລໍຖ້າອະນຸມັດ</h2>
                  <p className="text-xs text-muted-foreground">
                    ຍອດສາງ <b>ຍັງບໍ່ຖືກຕັດ</b> ຈົນກວ່າຈະກົດ Approve · ສົ່ງໄປ FACTORY ຈະໄປລໍຖ້າການປະເມີນນ້ຳໜັກກ່ອນ
                  </p>
                </div>
                <Badge variant="secondary" className="num text-xs">{filteredOut.length} ລາຍການ</Badge>
              </div>
              <div tabIndex={0} role="region" aria-label="Stock OUT ລໍຖ້າອະນຸມັດ">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>ລະຫັດລາຍການ</TableHead>
                      <TableHead>ວັນທີ / ຜູ້ບັນທຶກ</TableHead>
                      <TableHead>ແຫຼ່ງສົ່ງອອກ / ຕູ້</TableHead>
                      <TableHead>ລາຍການຄຳ / ແປງສະພາບ</TableHead>
                      <TableHead className="text-right">ຈຳນວນ</TableHead>
                      <TableHead className="text-right">ລວມ GOLD (g)</TableHead>
                      <TableHead className="text-right">ຕົ້ນທຶນຄຳ</TableHead>
                      <TableHead>ໝາຍເຫດ</TableHead>
                      <TableHead className="text-right">ຈັດການ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOut.map((row) => {
                      const isFactory =
                        row.partner?.type === 'FACTORY' || row.partner?.code === 'FACTORY';
                      const firstLine = row.lines?.[0];
                      const lineCount = row.lines?.length ?? 0;
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            <div className="font-mono text-xs font-medium text-foreground">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              <Badge variant="secondary" className="px-2 py-0 text-[11px]">
                                {row.scope === 'NEW' ? 'ຄຳໃໝ່' : 'ຄຳເກົ່າ'}
                              </Badge>
                              {isFactory && (
                                <Badge variant="gold" className="px-2 py-0 text-[11px]">FACTORY</Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="num whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            <div className="text-xs text-muted-foreground">{row.createdBy}</div>
                          </TableCell>
                          <TableCell>
                            <div className="text-foreground">{row.partner?.nameLo ?? '—'}</div>
                            {row.cabinet?.nameLo && (
                              <div className="text-xs text-muted-foreground">ຕູ້: {row.cabinet.nameLo}</div>
                            )}
                          </TableCell>
                          <TableCell className="space-y-0.5 text-xs">
                            <div className="text-sm text-foreground">
                              {firstLine
                                ? movementLineLabel(firstLine, row.scope)
                                : row.scope === 'NEW'
                                  ? 'ຄຳໃໝ່'
                                  : 'ຄຳເກົ່າ'}
                              {lineCount > 1 && (
                                <span className="ml-1 text-xs text-[var(--gold-text)]">+{lineCount - 1} ແຖວ</span>
                              )}
                            </div>
                            {(row.transformType || row.goldPercent) && (
                              <div className="num text-muted-foreground">
                                {row.transformType
                                  ? (TRANSFORM[row.transformType] ?? row.transformType)
                                  : ''}
                                {row.transformType && row.goldPercent ? ' · ' : ''}
                                {row.goldPercent ? `${formatWeight(row.goldPercent)}%` : ''}
                                {row.expectedReturnG
                                  ? ` → ຄາດວ່າໄດ້ ${formatWeight(row.expectedReturnG)} g`
                                  : ''}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="num text-right">{row.totalQuantity}</TableCell>
                          <TableCell className="num text-right font-semibold text-[var(--gold-text)]">
                            {formatWeight(row.totalGoldG)}
                          </TableCell>
                          <TableCell className="num text-right">
                            <div>{formatLak(row.totalCost)}</div>
                            {row.pricePerG && Number(row.pricePerG) > 0 && (
                              <div className="text-xs text-muted-foreground">{formatLak(row.pricePerG)}/g</div>
                            )}
                          </TableCell>
                          <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {actions('/stock/out', row.id, { kind: 'OUT', row })}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          {canReviewHandover && filteredHandovers.length > 0 && (
            <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ມອບຄຳເຂົ້າສາງ ລໍຖ້າຢືນຢັນ</h2>
                  <p className="text-xs text-muted-foreground">
                    ຄຳເກົ່າທີ່ຜູ້ປະເມີນ / ການເງິນ ມອບເຂົ້າສາງ — ກົດ Approve ເພື່ອຮັບເຂົ້າສາງຄຳເກົ່າ
                  </p>
                </div>
                <Badge variant="secondary" className="num text-xs">{filteredHandovers.length} ລາຍການ</Badge>
              </div>
              <div tabIndex={0} role="region" aria-label="ມອບຄຳເຂົ້າສາງ ລໍຖ້າຢືນຢັນ">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>ລະຫັດລາຍການ</TableHead>
                      <TableHead>ວັນທີ / ຜູ້ມອບ</TableHead>
                      <TableHead>ປະເພດຄຳ</TableHead>
                      <TableHead>ລາຍລະອຽດນ້ຳໜັກ (g)</TableHead>
                      <TableHead className="text-right">ນ້ຳໜັກເຂົ້າສາງ (g)</TableHead>
                      <TableHead className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</TableHead>
                      <TableHead>ໝາຍເຫດ</TableHead>
                      <TableHead className="text-right">ຈັດການ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredHandovers.map((row) => {
                      const stockInG =
                        row.pureWeightG !== null && row.glassWeightG !== null
                          ? String(Number(row.pureWeightG) + Number(row.glassWeightG))
                          : row.weightG;
                      const shortfallNum = Number(row.shortfallG ?? 0);
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            <div className="font-mono text-xs font-medium text-foreground">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {row.roundNo !== null ? (
                                <Badge variant="secondary" className="num px-2 py-0 text-[11px]">
                                  ຮອບທີ {row.roundNo}
                                </Badge>
                              ) : (
                                <Badge variant="gold" className="num px-2 py-0 text-[11px]">
                                  ຄຳຕົ້ມ ({row.items.length} ບິນ)
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="num whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            <div className="text-xs text-muted-foreground">{row.shift.user.fullName}</div>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">{row.goldType.nameLo}</TableCell>
                          <TableCell className="space-y-0.5 text-xs">
                            <div className="num">
                              <span className="text-muted-foreground">ອອກ:</span>{' '}
                              <b className="text-foreground">{formatWeight(row.grossWeightG ?? row.weightG)} g</b>
                            </div>
                            {(row.pureWeightG !== null || row.glassWeightG !== null) && (
                              <div className="num text-muted-foreground">
                                ເນື້ອລ້ວນ {formatWeight(row.pureWeightG)} · ມີແກ້ວ {formatWeight(row.glassWeightG)}
                              </div>
                            )}
                            {shortfallNum !== 0 && (
                              <div className="num text-danger">
                                ຂາດດຸ: {formatWeight(row.shortfallG)} g
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="num text-right font-semibold text-[var(--gold-text)]">
                            {formatWeight(stockInG)}
                          </TableCell>
                          <TableCell className="num text-right">
                            {row.warehouseCost ? formatLak(row.warehouseCost) : '—'}
                          </TableCell>
                          <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {actions('/stock/handovers', row.id, { kind: 'HANDOVER', row })}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          {/* Read-only Detail Modal */}
          <Dialog
            open={Boolean(viewing)}
            onClose={() => setViewing(null)}
            title={`ລາຍລະອຽດ ${viewing?.row.code ?? ''}`}
            subtitle={viewing?.kind === 'OUT' ? 'Stock OUT ລໍຖ້າອະນຸມັດ' : 'ມອບຄຳເຂົ້າສາງ ລໍຖ້າຢືນຢັນ'}
            size="lg"
            footer={
              viewing && (
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
                    ປິດ
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => {
                        const targetId = viewing.row.id;
                        setViewing(null);
                        setRejecting(targetId);
                        setReason('');
                      }}
                    >
                      Reject
                    </Button>
                    <Button
                      type="button"
                      disabled={review.isPending}
                      onClick={() =>
                        review.mutate({
                          path: viewing.kind === 'OUT' ? '/stock/out' : '/stock/handovers',
                          id: viewing.row.id,
                          decision: 'APPROVED',
                        })
                      }
                    >
                      Approve
                    </Button>
                  </div>
                </div>
              )
            }
          >
            {viewing?.kind === 'OUT' && (
              <div className="space-y-3 text-xs">
                <div className="recessed rounded-lg p-3 grid gap-1.5 sm:grid-cols-2">
                  <div>
                    ສາງ: <b className="text-fg">{viewing.row.scope === 'NEW' ? 'ຄຳໃໝ່' : 'ຄຳເກົ່າ'}</b>
                  </div>
                  <div>
                    ວັນທີສ້າງ: <b className="text-fg">{formatDateTime(viewing.row.createdAt)}</b>
                  </div>
                  <div>
                    ແຫຼ່ງສົ່ງອອກ: <b className="text-fg">{viewing.row.partner?.nameLo ?? '—'}</b>
                  </div>
                  <div>
                    ຜູ້ບັນທຶກ: <b className="text-fg">{viewing.row.createdBy}</b>
                  </div>
                  {viewing.row.cabinet?.nameLo && (
                    <div>
                      ຕູ້: <b className="text-fg">{viewing.row.cabinet.nameLo}</b>
                    </div>
                  )}
                  {viewing.row.transformType && (
                    <div>
                      ແປງສະພາບ:{' '}
                      <b className="text-fg">
                        {TRANSFORM[viewing.row.transformType] ?? viewing.row.transformType}
                      </b>
                    </div>
                  )}
                  {viewing.row.goldPercent && (
                    <div>
                      % ຄຳ: <b className="num text-fg">{formatWeight(viewing.row.goldPercent)}%</b>
                    </div>
                  )}
                  {viewing.row.expectedReturnG && (
                    <div>
                      ນ້ຳໜັກຄາດວ່າຈະໄດ້ຮັບ:{' '}
                      <b className="num text-fg">{formatWeight(viewing.row.expectedReturnG)} g</b>
                    </div>
                  )}
                  <div>
                    ຈຳນວນລວມ: <b className="num text-fg">{viewing.row.totalQuantity} ຊິ້ນ</b>
                  </div>
                  <div>
                    ລວມ GOLD (g): <b className="num text-gold">{formatWeight(viewing.row.totalGoldG)} g</b>
                  </div>
                  <div>
                    ຕົ້ນທຶນຄຳລວມ: <b className="num text-fg">{formatLak(viewing.row.totalCost)} ກີບ</b>
                  </div>
                  {viewing.row.pricePerG && Number(viewing.row.pricePerG) > 0 && (
                    <div>
                      ລາຄາ/g: <b className="num text-fg">{formatLak(viewing.row.pricePerG)} ກີບ</b>
                    </div>
                  )}
                  {viewing.row.note && (
                    <div className="sm:col-span-2">
                      ໝາຍເຫດ: <b className="text-fg">{viewing.row.note}</b>
                    </div>
                  )}
                </div>

                {viewing.row.lines.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-medium text-gold">
                      ລາຍການຄຳທີ່ສົ່ງອອກ ({viewing.row.lines.length} ແຖວ)
                    </div>
                    <div className="recessed rounded-lg p-3 space-y-1.5">
                      {viewing.row.lines.map((l) => (
                        <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {movementLineLabel(l, viewing.row.scope)}{' '}
                            <span className="num text-muted">
                              ({formatWeight(l.weightG)} g × {l.quantity})
                            </span>
                          </span>
                          <span className="num font-medium text-fg">
                            {formatWeight(l.goldG)} g
                            {l.cost && Number(l.cost) > 0 ? ` · ${formatLak(l.cost)} ກີບ` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {viewing?.kind === 'HANDOVER' && (
              <div className="space-y-3 text-xs">
                <div className="recessed rounded-lg p-3 grid gap-1.5 sm:grid-cols-2">
                  <div>
                    ປະເພດຄຳ: <b className="text-fg">{viewing.row.goldType.nameLo}</b>
                  </div>
                  <div>
                    ຮອບທີ: <b className="num text-fg">{viewing.row.roundNo ?? '—'}</b>
                  </div>
                  <div>
                    ວັນທີມອບ: <b className="text-fg">{formatDateTime(viewing.row.createdAt)}</b>
                  </div>
                  <div>
                    ຜູ້ມອບ: <b className="text-fg">{viewing.row.shift.user.fullName}</b>
                  </div>
                  <div>
                    ນ້ຳໜັກອອກ:{' '}
                    <b className="num text-fg">
                      {formatWeight(viewing.row.grossWeightG ?? viewing.row.weightG)} g
                    </b>
                  </div>
                  <div>
                    ນ້ຳໜັກເຂົ້າສາງ:{' '}
                    <b className="num text-gold">
                      {formatWeight(
                        viewing.row.pureWeightG !== null && viewing.row.glassWeightG !== null
                          ? String(Number(viewing.row.pureWeightG) + Number(viewing.row.glassWeightG))
                          : viewing.row.weightG,
                      )}{' '}
                      g
                    </b>
                  </div>
                  {viewing.row.pureWeightG !== null && (
                    <div>
                      ເນື້ອລ້ວນ: <b className="num text-fg">{formatWeight(viewing.row.pureWeightG)} g</b>
                    </div>
                  )}
                  {viewing.row.glassWeightG !== null && (
                    <div>
                      ມີແກ້ວ: <b className="num text-fg">{formatWeight(viewing.row.glassWeightG)} g</b>
                    </div>
                  )}
                  {viewing.row.shortfallG && Number(viewing.row.shortfallG) !== 0 && (
                    <div>
                      ຂາດດຸ: <b className="num text-danger">{formatWeight(viewing.row.shortfallG)} g</b>
                    </div>
                  )}
                  <div>
                    ຕົ້ນທຶນເຂົ້າສາງ:{' '}
                    <b className="num text-fg">
                      {viewing.row.warehouseCost ? `${formatLak(viewing.row.warehouseCost)} ກີບ` : '—'}
                    </b>
                  </div>
                  {viewing.row.note && (
                    <div className="sm:col-span-2">
                      ໝາຍເຫດ: <b className="text-fg">{viewing.row.note}</b>
                    </div>
                  )}
                </div>

                {viewing.row.items.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-medium text-gold">
                      ລາຍການບິນຄຳຕົ້ມ ({viewing.row.items.length} ບິນ)
                    </div>
                    <div className="recessed rounded-lg p-3 space-y-1.5">
                      {viewing.row.items.map((it) => (
                        <div key={it.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className="font-mono">{it.buyback?.code ?? it.id}</span>
                            {it.buyback?.goldItem?.nameLo ? ` · ${it.buyback.goldItem.nameLo}` : ''}{' '}
                            {it.weightG ? (
                              <span className="num text-muted">
                                ({formatWeight(it.weightG)} g × {it.quantity ?? 1}
                                {it.goldPercent ? ` · ${formatWeight(it.goldPercent)}%` : ''})
                              </span>
                            ) : null}
                          </span>
                          {it.payableAmount && (
                            <span className="num font-medium text-fg">
                              {formatLak(it.payableAmount)} ກີບ
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
