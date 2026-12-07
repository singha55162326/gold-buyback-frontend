'use client';

import type { useToast } from '@/components/toast';
import { Tooltip } from '@/components/tooltip';

export interface DeleteCatalogResult {
  softDeactivated?: boolean;
  usedIn?: string[];
}

export function CatalogStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span className={isActive ? 'status-success' : 'badge recessed text-muted'}>
      {isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
    </span>
  );
}

export function notifyCatalogDeleteResult(
  toast: ReturnType<typeof useToast>,
  res?: DeleteCatalogResult,
  systemFallbackLo = 'ປ່ຽນສະຖານະເປັນປິດການນຳໃຊ້ແລ້ວ',
) {
  if (res?.softDeactivated) {
    toast.success(
      'ປິດການນຳໃຊ້ແທນການລຶບແລ້ວ',
      res.usedIn?.length
        ? `ຖືກໃຊ້ຢູ່ໃນ ${res.usedIn.join(', ')} — ປ່ຽນສະຖານະເປັນປິດການນຳໃຊ້ແທນ`
        : systemFallbackLo,
    );
    return;
  }
  toast.success('ລຶບແລ້ວ');
}

const iconBtn = '!min-h-[36px] !px-0 h-9 w-9';

export function CatalogRowActions({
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
