'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import {
  CatalogRowActions,
  CatalogStatusBadge,
  notifyCatalogDeleteResult,
  type DeleteCatalogResult,
} from '@/components/catalog-row-actions';
import { PageHead } from '@/components/page-head';
import { Pagination, usePagination } from '@/components/pagination';
import { TableStateRow } from '@/components/query-state';
import { useToast } from '@/components/toast';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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

interface BankAccount {
  id: string;
  code: string;
  nameLo: string;
  isActive?: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy?: string;
}

/** TOR §3.7 — Module ລາຍການ Bank. */
export default function BanksPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [nameLo, setNameLo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  const {
    data: rows = [],
    isLoading,
    isError: rowsFailed,
    error: rowsError,
    refetch: refetchRows,
  } = useQuery({
    queryKey: ['catalog', 'bank-accounts', 'admin'],
    queryFn: () => api.get<BankAccount[]>('/catalog/bank-accounts?withActor=true&includeInactive=true'),
  });

  const pager = usePagination(rows);
  const activeCount = useMemo(() => rows.filter((r) => r.isActive !== false).length, [rows]);

  const invalidateBanks = () => {
    void queryClient.invalidateQueries({ queryKey: ['catalog', 'bank-accounts'] });
    void queryClient.invalidateQueries({ queryKey: ['cash', 'bank'] });
  };

  const create = useMutation({
    mutationFn: () => api.post('/finance/banks', { nameLo: nameLo.trim() }),
    onSuccess: () => {
      setNameLo('');
      setError(null);
      toast.success('ບັນທຶກແລ້ວ', 'ເພີ່ມທະນາຄານ');
      invalidateBanks();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບັນທຶກບໍ່ສຳເລັດ', detail);
    },
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { nameLo?: string; isActive?: boolean } }) =>
      api.patch<BankAccount>(`/finance/banks/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      setEditName('');
      if (vars.patch.isActive !== undefined && vars.patch.nameLo === undefined) {
        toast.success(res?.isActive === false ? 'ປິດການນຳໃຊ້ແລ້ວ' : 'ເປີດການນຳໃຊ້ແລ້ວ');
      } else {
        toast.success('ແກ້ໄຂແລ້ວ');
      }
      invalidateBanks();
    },
    onError: (e) => {
      toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ');
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<DeleteCatalogResult>(`/finance/banks/${id}`),
    onSuccess: (res) => {
      setConfirming(null);
      notifyCatalogDeleteResult(toast, res, 'ບັນຊີລະບົບ — ປ່ຽນສະຖານະເປັນປິດການນຳໃຊ້ແລ້ວ');
      invalidateBanks();
    },
    onError: (e) => {
      setConfirming(null);
      toast.error('ລຶບທະນາຄານບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const busy = update.isPending || remove.isPending;

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການ Bank"
        subtitle="ເພີ້ມຊື່ທະນາຄານ — ໃຊ້ໃນ Module Bank, Buyback, ປ່ຽນເປັນເງິນ, ສິນເຊື່ອ ແລະ Order"
        actions={<Badge variant="gold">TOR §3.7</Badge>}
      />

      <Card data-fade className="rounded-xl p-5">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="bank-name">ຊື່ທະນາຄານ</Label>
            <Input
              id="bank-name"
              placeholder="BCEL"
              aria-describedby={error ? 'bank-error' : undefined}
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <Alert id="bank-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}

        <div className="mt-4">
          <Button
            type="button"
            variant="default"
            disabled={!nameLo.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມທະນາຄານ'}
          </Button>
        </div>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ລາຍການທັງໝົດ</h2>
          <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
            ໃຊ້ງານ {activeCount} / {rows.length} ລາຍການ
          </Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ລາຍການ Bank">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>ຊື່ທະນາຄານ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={5}
                isLoading={isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={rows.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const isActive = row.isActive !== false;
                const isThisEditing = editing === row.id;

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{row.code}</TableCell>
                    <TableCell className="font-medium">
                      {isThisEditing ? (
                        <Input
                          className="h-8 text-xs"
                          value={editName}
                          aria-label="ຊື່ທະນາຄານ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <span className={isActive ? undefined : 'text-muted-foreground'}>{row.nameLo}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <CatalogStatusBadge isActive={isActive} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.createdBy ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      <CatalogRowActions
                        id={row.id}
                        label={row.nameLo}
                        isActive={isActive}
                        editing={editing}
                        confirming={confirming}
                        busy={busy}
                        canSave={Boolean(editName.trim())}
                        onToggleActive={() =>
                          update.mutate({ id: row.id, patch: { isActive: !isActive } })
                        }
                        onEdit={() => {
                          setConfirming(null);
                          setEditing(row.id);
                          setEditName(row.nameLo);
                        }}
                        onSave={() =>
                          update.mutate({ id: row.id, patch: { nameLo: editName.trim() } })
                        }
                        onCancel={() => {
                          setEditing(null);
                          setConfirming(null);
                        }}
                        onAskDelete={() => {
                          setEditing(null);
                          setConfirming(row.id);
                        }}
                        onDelete={() => remove.mutate(row.id)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          ທະນາຄານທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກຊຳລະເງິນ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ ຫຼື ບັນຊີລະບົບ
          ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
        </p>
      </Card>
    </div>
  );
}
