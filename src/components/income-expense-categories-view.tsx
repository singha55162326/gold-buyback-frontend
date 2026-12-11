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

type IncomeExpenseKind = 'INCOME' | 'EXPENSE';

interface IncomeExpenseCategory {
  id: string;
  code: string;
  nameLo: string;
  kind: IncomeExpenseKind;
  isActive?: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy?: string;
}

const KIND_OPTIONS: Array<{ value: IncomeExpenseKind; labelLo: string }> = [
  { value: 'INCOME', labelLo: 'ລາຍຮັບ' },
  { value: 'EXPENSE', labelLo: 'ລາຍຈ່າຍ' },
];

/** TOR §3.7 — Module ເພີ້ມລາຍການຮັບຈ່າຍ. */
export function IncomeExpenseCategoriesView() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [kind, setKind] = useState<'' | IncomeExpenseKind>('');
  const [nameLo, setNameLo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<IncomeExpenseKind>('EXPENSE');
  const [editName, setEditName] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  const {
    data: rows = [],
    isLoading,
    isError: rowsFailed,
    error: rowsError,
    refetch: refetchRows,
  } = useQuery({
    queryKey: ['finance', 'ie-categories', 'all'],
    queryFn: () =>
      api.get<IncomeExpenseCategory[]>(
        '/finance/income-expense/categories?withActor=true&includeInactive=true',
      ),
  });

  const pager = usePagination(rows);
  const activeCount = useMemo(() => rows.filter((r) => r.isActive !== false).length, [rows]);

  const invalidateCategories = () => {
    void queryClient.invalidateQueries({ queryKey: ['finance', 'ie-categories'] });
  };

  const create = useMutation({
    mutationFn: () =>
      api.post('/finance/income-expense/categories', {
        kind,
        nameLo: nameLo.trim(),
      }),
    onSuccess: () => {
      setKind('');
      setNameLo('');
      setError(null);
      toast.success('ບັນທຶກແລ້ວ', 'ເພີ່ມລາຍການ');
      invalidateCategories();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບັນທຶກບໍ່ສຳເລັດ', detail);
    },
  });

  const update = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { nameLo?: string; kind?: IncomeExpenseKind; isActive?: boolean };
    }) => api.patch<IncomeExpenseCategory>(`/finance/income-expense/categories/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      setEditName('');
      if (
        vars.patch.isActive !== undefined &&
        vars.patch.nameLo === undefined &&
        vars.patch.kind === undefined
      ) {
        toast.success(res?.isActive === false ? 'ປິດການນຳໃຊ້ແລ້ວ' : 'ເປີດການນຳໃຊ້ແລ້ວ');
      } else {
        toast.success('ແກ້ໄຂແລ້ວ');
      }
      invalidateCategories();
    },
    onError: (e) => {
      toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ');
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      api.delete<DeleteCatalogResult>(`/finance/income-expense/categories/${id}`),
    onSuccess: (res) => {
      setConfirming(null);
      notifyCatalogDeleteResult(toast, res);
      invalidateCategories();
    },
    onError: (e) => {
      setConfirming(null);
      toast.error('ລຶບບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const busy = update.isPending || remove.isPending;
  const canCreate = Boolean(kind && nameLo.trim());

  return (
    <div className="space-y-6">
      <PageHead
        title="ເພີ້ມລາຍການຮັບຈ່າຍ"
        subtitle="ໝວດ ລາຍຮັບ / ລາຍຈ່າຍ ທີ່ໃຊ້ໃນ Module ຈັດການລາຍຮັບລາຍຈ່າຍ"
        actions={<Badge variant="gold">TOR §3.7</Badge>}
      />

      <Card data-fade className="rounded-xl p-5 shadow-xs">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="kind">ໝວດ</Label>
            <select
              id="kind"
              className="input"
              aria-describedby={error ? 'catalog-error' : undefined}
              value={kind}
              onChange={(e) => setKind(e.target.value as '' | IncomeExpenseKind)}
            >
              <option value="">— ເລືອກ —</option>
              {KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.labelLo}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nameLo">ຊື່ລາຍການ</Label>
            <Input
              id="nameLo"
              placeholder="ເງິນເດືອນ"
              aria-describedby={error ? 'catalog-error' : undefined}
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <Alert id="catalog-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}

        <div className="mt-4">
          <Button
            type="button"
            disabled={!canCreate || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມລາຍການ'}
          </Button>
        </div>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
        <div className="card-header flex-wrap gap-2">
          <h2 className="card-title">ລາຍການທັງໝົດ</h2>
          <Badge variant="secondary" className="num text-xs">
            ໃຊ້ງານ {activeCount} / {rows.length} ລາຍການ
          </Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ເພີ້ມລາຍການຮັບຈ່າຍ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead>ຊື່ລາຍການ</TableHead>
                <TableHead>ໝວດ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={6}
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
                          value={editName}
                          aria-label="ຊື່ລາຍການ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <span className={isActive ? undefined : 'text-muted-foreground'}>{row.nameLo}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <select
                          className="input"
                          value={editKind}
                          aria-label="ໝວດ"
                          onChange={(e) => setEditKind(e.target.value as IncomeExpenseKind)}
                        >
                          {KIND_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.labelLo}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge
                          variant={
                            !isActive
                              ? 'secondary'
                              : row.kind === 'INCOME'
                                ? 'success'
                                : 'destructive'
                          }
                        >
                          {row.kind === 'INCOME' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
                        </Badge>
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
                          setEditKind(row.kind);
                        }}
                        onSave={() =>
                          update.mutate({
                            id: row.id,
                            patch: { nameLo: editName.trim(), kind: editKind },
                          })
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
        <p className="border-t border-border bg-secondary/30 px-5 py-3 text-xs text-muted-foreground">
          ໝວດລາຍຮັບ/ລາຍຈ່າຍທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
          ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
        </p>
      </Card>
    </div>
  );
}
