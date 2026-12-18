'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Coins,
  HandCoins,
  Loader2,
  Lock,
  Pencil,
  Receipt,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type ValuerModuleKey = 'buyback' | 'exchange' | 'credit';

export type ValuerStepStatus = 'complete' | 'current' | 'pending' | 'error';

export interface ValuerStepItem {
  id: string;
  number: number;
  title: string;
  subtitle?: string;
  status: ValuerStepStatus;
}

export interface ValuerReadinessItem {
  ok: boolean;
  label: string;
}

export interface UnsavedGuardHandle {
  /** Whether the unsaved-changes confirmation dialog is currently open. */
  isOpen: boolean;
  /** Pending target URL when navigating away, if any. */
  pendingHref: string | null;
  /** Request leaving to a route (`string`) or running a custom leave callback. Opens confirm dialog if dirty. */
  requestLeave: (target: string | (() => void)) => void;
  /** Stay on the current form and close the confirmation dialog. */
  cancelLeave: () => void;
  /** Discard unsaved changes and proceed with the pending leave target. */
  confirmLeave: () => void;
}

type PendingLeaveTarget =
  | { type: 'href'; href: string }
  | { type: 'action'; action: () => void };

interface ValuerFormShellContextValue {
  backHref: string;
  isDirty: boolean;
  isExternallyGuarded: boolean;
  requestLeave: (target: string | (() => void)) => void;
}

const ValuerFormShellContext = createContext<ValuerFormShellContextValue | null>(null);

const QUICK_SWITCH_MODULES: ReadonlyArray<{
  key: ValuerModuleKey;
  label: string;
  href: string;
  Icon: typeof Coins;
}> = [
  { key: 'buyback', label: 'Buyback', href: '/valuer/buyback/new', Icon: Coins },
  { key: 'exchange', label: 'ປ່ຽນເປັນເງິນ', href: '/valuer/exchange/new', Icon: ArrowLeftRight },
  { key: 'credit', label: 'ສິນເຊື່ອ', href: '/valuer/credit/new', Icon: HandCoins },
];

/**
 * Unsaved-changes guard shared by Back, Breadcrumbs, Quick Switcher, and Cancel actions.
 * Attaches a native `beforeunload` warning while `isDirty` is true.
 */
