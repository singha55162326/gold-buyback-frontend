'use client';

import { Check, Pencil, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import type { useToast } from '@/components/toast';
import { Tooltip } from '@/components/tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface DeleteCatalogResult {
  softDeactivated?: boolean;
  usedIn?: string[];
}

export function CatalogStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge variant={isActive ? 'success' : 'secondary'}>
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          isActive ? 'bg-[var(--success-dot)]' : 'bg-muted-foreground',
        )}
        aria-hidden="true"
      />
      {isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
    </Badge>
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
          <Button
            type="button"
            size="icon"
            disabled={busy || !canSave}
            aria-label={`ບັນທຶກ ${label}`}
            onClick={onSave}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="ຍົກເລີກ">
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={`ຍົກເລີກ ${label}`}
            onClick={onCancel}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    );
  }

  if (confirming === id) {
    return (
      <div className="flex flex-nowrap items-center justify-end gap-1.5">
        <Tooltip content="ຢືນຢັນລຶບ (ປິດໃຊ້ງານຖ້າມີປະຫວັດແລ້ວ)">
          <Button
            type="button"
            size="icon"
            variant="destructive"
            disabled={busy}
            aria-label={`ຢືນຢັນລຶບ ${label}`}
            onClick={onDelete}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="ຍົກເລີກ">
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={`ຍົກເລີກ ${label}`}
            onClick={onCancel}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="flex flex-nowrap items-center justify-end gap-1">
      <Tooltip content={isActive ? 'ປິດການນຳໃຊ້ (Active = false)' : 'ເປີດການນຳໃຊ້ (Active = true)'}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          role="switch"
          aria-checked={isActive}
          className={isActive ? 'text-success hover:text-success' : 'text-muted-foreground'}
          disabled={busy}
          aria-label={`${isActive ? 'ປິດການນຳໃຊ້' : 'ເປີດການນຳໃຊ້'} ${label}`}
          onClick={onToggleActive}
        >
          {isActive ? (
            <ToggleRight className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ToggleLeft className="h-5 w-5" aria-hidden="true" />
          )}
        </Button>
      </Tooltip>
      <Tooltip content="ແກ້ໄຂ">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={busy}
          aria-label={`ແກ້ໄຂ ${label}`}
          onClick={onEdit}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </Button>
      </Tooltip>
      <Tooltip content="ລຶບລາຍການ">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
          disabled={busy}
          aria-label={`ລຶບ ${label}`}
          onClick={onAskDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </Tooltip>
    </div>
  );
}
