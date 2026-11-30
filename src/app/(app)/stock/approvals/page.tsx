'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { useToast } from '@/components/toast';
import { formatLak, formatWeight, formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { today, type PagedResult } from '@/components/date-range';
import { StockApprovalHistoryTab } from './stock-approval-history-tab';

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
export default function StockApprovalsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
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
        <input
          className="input w-44"
          aria-label="ເຫດຜົນ"
          placeholder="ເຫດຜົນ"
          aria-describedby={error ? 'stock-approvals-error' : undefined}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
        <button
          type="button"
          className="btn-danger"
          disabled={review.isPending}
          onClick={() => review.mutate({ path, id, decision: 'REJECTED', reason })}
        >
          ຢືນຢັນ Reject
        </button>
        <button type="button" className="btn-secondary" onClick={() => setRejecting(null)}>
          ຍົກເລີກ
        </button>
      </div>
    ) : (
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn-ghost px-3"
          aria-label={`ເບິ່ງ ${viewTarget.row.code}`}
          onClick={() => {
            setError(null);
            setViewing(viewTarget);
          }}
        >
          ເບິ່ງ
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={review.isPending}
          aria-describedby={error ? 'stock-approvals-error' : undefined}
          aria-label={`Approve ${id}`}
          onClick={() => review.mutate({ path, id, decision: 'APPROVED' })}
        >
          Approve
        </button>
        <button
          type="button"
          className="btn-danger"
          aria-label={`Reject ${id}`}
          onClick={() => {
            setRejecting(id);
            setReason('');
          }}
        >
          Reject
        </button>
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
            <div id="stock-approvals-error" role="alert" className="notice status-danger">
              {error}
            </div>
          )}

          {total > 0 && (
            <div data-fade className="card px-5 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="badge status-warning">ລໍຖ້າທັງໝົດ {total} ລາຍການ</span>
                {canReviewOut && outCount > 0 && (
                  <span className="badge recessed text-fg">Stock OUT {outCount}</span>
                )}
                {canReviewHandover && handoverCount > 0 && (
                  <span className="badge recessed text-fg">ມອບຄຳເຂົ້າສາງ {handoverCount}</span>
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
                  <button
                    type="button"
                    className="filter-clear text-xs shrink-0"
                    onClick={() => setSearchTerm('')}
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
            </div>
          )}

          {(movements.isLoading || handovers.isLoading) && (
            <div data-fade className="card p-10 text-center text-muted">ກຳລັງໂຫຼດ...</div>
          )}

          {total === 0 && !movements.isLoading && !handovers.isLoading && !movements.isError && !handovers.isError && (
            <div data-fade className="card p-10 text-center text-muted">ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ</div>
          )}

          {total > 0 && filteredTotal === 0 && (
            <div data-fade className="card p-10 text-center text-muted">
              ບໍ່ພົບລາຍການທີ່ຕົງກັບ “{searchTerm.trim()}”
            </div>
          )}

          {canReviewOut && filteredOut.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Stock OUT ລໍຖ້າອະນຸມັດ</h2>
                  <p className="text-xs text-muted">
                    ຍອດສາງ <b>ຍັງບໍ່ຖືກຕັດ</b> ຈົນກວ່າຈະກົດ Approve · ສົ່ງໄປ FACTORY ຈະໄປລໍຖ້າການປະເມີນນ້ຳໜັກກ່ອນ
                  </p>
                </div>
                <span className="num text-xs text-muted">{filteredOut.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Stock OUT ລໍຖ້າອະນຸມັດ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ລະຫັດລາຍການ</th>
                      <th>ວັນທີ / ຜູ້ບັນທຶກ</th>
                      <th>ແຫຼ່ງສົ່ງອອກ / ຕູ້</th>
                      <th>ລາຍການຄຳ / ແປງສະພາບ</th>
                      <th className="text-right">ຈຳນວນ</th>
                      <th className="text-right">ລວມ GOLD (g)</th>
                      <th className="text-right">ຕົ້ນທຶນຄຳ</th>
                      <th>ໝາຍເຫດ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOut.map((row) => {
                      const isFactory =
                        row.partner?.type === 'FACTORY' || row.partner?.code === 'FACTORY';
                      const firstLine = row.lines?.[0];
                      const lineCount = row.lines?.length ?? 0;
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono text-xs font-medium text-fg">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              <span className="badge recessed text-[11px] text-fg">
                                {row.scope === 'NEW' ? 'ຄຳໃໝ່' : 'ຄຳເກົ່າ'}
                              </span>
                              {isFactory && (
                                <span className="badge recessed text-[11px] text-gold">FACTORY</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            <div className="text-xs text-muted">{row.createdBy}</div>
                          </td>
                          <td>
                            <div className="text-fg">{row.partner?.nameLo ?? '—'}</div>
                            {row.cabinet?.nameLo && (
                              <div className="text-xs text-muted">ຕູ້: {row.cabinet.nameLo}</div>
                            )}
                          </td>
                          <td className="text-xs space-y-0.5">
                            <div className="text-sm text-fg">
                              {firstLine
                                ? movementLineLabel(firstLine, row.scope)
                                : row.scope === 'NEW'
                                  ? 'ຄຳໃໝ່'
                                  : 'ຄຳເກົ່າ'}
                              {lineCount > 1 && (
                                <span className="ml-1 text-xs text-gold">+{lineCount - 1} ແຖວ</span>
                              )}
                            </div>
                            {(row.transformType || row.goldPercent) && (
                              <div className="text-muted num">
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
                          </td>
                          <td className="num text-right">{row.totalQuantity}</td>
                          <td className="num text-right font-medium text-gold">
                            {formatWeight(row.totalGoldG)}
                          </td>
                          <td className="num text-right">
                            <div>{formatLak(row.totalCost)}</div>
                            {row.pricePerG && Number(row.pricePerG) > 0 && (
                              <div className="text-xs text-muted">{formatLak(row.pricePerG)}/g</div>
                            )}
                          </td>
                          <td className="max-w-[180px] truncate text-xs text-muted" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </td>
                          <td className="text-right">
                            {actions('/stock/out', row.id, { kind: 'OUT', row })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {canReviewHandover && filteredHandovers.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ມອບຄຳເຂົ້າສາງ ລໍຖ້າຢືນຢັນ</h2>
                  <p className="text-xs text-muted">
                    ຄຳເກົ່າທີ່ຜູ້ປະເມີນ / ການເງິນ ມອບເຂົ້າສາງ — ກົດ Approve ເພື່ອຮັບເຂົ້າສາງຄຳເກົ່າ
                  </p>
                </div>
                <span className="num text-xs text-muted">{filteredHandovers.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="ມອບຄຳເຂົ້າສາງ ລໍຖ້າຢືນຢັນ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ລະຫັດລາຍການ</th>
                      <th>ວັນທີ / ຜູ້ມອບ</th>
                      <th>ປະເພດຄຳ</th>
                      <th>ລາຍລະອຽດນ້ຳໜັກ (g)</th>
                      <th className="text-right">ນ້ຳໜັກເຂົ້າສາງ (g)</th>
                      <th className="text-right">ຕົ້ນທຶນເຂົ້າສາງ</th>
                      <th>ໝາຍເຫດ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHandovers.map((row) => {
                      const stockInG =
                        row.pureWeightG !== null && row.glassWeightG !== null
                          ? String(Number(row.pureWeightG) + Number(row.glassWeightG))
                          : row.weightG;
                      const shortfallNum = Number(row.shortfallG ?? 0);
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono text-xs font-medium text-fg">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {row.roundNo !== null ? (
                                <span className="badge recessed text-[11px] num text-fg">
                                  ຮອບທີ {row.roundNo}
                                </span>
                              ) : (
                                <span className="badge recessed text-[11px] text-gold">
                                  ຄຳຕົ້ມ ({row.items.length} ບິນ)
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            <div className="text-xs text-muted">{row.shift.user.fullName}</div>
                          </td>
                          <td className="font-medium text-fg">{row.goldType.nameLo}</td>
                          <td className="text-xs space-y-0.5">
                            <div className="num">
                              <span className="text-muted">ອອກ:</span>{' '}
                              <b className="text-fg">{formatWeight(row.grossWeightG ?? row.weightG)} g</b>
                            </div>
                            {(row.pureWeightG !== null || row.glassWeightG !== null) && (
                              <div className="num text-muted">
                                ເນື້ອລ້ວນ {formatWeight(row.pureWeightG)} · ມີແກ້ວ {formatWeight(row.glassWeightG)}
                              </div>
                            )}
                            {shortfallNum !== 0 && (
                              <div className="num text-danger">
                                ຂາດດຸ: {formatWeight(row.shortfallG)} g
                              </div>
                            )}
                          </td>
                          <td className="num text-right font-semibold text-gold">
                            {formatWeight(stockInG)}
                          </td>
                          <td className="num text-right">
                            {row.warehouseCost ? formatLak(row.warehouseCost) : '—'}
                          </td>
                          <td className="max-w-[180px] truncate text-xs text-muted" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </td>
                          <td className="text-right">
                            {actions('/stock/handovers', row.id, { kind: 'HANDOVER', row })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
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
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                  <button type="button" className="btn-secondary" onClick={() => setViewing(null)}>
                    ປິດ
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => {
                        const targetId = viewing.row.id;
                        setViewing(null);
                        setRejecting(targetId);
                        setReason('');
                      }}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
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
                    </button>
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
