'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { Tooltip } from '@/components/tooltip';
import { FilterCombobox, type FilterComboboxOption } from '@/components/filter-combobox';
import { formatDateTime, formatInt, formatWeight } from '@/lib/format';
import { statusClass } from '@/lib/status';
import { canPickDates, isValidRange, rangeProblem } from '@/components/date-range';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type CabinetTab = 'LIST' | 'HISTORY';
type HistorySource = '' | 'EXCHANGE' | 'CREDIT' | 'STOCK';
type ActiveFilter = '' | 'ACTIVE' | 'INACTIVE';

interface Cabinet {
  id: string;
  code: string;
  nameLo: string;
  isActive?: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy?: string;
}

interface DeleteCatalogResult {
  softDeactivated?: boolean;
  usedIn?: string[];
}

interface CabinetHistoryRow {
  id: string;
  source: 'EXCHANGE' | 'CREDIT' | 'STOCK';
  sourceLabelLo: string;
  docCode: string;
  status: string;
  createdAt: string;
  cabinet: {
    id: string;
    code: string;
    nameLo: string;
    isActive: boolean;
  };
  itemName: string;
  unitWeightG: string;
  quantity: number;
  totalWeightG: string;
  customerPhone: string | null;
  customerName: string | null;
}

interface CabinetHistoryResponse {
  rows: CabinetHistoryRow[];
  total: number;
  totalWeightG: string;
  totalQuantity: number;
}

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'ຮ່າງ',
  PENDING: 'ລໍຖ້າອະນຸມັດ',
  APPROVED: 'ອະນຸມັດແລ້ວ',
  COMPLETED: 'ສຳເລັດ',
  REJECTED: 'ປະຕິເສດ',
  CANCELLED: 'ຍົກເລີກ',
};

const SOURCE_BADGE_VARIANT: Record<CabinetHistoryRow['source'], BadgeProps['variant']> = {
  EXCHANGE: 'info',
  CREDIT: 'warning',
  STOCK: 'secondary',
};

const ACTIVE_FILTER_OPTIONS: FilterComboboxOption[] = [
  { value: 'ACTIVE', label: 'ໃຊ້ງານຢູ່' },
  { value: 'INACTIVE', label: 'ປິດການນຳໃຊ້' },
];

const SOURCE_FILTER_OPTIONS: FilterComboboxOption[] = [
  { value: 'EXCHANGE', label: 'ປ່ຽນເປັນເງິນ / ປ່ຽນຟຣີ' },
  { value: 'CREDIT', label: 'ສິນເຊື່ອ' },
  { value: 'STOCK', label: 'ສາງຄຳ' },
];

