'use client';

import { statusClass } from '@/lib/status';
import { Badge } from '@/components/ui/badge';

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  IT: 'IT (ສິນຄ້າທົ່ວໄປ)',
  ITP: 'ITP (ພຣະ)',
};

interface OrderBillInfoCardProps {
  billNo: string;
  productType: string;
  status: string;
  statusLabel: string;
  phone: string;
  staffName?: string | null;
  staffPosition?: string | null;
  staffLabel?: string;
  currency: string;
  note?: string | null;
}

/**
 * ກາດສະແດງ ຂໍ້ມູນໃບບິນ (ເລກບິນ, ປະເພດ, Status Order, ເບີໂທ, ພະນັກງານ, ສະກຸນເງິນ ແລະ ໝາຍເຫດ)
 * ໃຊ້ຮ່ວມກັນເທິງສຸດຂອງ Modal ລາຍລະອຽດ Module Advance ແລະ Modal ລາຍລະອຽດ Order.
 */
export function OrderBillInfoCard({
  billNo,
  productType,
  status,
  statusLabel,
  phone,
  staffName,
  staffPosition,
  staffLabel = 'ພະນັກງານຮັບ Order',
  currency,
  note,
}: OrderBillInfoCardProps) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <svg
          className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        ຂໍ້ມູນໃບບິນ
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">ເລກບິນ</div>
          <div className="num font-mono text-xs font-semibold text-foreground">{billNo || '—'}</div>
        </div>

        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">ປະເພດ</div>
          <div className="text-sm font-medium text-foreground">
            {PRODUCT_TYPE_LABELS[productType] ?? (productType || '—')}
          </div>
        </div>

        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">Status Order</div>
          <div>
            <span className={statusClass(status)}>{statusLabel}</span>
          </div>
        </div>

        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">ເບີໂທລູກຄ້າ</div>
          <div className="num font-mono text-xs font-medium text-foreground">{phone || '—'}</div>
        </div>

        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">{staffLabel}</div>
          <div className="text-sm font-medium text-foreground">{staffName || '—'}</div>
          {staffPosition && (
            <div className="mt-0.5 text-xs text-muted-foreground">{staffPosition}</div>
          )}
        </div>

        <div>
          <div className="mb-0.5 text-xs text-muted-foreground">ສະກຸນເງິນ Order</div>
          <div>
            <Badge variant="gold">{currency}</Badge>
          </div>
        </div>
      </div>

      {note && (
        <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          <strong className="text-foreground">ໝາຍເຫດ: </strong>
          {note}
        </div>
      )}
    </div>
  );
}
