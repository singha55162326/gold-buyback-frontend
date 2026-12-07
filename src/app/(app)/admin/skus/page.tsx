'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dec, GRAMS_PER_BAHT, trimTrailingZeros } from '@kpv/domain';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { NumberInput } from '@/components/number-input';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { formatGrams } from '@/lib/format';

type SkuCategory = 'JEWELRY' | 'BAR';

const SKU_CATEGORY_LABEL: Record<SkuCategory, string> = {
  JEWELRY: 'ຮູບປະພັນ',
  BAR: 'ຄຳແທ່ງ',
};

interface GoldItem {
  id: string;
  code: string;
  nameLo: string;
}

interface Sku {
  id: string;
  /** ລະຫັດ SKU ອັດຕະໂນມັດ. */
  code: string | null;
  category: SkuCategory;
  nameLo: string;
  weightG: string;
  bahtWeight: string;
  fullSkuName: string;
  isActive: boolean;
  goldItem: GoldItem;
  /** ຜູ້ບັນທຶກ SKU ນີ້. */
  createdBy: string;
}

/**
 * ແປງນ້ຳໜັກ (g) ເປັນຫົວໜ່ວຍນ້ຳໜັກຄຳ:
 * - 7.5 g   -> 2ສະຫຼຶງ
 * - 3.75 g  -> 1ສະຫຼຶງ
 * - 1.87 g  (ຫຼື 1.875 g) -> 5ຫຸນ
 * - 1.12 g  (ຫຼື 1.125 g) -> 3ຫຸນ
 * - 0.75 g  -> 2ຫຸນ
 * - 0.37 g  (ຫຼື 0.375 g) -> 1ຫຸນ
 * - 1 g     -> 1ກຼາມ
 * - ອື່ນໆ   -> X ບາດ
 */
function formatSkuWeightUnit(weightG: string): string {
  const d = dec(weightG);
  const n = d.toNumber();

  if (n === 7.5) return '2ສະຫຼຶງ';
  if (n === 3.75) return '1ສະຫຼຶງ';
  if (n === 1.87 || n === 1.875) return '5ຫຸນ';
  if (n === 1.12 || n === 1.125) return '3ຫຸນ';
  if (n === 0.75) return '2ຫຸນ';
  if (n === 0.37 || n === 0.375) return '1ຫຸນ';
  if (n === 1) return '1ກຼາມ';

  const baht = trimTrailingZeros(d.div(GRAMS_PER_BAHT).toDecimalPlaces(2).toFixed());
  return `${baht} ບາດ`;
}

/**
 * Mirrors SkusService.buildFullSkuName on the server so the name previews as
 * the user types. The server still derives the stored name itself — this is a
 * display convenience, never the source of truth.
 */
function previewSkuName(nameLo: string, weightG: string): string | null {
  const raw = weightG.trim();
  if (!nameLo.trim() || !raw || !/^\d+(\.\d+)?$/.test(raw) || Number(raw) <= 0) return null;
  const unit = formatSkuWeightUnit(raw);
  return `${nameLo.trim()} ${unit}`;
}

