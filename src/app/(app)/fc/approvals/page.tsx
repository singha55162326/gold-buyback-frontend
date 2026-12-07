'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatDate, formatDateTime, formatByCurrency } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { statusClass } from '@/lib/status';
import { StatCard } from '@/components/stat-card';
import { useRealtime } from '@/lib/realtime';
import { FcApprovalHistoryTab } from './fc-approval-history-tab';

interface Balance {
  currency: 'LAK' | 'THB' | 'USD';
  opening: string;
  inflow: string;
  outflow: string;
  balance: string;
}

interface CashRequest {
  id: string;
  direction: 'WITHDRAW' | 'HANDOVER';
  status: string;
  note: string | null;
  createdAt: string;
  lines: Array<{ id: string; currency: string; amount: string }>;
  shift: { user: { fullName: string; role?: string } };
}

interface PendingShift {
  id: string;
  openedAt: string;
  closedAt: string | null;
  note?: string | null;
  businessDay?: { date: string } | null;
  user: { fullName: string; role: string };
  closingBalances: Array<{ id: string; currency: string; amount: string }>;
}

type ViewTarget =
  | { kind: 'CASH_REQUEST'; row: CashRequest }
  | { kind: 'SHIFT_CLOSE'; row: PendingShift };

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin',
  MANAGER: 'ຜູ້ຈັດການ',
  PAYMENT: 'ການເງິນ',
  VALUER: 'ຜູ້ປະເມີນ',
  WAREHOUSE: 'ສາງ',
  FINANCIAL_CONTROLLER: 'FC',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'ລໍຖ້າອະນຸມັດ',
  PENDING_APPROVAL: 'ລໍຖ້າອະນຸມັດ',
  APPROVED: 'ອະນຸມັດແລ້ວ',
  COMPLETED: 'ສຳເລັດ',
  REJECTED: 'ປະຕິເສດ',
};

