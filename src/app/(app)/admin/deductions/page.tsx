'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { formatLak, formatWeight } from '@/lib/format';
import { AuditView } from '@/components/audit-view';
import { isDecimal, isPercent } from '@/lib/validate';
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

interface Deduction {
  id: string;
  tierCode: string;
  kind: 'PERCENT' | 'AMOUNT';
  value: string;
  tier: { labelLo: string; displayWeightG: string; sortOrder: number };
  /** ຜູ້ບັນທຶກຄ່າທີ່ໃຊ້ຢູ່ປັດຈຸບັນ. */
  createdBy: string;
}

/**
 * TOR §3.2 — ຫັກອອກ (%) ສຳລັບ 1 ບາດ / 2 ສະຫຼຶງ / 1 ສະຫຼຶງ ແລະ
 * ລາຄາລົບອອກ (ກີບ) ສຳລັບ 5, 3, 2, 1 ຫຸນ.
 *
 * These feed straight into the buyback half of the price board, so editing a
 * row here changes every future ລາຄາຊື້ຄືນ without touching the sell prices.
 */
export default function DeductionsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: rows = [], isError: rowsFailed, error: rowsError, refetch: refetchRows } = useQuery({
    queryKey: ['fees', 'deductions'],
    queryFn: () => api.get<Deduction[]>('/fees/buyback-deductions'),
  });

  /**
   * Editing a deduction does not move any price on its own — the board is a
   * snapshot. This re-runs the calculation against the current gold price so
   * the new rule actually takes effect, without anyone retyping the price.
   */
  const refresh = useMutation({
    mutationFn: () => api.post<{ price1Baht: string }>('/pricing/recalculate'),
    onSuccess: (board) => {
      toast.success('ຄຳນວນລາຄາຄືນແລ້ວ', `ລາຄາຂາຍ 1 ບາດ ${formatLak(board.price1Baht)}`);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['pricing'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ຄຳນວນຄືນບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  /**
   * ຫັກອອກເປັນ % ຕ້ອງຢູ່ 0–100 (server ກໍບັງຄັບ); ລາຄາລົບອອກເປັນກີບ ເອົາແຕ່ຕົວເລກ.
   */
  const valueOk = (kind: 'PERCENT' | 'AMOUNT') =>
    kind === 'PERCENT' ? isPercent(value) : isDecimal(value);

  const save = useMutation({
    mutationFn: (row: Deduction) =>
      api.post('/fees/buyback-deductions', {
        tierCode: row.tierCode,
        kind: row.kind,
        value: value.replace(/,/g, '').trim(),
      }),
    onSuccess: () => {
      toast.success('ບັນທຶກແລ້ວ', 'ລາຄາຊື້ຄືນຖືກຄຳນວນຄືນໃຫ້ອັດຕະໂນມັດ');
      setEditing(null);
      setValue('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['fees', 'deductions'] });
      // The server wrote a new price snapshot, so ຈັດການ Products has to
      // re-read rather than show the board from before the edit.
      void queryClient.invalidateQueries({ queryKey: ['pricing'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຄາລົບອອກ & ຫັກອອກ (%)"
        subtitle="ຄ່າຫັກທີ່ໃຊ້ຄິດໄລ່ລາຄາຊື້ຄືນຮູບປະພັນ (TOR §3.2)"
      />

      {error && (
        <Alert id="deduction-error" variant="destructive">
          {error}
        </Alert>
      )}

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ຄ່າຫັກປັດຈຸບັນ</h2>
          <Button variant="secondary" size="sm" disabled={refresh.isPending}
            onClick={() => refresh.mutate()}>
            {refresh.isPending ? 'ກຳລັງຄຳນວນ...' : '↻ Refresh ລາຄາ'}
          </Button>
        </div>
        <p className="border-b border-border bg-secondary/40 px-5 py-3 text-xs text-muted-foreground">
          ແກ້ຄ່າຫັກແລ້ວ <strong className="text-foreground">ລາຄາຊື້ຄືນຢູ່ ຈັດການ Products ຈະປ່ຽນໃຫ້ທັນທີ</strong> —
          ທັງຄ່າຫັກ ແລະ ລາຄາ ເກັບເປັນປະຫວັດແຍກແຖວ ບໍ່ມີການທັບແຖວເກົ່າ.
          ປຸ່ມ Refresh ໃຊ້ເມື່ອຢາກຄຳນວນຄືນໂດຍບໍ່ໄດ້ແກ້ຫຍັງ.
        </p>
        <div tabIndex={0} role="region" aria-label="ຄ່າຫັກປັດຈຸບັນ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ນ້ຳໜັກ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead>ວິທີຫັກ</TableHead>
                <TableHead className="text-right">ຄ່າ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={6}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={false}
                emptyText=""
                onRetry={() => void refetchRows()}
              />
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.tier.labelLo}</TableCell>
                  <TableCell className="num tabular-nums text-right text-muted-foreground">
                    {formatWeight(row.tier.displayWeightG)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.kind === 'PERCENT' ? 'gold' : 'secondary'}>
                      {row.kind === 'PERCENT' ? 'ຫັກອອກ (%)' : 'ລາຄາລົບອອກ (ກີບ)'}
                    </Badge>
                  </TableCell>
                  <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                    {editing === row.id ? (
                      <Input
                        aria-label={`${row.tier.labelLo} — ຄ່າ`}
                        aria-describedby={error ? 'deduction-error' : undefined}
                        className="num tabular-nums ml-auto h-8 w-32 text-right"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        autoFocus
                      />
                    ) : row.kind === 'PERCENT' ? (
                      `${row.value} %`
                    ) : (
                      formatLak(row.value)
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.createdBy}</TableCell>
                  <TableCell className="text-right">
                    {editing === row.id ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => save.mutate(row)}
                          disabled={save.isPending || !valueOk(row.kind)}
                        >
                          ບັນທຶກ
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditing(null)}
                        >
                          ຍົກເລີກ
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditing(row.id);
                          setValue(row.value);
                        }}
                      >
                        ແກ້ໄຂ
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <AuditView entity="BuybackDeductionRule" />

      <p data-fade className="text-sm text-muted-foreground">
        ຕາຕະລາງນີ້ເປັນແບບ append-only — ການແກ້ໄຂຈະສ້າງແຖວໃໝ່ ແລະ ຮັກສາປະຫວັດເກົ່າໄວ້
        ເພື່ອໃຫ້ລາຄາທີ່ຄິດໄລ່ໃນອະດີດຍັງກວດສອບຄືນໄດ້.
      </p>
    </div>
  );
}
