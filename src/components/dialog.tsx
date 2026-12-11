'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"]):not([disabled])';

const isVisible = (el: HTMLElement) => el.offsetParent !== null || el.getClientRects().length > 0;

/**
 * Modal dialog with portal, Escape close (scrim click only when `dismissOnScrim`),
 * focus trap, focus restoration, and body scroll lock.
 */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  flushBody = false,
  dismissOnScrim = false,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl' | '2xl';
  /** Let the caller own body padding & scrolling (e.g. a 2-column split modal). */
  flushBody?: boolean;
  /** Close on a click outside the panel. Off by default: a stray click must not discard a half-filled form. */
  dismissOnScrim?: boolean;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current && typeof document !== 'undefined') {
    openerRef.current = document.activeElement as HTMLElement | null;
  }
  wasOpenRef.current = open;

  useEffect(() => {
    if (!open) return;
    const opener = openerRef.current;
    const panel = panelRef.current;

    const inBody = Array.from(
      panel?.querySelectorAll<HTMLElement>(`[data-dialog-body] :is(${FOCUSABLE})`) ?? [],
    ).filter(isVisible);
    const alreadyInside = panel?.contains(document.activeElement) && document.activeElement !== panel;
    const first =
      inBody[0] ?? Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).find(isVisible);
    if (!alreadyInside) (first ?? panel)?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
      if (items.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === firstEl || active === panel)) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      } else if (!panel.contains(active)) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);

    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="dialog-scrim"
      onMouseDown={(e) => {
        if (dismissOnScrim && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'dialog-panel overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl',
          size === '2xl'
            ? 'max-w-[1140px]'
            : size === 'xl'
            ? 'max-w-[960px]'
            : size === 'lg'
            ? 'max-w-[760px]'
            : 'max-w-[560px]',
        )}
      >
        <div className="dialog-head items-center bg-card">
          <div className="min-w-0">
            <h2 id={titleId} className="font-serif text-xl font-bold leading-snug text-foreground">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="ປິດ"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div
          data-dialog-body
          tabIndex={flushBody ? undefined : 0}
          className={
            flushBody
              ? 'flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden'
              : 'dialog-body'
          }
        >
          {children}
        </div>
        {footer && <div className="dialog-foot bg-secondary/40">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