/** TOR §3.6 — ລະບົບຈັດການ SKU ນ້ຳໜັກຂອງຄຳ. */
export default function SkusPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [goldItemId, setGoldItemId] = useState('');
  const [category, setCategory] = useState<SkuCategory>('JEWELRY');
  const [nameLo, setNameLo] = useState('');
  const [weightG, setWeightG] = useState('');
  const [error, setError] = useState<string | null>(null);
  // ຕົວກອງຂອງ "ລາຍການ SKU" ຂ້າງລຸ່ມ — ແຍກຈາກ goldItemId ຂອງຟອມສ້າງ,
  // ບໍ່ດັ່ງນັ້ນການເລືອກກອງຈະໄປປ່ຽນສິ່ງທີ່ກຳລັງຈະບັນທຶກ.
  const [filterItemId, setFilterItemId] = useState('');
  const [filterCategory, setFilterCategory] = useState<'' | SkuCategory>('');
  const [search, setSearch] = useState('');
  const [deletingSku, setDeletingSku] = useState<Sku | null>(null);
  const [editingSku, setEditingSku] = useState<Sku | null>(null);
  const [editCategory, setEditCategory] = useState<SkuCategory>('JEWELRY');
  const [editNameLo, setEditNameLo] = useState('');
  const [editWeightG, setEditWeightG] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const { data: goldItems = [], isError: goldItemsFailed, error: goldItemsError, refetch: refetchGoldItems } = useQuery({
    queryKey: ['catalog', 'gold-items'],
    queryFn: () => api.get<GoldItem[]>('/catalog/gold-items'),
  });

  const { data: skus = [], isLoading: skusLoading, isError: skusFailed, error: skusError, refetch: refetchSkus } = useQuery({
    queryKey: ['skus'],
    queryFn: () => api.get<Sku[]>('/skus'),
  });

  const create = useMutation({
    mutationFn: () =>
      api.post('/skus', { goldItemId, category, nameLo, weightG: weightG.trim() }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setNameLo('');
      setWeightG('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['skus'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const update = useMutation({
    mutationFn: () =>
      api.patch(`/skus/${editingSku!.id}`, {
        category: editCategory,
        nameLo: editNameLo.trim(),
        weightG: editWeightG.trim(),
      }),
    onSuccess: () => {
      toast.success('ແກ້ໄຂ SKU ສຳເລັດ');
      setEditingSku(null);
      setEditError(null);
      void queryClient.invalidateQueries({ queryKey: ['skus'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ';
      setEditError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/skus/${id}`),
    onSuccess: () => {
      toast.success('ລຶບ SKU ສຳເລັດ');
      setDeletingSku(null);
      void queryClient.invalidateQueries({ queryKey: ['skus'] });
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const fullSkuName = useMemo(() => previewSkuName(nameLo, weightG), [nameLo, weightG]);
  const bahtWeight = useMemo(() => {
    const raw = weightG.trim();
    if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return null;
    return dec(raw).div(GRAMS_PER_BAHT).toDecimalPlaces(3).toFixed();
  }, [weightG]);

  const canSave = Boolean(goldItemId && fullSkuName);
  const editFullSkuName = useMemo(
    () => previewSkuName(editNameLo, editWeightG),
    [editNameLo, editWeightG],
  );
  const canSaveEdit = Boolean(editingSku && editFullSkuName);

  const openEditSku = (sku: Sku) => {
    setEditingSku(sku);
    setEditCategory(sku.category ?? (sku.goldItem.code === 'GOLD_BAR' ? 'BAR' : 'JEWELRY'));
    setEditNameLo(sku.nameLo);
    setEditWeightG(trimTrailingZeros(dec(sku.weightG).toFixed()));
    setEditError(null);
  };

  const visibleSkus = skus.filter(
    (s) =>
      (!filterItemId || s.goldItem.id === filterItemId) &&
      (!filterCategory || (s.category ?? 'JEWELRY') === filterCategory) &&
      (!search.trim() || s.fullSkuName.toLowerCase().includes(search.trim().toLowerCase())),
  );
  const pager = usePagination(visibleSkus);

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການ SKU ນ້ຳໜັກຂອງຄຳ"
        subtitle="ປ້ອນຊື່ສິນຄ້າ ແລະ ນ້ຳໜັກ (g) — ລະບົບຄິດໄລ່ບາດຄຳ ແລະ ຕັ້ງຊື່ SKU ອັດຕະໂນມັດ (TOR §3.6)"
      />

      {goldItemsFailed && (
        <QueryErrorNotice error={goldItemsError} onRetry={() => void refetchGoldItems()} />
      )}

      <div data-fade className="card p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <div>
            <label className="label" htmlFor="goldItem">
              ລາຍການຄຳ
            </label>
            <select
              id="goldItem"
              className="input"
              aria-describedby={error ? 'sku-error' : undefined}
              value={goldItemId}
              onChange={(e) => {
                const id = e.target.value;
                setGoldItemId(id);
                // Default the SKU name and category from the selected item.
                const item = goldItems.find((g) => g.id === id);
                if (item) {
                  if (!nameLo) setNameLo(item.nameLo);
                  setCategory(item.code === 'GOLD_BAR' ? 'BAR' : 'JEWELRY');
                }
              }}
            >
              <option value="">— ເລືອກລາຍການຄຳ —</option>
              {goldItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nameLo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="skuCategory">
              ໝວດຄຳ
            </label>
            <select
              id="skuCategory"
              className="input"
              aria-describedby={error ? 'sku-error' : undefined}
              value={category}
              onChange={(e) => setCategory(e.target.value as SkuCategory)}
            >
              <option value="JEWELRY">{SKU_CATEGORY_LABEL.JEWELRY}</option>
              <option value="BAR">{SKU_CATEGORY_LABEL.BAR}</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="skuName">
              ຊື່ສິນຄ້າ
            </label>
            <input
              id="skuName"
              className="input"
              aria-describedby={error ? 'sku-error' : undefined}
              placeholder="ສາຍແຂນ"
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="weightG">
              ນ້ຳໜັກ (g)
            </label>
            <NumberInput
              id="weightG"
              className="input num"
              aria-describedby={error ? 'sku-error' : undefined}
              decimals={2}
              placeholder="15"
              value={weightG}
              // Weight is entered to 2 decimal places.
              onValueChange={setWeightG}
            />
          </div>
        </div>

        {/* Real-time derivation, exactly as the TOR describes the workflow. */}
        <div className="mt-4 grid gap-3 rounded-xl recessed p-4 sm:grid-cols-2">
          <div>
            <div className="label">
              ບາດຄຳ = ນ້ຳໜັກ / 15
            </div>
            <div className="num mt-0.5 text-lg font-semibold text-fg-strong">
              {bahtWeight ? formatGrams(bahtWeight, 3) : '—'}
            </div>
          </div>
          <div>
            <div className="label">
              full_sku_name
            </div>
            <div className="mt-0.5 text-lg font-semibold text-gold">{fullSkuName ?? '—'}</div>
          </div>
        </div>

        {error && (
          <div id="sku-error" role="alert" className="notice status-danger mt-3">
            {error}
          </div>
        )}

        <div className="mt-4">
          <button
            className="btn-primary"
            disabled={!canSave || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມ SKU'}
          </button>
        </div>
      </div>

      <div data-fade className="card">
        <div className="card-header">
          <h2 className="card-title">ລາຍການ SKU</h2>
          <span className="text-xs text-muted">
            {visibleSkus.length === skus.length
              ? `${skus.length} ລາຍການ`
              : `${visibleSkus.length} / ${skus.length} ລາຍການ`}
          </span>
        </div>
        <div className="filter-bar">
          <div className="filter-dates">
            <span className="filter-select-label">ລາຍການຄຳ</span>
            <select className="filter-date" aria-label="ກອງຕາມລາຍການຄຳ"
              value={filterItemId} onChange={(e) => setFilterItemId(e.target.value)}>
              <option value="">— ທັງໝົດ —</option>
              {goldItems.map((i) => <option key={i.id} value={i.id}>{i.nameLo}</option>)}
            </select>
            <span className="filter-select-label">ໝວດຄຳ</span>
            <select className="filter-date" aria-label="ກອງຕາມໝວດຄຳ"
              value={filterCategory} onChange={(e) => setFilterCategory(e.target.value as '' | SkuCategory)}>
              <option value="">— ທັງໝົດ —</option>
              <option value="JEWELRY">{SKU_CATEGORY_LABEL.JEWELRY}</option>
              <option value="BAR">{SKU_CATEGORY_LABEL.BAR}</option>
            </select>
            <input className="filter-date" type="search" aria-label="ຄົ້ນຫາຊື່ SKU"
              placeholder="ຄົ້ນຫາຊື່ SKU" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            {(filterItemId || filterCategory || search) && (
              <button type="button" className="filter-clear"
                onClick={() => { setFilterItemId(''); setFilterCategory(''); setSearch(''); }}>
                ລ້າງ
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການ SKU">
          <table className="table">
            <thead>
              <tr>
                <th>ລະຫັດ</th>
                <th>ຊື່ SKU ເຕັມ</th>
                <th>ລາຍການຄຳ</th>
                <th>ໝວດຄຳ</th>
                <th className="text-right">ນ້ຳໜັກ (g)</th>
                <th className="text-right">ບາດຄຳ</th>
                <th>ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={8}
                isLoading={skusLoading}
                isError={skusFailed}
                error={skusError}
                isEmpty={visibleSkus.length === 0}
                emptyText={skus.length === 0 ? 'ຍັງບໍ່ມີ SKU' : 'ບໍ່ພົບ SKU ຕາມທີ່ກອງ'}
                onRetry={() => void refetchSkus()}
                dense
              />
              {pager.pageItems.map((sku) => {
                const cat: SkuCategory = sku.category ?? (sku.goldItem.code === 'GOLD_BAR' ? 'BAR' : 'JEWELRY');
                return (
                  <tr key={sku.id}>
                    <td className="font-mono text-xs text-muted">{sku.code ?? '—'}</td>
                    <td className="font-medium">{sku.fullSkuName}</td>
                    <td className="text-muted">{sku.goldItem.nameLo}</td>
                    <td>
                      <span
                        className={`badge text-xs font-semibold ${
                          cat === 'BAR'
                            ? 'border border-[var(--border-active)] bg-[var(--gold-tint)] text-gold'
                            : 'recessed border border-line text-fg'
                        }`}
                      >
                        {SKU_CATEGORY_LABEL[cat]}
                      </span>
                    </td>
                    <td className="num text-right">{formatGrams(sku.weightG, 2)}</td>
                    <td className="num text-right">{formatGrams(sku.bahtWeight, 3)}</td>
                    <td className="text-muted">{sku.createdBy}</td>
                    <td className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => openEditSku(sku)}
                          disabled={update.isPending || remove.isPending}
                        >
                          ແກ້ໄຂ
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => setDeletingSku(sku)}
                          disabled={remove.isPending}
                        >
                          ລຶບ
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </div>

      <Dialog
        open={Boolean(editingSku)}
        onClose={() => {
          if (!update.isPending) setEditingSku(null);
        }}
        title="ແກ້ໄຂ SKU"
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={update.isPending}
              onClick={() => setEditingSku(null)}
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!canSaveEdit || update.isPending}
              onClick={() => update.mutate()}
            >
              {update.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </button>
          </>
        }
      >
        {editingSku && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="label">ລາຍການຄຳ</div>
                <div className="input flex items-center bg-recessed text-muted select-none">
                  {editingSku.goldItem.nameLo}
                </div>
              </div>
              <div>
                <label className="label" htmlFor="edit-sku-category">
                  ໝວດຄຳ
                </label>
                <select
                  id="edit-sku-category"
                  className="input"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as SkuCategory)}
                >
                  <option value="JEWELRY">{SKU_CATEGORY_LABEL.JEWELRY}</option>
                  <option value="BAR">{SKU_CATEGORY_LABEL.BAR}</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="edit-sku-name">
                  ຊື່ສິນຄ້າ
                </label>
                <input
                  id="edit-sku-name"
                  className="input"
                  value={editNameLo}
                  onChange={(e) => setEditNameLo(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="edit-sku-weight">
                  ນ້ຳໜັກ (g)
                </label>
                <NumberInput
                  id="edit-sku-weight"
                  className="input num"
                  decimals={2}
                  value={editWeightG}
                  onValueChange={setEditWeightG}
                />
              </div>
            </div>
            <div className="rounded-xl recessed p-3 text-xs">
              <span className="text-muted">full_sku_name: </span>
              <span className="font-semibold text-gold">{editFullSkuName ?? '—'}</span>
            </div>
            {editError && (
              <div role="alert" className="notice status-danger text-xs">
                {editError}
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(deletingSku)}
        onClose={() => {
          if (!remove.isPending) setDeletingSku(null);
        }}
        title="ຢືນຢັນການລຶບ SKU"
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={remove.isPending}
              onClick={() => setDeletingSku(null)}
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={remove.isPending || !deletingSku}
              onClick={() => deletingSku && remove.mutate(deletingSku.id)}
            >
              {remove.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </button>
          </>
        }
      >
        {deletingSku && (
          <div className="space-y-3 text-sm">
            <p className="text-fg">ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບ SKU ນີ້?</p>
            <div className="rounded-xl border border-line recessed p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ລະຫັດ:</span>
                <span className="font-mono font-semibold text-fg-strong">{deletingSku.code ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ຊື່ SKU ເຕັມ:</span>
                <span className="font-medium text-fg-strong">{deletingSku.fullSkuName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ນ້ຳໜັກ (g):</span>
                <span className="num text-fg-strong">{formatGrams(deletingSku.weightG, 2)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">ບາດຄຳ:</span>
                <span className="num text-fg-strong">{formatGrams(deletingSku.bahtWeight, 3)}</span>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
