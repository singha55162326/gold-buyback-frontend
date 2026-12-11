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

type ApArSideOption = 'AP' | 'AR' | 'AP_AR';

interface ApArCashCategory {
  id: string;
  code: string;
  nameLo: string;
  side: 'AP' | 'AR' | null;
  isActive?: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy?: string;
}

const SIDE_OPTIONS: Array<{ value: ApArSideOption; labelLo: string }> = [
  { value: 'AP', labelLo: 'AP ເທົ່ານັ້ນ' },
  { value: 'AR', labelLo: 'AR ເທົ່ານັ້ນ' },
  { value: 'AP_AR', labelLo: 'AP-AR (ທັງສອງ)' },
];

/** TOR §9.1 — Module ລາຍການ AP-AR (Cash). */
export default function ApArCategoriesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [nameLo, setNameLo] = useState('');
  const [side, setSide] = useState<'' | ApArSideOption>('');
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSide, setEditSide] = useState<ApArSideOption>('AP_AR');
  const [confirming, setConfirming] = useState<string | null>(null);

  const {
    data: rows = [],
    isLoading,
    isError: rowsFailed,
    error: rowsError,
    refetch: refetchRows,
  } = useQuery({
    queryKey: ['finance', 'ap-ar-categories', 'all'],
    queryFn: () =>
      api.get<ApArCashCategory[]>(
        '/finance/ap-ar/categories?withActor=true&includeInactive=true',
      ),
  });

  const pager = usePagination(rows);
  const activeCount = useMemo(() => rows.filter((r) => r.isActive !== false).length, [rows]);

  const invalidateCategories = () => {
    void queryClient.invalidateQueries({ queryKey: ['finance', 'ap-ar-categories'] });
  };

  const create = useMutation({
    mutationFn: () =>
      api.post('/finance/ap-ar/categories', {
        nameLo: nameLo.trim(),
        ...(side ? { side } : {}),
      }),
    onSuccess: () => {
      setNameLo('');
      setSide('');
      setError(null);
      toast.success('ບັນທຶກແລ້ວ', 'ເພີ່ມປະເພດລາຍການ');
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
      patch: { nameLo?: string; side?: ApArSideOption; isActive?: boolean };
    }) => api.patch<ApArCashCategory>(`/finance/ap-ar/categories/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      setEditName('');
      if (
        vars.patch.isActive !== undefined &&
        vars.patch.nameLo === undefined &&
        vars.patch.side === undefined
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
      api.delete<DeleteCatalogResult>(`/finance/ap-ar/categories/${id}`),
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

  return (
    <div className="space-y-6">
      <PageHead
        title="ລາຍການ AP-AR (Cash)"
        subtitle="ປະເພດລາຍການທີ່ໃຊ້ຕອນເພີ່ມ AP (Cash) ແລະ AR (Cash)"
        actions={<Badge variant="gold">TOR §9.1</Badge>}
      />

      <Card data-fade className="rounded-xl p-5">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="nameLo">ຊື່ປະເພດລາຍການ</Label>
            <Input
              id="nameLo"
              placeholder="ຄ່າແຮງຊ່າງ"
              aria-describedby={error ? 'catalog-error' : undefined}
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="side">
              ດ້ານ
              <span className="ml-1 text-xs text-muted-foreground">(ບໍ່ບັງຄັບ)</span>
            </Label>
            <select
              id="side"
              className="input"
              aria-describedby={error ? 'catalog-error' : undefined}
              value={side}
              onChange={(e) => setSide(e.target.value as '' | ApArSideOption)}
            >
              <option value="">— ເລືອກ —</option>
              {SIDE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.labelLo}
                </option>
              ))}
            </select>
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
            variant="default"
            disabled={!nameLo.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມປະເພດລາຍການ'}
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
        <div tabIndex={0} role="region" aria-label="ລາຍການ AP-AR (Cash)">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>ຊື່ປະເພດລາຍການ</TableHead>
                <TableHead>ດ້ານ</TableHead>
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
                          className="h-8 text-xs"
                          value={editName}
                          aria-label="ຊື່ປະເພດລາຍການ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <span className={isActive ? undefined : 'text-muted-foreground'}>{row.nameLo}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <select
                          className="input h-8 py-0 text-xs"
                          value={editSide}
                          aria-label="ດ້ານ"
                          onChange={(e) => setEditSide(e.target.value as ApArSideOption)}
                        >
                          {SIDE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.labelLo}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge variant={row.side === 'AP' ? 'destructive' : row.side === 'AR' ? 'success' : 'secondary'}>
                          {row.side ? String(row.side) : 'ທັງສອງ'}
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
                          setEditSide(row.side ?? 'AP_AR');
                        }}
                        onSave={() =>
                          update.mutate({
                            id: row.id,
                            patch: { nameLo: editName.trim(), side: editSide },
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
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          ປະເພດລາຍການທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກ AP / AR (Cash). ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
          ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
        </p>
      </Card>
    </div>
  );
}
