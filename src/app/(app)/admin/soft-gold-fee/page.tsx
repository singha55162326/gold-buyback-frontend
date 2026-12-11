'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { NumberInput } from '@/components/number-input';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { formatLak, formatDateTime } from '@/lib/format';
import { AuditView } from '@/components/audit-view';
import { isDecimal } from '@/lib/validate';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface SoftGoldFee {
  id: string;
  value: string;
  effectiveAt: string;
}

interface HistoryRow extends SoftGoldFee {
  updatedBy: string;
}

/** TOR §3.4 — ຈັດການ ຄ່າອ່ອນ. */
export default function SoftGoldFeePage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: current, isError: currentFailedRaw, error: currentError, refetch: refetchCurrent } = useQuery({
    queryKey: ['fees', 'soft-gold'],
    queryFn: () => api.get<SoftGoldFee>('/fees/soft-gold'),
    retry: false,
  });

  const { data: history = [], isLoading: historyLoading, isError: historyFailed, error: historyError, refetch: refetchHistory } = useQuery({
    queryKey: ['fees', 'soft-gold', 'history'],
    queryFn: () => api.get<HistoryRow[]>('/fees/soft-gold/history?limit=30'),
  });

  // 404 means "fee not set yet", not a failure.
  const currentFailed = currentFailedRaw && !(currentError instanceof ApiError && currentError.status === 404);

  const save = useMutation({
    mutationFn: () => api.post('/fees/soft-gold', { value: value.replace(/,/g, '').trim() }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setValue('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['fees', 'soft-gold'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const pager = usePagination(history);

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການ ຄ່າອ່ອນ"
        subtitle="ຄ່າຫັກຕໍ່ຫົວໜ່ວຍສຳລັບຄຳທີ່ນ້ຳໜັກຫຼຸດຈາກເກນ standard (TOR §3.4)"
      />

      <Card data-fade className="rounded-xl p-5">
        <div className="mb-4">
          <div className="text-xs font-medium text-muted-foreground">
            ຄ່າຄຳອ່ອນປັດຈຸບັນ
          </div>
          <div className="num tabular-nums mt-1 text-2xl font-bold text-[var(--gold-text)]">
            {current ? `${formatLak(current.value)} LAK` : '—'}
          </div>
          {currentFailed && (
            <div className="mt-3">
              <QueryErrorNotice error={currentError} onRetry={() => void refetchCurrent()} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-56 flex-1 space-y-1.5">
            <Label htmlFor="value">
              ຄ່າຄຳອ່ອນໃໝ່ (LAK)
            </Label>
            <NumberInput
              id="value"
              className="input num tabular-nums"
              decimals={0}
              placeholder="400,000"
              value={value}
              aria-describedby={error ? 'soft-error' : undefined}
              onValueChange={setValue}
            />
          </div>
          <Button
            variant="default"
            disabled={!isDecimal(value) || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'ກຳລັງບັນທຶກ...' : 'ອັບເດດຄ່າອ່ອນ'}
          </Button>
        </div>

        {error && (
          <Alert id="soft-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ປະຫວັດ</h2>
          <Badge variant="secondary" className="text-xs font-normal">30 ແຖວລ່າສຸດ</Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ປະຫວັດ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ວັນທີ ແລະ ເວລາ</TableHead>
                <TableHead className="text-right">ຄ່າຄຳອ່ອນ</TableHead>
                <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={3}
                isLoading={historyLoading}
                isError={historyFailed}
                error={historyError}
                isEmpty={history.length === 0}
                emptyText="ຍັງບໍ່ມີປະຫວັດ"
                onRetry={() => void refetchHistory()}
                dense
              />
              {pager.pageItems.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.effectiveAt)}</TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">{formatLak(row.value)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.updatedBy}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      <AuditView entity="SoftGoldFeeSnapshot" titleLo="ການປ່ຽນແປງລ່າສຸດ ແລະ Audit Log" />
    </div>
  );
}
