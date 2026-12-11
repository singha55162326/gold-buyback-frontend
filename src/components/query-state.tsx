import type { ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : ((error as Error | null | undefined)?.message ?? '');
}

export function QueryErrorNotice({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  const message = messageOf(error);
  return (
    <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <AlertDescription>ບໍ່ສຳເລັດ{message ? ` — ${message}` : ''}</AlertDescription>
      </div>
      {onRetry && (
        <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          ລອງໃໝ່
        </Button>
      )}
    </Alert>
  );
}

export function TableStateRow({
  colSpan,
  isLoading,
  isError,
  error,
  isEmpty,
  emptyText,
  onRetry,
  dense = false,
}: {
  colSpan: number;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  isEmpty: boolean;
  emptyText: ReactNode;
  onRetry?: () => void;
  /** Use py-6 (compact tables) instead of py-8 for the empty row. */
  dense?: boolean;
}) {
  if (isError) {
    return (
      <tr>
        <td colSpan={colSpan} className="py-6">
          <QueryErrorNotice error={error} onRetry={onRetry} />
        </td>
      </tr>
    );
  }
  if (isLoading) {
    return (
      <tr>
        <td colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
          ກຳລັງໂຫຼດ...
        </td>
      </tr>
    );
  }
  if (isEmpty) {
    return (
      <tr>
        <td
          colSpan={colSpan}
          className={`${dense ? 'py-6' : 'py-8'} text-center text-sm text-muted-foreground`}
        >
          {emptyText}
        </td>
      </tr>
    );
  }
  return null;
}