export function useUnsavedGuard(
  isDirty: boolean,
  options?: { enabled?: boolean },
): UnsavedGuardHandle {
  const enabled = options?.enabled ?? true;
  const router = useRouter();
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const pendingTargetRef = useRef<PendingLeaveTarget | null>(null);
  const [pendingTarget, setPendingTarget] = useState<PendingLeaveTarget | null>(null);

  const setPending = useCallback((next: PendingLeaveTarget | null) => {
    pendingTargetRef.current = next;
    setPendingTarget(next);
  }, []);

  useEffect(() => {
    if (!enabled || !isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [enabled, isDirty]);

  const requestLeave = useCallback(
    (target: string | (() => void)) => {
      if (!isDirtyRef.current) {
        if (typeof target === 'string') {
          router.push(target);
        } else {
          target();
        }
        return;
      }
      if (typeof target === 'string') {
        setPending({ type: 'href', href: target });
      } else {
        setPending({ type: 'action', action: target });
      }
    },
    [router, setPending],
  );

  const cancelLeave = useCallback(() => {
    setPending(null);
  }, [setPending]);

  const confirmLeave = useCallback(() => {
    const current = pendingTargetRef.current;
    setPending(null);
    if (!current) return;
    if (current.type === 'href') {
      router.push(current.href);
    } else {
      current.action();
    }
  }, [router, setPending]);

  return useMemo(
    () => ({
      isOpen: pendingTarget !== null,
      pendingHref: pendingTarget?.type === 'href' ? pendingTarget.href : null,
      requestLeave,
      cancelLeave,
      confirmLeave,
    }),
    [pendingTarget, requestLeave, cancelLeave, confirmLeave],
  );
}

/**
 * Access the enclosing `ValuerFormShell`'s `requestLeave` guard from nested form components.
 */
export function useValuerUnsavedGuard(): ValuerFormShellContextValue | null {
  return useContext(ValuerFormShellContext);
}

export interface ValuerFormShellProps {
  module: ValuerModuleKey;
  mode: 'create' | 'edit';
  editCode?: string;
  title: string;
  subtitle?: string;
  backHref: string;
  backLabel: string;
  isDirty: boolean;
  steps?: ValuerStepItem[];
  banners?: ReactNode;
  leftColumn: ReactNode;
  rightColumn: ReactNode;
  mobileSummaryLabel: string;
  mobileSummaryValue: string;
  mobileSubmitLabel: string;
  mobileCanSubmit: boolean;
  mobileSubmitting?: boolean;
  onMobileSubmit: () => void;
  onCancel?: () => void;
  /** Optional external guard from `useUnsavedGuard(isDirty)` so the page can share `requestLeave`. */
  unsavedGuard?: UnsavedGuardHandle;
}

export function ValuerFormShell({
  module,
  mode,
  editCode,
  title,
  backHref,
  backLabel,
  isDirty,
  banners,
  leftColumn,
  rightColumn,
  mobileSummaryLabel,
  mobileSummaryValue,
  mobileSubmitLabel,
  mobileCanSubmit,
  mobileSubmitting = false,
  onMobileSubmit,
  onCancel,
  unsavedGuard,
}: ValuerFormShellProps) {
  const internalGuard = useUnsavedGuard(isDirty, { enabled: !unsavedGuard });
  const guard = unsavedGuard ?? internalGuard;

  const leaveToBack = useCallback(() => {
    if (onCancel) {
      guard.requestLeave(onCancel);
    } else {
      guard.requestLeave(backHref);
    }
  }, [guard, onCancel, backHref]);

  const contextValue = useMemo<ValuerFormShellContextValue>(
    () => ({
      backHref,
      isDirty,
      isExternallyGuarded: Boolean(unsavedGuard),
      requestLeave: guard.requestLeave,
    }),
    [backHref, isDirty, unsavedGuard, guard.requestLeave],
  );

  return (
    <ValuerFormShellContext.Provider value={contextValue}>
      <div className="space-y-5 pb-24 lg:pb-6" data-fade>
        {/* Compact Borderless Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={leaveToBack}
              className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backLabel}</span>
            </Button>

            <span aria-hidden="true" className="hidden h-4 w-px bg-border sm:block" />

            <h1 className="font-serif text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>

            {mode === 'edit' && (
              <Badge variant="warning" className="num gap-1 px-2 py-0.5 text-[11px]">
                <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{editCode ? `ໂໝດແກ້ໄຂ · ${editCode}` : 'ໂໝດແກ້ໄຂ'}</span>
              </Badge>
            )}

            {isDirty && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--gold)]"
                  aria-hidden="true"
                />
                <span>ມີການປ່ຽນແປງ</span>
              </span>
            )}
          </div>

          {mode === 'create' && (
            <nav
              aria-label="ສະຫຼັບປະເພດລາຍການ Valuer"
              className="seg max-w-full overflow-x-auto"
            >
              {QUICK_SWITCH_MODULES.map(({ key, label, href, Icon }) => {
                const isActive = key === module;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      if (isActive) return;
                      guard.requestLeave(href);
                    }}
                    className={cn(
                      'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius)-3px)] px-3 text-xs transition-colors duration-150',
                      isActive
                        ? 'border border-[var(--gold)]/40 bg-card font-semibold text-primary shadow-sm'
                        : 'border border-transparent font-medium text-muted-foreground hover:bg-card/60 hover:text-foreground',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        isActive ? 'text-[var(--gold-text)]' : 'text-muted-foreground',
                      )}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">{label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {/* Contextual banners: shift warnings, edit notices, API errors */}
        {banners && <div className="space-y-3">{banners}</div>}

        {/* Unified 2-Column Workstation Grid */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-7 xl:col-span-8">{leftColumn}</div>
          <aside className="min-w-0 lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
            {rightColumn}
          </aside>
        </div>
      </div>

      {/* Mobile / Tablet Sticky Bottom Action Bar (outside data-fade so transform/filter never traps position:fixed) */}
      <div
        role="region"
        aria-label="ສະຫຼຸບແລະບັນທຶກ"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden"
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-muted-foreground">
              {mobileSummaryLabel}
            </p>
            <p className="num truncate text-base font-bold text-foreground">
              {mobileSummaryValue}
            </p>
          </div>
          <Button
            type="button"
            onClick={onMobileSubmit}
            disabled={!mobileCanSubmit || mobileSubmitting}
            className="shrink-0 cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed"
          >
            {mobileSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{mobileSubmitting ? 'ກຳລັງບັນທຶກ...' : mobileSubmitLabel}</span>
          </Button>
        </div>
      </div>

      {/* Unsaved Changes Confirmation Dialog */}
      <Dialog
        open={guard.isOpen}
        onClose={guard.cancelLeave}
        size="md"
        title="ມີຂໍ້ມູນທີ່ຍັງບໍ່ໄດ້ບັນທຶກ"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={guard.cancelLeave}
              className="cursor-pointer transition-colors duration-150"
            >
              ຢູ່ໜ້ານີ້ຕໍ່
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={guard.confirmLeave}
              className="cursor-pointer transition-colors duration-150"
            >
              ອອກໂດຍບໍ່ບັນທຶກ
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-sm leading-relaxed text-foreground">
            ຖ້າອອກຈາກໜ້ານີ້ ຂໍ້ມູນທີ່ປ້ອນໄວ້ຈະຫາຍໄປ. ຕ້ອງການອອກບໍ່?
          </p>
        </div>
      </Dialog>
    </ValuerFormShellContext.Provider>
  );
}

export interface ValuerSectionCardProps {
  id: string;
  stepNumber?: number;
  title: string;
  subtitle?: string;
  status?: ValuerStepStatus;
  headerRight?: ReactNode;
  flushBody?: boolean;
  children: ReactNode;
  className?: string;
}

export function ValuerSectionCard({
  id,
  stepNumber,
  title,
  subtitle,
  status = 'pending',
  headerRight,
  flushBody = false,
  children,
  className,
}: ValuerSectionCardProps) {
  const isComplete = status === 'complete';
  const isError = status === 'error';

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn('scroll-mt-24', className)}
    >
      <Card
        className={cn(
          'overflow-hidden rounded-xl bg-card shadow-card transition-colors duration-150',
          isError ? 'border-[var(--danger-border)]' : 'border-border',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-transparent px-5 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {stepNumber !== undefined && (
              <span
                className={cn(
                  'num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold transition-colors duration-150',
                  isComplete &&
                    'border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]',
                  isError &&
                    'border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]',
                  !isComplete &&
                    !isError &&
                    'border border-border bg-muted/40 text-muted-foreground',
                )}
                aria-hidden="true"
              >
                {isComplete ? (
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                ) : isError ? (
                  <AlertCircle className="h-3 w-3" />
                ) : (
                  stepNumber
                )}
              </span>
            )}
            <div className="min-w-0">
              <h2
                id={`${id}-title`}
                className="text-[15px] font-semibold leading-snug text-foreground"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>
          </div>

          {headerRight && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">{headerRight}</div>
          )}
        </div>

        <div className={flushBody ? undefined : 'p-5 sm:p-6'}>{children}</div>
      </Card>
    </section>
  );
}

export interface ValuerReceiptCardProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  summaryContent: ReactNode;
  paymentContent?: ReactNode;
  readiness?: ValuerReadinessItem[];
  missingHint?: string | null;
  submitLabel: string;
  submittingLabel?: string;
  canSubmit: boolean;
  isSubmitting: boolean;
  onSubmit: () => void;
  onCancel?: () => void;
  submitAriaDescribedBy?: string;
  extraFooterNote?: ReactNode;
}

export function ValuerReceiptCard({
  title,
  subtitle,
  badge,
  summaryContent,
  paymentContent,
  readiness,
  missingHint,
  submitLabel,
  submittingLabel = 'ກຳລັງບັນທຶກ...',
  canSubmit,
  isSubmitting,
  onSubmit,
  onCancel,
  submitAriaDescribedBy,
  extraFooterNote,
}: ValuerReceiptCardProps) {
  const shellCtx = useValuerUnsavedGuard();
  const missingLabels = readiness
    ? readiness.filter((item) => !item.ok).map((item) => item.label)
    : [];
  const resolvedMissingHint =
    missingHint !== undefined
      ? missingHint
      : missingLabels.length > 0
        ? `ຍັງຂາດ: ${missingLabels.join(' · ')}`
        : null;
  const showMissingHint = !canSubmit && Boolean(resolvedMissingHint);

  const handleCancel = () => {
    if (shellCtx && !shellCtx.isExternallyGuarded) {
      shellCtx.requestLeave(onCancel ?? shellCtx.backHref);
      return;
    }
    if (onCancel) {
      onCancel();
      return;
    }
    if (shellCtx) {
      shellCtx.requestLeave(shellCtx.backHref);
    }
  };

  return (
    <Card className="overflow-hidden rounded-xl border-border border-t-2 border-t-primary bg-card shadow-canvas">
      {/* Receipt Header */}
      <div className="px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Receipt
              className="h-4 w-4 shrink-0 text-[var(--gold-text)]"
              aria-hidden="true"
            />
            <h2 className="truncate font-serif text-base font-bold leading-snug text-foreground">
              {title}
            </h2>
          </div>
          {badge && <div className="shrink-0">{badge}</div>}
        </div>
        {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
      </div>

      {/* Live Calculation / Summary Section */}
      <div className="border-t border-border/70 px-5 py-4">{summaryContent}</div>

      {/* Optional Multi-Payment Section */}
      {paymentContent && (
        <div className="border-t border-dashed border-border/80 px-5 py-4">{paymentContent}</div>
      )}

      {/* Missing-Items Hint & Action Buttons */}
      <div className="space-y-3.5 border-t border-border/70 px-5 py-4">
        {showMissingHint && (
          <p
            className="flex items-start gap-2 text-xs leading-snug text-muted-foreground"
            role="status"
          >
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warning-dot)]"
              aria-hidden="true"
            />
            <span>{resolvedMissingHint}</span>
          </p>
        )}

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="w-full cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed sm:w-auto"
          >
            ຍົກເລີກ
          </Button>
          <Button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit || isSubmitting}
            aria-describedby={submitAriaDescribedBy}
            className="w-full flex-1 cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isSubmitting ? submittingLabel : submitLabel}</span>
          </Button>
        </div>

        {extraFooterNote && (
          <div className="text-xs leading-relaxed text-muted-foreground">
            {extraFooterNote}
          </div>
        )}
      </div>
    </Card>
  );
}

