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
        actions={<span className="badge recessed text-gold">TOR §3.7</span>}
      />

      <div data-fade className="card p-5">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="kind">ໝວດ</label>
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
          <div>
            <label className="label" htmlFor="nameLo">ຊື່ລາຍການ</label>
            <input
              id="nameLo"
              className="input"
              placeholder="ເງິນເດືອນ"
              aria-describedby={error ? 'catalog-error' : undefined}
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div id="catalog-error" role="alert" className="notice status-danger mt-3">
            {error}
          </div>
        )}

        <div className="mt-4">
          <button
            type="button"
            className="btn-primary"
            disabled={!canCreate || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມລາຍການ'}
          </button>
        </div>
      </div>

      <div data-fade className="card">
        <div className="card-header flex-wrap gap-2">
          <h2 className="card-title">ລາຍການທັງໝົດ</h2>
          <span className="badge recessed text-xs num">
            ໃຊ້ງານ {activeCount} / {rows.length} ລາຍການ
          </span>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ເພີ້ມລາຍການຮັບຈ່າຍ">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>ຊື່ລາຍການ</th>
                <th>ໝວດ</th>
                <th>ສະຖານະ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={row.id}>
                    <td className="font-mono text-xs text-muted">{row.code}</td>
                    <td className="font-medium">
                      {isThisEditing ? (
                        <input
                          className="input"
                          value={editName}
                          aria-label="ຊື່ລາຍການ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <span className={isActive ? undefined : 'text-muted'}>{row.nameLo}</span>
                      )}
                    </td>
                    <td>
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
                        <span className={isActive ? undefined : 'text-muted'}>
                          {row.kind === 'INCOME' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
                        </span>
                      )}
                    </td>
                    <td>
                      <CatalogStatusBadge isActive={isActive} />
                    </td>
                    <td className="text-muted">{row.createdBy ?? '—'}</td>
                    <td className="text-right">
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ໝວດລາຍຮັບ/ລາຍຈ່າຍທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
          ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
        </p>
      </div>
    </div>
  );
}
