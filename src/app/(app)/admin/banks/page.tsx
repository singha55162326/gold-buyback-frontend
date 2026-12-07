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
        actions={<span className="badge recessed text-gold">TOR §3.7</span>}
      />

      <div data-fade className="card p-5">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="bank-name">ຊື່ທະນາຄານ</label>
            <input
              id="bank-name"
              className="input"
              placeholder="BCEL"
              aria-describedby={error ? 'bank-error' : undefined}
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div id="bank-error" role="alert" className="notice status-danger mt-3">
            {error}
          </div>
        )}

        <div className="mt-4">
          <button
            type="button"
            className="btn-primary"
            disabled={!nameLo.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມທະນາຄານ'}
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
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການ Bank">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>ຊື່ທະນາຄານ</th>
                <th>ສະຖານະ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={row.id}>
                    <td className="font-mono text-xs text-muted">{row.code}</td>
                    <td className="font-medium">
                      {isThisEditing ? (
                        <input
                          className="input"
                          value={editName}
                          aria-label="ຊື່ທະນາຄານ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        <span className={isActive ? undefined : 'text-muted'}>{row.nameLo}</span>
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ທະນາຄານທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກຊຳລະເງິນ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ ຫຼື ບັນຊີລະບົບ
          ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
        </p>
      </div>
    </div>
  );
}
