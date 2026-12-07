'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { Tooltip } from '@/components/tooltip';

interface GoldType {
  id: string;
  code: string;
  nameLo: string;
  isStockType: boolean;
  isActive?: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy: string;
}

interface GoldItem {
  id: string;
  code: string;
  nameLo: string;
  isActive?: boolean;
  createdBy: string;
}

interface DeleteCatalogResult {
  softDeactivated?: boolean;
  usedIn?: string[];
}

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span className={isActive ? 'status-success' : 'badge recessed text-muted'}>
      {isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
    </span>
  );
}

function notifyDeleteResult(toast: ReturnType<typeof useToast>, res?: DeleteCatalogResult) {
  if (res?.softDeactivated) {
    toast.success(
      'ປິດການນຳໃຊ້ແທນການລຶບແລ້ວ',
      res.usedIn?.length
        ? `ຖືກໃຊ້ຢູ່ໃນ ${res.usedIn.join(', ')} — ປ່ຽນສະຖານະເປັນປິດການນຳໃຊ້ແທນ`
        : 'ປ່ຽນສະຖານະເປັນປິດການນຳໃຊ້ແລ້ວ',
    );
    return;
  }
  toast.success('ລຶບແລ້ວ');
}

const iconBtn = '!min-h-[36px] !px-0 h-9 w-9';

