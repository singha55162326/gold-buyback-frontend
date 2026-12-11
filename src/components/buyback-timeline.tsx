'use client';

import { Check, Clock, X } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

export interface BuybackAuditItem {
  id: string;
  action: string;
  summary: string | null;
  createdAt: string;
  actor?: { fullName: string } | null;
}

interface BuybackTimelineProps {
  mode?: 'BUYBACK' | 'EXCHANGE' | 'CREDIT';
  status: string;
  createdAt?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  approvedAt?: string | null;
  confirmedAt?: string | null;
  settledAt?: string | null;
  isSettled?: boolean;
  rejectReason?: string | null;
  audits?: BuybackAuditItem[];
  isLoadingAudits?: boolean;
}

type StepState = 'done' | 'active' | 'pending' | 'cancelled';

const ACTION_BADGE: Record<
  string,
  { labelLo: string; variant: BadgeProps['variant']; dotColor: string }
> = {
  CREATE: {
    labelLo: 'ສ້າງລາຍການ',
    variant: 'gold',
    dotColor: 'var(--gold)',
  },
  UPDATE: {
    labelLo: 'ອັບເດດ',
    variant: 'warning',
    dotColor: 'var(--warning-dot)',
  },
  APPROVE: {
    labelLo: 'ອະນຸມັດ',
    variant: 'success',
    dotColor: 'var(--success-dot)',
  },
  COMPLETE: {
    labelLo: 'ສຳເລັດ',
    variant: 'success',
    dotColor: 'var(--success-dot)',
  },
  REJECT: {
    labelLo: 'ປະຕິເສດ',
    variant: 'destructive',
    dotColor: 'var(--danger-dot)',
  },
  DELETE: {
    labelLo: 'ລຶບ',
    variant: 'destructive',
    dotColor: 'var(--danger-dot)',
  },
};

function getAuditBadge(action: string, summary: string | null) {
  if (action === 'UPDATE' && summary?.includes('ຍົກເລີກ')) {
    return {
      labelLo: 'ຍົກເລີກ',
      variant: 'destructive' as BadgeProps['variant'],
      dotColor: 'var(--danger-dot)',
    };
  }
  if (action === 'UPDATE' && summary?.includes('ຊຳລະຄ້າງ')) {
    return {
      labelLo: 'ຊຳລະຄ້າງ',
      variant: 'success' as BadgeProps['variant'],
      dotColor: 'var(--success-dot)',
    };
  }
  return (
    ACTION_BADGE[action] ?? {
      labelLo: action,
      variant: 'secondary' as BadgeProps['variant'],
      dotColor: 'hsl(var(--muted-foreground))',
    }
  );
}

/**
 * ສະແດງ Timeline ການດຳເນີນງານຂອງລາຍການ Buyback (Pending -> Approved -> Completed)
 * ພ້ອມບັນທຶກປະຫວັດເຫດການ (Audit Log) ແບບອ່ານງ່າຍ.
 */