/** TOR §6 — Notification Center: ເບີກ/ມອບເງິນ ແລະ ການປິດກະ. */
export default function FcApprovalsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'HISTORY'>('QUEUE');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ViewTarget | null>(null);

  const { data: cashBalances = [] } = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<Balance[]>('/cash/balances'),
  });

  const { data: requests = [], isError: requestsError, error: requestsErr, refetch: refetchRequests } = useQuery({
    queryKey: ['cash', 'requests', 'PENDING'],
    queryFn: () => api.get<CashRequest[]>('/cash/requests?status=PENDING'),
  });
  const { data: shifts = [], isError: shiftsError, error: shiftsErr, refetch: refetchShifts } = useQuery({
    queryKey: ['shifts', 'pending'],
    queryFn: () => api.get<PendingShift[]>('/shifts/pending'),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    void queryClient.invalidateQueries({ queryKey: ['cash'] });
    void queryClient.invalidateQueries({ queryKey: ['shifts'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  useRealtime(() => {
    invalidate();
  });

  const reviewRequest = useMutation({
    mutationFn: (input: { id: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }) =>
      api.post(`/cash/requests/${input.id}/review`, {
        decision: input.decision,
        reason: input.reason,
      }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setViewing(null);
      setRejecting(null);
      setReason('');
      setError(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const reviewShift = useMutation({
    mutationFn: (input: { id: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }) =>
      api.post(`/shifts/${input.id}/review`, {
        decision: input.decision,
        reason: input.reason,
      }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setViewing(null);
      setRejecting(null);
      setReason('');
      setError(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const rawAmountFor = (lines: Array<{ currency: string; amount: string }>, currency: string) =>
    Number((lines.find((l) => l.currency === currency)?.amount ?? '0').replace(/,/g, '') || '0');

  const amountFor = (lines: Array<{ currency: string; amount: string }>, currency: string) =>
    formatByCurrency(lines.find((l) => l.currency === currency)?.amount ?? '0', currency);

  const getCashBalance = (curr: string) => {
    const b = cashBalances.find((x) => x.currency === curr);
    return Number(b?.balance ?? '0');
  };

  const getShortagesForRequest = (row: CashRequest): string[] => {
    if (row.direction !== 'WITHDRAW') return [];
    const msgs: string[] = [];
    for (const line of row.lines) {
      const amount = Number(line.amount.replace(/,/g, '') || '0');
      const avail = getCashBalance(line.currency);
      if (amount > avail) {
        const shortage = amount - avail;
        msgs.push(
          `ເງິນສົດ ${line.currency} ໃນຮ້ານບໍ່ພໍ (ມີ ${formatByCurrency(String(avail), line.currency)}, ຂາດ ${formatByCurrency(String(shortage), line.currency)})`,
        );
      }
    }
    return msgs;
  };

  const q = searchTerm.trim().toLowerCase();
  const filteredRequests = useMemo(
    () =>
      !q
        ? requests
        : requests.filter((r) =>
            [r.shift.user.fullName, r.note, r.direction === 'WITHDRAW' ? 'ເບີກ' : 'ມອບ']
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [requests, q],
  );
  const filteredShifts = useMemo(
    () =>
      !q
        ? shifts
        : shifts.filter((s) =>
            [s.user.fullName, s.user.role, s.note]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [shifts, q],
  );

  const total = requests.length + shifts.length;
  const filteredTotal = filteredRequests.length + filteredShifts.length;

  return (
    <div className="space-y-6">
      <PageHead
        title={activeTab === 'QUEUE' ? 'ອະນຸມັດ ເບີກ/ມອບ & ປິດກະ' : 'ປະຫວັດ Approve (FC)'}
        subtitle="ເບີກເງິນ (+) ເຄື່ອນໄຫວເມື່ອ Payment ຢືນຢັນຮັບເງິນ · ມອບເງິນ (−) ແລະ ປິດກະ ສຳເລັດທັນທີເມື່ອ Approve (TOR §6)"
        actions={
          <div className="seg" role="tablist" aria-label="ມຸມມອງການ Approve FC">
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
        <FcApprovalHistoryTab />
      ) : (
        <>
          {error && (
            <div id="fc-approvals-error" role="alert" className="notice status-danger">
              {error}
            </div>
          )}

          {/* ຍອດເງິນສົດໃນຮ້ານ (Module Cash) ໃຫ້ FC ເຫັນກ່ອນ Approve */}
          <div className="stat-grid">
            {cashBalances.map((b) => (
              <StatCard
                key={b.currency}
                label={`ເງິນສົດໃນຮ້ານ ${b.currency}`}
                value={formatByCurrency(b.balance, b.currency)}
                sub={`(+) ${formatByCurrency(b.inflow, b.currency)} · (−) ${formatByCurrency(b.outflow, b.currency)}`}
              />
            ))}
          </div>

          {total > 0 && (
            <div data-fade className="card px-5 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="badge status-warning">ລໍຖ້າທັງໝົດ {total} ລາຍການ</span>
                {requests.length > 0 && (
                  <span className="badge recessed text-fg">ເບີກ / ມອບເງິນ {requests.length}</span>
                )}
                {shifts.length > 0 && (
                  <span className="badge recessed text-fg">ປິດກະ {shifts.length}</span>
                )}
              </div>
              <div className="flex items-center gap-2 sm:w-80">
                <input
                  type="search"
                  className="filter-date w-full"
                  placeholder="ຄົ້ນຫາ ຜູ້ຮ້ອງຂໍ / ຜູ້ໃຊ້ / ໝາຍເຫດ..."
                  aria-label="ຄົ້ນຫາລາຍການ FC ລໍຖ້າ Approve"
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

          {requestsError && <QueryErrorNotice error={requestsErr} onRetry={() => void refetchRequests()} />}
          {shiftsError && <QueryErrorNotice error={shiftsErr} onRetry={() => void refetchShifts()} />}

          {total === 0 && !requestsError && !shiftsError && (
            <div data-fade className="card p-10 text-center text-muted">ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ</div>
          )}

          {total > 0 && filteredTotal === 0 && (
            <div data-fade className="card p-10 text-center text-muted">
              ບໍ່ພົບລາຍການທີ່ຕົງກັບ “{searchTerm.trim()}”
            </div>
          )}

          {filteredRequests.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ເບີກ / ມອບເງິນ</h2>
                  <p className="text-xs text-muted">
                    ຄຳຮ້ອງເບີກເງິນ (+) ຫຼື ມອບເງິນ (−) ຈາກໜ້າຮ້ານເຂົ້າ-ອອກຄັງ Module Cash
                  </p>
                </div>
                <span className="num text-xs text-muted">{filteredRequests.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="ເບີກ / ມອບເງິນ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ວັນທີ</th>
                      <th>ປະເພດ</th>
                      <th>ຜູ້ຮ້ອງຂໍ</th>
                      <th className="text-right">LAK</th>
                      <th className="text-right">THB</th>
                      <th className="text-right">USD</th>
                      <th>ໝາຍເຫດ</th>
                      <th>ສະຖານະ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.map((row) => {
                      const shortages = getShortagesForRequest(row);
                      const insufficient = shortages.length > 0;
                      const lak = rawAmountFor(row.lines, 'LAK');
                      const thb = rawAmountFor(row.lines, 'THB');
                      const usd = rawAmountFor(row.lines, 'USD');

                      return (
                        <tr key={row.id}>
                          <td className="whitespace-nowrap">{formatDateTime(row.createdAt)}</td>
                          <td>
                            <div className="flex flex-col gap-1 items-start">
                              <span className="badge recessed text-fg">
                                {row.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)'}
                              </span>
                              {insufficient && (
                                <div className="space-y-0.5">
                                  <span className="badge status-danger text-xs">
                                    ເງິນສົດໃນຮ້ານບໍ່ພໍ
                                  </span>
                                  {shortages.map((s, idx) => (
                                    <div key={idx} className="text-xs text-danger whitespace-normal">
                                      {s}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="font-medium text-fg">{row.shift.user.fullName}</div>
                            {row.shift.user.role && (
                              <div className="text-xs text-muted">
                                {ROLE_LABEL[row.shift.user.role] ?? row.shift.user.role}
                              </div>
                            )}
                          </td>
                          <td className={`num text-right ${lak > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.lines, 'LAK')}
                          </td>
                          <td className={`num text-right ${thb > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.lines, 'THB')}
                          </td>
                          <td className={`num text-right ${usd > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.lines, 'USD')}
                          </td>
                          <td className="max-w-[200px] truncate text-xs text-muted" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </td>
                          <td>
                            <span className={statusClass(row.status)}>
                              {STATUS_LABEL[row.status] ?? row.status}
                            </span>
                          </td>
                          <td className="text-right">
                            {rejecting === row.id ? (
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <input
                                  className="input w-44"
                                  aria-label="ເຫດຜົນ"
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  placeholder="ເຫດຜົນ"
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn-danger"
                                  aria-label={`ຢືນຢັນ ${row.shift.user.fullName}`}
                                  onClick={() =>
                                    reviewRequest.mutate({ id: row.id, decision: 'REJECTED', reason })
                                  }
                                  disabled={reviewRequest.isPending}
                                >
                                  ຢືນຢັນ
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  aria-label={`ຍົກເລີກ ${row.shift.user.fullName}`}
                                  onClick={() => setRejecting(null)}
                                >
                                  ຍົກເລີກ
                                </button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn-ghost px-3"
                                  aria-label={`ເບິ່ງ ${row.shift.user.fullName}`}
                                  onClick={() => {
                                    setError(null);
                                    setViewing({ kind: 'CASH_REQUEST', row });
                                  }}
                                >
                                  ເບິ່ງ
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  aria-label={`Approve ${row.shift.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() =>
                                    reviewRequest.mutate({ id: row.id, decision: 'APPROVED' })
                                  }
                                  disabled={reviewRequest.isPending || insufficient}
                                  title={
                                    insufficient
                                      ? shortages.join(' · ')
                                      : undefined
                                  }
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn-danger"
                                  aria-label={`Reject ${row.shift.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() => {
                                    setRejecting(row.id);
                                    setReason('');
                                  }}
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filteredShifts.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ການປິດກະລໍຖ້າອະນຸມັດ</h2>
                  <p className="text-xs text-muted">
                    ກວດສອບຍອດເງິນຄົງເຫຼືອໃນກະເປົ໋າປິດກະກ່ອນຮັບເຂົ້າຄັງ Module Cash
                  </p>
                </div>
                <span className="num text-xs text-muted">{filteredShifts.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="ການປິດກະລໍຖ້າອະນຸມັດ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ຜູ້ໃຊ້ / ສິດ</th>
                      <th>ວັນທີການຄ້າ</th>
                      <th>ເປີດກະ → ປິດກະ</th>
                      <th className="text-right">LAK</th>
                      <th className="text-right">THB</th>
                      <th className="text-right">USD</th>
                      <th>ໝາຍເຫດ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredShifts.map((row) => {
                      const lak = rawAmountFor(row.closingBalances, 'LAK');
                      const thb = rawAmountFor(row.closingBalances, 'THB');
                      const usd = rawAmountFor(row.closingBalances, 'USD');
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="font-medium text-fg">{row.user.fullName}</div>
                            <div className="text-xs text-muted">
                              {ROLE_LABEL[row.user.role] ?? row.user.role}
                            </div>
                          </td>
                          <td className="num whitespace-nowrap">
                            {row.businessDay?.date ? formatDate(row.businessDay.date) : '—'}
                          </td>
                          <td className="text-xs space-y-0.5">
                            <div>
                              <span className="text-muted">ເປີດ:</span> {formatDateTime(row.openedAt)}
                            </div>
                            <div>
                              <span className="text-muted">ປິດ:</span> {formatDateTime(row.closedAt)}
                            </div>
                          </td>
                          <td className={`num text-right ${lak > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.closingBalances, 'LAK')}
                          </td>
                          <td className={`num text-right ${thb > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.closingBalances, 'THB')}
                          </td>
                          <td className={`num text-right ${usd > 0 ? 'font-semibold text-fg' : 'text-muted'}`}>
                            {amountFor(row.closingBalances, 'USD')}
                          </td>
                          <td className="max-w-[180px] truncate text-xs text-muted" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </td>
                          <td className="text-right">
                            {rejecting === row.id ? (
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <input
                                  className="input w-44"
                                  aria-label="ເຫດຜົນ"
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  placeholder="ເຫດຜົນ"
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn-danger"
                                  aria-label={`ຢືນຢັນ ${row.user.fullName}`}
                                  onClick={() =>
                                    reviewShift.mutate({ id: row.id, decision: 'REJECTED', reason })
                                  }
                                  disabled={reviewShift.isPending}
                                >
                                  ຢືນຢັນ
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  aria-label={`ຍົກເລີກ ${row.user.fullName}`}
                                  onClick={() => setRejecting(null)}
                                >
                                  ຍົກເລີກ
                                </button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn-ghost px-3"
                                  aria-label={`ເບິ່ງ ${row.user.fullName}`}
                                  onClick={() => {
                                    setError(null);
                                    setViewing({ kind: 'SHIFT_CLOSE', row });
                                  }}
                                >
                                  ເບິ່ງ
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  aria-label={`Approve ${row.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() =>
                                    reviewShift.mutate({ id: row.id, decision: 'APPROVED' })
                                  }
                                  disabled={reviewShift.isPending}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn-danger"
                                  aria-label={`Reject ${row.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() => {
                                    setRejecting(row.id);
                                    setReason('');
                                  }}
                                >
                                  Reject
                                </button>
                              </div>
                            )}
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
            title={
              viewing?.kind === 'CASH_REQUEST'
                ? viewing.row.direction === 'WITHDRAW'
                  ? 'ລາຍລະອຽດຄຳຮ້ອງເບີກເງິນ (+)'
                  : 'ລາຍລະອຽດຄຳຮ້ອງມອບເງິນ (−)'
                : 'ລາຍລະອຽດການປິດກະ'
            }
            subtitle={
              viewing?.kind === 'CASH_REQUEST'
                ? viewing.row.shift.user.fullName
                : viewing?.row.user.fullName
            }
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
                      disabled={
                        reviewRequest.isPending ||
                        reviewShift.isPending ||
                        (viewing.kind === 'CASH_REQUEST' &&
                          getShortagesForRequest(viewing.row).length > 0)
                      }
                      onClick={() => {
                        if (viewing.kind === 'CASH_REQUEST') {
                          reviewRequest.mutate({ id: viewing.row.id, decision: 'APPROVED' });
                        } else {
                          reviewShift.mutate({ id: viewing.row.id, decision: 'APPROVED' });
                        }
                      }}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              )
            }
          >
            {viewing?.kind === 'CASH_REQUEST' && (
              <div className="space-y-3 text-xs">
                <div className="recessed rounded-lg p-3 space-y-1.5">
                  <div>
                    ປະເພດ:{' '}
                    <b className="text-fg">
                      {viewing.row.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)'}
                    </b>
                  </div>
                  <div>
                    ຜູ້ຮ້ອງຂໍ: <b className="text-fg">{viewing.row.shift.user.fullName}</b>
                    {viewing.row.shift.user.role
                      ? ` (${ROLE_LABEL[viewing.row.shift.user.role] ?? viewing.row.shift.user.role})`
                      : ''}
                  </div>
                  <div>
                    ວັນທີສ້າງ: <b className="text-fg">{formatDateTime(viewing.row.createdAt)}</b>
                  </div>
                  <div>
                    ໝາຍເຫດ: <b className="text-fg">{viewing.row.note ?? '—'}</b>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-medium text-gold">ຈຳນວນເງິນທີ່ຮ້ອງຂໍ</div>
                  <div className="recessed rounded-lg p-3 space-y-1">
                    {(['LAK', 'THB', 'USD'] as const).map((curr) => {
                      const val = rawAmountFor(viewing.row.lines, curr);
                      const shopBal = getCashBalance(curr);
                      return (
                        <div key={curr} className="flex items-center justify-between gap-2">
                          <span className="text-muted">{curr}</span>
                          <span className="num">
                            <b className={val > 0 ? 'text-fg' : 'text-muted'}>
                              {amountFor(viewing.row.lines, curr)} {curr}
                            </b>
                            {viewing.row.direction === 'WITHDRAW' && val > 0 && (
                              <span className="ml-2 text-muted">
                                (ໃນຮ້ານ: {formatByCurrency(String(shopBal), curr)})
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {getShortagesForRequest(viewing.row).length > 0 && (
                  <div role="alert" className="notice status-danger text-xs space-y-1">
                    {getShortagesForRequest(viewing.row).map((s, idx) => (
                      <div key={idx}>{s}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {viewing?.kind === 'SHIFT_CLOSE' && (
              <div className="space-y-3 text-xs">
                <div className="recessed rounded-lg p-3 space-y-1.5">
                  <div>
                    ຜູ້ໃຊ້: <b className="text-fg">{viewing.row.user.fullName}</b> (
                    {ROLE_LABEL[viewing.row.user.role] ?? viewing.row.user.role})
                  </div>
                  {viewing.row.businessDay?.date && (
                    <div>
                      ວັນທີການຄ້າ:{' '}
                      <b className="num text-fg">{formatDate(viewing.row.businessDay.date)}</b>
                    </div>
                  )}
                  <div>
                    ເປີດກະ: <b className="text-fg">{formatDateTime(viewing.row.openedAt)}</b>
                  </div>
                  <div>
                    ປິດກະ: <b className="text-fg">{formatDateTime(viewing.row.closedAt)}</b>
                  </div>
                  <div>
                    ໝາຍເຫດ: <b className="text-fg">{viewing.row.note ?? '—'}</b>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-medium text-gold">ຍອດເງິນປິດກະ</div>
                  <div className="recessed rounded-lg p-3 space-y-1">
                    {(['LAK', 'THB', 'USD'] as const).map((curr) => {
                      const val = rawAmountFor(viewing.row.closingBalances, curr);
                      return (
                        <div key={curr} className="flex items-center justify-between gap-2">
                          <span className="text-muted">{curr}</span>
                          <b className={`num ${val > 0 ? 'text-fg' : 'text-muted'}`}>
                            {amountFor(viewing.row.closingBalances, curr)} {curr}
                          </b>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
