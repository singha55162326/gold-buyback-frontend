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

      <Card data-fade className="rounded-xl p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="goldItem">
              ລາຍການຄຳ
            </Label>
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

          <div className="space-y-1.5">
            <Label htmlFor="skuCategory">
              ໝວດຄຳ
            </Label>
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

          <div className="space-y-1.5">
            <Label htmlFor="skuName">
              ຊື່ສິນຄ້າ
            </Label>
            <Input
              id="skuName"
              aria-describedby={error ? 'sku-error' : undefined}
              placeholder="ສາຍແຂນ"
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="weightG">
              ນ້ຳໜັກ (g)
            </Label>
            <NumberInput
              id="weightG"
              className="input num tabular-nums"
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
        <div className="mt-4 grid gap-3 rounded-xl border border-border bg-secondary/50 p-4 sm:grid-cols-2">
          <div>
            <div className="text-xs font-medium text-muted-foreground">
              ບາດຄຳ = ນ້ຳໜັກ / 15
            </div>
            <div className="num tabular-nums mt-0.5 text-lg font-semibold text-foreground">
              {bahtWeight ? formatGrams(bahtWeight, 3) : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-muted-foreground">
              full_sku_name
            </div>
            <div className="mt-0.5 text-lg font-semibold text-[var(--gold-text)]">{fullSkuName ?? '—'}</div>
          </div>
        </div>

        {error && (
          <Alert id="sku-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}

        <div className="mt-4">
          <Button
            variant="default"
            disabled={!canSave || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມ SKU'}
          </Button>
        </div>
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ລາຍການ SKU</h2>
          <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
            {visibleSkus.length === skus.length
              ? `${skus.length} ລາຍການ`
              : `${visibleSkus.length} / ${skus.length} ລາຍການ`}
          </Badge>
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
            <Input className="h-9 w-52 text-xs" type="search" aria-label="ຄົ້ນຫາຊື່ SKU"
              placeholder="ຄົ້ນຫາຊື່ SKU" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            {(filterItemId || filterCategory || search) && (
              <Button type="button" variant="ghost" size="sm" className="h-9 text-primary"
                onClick={() => { setFilterItemId(''); setFilterCategory(''); setSearch(''); }}>
                ລ້າງ
              </Button>
            )}
          </div>
        </div>
        <div tabIndex={0} role="region" aria-label="ລາຍການ SKU">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ຊື່ SKU ເຕັມ</TableHead>
                <TableHead>ລາຍການຄຳ</TableHead>
                <TableHead>ໝວດຄຳ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                <TableHead className="text-right">ບາດຄຳ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
                  <TableRow key={sku.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{sku.code ?? '—'}</TableCell>
                    <TableCell className="font-medium">{sku.fullSkuName}</TableCell>
                    <TableCell className="text-muted-foreground">{sku.goldItem.nameLo}</TableCell>
                    <TableCell>
                      <Badge variant={cat === 'BAR' ? 'gold' : 'secondary'}>
                        {SKU_CATEGORY_LABEL[cat]}
                      </Badge>
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">{formatGrams(sku.weightG, 2)}</TableCell>
                    <TableCell className="num tabular-nums text-right">{formatGrams(sku.bahtWeight, 3)}</TableCell>
                    <TableCell className="text-muted-foreground">{sku.createdBy}</TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openEditSku(sku)}
                          disabled={update.isPending || remove.isPending}
                        >
                          ແກ້ໄຂ
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-[var(--danger-border)] text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                          onClick={() => setDeletingSku(sku)}
                          disabled={remove.isPending}
                        >
                          ລຶບ
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>

      <Dialog
        open={Boolean(editingSku)}
        onClose={() => {
          if (!update.isPending) setEditingSku(null);
        }}
        title="ແກ້ໄຂ SKU"
        size="md"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={update.isPending}
              onClick={() => setEditingSku(null)}
            >
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={!canSaveEdit || update.isPending}
              onClick={() => update.mutate()}
            >
              {update.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </Button>
          </>
        }
      >
        {editingSku && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>ລາຍການຄຳ</Label>
                <div className="flex h-10 select-none items-center rounded-md border border-border bg-secondary/60 px-3 text-sm text-muted-foreground">
                  {editingSku.goldItem.nameLo}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-sku-category">
                  ໝວດຄຳ
                </Label>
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
              <div className="space-y-1.5">
                <Label htmlFor="edit-sku-name">
                  ຊື່ສິນຄ້າ
                </Label>
                <Input
                  id="edit-sku-name"
                  value={editNameLo}
                  onChange={(e) => setEditNameLo(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-sku-weight">
                  ນ້ຳໜັກ (g)
                </Label>
                <NumberInput
                  id="edit-sku-weight"
                  className="input num tabular-nums"
                  decimals={2}
                  value={editWeightG}
                  onValueChange={setEditWeightG}
                />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-secondary/50 p-3 text-xs">
              <span className="text-muted-foreground">full_sku_name: </span>
              <span className="font-semibold text-[var(--gold-text)]">{editFullSkuName ?? '—'}</span>
            </div>
            {editError && (
              <Alert variant="destructive" className="text-xs">
                {editError}
              </Alert>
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
            <Button
              type="button"
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setDeletingSku(null)}
            >
              ຍົກເລີກ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending || !deletingSku}
              onClick={() => deletingSku && remove.mutate(deletingSku.id)}
            >
              {remove.isPending ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນລຶບ'}
            </Button>
          </>
        }
      >
        {deletingSku && (
          <div className="space-y-3 text-sm">
            <p className="text-foreground">ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບ SKU ນີ້?</p>
            <div className="space-y-1.5 rounded-xl border border-border bg-secondary/50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">ລະຫັດ:</span>
                <span className="font-mono font-semibold text-foreground">{deletingSku.code ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">ຊື່ SKU ເຕັມ:</span>
                <span className="font-medium text-foreground">{deletingSku.fullSkuName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">ນ້ຳໜັກ (g):</span>
                <span className="num tabular-nums text-foreground">{formatGrams(deletingSku.weightG, 2)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">ບາດຄຳ:</span>
                <span className="num tabular-nums text-foreground">{formatGrams(deletingSku.bahtWeight, 3)}</span>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