function CatalogRowActions({
  id,
  label,
  isActive,
  editing,
  confirming,
  busy,
  canSave,
  onToggleActive,
  onEdit,
  onSave,
  onCancel,
  onAskDelete,
  onDelete,
}: {
  id: string;
  label: string;
  isActive: boolean;
  editing: string | null;
  confirming: string | null;
  busy: boolean;
  canSave: boolean;
  onToggleActive: () => void;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onAskDelete: () => void;
  onDelete: () => void;
}) {
  if (editing === id) {
    return (
      <div className="flex flex-nowrap items-center justify-end gap-1.5">
        <Tooltip content="ບັນທຶກ">
          <button
            type="button"
            className={`btn-primary ${iconBtn}`}
            disabled={busy || !canSave}
            aria-label={`ບັນທຶກ ${label}`}
            onClick={onSave}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </button>
        </Tooltip>
        <Tooltip content="ຍົກເລີກ">
          <button
            type="button"
            className={`btn-secondary ${iconBtn}`}
            aria-label={`ຍົກເລີກ ${label}`}
            onClick={onCancel}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </Tooltip>
      </div>
    );
  }

  if (confirming === id) {
    return (
      <div className="flex flex-nowrap items-center justify-end gap-1.5">
        <Tooltip content="ຢືນຢັນລຶບ (ປິດໃຊ້ງານຖ້າມີປະຫວັດແລ້ວ)">
          <button
            type="button"
            className={`btn-danger ${iconBtn}`}
            disabled={busy}
            aria-label={`ຢືນຢັນລຶບ ${label}`}
            onClick={onDelete}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </button>
        </Tooltip>
        <Tooltip content="ຍົກເລີກ">
          <button
            type="button"
            className={`btn-secondary ${iconBtn}`}
            aria-label={`ຍົກເລີກ ${label}`}
            onClick={onCancel}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="flex flex-nowrap items-center justify-end gap-1">
      <Tooltip content={isActive ? 'ປິດການນຳໃຊ້ (Active = false)' : 'ເປີດການນຳໃຊ້ (Active = true)'}>
        <button
          type="button"
          role="switch"
          aria-checked={isActive}
          className={`btn-ghost ${iconBtn} ${isActive ? 'text-success' : 'text-muted'}`}
          disabled={busy}
          aria-label={`${isActive ? 'ປິດການນຳໃຊ້' : 'ເປີດການນຳໃຊ້'} ${label}`}
          onClick={onToggleActive}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="6" width="20" height="12" rx="6" />
            <circle cx={isActive ? 16 : 8} cy="12" r="3" fill="currentColor" stroke="none" />
          </svg>
        </button>
      </Tooltip>
      <Tooltip content="ແກ້ໄຂ">
        <button
          type="button"
          className={`btn-ghost ${iconBtn}`}
          disabled={busy}
          aria-label={`ແກ້ໄຂ ${label}`}
          onClick={onEdit}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            <path d="m15 5 4 4" />
          </svg>
        </button>
      </Tooltip>
      <Tooltip content="ລຶບລາຍການ">
        <button
          type="button"
          className={`btn-ghost ${iconBtn} text-danger`}
          disabled={busy}
          aria-label={`ລຶບ ${label}`}
          onClick={onAskDelete}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18" />
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            <line x1="10" x2="10" y1="11" y2="17" />
            <line x1="14" x2="14" y1="11" y2="17" />
          </svg>
        </button>
      </Tooltip>
    </div>
  );
}

/** TOR §3.5 — Module ປະເພດຄຳ ແລະ Module ລາຍການຄຳ. */
export default function GoldTypesPage() {

  return (
    <div className="space-y-6">
      <PageHead
        title="ປະເພດຄຳ & ລາຍການຄຳ"
        subtitle="ຂໍ້ມູນຫຼັກທີ່ໃຊ້ໃນ Buyback, ປ່ຽນເປັນເງິນ, ສິນເຊື່ອ ແລະ ສາງຄຳ (TOR §3.5)"
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <GoldTypePanel />
        <GoldItemPanel />
      </div>
    </div>
  );
}

function GoldTypePanel() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [nameLo, setNameLo] = useState('');
  const [isStockType, setIsStockType] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: rows = [], isError: rowsFailed, error: rowsError, refetch: refetchRows } = useQuery({
    queryKey: ['catalog', 'gold-types', 'admin'],
    queryFn: () => api.get<GoldType[]>('/catalog/gold-types?withActor=true&includeInactive=true'),
  });

  const pager = usePagination(rows);
  const activeCount = useMemo(() => rows.filter((r) => r.isActive !== false).length, [rows]);

  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editStockType, setEditStockType] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { nameLo?: string; isStockType?: boolean; isActive?: boolean };
    }) => api.patch<GoldType>(`/catalog/gold-types/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      if (vars.patch.isActive !== undefined && vars.patch.nameLo === undefined && vars.patch.isStockType === undefined) {
        toast.success(res?.isActive === false ? 'ປິດການນຳໃຊ້ແລ້ວ' : 'ເປີດການນຳໃຊ້ແລ້ວ');
      } else if (vars.patch.isStockType !== undefined && vars.patch.nameLo === undefined && vars.patch.isActive === undefined) {
        toast.success(res?.isStockType ? 'ເປີດໃຊ້ໃນສາງຄຳເກົ່າແລ້ວ' : 'ປິດໃຊ້ໃນສາງຄຳເກົ່າແລ້ວ');
      } else {
        toast.success('ແກ້ໄຂແລ້ວ');
      }
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-types'] });
    },
    onError: (e) => toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<DeleteCatalogResult>(`/catalog/gold-types/${id}`),
    onSuccess: (res) => {
      setConfirming(null);
      notifyDeleteResult(toast, res);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-types'] });
    },
    onError: (e) => {
      // The server names what is still using the row; show it in full.
      setConfirming(null);
      toast.error('ລຶບປະເພດຄຳບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });


  const create = useMutation({
    // ລະຫັດອອກອັດຕະໂນມັດຈາກ server.
    mutationFn: () => api.post('/catalog/gold-types', { nameLo, isStockType }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setNameLo('');
      setIsStockType(false);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-types'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  return (
    <div data-fade className="card">
      <div className="card-header flex-wrap gap-2">
        <h2 className="card-title">ປະເພດຄຳ</h2>
        <span className="badge recessed text-xs num">
          ໃຊ້ງານ {activeCount} / {rows.length} ລາຍການ
        </span>
      </div>

      <div className="space-y-3 border-b border-line p-5">
        <div className="grid gap-3">
          <div>
            <label className="label" htmlFor="gt-name">ຊື່ປະເພດຄຳ</label>
            <input id="gt-name" className="input" aria-describedby={error ? 'gt-error' : undefined} placeholder="ຄຳດີ" value={nameLo}
              onChange={(e) => setNameLo(e.target.value)} />
          </div>
        </div>
        <label className="flex min-h-[42px] items-center gap-2 text-sm text-fg">
          <input type="checkbox" className="h-4 w-4 accent-[var(--gold)]" checked={isStockType}
            onChange={(e) => setIsStockType(e.target.checked)} />
          ໃຊ້ເປັນໝວດຂອງ Stock (OLD)
        </label>
        {error && <div id="gt-error" role="alert" className="notice status-danger">{error}</div>}
        <button className="btn-primary" disabled={!nameLo || create.isPending}
          onClick={() => create.mutate()}>
          {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມປະເພດຄຳ'}
        </button>
      </div>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະເພດຄຳ">
        <table className="table">
          <thead>
            <tr>
              <th>ລະຫັດ</th>
              <th>ຊື່ປະເພດຄຳ</th>
              <th>ສາງຄຳເກົ່າ</th>
              <th>ສະຖານະ</th>
              <th>ຜູ້ບັນທຶກ</th>
              <th className="text-right">ຈັດການ</th>
            </tr>
          </thead>
          <tbody>
            <TableStateRow
              colSpan={6}
              isError={rowsFailed}
              error={rowsError}
              isEmpty={false}
              emptyText=""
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
                      <input className="input" value={editName} aria-label="ຊື່ປະເພດຄຳ"
                        onChange={(e) => setEditName(e.target.value)} />
                    ) : (
                      <span className={isActive ? undefined : 'text-muted'}>{row.nameLo}</span>
                    )}
                  </td>
                  <td>
                    {isThisEditing ? (
                      <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-fg">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--gold)]"
                          aria-label={`ໃຊ້ເປັນໝວດສາງຄຳເກົ່າ ${row.nameLo}`}
                          checked={editStockType}
                          onChange={(e) => setEditStockType(e.target.checked)}
                        />
                        <span>{editStockType ? 'ແມ່ນ' : 'ບໍ່'}</span>
                      </label>
                    ) : (
                      <Tooltip
                        content={
                          row.isStockType
                            ? 'ປິດການໃຊ້ເປັນໝວດຂອງ Stock (OLD)'
                            : 'ເປີດໃຊ້ເປັນໝວດຂອງ Stock (OLD)'
                        }
                      >
                        <button
                          type="button"
                          disabled={update.isPending || remove.isPending}
                          aria-pressed={row.isStockType}
                          aria-label={`ປ່ຽນສະຖານະສາງຄຳເກົ່າ ${row.nameLo}`}
                          className={`cursor-pointer whitespace-nowrap transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 ${
                            row.isStockType ? 'status-approved' : 'badge recessed text-muted'
                          }`}
                          onClick={() =>
                            update.mutate({ id: row.id, patch: { isStockType: !row.isStockType } })
                          }
                        >
                          {row.isStockType ? 'ແມ່ນ' : '—'}
                        </button>
                      </Tooltip>
                    )}
                  </td>
                  <td>
                    <StatusBadge isActive={isActive} />
                  </td>
                  <td className="text-muted">{row.createdBy}</td>
                  <td className="text-right">
                    <CatalogRowActions
                      id={row.id}
                      label={row.nameLo}
                      isActive={isActive}
                      editing={editing}
                      confirming={confirming}
                      busy={update.isPending || remove.isPending}
                      canSave={Boolean(editName.trim())}
                      onToggleActive={() =>
                        update.mutate({ id: row.id, patch: { isActive: !isActive } })
                      }
                      onEdit={() => {
                        setConfirming(null);
                        setEditing(row.id);
                        setEditName(row.nameLo);
                        setEditStockType(row.isStockType);
                      }}
                      onSave={() =>
                        update.mutate({
                          id: row.id,
                          patch: { nameLo: editName, isStockType: editStockType },
                        })
                      }
                      onCancel={() => { setEditing(null); setConfirming(null); }}
                      onAskDelete={() => { setEditing(null); setConfirming(row.id); }}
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
        ປະເພດຄຳທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນລາຍການເລືອກ ແລະ ສາງຄຳເກົ່າ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
        ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
      </p>
    </div>
  );
}

function GoldItemPanel() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [nameLo, setNameLo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: rows = [], isError: rowsFailed, error: rowsError, refetch: refetchRows } = useQuery({
    queryKey: ['catalog', 'gold-items', 'admin'],
    queryFn: () => api.get<GoldItem[]>('/catalog/gold-items?withActor=true&includeInactive=true'),
  });

  const itemPager = usePagination(rows);
  const activeCount = useMemo(() => rows.filter((r) => r.isActive !== false).length, [rows]);

  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { nameLo?: string; isActive?: boolean } }) =>
      api.patch<GoldItem>(`/catalog/gold-items/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      if (vars.patch.isActive !== undefined && vars.patch.nameLo === undefined) {
        toast.success(res?.isActive === false ? 'ປິດການນຳໃຊ້ແລ້ວ' : 'ເປີດການນຳໃຊ້ແລ້ວ');
      } else {
        toast.success('ແກ້ໄຂແລ້ວ');
      }
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-items'] });
    },
    onError: (e) => toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<DeleteCatalogResult>(`/catalog/gold-items/${id}`),
    onSuccess: (res) => {
      setConfirming(null);
      notifyDeleteResult(toast, res);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-items'] });
    },
    onError: (e) => {
      // The server names what is still using the row; show it in full.
      setConfirming(null);
      toast.error('ລຶບລາຍການຄຳບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });


  const create = useMutation({
    // ລະຫັດອອກອັດຕະໂນມັດຈາກ server.
    mutationFn: () => api.post('/catalog/gold-items', { nameLo }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setNameLo('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'gold-items'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  return (
    <div data-fade className="card">
      <div className="card-header flex-wrap gap-2">
        <h2 className="card-title">ລາຍການຄຳ</h2>
        <span className="badge recessed text-xs num">
          ໃຊ້ງານ {activeCount} / {rows.length} ລາຍການ
        </span>
      </div>

      <div className="space-y-3 border-b border-line p-5">
        <div className="grid gap-3">
          <div>
            <label className="label" htmlFor="gi-name">ຊື່ລາຍການຄຳ</label>
            <input id="gi-name" className="input" aria-describedby={error ? 'gi-error' : undefined} placeholder="ສາຍແຂນ" value={nameLo}
              onChange={(e) => setNameLo(e.target.value)} />
          </div>
        </div>
        {error && <div id="gi-error" role="alert" className="notice status-danger">{error}</div>}
        <button className="btn-primary" disabled={!nameLo || create.isPending}
          onClick={() => create.mutate()}>
          {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມລາຍການຄຳ'}
        </button>
      </div>

      <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການຄຳ">
        <table className="table">
          <thead>
            <tr>
              <th>ລະຫັດ</th>
              <th>ຊື່ລາຍການຄຳ</th>
              <th>ສະຖານະ</th>
              <th>ຜູ້ບັນທຶກ</th>
              <th className="text-right">ຈັດການ</th>
            </tr>
          </thead>
          <tbody>
            <TableStateRow
              colSpan={5}
              isError={rowsFailed}
              error={rowsError}
              isEmpty={false}
              emptyText=""
              onRetry={() => void refetchRows()}
            />
            {itemPager.pageItems.map((row) => {
              const isActive = row.isActive !== false;
              const isThisEditing = editing === row.id;

              return (
                <tr key={row.id}>
                  <td className="font-mono text-xs text-muted">{row.code}</td>
                  <td className="font-medium">
                    {isThisEditing ? (
                      <input className="input" value={editName} aria-label="ຊື່ລາຍການຄຳ"
                        onChange={(e) => setEditName(e.target.value)} />
                    ) : (
                      <span className={isActive ? undefined : 'text-muted'}>{row.nameLo}</span>
                    )}
                  </td>
                  <td>
                    <StatusBadge isActive={isActive} />
                  </td>
                  <td className="text-muted">{row.createdBy}</td>
                  <td className="text-right">
                    <CatalogRowActions
                      id={row.id}
                      label={row.nameLo}
                      isActive={isActive}
                      editing={editing}
                      confirming={confirming}
                      busy={update.isPending || remove.isPending}
                      canSave={Boolean(editName.trim())}
                      onToggleActive={() =>
                        update.mutate({ id: row.id, patch: { isActive: !isActive } })
                      }
                      onEdit={() => { setConfirming(null); setEditing(row.id); setEditName(row.nameLo); }}
                      onSave={() => update.mutate({ id: row.id, patch: { nameLo: editName } })}
                      onCancel={() => { setEditing(null); setConfirming(null); }}
                      onAskDelete={() => { setEditing(null); setConfirming(row.id); }}
                      onDelete={() => remove.mutate(row.id)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination {...itemPager} />
      <p className="border-t border-line px-5 py-3 text-xs text-muted">
        ລາຍການຄຳທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນ dropdown ເລືອກສິນຄ້າ. ລາຍການທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
        ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
      </p>
    </div>
  );
}
