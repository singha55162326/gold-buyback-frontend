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
            <Alert id="fc-approvals-error" variant="destructive">
              {error}
            </Alert>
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
            <Card data-fade className="flex flex-col gap-3 rounded-xl px-5 py-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="warning" className="num">ລໍຖ້າທັງໝົດ {total} ລາຍການ</Badge>
                {requests.length > 0 && (
                  <Badge variant="secondary" className="num">ເບີກ / ມອບເງິນ {requests.length}</Badge>
                )}
                {shifts.length > 0 && (
                  <Badge variant="secondary" className="num">ປິດກະ {shifts.length}</Badge>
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

          {requestsError && <QueryErrorNotice error={requestsErr} onRetry={() => void refetchRequests()} />}
          {shiftsError && <QueryErrorNotice error={shiftsErr} onRetry={() => void refetchShifts()} />}

          {total === 0 && !requestsError && !shiftsError && (
            <Card data-fade className="rounded-xl p-10 text-center text-sm text-muted-foreground shadow-xs">ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ</Card>
          )}

          {total > 0 && filteredTotal === 0 && (
            <Card data-fade className="rounded-xl p-10 text-center text-sm text-muted-foreground shadow-xs">
              ບໍ່ພົບລາຍການທີ່ຕົງກັບ “{searchTerm.trim()}”
            </Card>
          )}

          {filteredRequests.length > 0 && (
            <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ເບີກ / ມອບເງິນ</h2>
                  <p className="text-xs text-muted-foreground">
                    ຄຳຮ້ອງເບີກເງິນ (+) ຫຼື ມອບເງິນ (−) ຈາກໜ້າຮ້ານເຂົ້າ-ອອກຄັງ Module Cash
                  </p>
                </div>
                <Badge variant="secondary" className="num text-xs">{filteredRequests.length} ລາຍການ</Badge>
              </div>
              <div tabIndex={0} role="region" aria-label="ເບີກ / ມອບເງິນ">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>ວັນທີ</TableHead>
                      <TableHead>ປະເພດ</TableHead>
                      <TableHead>ຜູ້ຮ້ອງຂໍ</TableHead>
                      <TableHead className="text-right">LAK</TableHead>
                      <TableHead className="text-right">THB</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                      <TableHead>ໝາຍເຫດ</TableHead>
                      <TableHead>ສະຖານະ</TableHead>
                      <TableHead className="text-right">ຈັດການ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRequests.map((row) => {
                      const shortages = getShortagesForRequest(row);
                      const insufficient = shortages.length > 0;
                      const lak = rawAmountFor(row.lines, 'LAK');
                      const thb = rawAmountFor(row.lines, 'THB');
                      const usd = rawAmountFor(row.lines, 'USD');

                      return (
                        <TableRow key={row.id}>
                          <TableCell className="num whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={row.direction === 'WITHDRAW' ? 'info' : 'gold'}>
                                {row.direction === 'WITHDRAW' ? 'ເບີກເງິນ (+)' : 'ມອບເງິນ (−)'}
                              </Badge>
                              {insufficient && (
                                <div className="space-y-0.5">
                                  <Badge variant="destructive" className="text-xs">
                                    ເງິນສົດໃນຮ້ານບໍ່ພໍ
                                  </Badge>
                                  {shortages.map((s, idx) => (
                                    <div key={idx} className="whitespace-normal text-xs text-danger">
                                      {s}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-foreground">{row.shift.user.fullName}</div>
                            {row.shift.user.role && (
                              <div className="text-xs text-muted-foreground">
                                {ROLE_LABEL[row.shift.user.role] ?? row.shift.user.role}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className={`num text-right ${lak > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.lines, 'LAK')}
                          </TableCell>
                          <TableCell className={`num text-right ${thb > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.lines, 'THB')}
                          </TableCell>
                          <TableCell className={`num text-right ${usd > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.lines, 'USD')}
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </TableCell>
                          <TableCell>
                            <span className={statusClass(row.status)}>
                              {STATUS_LABEL[row.status] ?? row.status}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            {rejecting === row.id ? (
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Input
                                  className="h-8 w-44 text-xs"
                                  aria-label="ເຫດຜົນ"
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  placeholder="ເຫດຜົນ"
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                  autoFocus
                                />
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  aria-label={`ຢືນຢັນ ${row.shift.user.fullName}`}
                                  onClick={() =>
                                    reviewRequest.mutate({ id: row.id, decision: 'REJECTED', reason })
                                  }
                                  disabled={reviewRequest.isPending}
                                >
                                  ຢືນຢັນ
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  aria-label={`ຍົກເລີກ ${row.shift.user.fullName}`}
                                  onClick={() => setRejecting(null)}
                                >
                                  ຍົກເລີກ
                                </Button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`ເບິ່ງ ${row.shift.user.fullName}`}
                                  onClick={() => {
                                    setError(null);
                                    setViewing({ kind: 'CASH_REQUEST', row });
                                  }}
                                >
                                  ເບິ່ງ
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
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
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger hover:bg-[var(--danger-bg)]/80 hover:text-danger"
                                  aria-label={`Reject ${row.shift.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() => {
                                    setRejecting(row.id);
                                    setReason('');
                                  }}
                                >
                                  Reject
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          {filteredShifts.length > 0 && (
            <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ການປິດກະລໍຖ້າອະນຸມັດ</h2>
                  <p className="text-xs text-muted-foreground">
                    ກວດສອບຍອດເງິນຄົງເຫຼືອໃນກະເປົ໋າປິດກະກ່ອນຮັບເຂົ້າຄັງ Module Cash
                  </p>
                </div>
                <Badge variant="secondary" className="num text-xs">{filteredShifts.length} ລາຍການ</Badge>
              </div>
              <div tabIndex={0} role="region" aria-label="ການປິດກະລໍຖ້າອະນຸມັດ">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>ຜູ້ໃຊ້ / ສິດ</TableHead>
                      <TableHead>ວັນທີການຄ້າ</TableHead>
                      <TableHead>ເປີດກະ → ປິດກະ</TableHead>
                      <TableHead className="text-right">LAK</TableHead>
                      <TableHead className="text-right">THB</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                      <TableHead>ໝາຍເຫດ</TableHead>
                      <TableHead className="text-right">ຈັດການ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredShifts.map((row) => {
                      const lak = rawAmountFor(row.closingBalances, 'LAK');
                      const thb = rawAmountFor(row.closingBalances, 'THB');
                      const usd = rawAmountFor(row.closingBalances, 'USD');
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            <div className="font-medium text-foreground">{row.user.fullName}</div>
                            <div className="text-xs text-muted-foreground">
                              {ROLE_LABEL[row.user.role] ?? row.user.role}
                            </div>
                          </TableCell>
                          <TableCell className="num whitespace-nowrap">
                            {row.businessDay?.date ? formatDate(row.businessDay.date) : '—'}
                          </TableCell>
                          <TableCell className="space-y-0.5 text-xs">
                            <div className="num">
                              <span className="text-muted-foreground">ເປີດ:</span> {formatDateTime(row.openedAt)}
                            </div>
                            <div className="num">
                              <span className="text-muted-foreground">ປິດ:</span> {formatDateTime(row.closedAt)}
                            </div>
                          </TableCell>
                          <TableCell className={`num text-right ${lak > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.closingBalances, 'LAK')}
                          </TableCell>
                          <TableCell className={`num text-right ${thb > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.closingBalances, 'THB')}
                          </TableCell>
                          <TableCell className={`num text-right ${usd > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                            {amountFor(row.closingBalances, 'USD')}
                          </TableCell>
                          <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground" title={row.note ?? ''}>
                            {row.note ?? '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {rejecting === row.id ? (
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Input
                                  className="h-8 w-44 text-xs"
                                  aria-label="ເຫດຜົນ"
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  placeholder="ເຫດຜົນ"
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                  autoFocus
                                />
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  aria-label={`ຢືນຢັນ ${row.user.fullName}`}
                                  onClick={() =>
                                    reviewShift.mutate({ id: row.id, decision: 'REJECTED', reason })
                                  }
                                  disabled={reviewShift.isPending}
                                >
                                  ຢືນຢັນ
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  aria-label={`ຍົກເລີກ ${row.user.fullName}`}
                                  onClick={() => setRejecting(null)}
                                >
                                  ຍົກເລີກ
                                </Button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`ເບິ່ງ ${row.user.fullName}`}
                                  onClick={() => {
                                    setError(null);
                                    setViewing({ kind: 'SHIFT_CLOSE', row });
                                  }}
                                >
                                  ເບິ່ງ
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  aria-label={`Approve ${row.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() =>
                                    reviewShift.mutate({ id: row.id, decision: 'APPROVED' })
                                  }
                                  disabled={reviewShift.isPending}
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="border-[var(--danger-border)] bg-[var(--danger-bg)] text-danger hover:bg-[var(--danger-bg)]/80 hover:text-danger"
                                  aria-label={`Reject ${row.user.fullName}`}
                                  aria-describedby={error ? 'fc-approvals-error' : undefined}
                                  onClick={() => {
                                    setRejecting(row.id);
                                    setReason('');
                                  }}
                                >
                                  Reject
                                </Button>
                              </div>
                            )}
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
                    </Button>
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