const STATUS_FILTER_OPTIONS: FilterComboboxOption[] = [
  { value: 'PENDING', label: 'ລໍຖ້າອະນຸມັດ' },
  { value: 'APPROVED', label: 'ອະນຸມັດແລ້ວ' },
  { value: 'COMPLETED', label: 'ສຳເລັດ' },
  { value: 'REJECTED', label: 'ປະຕິເສດ' },
  { value: 'CANCELLED', label: 'ຍົກເລີກ' },
];

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge variant={isActive ? 'success' : 'secondary'}>
      {isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
    </Badge>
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

function CabinetRowActions({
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

/** TOR §3.7 — Module ຕູ້ເຄື່ອງ. */
export default function CabinetsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<CabinetTab>('LIST');

  // Create & edit cabinet states
  const [nameLo, setNameLo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  // All-cabinets history filter states
  const [filterCabinetId, setFilterCabinetId] = useState('');
  const [filterSource, setFilterSource] = useState<HistorySource>('');
  const [filterStatus, setFilterStatus] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const ranged = Boolean(fromDate && toDate);

  const {
    data: cabinets = [],
    isLoading: cabinetsLoading,
    isError: cabinetsFailed,
    error: cabinetsError,
    refetch: refetchCabinets,
  } = useQuery({
    queryKey: ['catalog', 'cabinets', 'admin'],
    queryFn: () => api.get<Cabinet[]>('/catalog/cabinets?withActor=true&includeInactive=true'),
  });

  const historyQueryPath = useMemo(() => {
    const params = new URLSearchParams();
    if (filterCabinetId) params.set('cabinetId', filterCabinetId);
    if (filterSource) params.set('source', filterSource);
    if (filterStatus) params.set('status', filterStatus);
    if (ranged) {
      params.set('from_date', fromDate);
      params.set('to_date', toDate);
    }
    const qs = params.toString();
    return qs ? `/catalog/cabinets/history?${qs}` : '/catalog/cabinets/history';
  }, [filterCabinetId, filterSource, filterStatus, ranged, fromDate, toDate]);

  const {
    data: historyData,
    isLoading: historyLoading,
    isError: historyFailed,
    error: historyError,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['catalog', 'cabinets', 'history', filterCabinetId, filterSource, filterStatus, fromDate, toDate],
    queryFn: () => api.get<CabinetHistoryResponse>(historyQueryPath),
  });

  const activeCount = useMemo(
    () => cabinets.filter((c) => c.isActive !== false).length,
    [cabinets],
  );

  const cabinetFilterOptions = useMemo<FilterComboboxOption[]>(
    () =>
      cabinets.map((c) => ({
        value: c.id,
        label: c.nameLo,
        meta: c.code,
        badge: c.isActive === false ? 'ປິດການນຳໃຊ້' : undefined,
        muted: c.isActive === false,
      })),
    [cabinets],
  );

  const filteredCabinets = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return cabinets.filter((c) => {
      const isActive = c.isActive !== false;
      if (activeFilter === 'ACTIVE' && !isActive) return false;
      if (activeFilter === 'INACTIVE' && isActive) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.nameLo.toLowerCase().includes(q) ||
        (c.createdBy ?? '').toLowerCase().includes(q)
      );
    });
  }, [cabinets, listSearch, activeFilter]);

  const pager = usePagination(filteredCabinets);
  const { setPage: setListPage } = pager;

  useEffect(() => {
    setListPage(1);
  }, [listSearch, activeFilter, setListPage]);

  const filteredHistoryRows = useMemo(() => {
    const rows = historyData?.rows ?? [];
    const q = historySearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.docCode.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        r.cabinet.nameLo.toLowerCase().includes(q) ||
        r.cabinet.code.toLowerCase().includes(q) ||
        r.sourceLabelLo.toLowerCase().includes(q) ||
        (r.customerPhone ?? '').toLowerCase().includes(q) ||
        (r.customerName ?? '').toLowerCase().includes(q),
    );
  }, [historyData, historySearch]);

  const historyTotals = useMemo(() => {
    let totalWeightG = 0;
    let totalQuantity = 0;
    for (const r of filteredHistoryRows) {
      totalWeightG += Number(r.totalWeightG) || 0;
      totalQuantity += r.quantity || 0;
    }
    return {
      totalWeightG: totalWeightG.toFixed(4),
      totalQuantity,
    };
  }, [filteredHistoryRows]);

  const historyPager = usePagination(filteredHistoryRows, 50);
  const { setPage: setHistoryPage } = historyPager;

  useEffect(() => {
    setHistoryPage(1);
  }, [filterCabinetId, filterSource, filterStatus, fromDate, toDate, historySearch, setHistoryPage]);

  const create = useMutation({
    // ລະຫັດອອກອັດຕະໂນມັດຈາກ server.
    mutationFn: () => api.post('/catalog/cabinets', { nameLo }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setNameLo('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'cabinets'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { nameLo?: string; isActive?: boolean } }) =>
      api.patch<Cabinet>(`/catalog/cabinets/${id}`, patch),
    onSuccess: (res, vars) => {
      setEditing(null);
      if (vars.patch.isActive !== undefined && vars.patch.nameLo === undefined) {
        toast.success(res?.isActive === false ? 'ປິດການນຳໃຊ້ແລ້ວ' : 'ເປີດການນຳໃຊ້ແລ້ວ');
      } else {
        toast.success('ແກ້ໄຂແລ້ວ');
      }
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'cabinets'] });
    },
    onError: (e) => toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<DeleteCatalogResult>(`/catalog/cabinets/${id}`),
    onSuccess: (res) => {
      setConfirming(null);
      notifyDeleteResult(toast, res);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'cabinets'] });
    },
    onError: (e) => {
      setConfirming(null);
      toast.error('ລຶບຕູ້ເຄື່ອງບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const hasHistoryFilters = Boolean(
    filterCabinetId || filterSource || filterStatus || historySearch.trim() || ranged || draftFrom || draftTo,
  );

  const clearHistoryFilters = () => {
    setFilterCabinetId('');
    setFilterSource('');
    setFilterStatus('');
    setHistorySearch('');
    setDraftFrom('');
    setDraftTo('');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການ ຕູ້ເຄື່ອງ"
        subtitle="ຕູ້ວາງສະແດງຄຳ — ຈັດການຕູ້ເຄື່ອງ ແລະ ຕິດຕາມປະຫວັດລາຍການທຸກຕູ້ (TOR §3.7)"
      />

      {/* Tab switcher between Cabinet list and All-cabinets history */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as CabinetTab)}
        >
          <TabsList aria-label="ມຸມມອງ ຕູ້ເຄື່ອງ">
            <TabsTrigger id="tab-cabinets-list" value="LIST">
              <span>ລາຍການຕູ້ເຄື່ອງ</span>
              <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[10px] tabular-nums">
                {formatInt(cabinets.length)}
              </Badge>
            </TabsTrigger>
            <TabsTrigger id="tab-cabinets-history" value="HISTORY">
              <span>ປະຫວັດທຸກຕູ້</span>
              <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[10px] tabular-nums">
                {formatInt(historyData?.total ?? 0)}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {activeTab === 'LIST' ? (
          <div className="num tabular-nums flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>
              ໃຊ້ງານຢູ່{' '}
              <strong className="font-semibold text-foreground">{formatInt(activeCount)}</strong>{' '}
              / {formatInt(cabinets.length)} ຕູ້
            </span>
          </div>
        ) : (
          <div className="num tabular-nums flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>
              ສະແດງ{' '}
              <strong className="font-semibold text-foreground">
                {formatInt(filteredHistoryRows.length)}
              </strong>{' '}
              ລາຍການ
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ລວມ{' '}
              <strong className="font-semibold text-[var(--gold-text)]">
                {formatWeight(historyTotals.totalWeightG)} g
              </strong>
            </span>
          </div>
        )}
      </div>

      {activeTab === 'LIST' ? (
        <div
          id="panel-cabinets-list"
          role="tabpanel"
          aria-labelledby="tab-cabinets-list"
          className="space-y-6"
        >
          <Card data-fade className="rounded-xl p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cab-name">ຊື່ຕູ້ເຄື່ອງ</Label>
                <Input
                  id="cab-name"
                  aria-describedby={error ? 'cab-error' : undefined}
                  placeholder="ຕູ້ເຄື່ອງ 03"
                  value={nameLo}
                  onChange={(e) => setNameLo(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="default"
                  disabled={!nameLo.trim() || create.isPending}
                  onClick={() => create.mutate()}
                >
                  {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມຕູ້ເຄື່ອງ'}
                </Button>
              </div>
            </div>
            {error && <Alert id="cab-error" variant="destructive" className="mt-3">{error}</Alert>}
          </Card>

          <Card data-fade className="overflow-hidden rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">ລາຍການຕູ້ເຄື່ອງ</h2>
                <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
                  ໃຊ້ງານ {activeCount} / {cabinets.length} ຕູ້
                </Badge>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <FilterCombobox
                  ariaLabel="ກອງຕາມສະຖານະຕູ້"
                  headerLabel="ສະຖານະຕູ້"
                  allLabel="— ທຸກສະຖານະ —"
                  value={activeFilter}
                  onChange={(v) => setActiveFilter(v as ActiveFilter)}
                  options={ACTIVE_FILTER_OPTIONS}
                  wrapperClassName="w-44"
                  minMenuWidth={200}
                />
                <Input
                  type="search"
                  className="h-9 w-full text-xs sm:w-56"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ຊື່ຕູ້..."
                  aria-label="ຄົ້ນຫາ ລະຫັດ / ຊື່ຕູ້"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
                {(listSearch || activeFilter) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 text-primary"
                    onClick={() => { setListSearch(''); setActiveFilter(''); }}
                  >
                    ລ້າງ
                  </Button>
                )}
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="ລາຍການຕູ້ເຄື່ອງ">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ລະຫັດ</TableHead>
                    <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                    <TableHead>ສະຖານະ</TableHead>
                    <TableHead>ຜູ້ບັນທຶກ</TableHead>
                    <TableHead className="text-right">ຈັດການ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableStateRow
                    colSpan={5}
                    isLoading={cabinetsLoading}
                    isError={cabinetsFailed}
                    error={cabinetsError}
                    isEmpty={filteredCabinets.length === 0}
                    emptyText={
                      cabinets.length === 0
                        ? 'ຍັງບໍ່ມີຕູ້ເຄື່ອງ'
                        : 'ບໍ່ພົບຕູ້ເຄື່ອງຕາມທີ່ກອງ'
                    }
                    onRetry={() => void refetchCabinets()}
                  />
                  {pager.pageItems.map((cab) => {
                    const isActive = cab.isActive !== false;
                    const isThisEditing = editing === cab.id;

                    return (
                      <TableRow key={cab.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">{cab.code}</TableCell>
                        <TableCell className="font-medium">
                          {isThisEditing ? (
                            <Input
                              className="h-8 text-xs"
                              value={editName}
                              aria-label="ຊື່ຕູ້ເຄື່ອງ"
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          ) : (
                            <span className={isActive ? undefined : 'text-muted-foreground'}>
                              {cab.nameLo}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge isActive={isActive} />
                        </TableCell>
                        <TableCell className="text-muted-foreground">{cab.createdBy ?? '—'}</TableCell>
                        <TableCell className="text-right">
                          <CabinetRowActions
                            id={cab.id}
                            label={cab.nameLo}
                            isActive={isActive}
                            editing={editing}
                            confirming={confirming}
                            busy={update.isPending || remove.isPending}
                            canSave={Boolean(editName.trim())}
                            onToggleActive={() =>
                              update.mutate({ id: cab.id, patch: { isActive: !isActive } })
                            }
                            onEdit={() => {
                              setConfirming(null);
                              setEditing(cab.id);
                              setEditName(cab.nameLo);
                            }}
                            onSave={() =>
                              update.mutate({ id: cab.id, patch: { nameLo: editName } })
                            }
                            onCancel={() => {
                              setEditing(null);
                              setConfirming(null);
                            }}
                            onAskDelete={() => {
                              setEditing(null);
                              setConfirming(cab.id);
                            }}
                            onDelete={() => remove.mutate(cab.id)}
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
              ຕູ້ເຄື່ອງທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນ dropdown ເລືອກຕູ້. ຕູ້ທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
              ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
            </p>
          </Card>
        </div>
      ) : (
        <div
          id="panel-cabinets-history"
          role="tabpanel"
          aria-labelledby="tab-cabinets-history"
        >
          <Card data-fade className="overflow-hidden rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">ປະຫວັດລາຍການທຸກຕູ້ເຄື່ອງ</h2>
                <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
                  {formatInt(filteredHistoryRows.length)} ລາຍການ
                </Badge>
              </div>
              <div className="num tabular-nums flex flex-wrap items-center gap-3 text-sm">
                <span className="text-muted-foreground">
                  ຈຳນວນລວມ{' '}
                  <strong className="font-semibold text-foreground">
                    {formatInt(historyTotals.totalQuantity)}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-muted-foreground">·</span>
                <span className="text-foreground">
                  ນ້ຳໜັກລວມ{' '}
                  <strong className="font-semibold text-[var(--gold-text)]">
                    {formatWeight(historyTotals.totalWeightG)} g
                  </strong>
                </span>
              </div>
            </div>

            <div className="filter-bar">
              <div className="filter-dates flex-wrap gap-2">
                <FilterCombobox
                  ariaLabel="ກອງຕາມຕູ້ເຄື່ອງ"
                  headerLabel="ຕູ້ເຄື່ອງ"
                  allLabel="— ທຸກຕູ້ —"
                  value={filterCabinetId}
                  onChange={setFilterCabinetId}
                  options={cabinetFilterOptions}
                  wrapperClassName="w-48"
                  minMenuWidth={260}
                />

                <FilterCombobox
                  ariaLabel="ກອງຕາມປະເພດທຸລະກຳ"
                  headerLabel="ປະເພດທຸລະກຳ"
                  allLabel="— ທຸກປະເພດ —"
                  value={filterSource}
                  onChange={(v) => setFilterSource(v as HistorySource)}
                  options={SOURCE_FILTER_OPTIONS}
                  wrapperClassName="w-48"
                  minMenuWidth={220}
                />

                <FilterCombobox
                  ariaLabel="ກອງຕາມສະຖານະ"
                  headerLabel="ສະຖານະ"
                  allLabel="— ທຸກສະຖານະ —"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={STATUS_FILTER_OPTIONS}
                  wrapperClassName="w-44"
                  minMenuWidth={200}
                />

                {canPickDates() && (
                  <>
                    <span className="filter-select-label">ວັນທີ</span>
                    <input
                      className="filter-date h-9 text-xs"
                      type="date"
                      aria-label="ຈາກວັນທີ"
                      value={draftFrom}
                      max={draftTo || undefined}
                      onChange={(e) => setDraftFrom(e.target.value)}
                    />
                    <span className="filter-sep">–</span>
                    <input
                      className="filter-date h-9 text-xs"
                      type="date"
                      aria-label="ຫາວັນທີ"
                      value={draftTo}
                      min={draftFrom || undefined}
                      onChange={(e) => setDraftTo(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-9 text-xs"
                      disabled={!isValidRange(draftFrom, draftTo)}
                      onClick={() => {
                        if (!isValidRange(draftFrom, draftTo)) return;
                        setFromDate(draftFrom);
                        setToDate(draftTo);
                      }}
                    >
                      ຄົ້ນຫາ
                    </Button>
                  </>
                )}
              </div>

              <div className="filter-tail w-full lg:w-auto">
                <div className="relative flex-1 sm:w-72">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <Input
                    type="search"
                    className="h-9 w-full pl-9 text-xs"
                    placeholder="ຄົ້ນຫາ ລະຫັດບິນ / ລາຍການຄຳ / ຕູ້ / ເບີໂທ..."
                    aria-label="ຄົ້ນຫາ ລະຫັດບິນ / ລາຍການຄຳ / ຕູ້ / ເບີໂທ"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                  />
                </div>
                {(draftFrom || draftTo) && rangeProblem(draftFrom, draftTo) && (
                  <span className="text-xs font-medium text-[var(--warning)]">
                    {rangeProblem(draftFrom, draftTo)}
                  </span>
                )}
                {hasHistoryFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 text-primary"
                    onClick={clearHistoryFilters}
                  >
                    ລ້າງ
                  </Button>
                )}
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="ປະຫວັດລາຍການທຸກຕູ້ເຄື່ອງ">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ວັນທີ / ເວລາ</TableHead>
                    <TableHead>ຕູ້ເຄື່ອງ</TableHead>
                    <TableHead>ປະເພດ</TableHead>
                    <TableHead>ລະຫັດບິນ</TableHead>
                    <TableHead>ລາຍການຄຳ</TableHead>
                    <TableHead>ລູກຄ້າ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກ / g</TableHead>
                    <TableHead className="text-right">ຈຳນວນ</TableHead>
                    <TableHead className="text-right">ນ້ຳໜັກລວມ / g</TableHead>
                    <TableHead>ສະຖານະ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableStateRow
                    colSpan={10}
                    isLoading={historyLoading}
                    isError={historyFailed}
                    error={historyError}
                    isEmpty={filteredHistoryRows.length === 0}
                    emptyText={
                      hasHistoryFilters
                        ? 'ບໍ່ພົບປະຫວັດຕູ້ເຄື່ອງຕາມຕົວກອງທີ່ເລືອກ'
                        : 'ຍັງບໍ່ມີປະຫວັດລາຍການໃນຕູ້ເຄື່ອງ'
                    }
                    onRetry={() => void refetchHistory()}
                    dense
                  />
                  {historyPager.pageItems.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap num tabular-nums text-xs">
                        {formatDateTime(row.createdAt)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="font-medium">
                          {row.cabinet.nameLo}
                          {!row.cabinet.isActive && (
                            <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                              (ປິດ)
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">{row.cabinet.code}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={SOURCE_BADGE_VARIANT[row.source]}>
                          {row.sourceLabelLo}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.docCode}</TableCell>
                      <TableCell>{row.itemName}</TableCell>
                      <TableCell className="text-xs">
                        {row.customerPhone || row.customerName ? (
                          <div>
                            <div className="num tabular-nums">{row.customerPhone ?? '—'}</div>
                            {row.customerName && (
                              <div className="text-[11px] text-muted-foreground">{row.customerName}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="num tabular-nums text-right">{formatWeight(row.unitWeightG)}</TableCell>
                      <TableCell className="num tabular-nums text-right">{formatInt(row.quantity)}</TableCell>
                      <TableCell className="num tabular-nums text-right font-semibold text-[var(--gold-text)]">
                        {formatWeight(row.totalWeightG)}
                      </TableCell>
                      <TableCell>
                        <span className={statusClass(row.status)}>
                          {STATUS_LABEL[row.status] ?? row.status}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination {...historyPager} />
          </Card>
        </div>
      )}
    </div>
  );
}
