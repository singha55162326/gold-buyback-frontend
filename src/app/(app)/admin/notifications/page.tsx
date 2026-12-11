'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface Status {
  enabled: boolean;
  configured: boolean;
  baseUrl: string | null;
  sessionId: string | null;
  reachable: boolean;
  /** Gateway answered AND a phone is linked — only then can it actually send. */
  live: boolean;
  sessionState: string | null;
  detail: string | null;
}

interface LogRow {
  id: string;
  title: string;
  createdAt: string;
  whatsappStatus: 'SKIPPED' | 'PENDING' | 'SENT' | 'FAILED';
  whatsappTo: string | null;
  whatsappSentAt: string | null;
  whatsappAttempts: number;
  whatsappError: string | null;
}

const STATUS_BADGE: Record<LogRow['whatsappStatus'], { lo: string; variant: BadgeProps['variant'] }> = {
  PENDING: { lo: 'ລໍຖ້າສົ່ງ', variant: 'warning' },
  SENT: { lo: 'ສົ່ງແລ້ວ', variant: 'success' },
  FAILED: { lo: 'ລົ້ມເຫຼວ', variant: 'destructive' },
  SKIPPED: { lo: 'ຂ້າມ', variant: 'secondary' },
};

/**
 * TOR §10 — the WhatsApp notification channel.
 *
 * WhatsApp is a SECOND delivery channel for alerts that already exist; the
 * in-app bell over Socket.IO remains the primary one. Messages are queued
 * inside the business transaction and delivered afterwards by a background
 * worker, so a gateway outage can never roll back a gold transaction.
 */
