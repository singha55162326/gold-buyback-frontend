'use client';

import { Button } from '@/components/ui/button';

/**
 * ແກ້ໄຂ / ລຶບ for one row of a reference table (two-step delete confirmation).
 */
export function RowActions({
  id,
  editing,
  confirming,
  busy,
  canSave = true,
  onEdit,
  onSave,
  onCancel,
  onAskDelete,
  onDelete,
  editLabelLo = 'ແກ້ໄຂ',
}: {
  id: string;
  /** Id of the row currently being edited, if any. */
  editing: string | null;
  /** Id of the row currently awaiting delete confirmation, if any. */
  confirming: string | null;
  busy: boolean;
  canSave?: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onAskDelete: () => void;
  onDelete: () => void;
  editLabelLo?: string;
}) {
  if (editing === id) {
    return (
      <div className="flex justify-end gap-1.5">
        <Button size="sm" disabled={busy || !canSave} onClick={onSave}>
          ບັນທຶກ
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          ຍົກເລີກ
        </Button>
      </div>
    );
  }

  if (confirming === id) {
    return (
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="destructive" disabled={busy} onClick={onDelete}>
          ຢືນຢັນລຶບ
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          ຍົກເລີກ
        </Button>
      </div>
    );
  }

  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="ghost" onClick={onEdit}>
        {editLabelLo}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
        onClick={onAskDelete}
      >
        ລຶບ
      </Button>
    </div>
  );
}
