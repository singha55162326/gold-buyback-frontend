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

const SOURCE_BADGE_CLASS: Record<CabinetHistoryRow['source'], string> = {
  EXCHANGE: 'status-approved',
  CREDIT: 'status-warning',
  STOCK: 'badge recessed text-fg',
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
        <div
          className="seg"
          role="tablist"
          aria-label="ມຸມມອງ ຕູ້ເຄື່ອງ"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              setActiveTab((prev) => (prev === 'LIST' ? 'HISTORY' : 'LIST'));
            }
          }}
        >
          <button
            id="tab-cabinets-list"
            type="button"
            role="tab"
            aria-selected={activeTab === 'LIST'}
            aria-controls="panel-cabinets-list"
            className="seg-btn cursor-pointer"
            onClick={() => setActiveTab('LIST')}
          >
            <span>ລາຍການຕູ້ເຄື່ອງ</span>
            <span className="seg-count">{formatInt(cabinets.length)}</span>
          </button>
          <button
            id="tab-cabinets-history"
            type="button"
            role="tab"
            aria-selected={activeTab === 'HISTORY'}
            aria-controls="panel-cabinets-history"
            className="seg-btn cursor-pointer"
            onClick={() => setActiveTab('HISTORY')}
          >
            <span>ປະຫວັດທຸກຕູ້</span>
            <span className="seg-count">{formatInt(historyData?.total ?? 0)}</span>
          </button>
        </div>

        {activeTab === 'LIST' ? (
          <div className="num flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>
              ໃຊ້ງານຢູ່{' '}
              <strong className="font-semibold text-fg-strong">{formatInt(activeCount)}</strong>{' '}
              / {formatInt(cabinets.length)} ຕູ້
            </span>
          </div>
        ) : (
          <div className="num flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>
              ສະແດງ{' '}
              <strong className="font-semibold text-fg-strong">
                {formatInt(filteredHistoryRows.length)}
              </strong>{' '}
              ລາຍການ
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ລວມ{' '}
              <strong className="font-semibold text-[var(--gold)]">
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
          <div data-fade className="card p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cab-name">ຊື່ຕູ້ເຄື່ອງ</label>
                <input
                  id="cab-name"
                  className="input"
                  aria-describedby={error ? 'cab-error' : undefined}
                  placeholder="ຕູ້ເຄື່ອງ 03"
                  value={nameLo}
                  onChange={(e) => setNameLo(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!nameLo.trim() || create.isPending}
                  onClick={() => create.mutate()}
                >
                  {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມຕູ້ເຄື່ອງ'}
                </button>
              </div>
            </div>
            {error && <div id="cab-error" role="alert" className="notice status-danger mt-3">{error}</div>}
          </div>

          <div data-fade className="card">
            <div className="card-header flex-wrap gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="card-title">ລາຍການຕູ້ເຄື່ອງ</h2>
                <span className="badge recessed text-xs num">
                  ໃຊ້ງານ {activeCount} / {cabinets.length} ຕູ້
                </span>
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
                <input
                  type="search"
                  className="filter-date h-9 w-full sm:w-56 text-xs"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ຊື່ຕູ້..."
                  aria-label="ຄົ້ນຫາ ລະຫັດ / ຊື່ຕູ້"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
                {(listSearch || activeFilter) && (
                  <button
                    type="button"
                    className="filter-clear"
                    onClick={() => { setListSearch(''); setActiveFilter(''); }}
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
            </div>

            <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການຕູ້ເຄື່ອງ">
              <table className="table">
                <thead>
                  <tr>
                    <th>ລະຫັດ</th>
                    <th>ຕູ້ເຄື່ອງ</th>
                    <th>ສະຖານະ</th>
                    <th>ຜູ້ບັນທຶກ</th>
                    <th className="text-right">ຈັດການ</th>
                  </tr>
                </thead>
                <tbody>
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
                      <tr key={cab.id}>
                        <td className="font-mono text-xs text-muted">{cab.code}</td>
                        <td className="font-medium">
                          {isThisEditing ? (
                            <input
                              className="input"
                              value={editName}
                              aria-label="ຊື່ຕູ້ເຄື່ອງ"
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          ) : (
                            <span className={isActive ? undefined : 'text-muted'}>
                              {cab.nameLo}
                            </span>
                          )}
                        </td>
                        <td>
                          <StatusBadge isActive={isActive} />
                        </td>
                        <td className="text-muted">{cab.createdBy ?? '—'}</td>
                        <td className="text-right">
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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination {...pager} />
            <p className="border-t border-line px-5 py-3 text-xs text-muted">
              ຕູ້ເຄື່ອງທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນ dropdown ເລືອກຕູ້. ຕູ້ທີ່ຖືກໃຊ້ໃນທຸລະກຳແລ້ວ
              ຫາກກົດລຶບ ລະບົບຈະປ່ຽນສະຖານະເປັນ ປິດການນຳໃຊ້ (Active = false) ແທນເພື່ອຮັກສາປະຫວັດ.
            </p>
          </div>
        </div>
      ) : (
        <div
          id="panel-cabinets-history"
          role="tabpanel"
          aria-labelledby="tab-cabinets-history"
        >
          <div data-fade className="card">
            <div className="card-header flex-wrap gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="card-title">ປະຫວັດລາຍການທຸກຕູ້ເຄື່ອງ</h2>
                <span className="badge recessed text-xs num">
                  {formatInt(filteredHistoryRows.length)} ລາຍການ
                </span>
              </div>
              <div className="num flex flex-wrap items-center gap-3 text-sm">
                <span className="text-muted">
                  ຈຳນວນລວມ{' '}
                  <strong className="font-semibold text-fg-strong">
                    {formatInt(historyTotals.totalQuantity)}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-muted">·</span>
                <span className="text-fg">
                  ນ້ຳໜັກລວມ{' '}
                  <strong className="font-semibold text-gold">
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
                    <button
                      type="button"
                      className="btn-secondary h-9 py-0 text-xs"
                      disabled={!isValidRange(draftFrom, draftTo)}
                      onClick={() => {
                        if (!isValidRange(draftFrom, draftTo)) return;
                        setFromDate(draftFrom);
                        setToDate(draftTo);
                      }}
                    >
                      ຄົ້ນຫາ
                    </button>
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
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gold-icon)]"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="search"
                    className="filter-date h-9 w-full pl-9 text-xs"
                    placeholder="ຄົ້ນຫາ ລະຫັດບິນ / ລາຍການຄຳ / ຕູ້ / ເບີໂທ..."
                    aria-label="ຄົ້ນຫາ ລະຫັດບິນ / ລາຍການຄຳ / ຕູ້ / ເບີໂທ"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                  />
                </div>
                {(draftFrom || draftTo) && rangeProblem(draftFrom, draftTo) && (
                  <span className="text-xs font-medium text-warning">
                    {rangeProblem(draftFrom, draftTo)}
                  </span>
                )}
                {hasHistoryFilters && (
                  <button
                    type="button"
                    className="filter-clear cursor-pointer"
                    onClick={clearHistoryFilters}
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
            </div>

            <div className="table-wrap" tabIndex={0} role="region" aria-label="ປະຫວັດລາຍການທຸກຕູ້ເຄື່ອງ">
              <table className="table">
                <thead>
                  <tr>
                    <th>ວັນທີ / ເວລາ</th>
                    <th>ຕູ້ເຄື່ອງ</th>
                    <th>ປະເພດ</th>
                    <th>ລະຫັດບິນ</th>
                    <th>ລາຍການຄຳ</th>
                    <th>ລູກຄ້າ</th>
                    <th className="text-right">ນ້ຳໜັກ / g</th>
                    <th className="text-right">ຈຳນວນ</th>
                    <th className="text-right">ນ້ຳໜັກລວມ / g</th>
                    <th>ສະຖານະ</th>
                  </tr>
                </thead>
                <tbody>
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
                    <tr key={row.id}>
                      <td className="whitespace-nowrap num text-xs">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="font-medium">
                          {row.cabinet.nameLo}
                          {!row.cabinet.isActive && (
                            <span className="ml-1.5 text-[11px] font-normal text-muted">
                              (ປິດ)
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted">{row.cabinet.code}</div>
                      </td>
                      <td>
                        <span className={SOURCE_BADGE_CLASS[row.source]}>
                          {row.sourceLabelLo}
                        </span>
                      </td>
                      <td className="font-mono text-xs">{row.docCode}</td>
                      <td>{row.itemName}</td>
                      <td className="text-xs">
                        {row.customerPhone || row.customerName ? (
                          <div>
                            <div className="num">{row.customerPhone ?? '—'}</div>
                            {row.customerName && (
                              <div className="text-[11px] text-muted">{row.customerName}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="num text-right">{formatWeight(row.unitWeightG)}</td>
                      <td className="num text-right">{formatInt(row.quantity)}</td>
                      <td className="num text-right font-medium">
                        {formatWeight(row.totalWeightG)}
                      </td>
                      <td>
                        <span className={statusClass(row.status)}>
                          {STATUS_LABEL[row.status] ?? row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...historyPager} />
          </div>
        </div>
      )}
    </div>
  );
}