export interface ValuerEditGuardProps {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  onRetry?: () => void;
  notEditableReason?: string | null;
  backHref: string;
  backLabel: string;
  loadingLabel?: string;
}

export function ValuerEditGuard({
  isLoading,
  isError,
  error,
  onRetry,
  notEditableReason,
  backHref,
  backLabel,
  loadingLabel = 'ກຳລັງໂຫຼດຂໍ້ມູນລາຍການ...',
}: ValuerEditGuardProps) {
  if (isLoading) {
    return (
      <Card
        className="mx-auto my-8 max-w-xl rounded-xl border-border bg-card p-8 text-center shadow-card"
        data-fade
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--gold)]/40 bg-accent text-[var(--gold-text)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        </div>
        <p className="mt-4 text-base font-semibold text-foreground">{loadingLabel}</p>
        <p className="mt-1 text-xs text-muted-foreground">ກະລຸນາລໍຖ້າຈັກໜ້ອຍ</p>
        <div className="mt-5 flex justify-center">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="cursor-pointer transition-colors duration-150"
          >
            <Link href={backHref}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
          </Button>
        </div>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card
        className="mx-auto my-8 max-w-xl space-y-4 rounded-xl border-border bg-card p-6 shadow-card"
        data-fade
      >
        <QueryErrorNotice error={error} onRetry={onRetry} />
        <div className="flex justify-start">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="cursor-pointer transition-colors duration-150"
          >
            <Link href={backHref}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
          </Button>
        </div>
      </Card>
    );
  }

  if (notEditableReason) {
    return (
      <Card
        className="mx-auto my-8 max-w-xl space-y-4 rounded-xl border-border bg-card p-6 shadow-card"
        data-fade
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-serif text-lg font-bold text-foreground">
              ບໍ່ສາມາດແກ້ໄຂລາຍການນີ້ໄດ້
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              ລາຍການທີ່ຜ່ານການອະນຸມັດ ຫຼື ຍົກເລີກແລ້ວຈະບໍ່ສາມາດແກ້ໄຂໄດ້
            </p>
          </div>
        </div>

        <Alert variant="warning">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{notEditableReason}</AlertDescription>
        </Alert>

        <div className="flex justify-start pt-1">
          <Button
            asChild
            variant="outline"
            className="cursor-pointer transition-colors duration-150"
          >
            <Link href={backHref}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
          </Button>
        </div>
      </Card>
    );
  }

  return null;
}