export default function NotificationSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [testTo, setTestTo] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: status, isLoading, isError: statusFailed, error: statusError, refetch: refetchStatus } = useQuery({
    queryKey: ['notifications', 'whatsapp', 'status'],
    queryFn: () => api.get<Status>('/notifications/whatsapp/status'),
    refetchInterval: 60_000,
  });

  const { data: log = [], isLoading: logLoading, isError: logFailed, error: logError, refetch: refetchLog } = useQuery({
    queryKey: ['notifications', 'whatsapp', 'log'],
    queryFn: () => api.get<LogRow[]>('/notifications/whatsapp/log'),
  });

  const drain = useMutation({
    mutationFn: () => api.post<{ sent: number; failed: number; skipped: number }>('/notifications/whatsapp/drain'),
    onSuccess: (result) => {
      setMessage(`ສົ່ງແລ້ວ ${result.sent} · ລົ້ມເຫຼວ ${result.failed} · ຂ້າມ ${result.skipped}`);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'whatsapp'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const test = useMutation({
    mutationFn: () => api.post<{ ok: boolean; error?: string; to: string }>('/notifications/whatsapp/test', { to: testTo }),
    onSuccess: (result) => {
      setMessage(
      result.ok
      ? `ສົ່ງຂໍ້ຄວາມທົດສອບໄປທີ່ ${result.to} ແລ້ວ`
      : `ສົ່ງບໍ່ສຳເລັດ: ${result.error ?? 'ບໍ່ຮູ້ສາເຫດ'}`,
      );
      setError(null);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ສົ່ງບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const health: { lo: string; variant: BadgeProps['variant'] } = !status
    ? { lo: 'ກຳລັງກວດສອບ...', variant: 'secondary' }
    : !status.enabled
      ? { lo: 'ປິດການນຳໃຊ້', variant: 'secondary' }
      : !status.configured
        ? { lo: 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ', variant: 'warning' }
        : !status.reachable
          ? { lo: 'ຕິດຕໍ່ Gateway ບໍ່ໄດ້', variant: 'destructive' }
          : status.live
            ? { lo: 'ພ້ອມສົ່ງ', variant: 'success' }
            // Reachable but not linked: sends WILL fail, so never show green.
            : { lo: 'ຕ້ອງສະແກນ QR', variant: 'warning' };

  const pager = usePagination(log);


  return (
    <div className="space-y-6">
      <PageHead
        title="ການແຈ້ງເຕືອນ WhatsApp"
        subtitle="ຊ່ອງທາງແຈ້ງເຕືອນທີສອງ ນອກເໜືອຈາກກະດິ່ງໃນລະບົບ — ຜ່ານ OpenWA gateway"
        actions={<Badge variant="gold">TOR §10</Badge>}
      />

      <Alert data-fade variant="warning">
        OpenWA ແມ່ນ gateway ທີ່ບໍ່ເປັນທາງການ ແລະ ບໍ່ມີສ່ວນກ່ຽວຂ້ອງກັບ Meta.
        ໃຊ້ສະເພາະການແຈ້ງເຕືອນພາຍໃນໃຫ້ພະນັກງານທີ່ສະໝັກຮັບເທົ່ານັ້ນ —
        ບໍ່ຄວນໃຊ້ສົ່ງຫາລູກຄ້າ ຫຼື ສົ່ງຈຳນວນຫຼາຍ ເພາະບັນຊີອາດຖືກລະງັບ.
      </Alert>

      {message && (
        <Alert role="status" variant="success">
          {message}
        </Alert>
      )}
      {error && (
        <Alert id="wa-error" variant="destructive">
          {error}
        </Alert>
      )}

      {statusFailed && <QueryErrorNotice error={statusError} onRetry={() => void refetchStatus()} />}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ສະຖານະ Gateway</h2>
          <Badge variant={health.variant}>{health.lo}</Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ສະຖານະ Gateway">
          <Table>
            <TableBody>
              <Row labelLo="ເປີດການນຳໃຊ້ (WHATSAPP_ENABLED)"
                value={isLoading ? '—' : status?.enabled ? 'true' : 'false'} />
              <Row labelLo="WAHA_BASE_URL" value={status?.baseUrl ?? '— ຍັງບໍ່ໄດ້ຕັ້ງ —'} />
              <Row labelLo="WAHA_SESSION_ID" value={status?.sessionId ?? '— ຍັງບໍ່ໄດ້ຕັ້ງ —'} />
              <Row labelLo="ລາຍລະອຽດ" value={status?.detail ?? '—'} />
            </TableBody>
          </Table>
        </div>
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          ຕັ້ງຄ່າຢູ່ໄຟລ໌ <span className="font-mono">.env</span> ແລ້ວ restart API.
          ຄ່າ API key ບໍ່ຖືກສະແດງຢູ່ໜ້ານີ້.
        </p>
      </Card>

      <Card data-fade className="rounded-xl p-5">
        <h2 className="mb-4 text-sm font-semibold text-foreground">ທົດສອບການສົ່ງ</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1 space-y-1.5">
            <Label htmlFor="testTo">ເບີ WhatsApp</Label>
            <Input id="testTo" className="num tabular-nums" aria-describedby={error ? 'wa-error' : undefined} inputMode="tel" placeholder="2012345678"
              value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          </div>
          <Button variant="default"
            disabled={!testTo.trim() || test.isPending || !status?.live}
            onClick={() => test.mutate()}>
            {test.isPending ? 'ກຳລັງສົ່ງ...' : 'ສົ່ງຂໍ້ຄວາມທົດສອບ'}
          </Button>
          <Button variant="secondary" disabled={drain.isPending}
            onClick={() => drain.mutate()}>
            {drain.isPending ? 'ກຳລັງສົ່ງຄິວ...' : 'ສົ່ງຄິວທີ່ຄ້າງ'}
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          ຮັບເບີແບບ 8 ຕົວ (2012345678), ມີ 0 ນຳໜ້າ, ຫຼື ແບບເຕັມ (+856...) — ລະບົບຈະແປງໃຫ້ເອງ.
        </p>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ປະຫວັດການສົ່ງ</h2>
          <Badge variant="secondary" className="num tabular-nums text-xs font-normal">{log.length} ລາຍການ</Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ປະຫວັດການສົ່ງ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ເວລາສ້າງ</TableHead>
                <TableHead>ຫົວຂໍ້</TableHead>
                <TableHead>ເບີຮັບ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead className="text-right">ຄັ້ງທີ່ລອງ</TableHead>
                <TableHead>ເວລາສົ່ງ</TableHead>
                <TableHead>ຂໍ້ຜິດພາດ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={7}
                isLoading={logLoading}
                isError={logFailed}
                error={logError}
                isEmpty={log.length === 0}
                emptyText="ຍັງບໍ່ມີການສົ່ງ"
                onRetry={() => void refetchLog()}
              />
              {pager.pageItems.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                  <TableCell className="font-medium">{row.title}</TableCell>
                  <TableCell className="num tabular-nums">{row.whatsappTo ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE[row.whatsappStatus].variant}>
                      {STATUS_BADGE[row.whatsappStatus].lo}
                    </Badge>
                  </TableCell>
                  <TableCell className="num tabular-nums text-right">{row.whatsappAttempts}</TableCell>
                  <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.whatsappSentAt)}</TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-[var(--danger)]" title={row.whatsappError ?? ''}>
                    {row.whatsappError ?? '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}

function Row({ labelLo, value }: { labelLo: string; value: string }) {
  return (
    <TableRow>
      <TableCell className="w-72 font-medium text-foreground">{labelLo}</TableCell>
      <TableCell className="font-mono text-xs text-muted-foreground">{value}</TableCell>
    </TableRow>
  );
}