export function BuybackTimeline({
  mode = 'BUYBACK',
  status,
  createdAt,
  createdBy,
  updatedBy,
  approvedAt,
  confirmedAt,
  settledAt,
  isSettled,
  rejectReason,
  audits = [],
  isLoadingAudits = false,
}: BuybackTimelineProps) {
  const isRejected = status === 'REJECTED';
  const isCancelled = status === 'CANCELLED';
  const isStopped = isRejected || isCancelled;

  const findAudit = (action: string) => audits.find((a) => a.action === action);
  const approveAudit = findAudit('APPROVE');
  const rejectAudit = findAudit('REJECT');
  const completeAudit = findAudit('COMPLETE');
  const cancelAudit = audits.find((a) => a.action === 'UPDATE' && a.summary?.includes('ຍົກເລີກ'));

  const isApproved = Boolean(approvedAt || approveAudit || status === 'APPROVED' || status === 'COMPLETED');
  const isCompleted = Boolean(confirmedAt || completeAudit || status === 'COMPLETED');
  const hasSeparateConfirm = mode === 'BUYBACK' && (Boolean(completeAudit) || status === 'APPROVED');

  const approveActor = approveAudit?.actor?.fullName ?? (isApproved && updatedBy && updatedBy !== createdBy ? updatedBy : null);
  const approveTime = approvedAt ?? approveAudit?.createdAt ?? null;
  const completeActor = completeAudit?.actor?.fullName ?? (isCompleted ? updatedBy : null);
  const completeTime = confirmedAt ?? completeAudit?.createdAt ?? null;

  const approvedStepTitle =
    mode === 'EXCHANGE'
      ? '2. Payment ອະນຸມັດ & ບັນທຶກການເງິນ (Completed)'
      : mode === 'CREDIT'
        ? '2. Payment ອະນຸມັດ & ຕັດສະຕັອກ (Completed)'
        : '2. Payment ອະນຸມັດ & ຈ່າຍເງິນ (Completed)';

  const approvedCompletedDetail =
    mode === 'EXCHANGE'
      ? `${approveActor ? `ອະນຸມັດໂດຍ: ${approveActor} · ` : ''}ອັບເດດສະຕັອກຄຳໃໝ່/ເກົ່າ ແລະ ບັນທຶກການຊຳລະສຳເລັດ`
      : mode === 'CREDIT'
        ? `${approveActor ? `ອະນຸມັດໂດຍ: ${approveActor} · ` : ''}ຮັບເງິນວາງດາວ & ສ້າງບັນຊີລູກໜີ້ສິນເຊື່ອແລ້ວ`
        : `${approveActor ? `ອະນຸມັດໂດຍ: ${approveActor} · ` : ''}ຈ່າຍເງິນ & ສົ່ງຄຳເຂົ້າໜ້າຄຳເກົ່າ (ລໍຖ້າມອບເຂົ້າສາງ)`;

  const creditSettled = Boolean(settledAt || isSettled);

  const steps: Array<{
    key: string;
    title: string;
    dateText: string;
    detail: string;
    state: StepState;
    badgeLabel?: string;
  }> = [
    {
      key: 'created',
      title: '1. ສ້າງລາຍການ (Pending)',
      dateText: createdAt ? formatDateTime(createdAt) : '—',
      detail: `ຜູ້ບັນທຶກ: ${createdBy ?? '—'}`,
      state: 'done',
      badgeLabel: 'ສຳເລັດ',
    },
    ...(hasSeparateConfirm
      ? [
          {
            key: 'approved',
            title: '2. Payment ອະນຸມັດ (Approve)',
            dateText: isRejected
              ? formatDateTime(rejectAudit?.createdAt ?? null)
              : isCancelled && !isApproved
                ? formatDateTime(cancelAudit?.createdAt ?? null)
                : formatDateTime(approveTime),
            detail: isRejected
              ? `ປະຕິເສດໂດຍ: ${rejectAudit?.actor?.fullName ?? updatedBy ?? '—'}${rejectReason ? ` · ${rejectReason}` : ''}`
              : isCancelled && !isApproved
                ? `ຍົກເລີກກ່ອນອະນຸມັດ${rejectReason ? ` · ${rejectReason}` : ''}`
                : isApproved
                  ? approveActor
                    ? `ອະນຸມັດໂດຍ: ${approveActor}`
                    : 'Payment ອະນຸມັດລາຍການແລ້ວ'
                  : 'ລໍຖ້າ Payment ກົດ Approve',
            state: (isRejected
              ? 'cancelled'
              : isCancelled && !isApproved
                ? 'cancelled'
                : isApproved
                  ? 'done'
                  : 'active') as StepState,
            badgeLabel: isRejected
              ? 'ປະຕິເສດ'
              : isCancelled && !isApproved
                ? 'ຍົກເລີກ'
                : isApproved
                  ? 'ສຳເລັດ'
                  : 'ຂັ້ນຕອນຕໍ່ໄປ',
          },
          {
            key: 'completed',
            title: '3. ຜູ້ປະເມີນຢືນຢັນ & ຮັບຄຳ (Completed)',
            dateText: isCancelled && isApproved
              ? formatDateTime(cancelAudit?.createdAt ?? null)
              : isCompleted
                ? formatDateTime(completeTime)
                : '—',
            detail: isStopped
              ? isCancelled && isApproved
                ? `ຍົກເລີກຫຼັງອະນຸມັດ${rejectReason ? ` · ${rejectReason}` : ''}`
                : 'ບໍ່ໄດ້ດຳເນີນການຕໍ່'
              : isCompleted
                ? `${completeActor ? `ຢືນຢັນໂດຍ: ${completeActor} · ` : ''}ຈ່າຍເງິນ & ຮັບຄຳສຳເລັດ`
                : isApproved
                  ? 'ລໍຖ້າຜູ້ປະເມີນກົດຢືນຢັນການຈ່າຍ ແລະ ຮັບຄຳ'
                  : 'ລໍຖ້າການອະນຸມັດກ່ອນ',
            state: (isStopped
              ? 'cancelled'
              : isCompleted
                ? 'done'
                : isApproved
                  ? 'active'
                  : 'pending') as StepState,
            badgeLabel: isStopped
              ? 'ຢຸດດຳເນີນການ'
              : isCompleted
                ? 'ສຳເລັດ'
                : isApproved
                  ? 'ຂັ້ນຕອນຕໍ່ໄປ'
                  : undefined,
          },
        ]
      : [
          {
            key: 'approved',
            title: approvedStepTitle,
            dateText: isRejected
              ? formatDateTime(rejectAudit?.createdAt ?? null)
              : isCancelled
                ? formatDateTime(cancelAudit?.createdAt ?? null)
                : formatDateTime(approveTime),
            detail: isRejected
              ? `ປະຕິເສດໂດຍ: ${rejectAudit?.actor?.fullName ?? updatedBy ?? '—'}${rejectReason ? ` · ${rejectReason}` : ''}`
              : isCancelled
                ? `ຍົກເລີກລາຍການ${rejectReason ? ` · ${rejectReason}` : ''}`
                : isCompleted
                  ? approvedCompletedDetail
                  : 'ລໍຖ້າ Payment ກົດ Approve',
            state: (isStopped ? 'cancelled' : isCompleted ? 'done' : 'active') as StepState,
            badgeLabel: isRejected
              ? 'ປະຕິເສດ'
              : isCancelled
                ? 'ຍົກເລີກ'
                : isCompleted
                  ? 'ສຳເລັດ'
                  : 'ຂັ້ນຕອນຕໍ່ໄປ',
          },
          ...(mode === 'CREDIT' && !isStopped
            ? [
                {
                  key: 'settled',
                  title: '3. ປິດຍອດຊຳລະຄ່າງວດ (Settled)',
                  dateText: settledAt ? formatDateTime(settledAt) : '—',
                  detail: creditSettled
                    ? 'ລູກຄ້າຊຳລະຍອດຄ້າງຄົບຖ້ວນແລ້ວ'
                    : isCompleted
                      ? 'ຍັງມີຍອດຄ້າງຊຳລະງວດຕໍ່ໄປ'
                      : 'ລໍຖ້າການອະນຸມັດສິນເຊື່ອກ່ອນ',
                  state: (creditSettled ? 'done' : isCompleted ? 'active' : 'pending') as StepState,
                  badgeLabel: creditSettled ? 'ຊຳລະຄົບ' : isCompleted ? 'ຜ່ອນຊຳລະ' : undefined,
                },
              ]
            : []),
        ]),
  ];

  // ຈັດລຽງປະຫວັດຈາກເກົ່າຫາໃໝ່ ເພື່ອອ່ານຕາມລຳດັບເວລາຈາກເທິງລົງລຸ່ມ.
  const chronologicalAudits = [...audits].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  return (
    <div className="space-y-4 rounded-xl border border-border bg-secondary/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gold-text)]">
          <Clock className="h-4 w-4 shrink-0 text-[var(--gold-icon)]" aria-hidden="true" />
          ປະຫວັດການດຳເນີນການ (Timeline)
        </div>
        {isLoadingAudits && (
          <span className="text-[11px] text-muted-foreground">ກຳລັງໂຫຼດ...</span>
        )}
        {!isLoadingAudits && isRejected && (
          <Badge variant="destructive" className="text-[11px] font-semibold">
            ຖືກປະຕິເສດ
          </Badge>
        )}
        {!isLoadingAudits && isCancelled && (
          <Badge variant="destructive" className="text-[11px] font-semibold">
            ຍົກເລີກແລ້ວ
          </Badge>
        )}
      </div>

      {/* 1. ຂັ້ນຕອນຫຼັກຂອງ Workflow */}
      <ol className="relative space-y-0">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isDone = step.state === 'done';
          const isActive = step.state === 'active';
          const isStepCancelled = step.state === 'cancelled';

          return (
            <li key={step.key} className={`relative flex gap-3 ${isLast ? '' : 'pb-3.5'}`}>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 left-[13px] top-7 w-0.5 ${
                    isDone ? 'bg-[var(--success-border)]' : 'bg-border'
                  }`}
                />
              )}

              <div
                aria-hidden="true"
                className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  isDone
                    ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]'
                    : isActive
                      ? 'border-[var(--gold)] bg-accent text-[var(--gold-text)]'
                      : isStepCancelled
                        ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]'
                        : 'border-border bg-card text-muted-foreground'
                }`}
              >
                {isDone ? (
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                ) : isStepCancelled ? (
                  <X className="h-3.5 w-3.5 stroke-[2.2]" />
                ) : isActive ? (
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--gold)]" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-border" />
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1 rounded-lg border border-border bg-card px-3.5 py-2.5 shadow-sm sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isDone || isActive ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {step.title}
                    </span>
                    {step.badgeLabel && (
                      <Badge
                        variant={isDone ? 'success' : isActive ? 'gold' : 'destructive'}
                        className="px-2 py-0 text-[10px] font-semibold"
                      >
                        {step.badgeLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{step.detail}</p>
                </div>

                <div className="num shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground sm:text-right">
                  {step.dateText}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {/* 2. ລາຍລະອຽດປະຫວັດເຫດການທັງໝົດ (ລວມການແກ້ໄຂ / ຊຳລະຄ້າງ) */}
      {chronologicalAudits.length > 0 && (
        <div className="space-y-2.5">
          <Separator />
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>ບັນທຶກການດຳເນີນການລະອຽດ (Audit Log)</span>
            <span className="num tabular-nums">{chronologicalAudits.length} ເຫດການ</span>
          </div>
          <ol className="relative space-y-2.5 pl-4">
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 left-[5px] top-1.5 w-px bg-border"
            />
            {chronologicalAudits.map((a) => {
              const badge = getAuditBadge(a.action, a.summary);
              return (
                <li
                  key={a.id}
                  className="relative flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full border border-card"
                    style={{ backgroundColor: badge.dotColor }}
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge
                      variant={badge.variant}
                      className="rounded-md px-1.5 py-0 text-[10px] font-semibold"
                    >
                      {badge.labelLo}
                    </Badge>
                    <span className="font-medium text-foreground">
                      {a.actor?.fullName ?? 'ລະບົບ'}
                    </span>
                    <span className="text-muted-foreground">{a.summary ?? a.action}</span>
                  </div>
                  <span className="num shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {formatDateTime(a.createdAt)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
