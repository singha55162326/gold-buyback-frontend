'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import * as ToastPrimitive from '@radix-ui/react-toast';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string;
}

interface ToastApi {
  /** Something worked. Auto-dismisses. */
  success: (title: string, body?: string) => void;
  /** Something failed. Stays longer — a failed save must not vanish unread. */
  error: (title: string, body?: string) => void;
  info: (title: string, body?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION: Record<ToastTone, number> = {
  success: 4_000,
  info: 5_000,
  error: 8_000,
};

const TONE_STYLE: Record<
  ToastTone,
  { ring: string; icon: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    ring: 'border-[var(--success-border)]',
    icon: 'text-[var(--success-dot)]',
    Icon: CheckCircle2,
  },
  error: {
    ring: 'border-[var(--danger-border)]',
    icon: 'text-[var(--danger-dot)]',
    Icon: AlertCircle,
  },
  info: {
    ring: 'border-border',
    icon: 'text-[var(--gold)]',
    Icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback((tone: ToastTone, title: string, body?: string) => {
    const id = nextId.current++;
    setItems((prev) => {
      const next = [...prev, { id, tone, title, body }];
      return next.length > 4 ? next.slice(next.length - 4) : next;
    });
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (title, body) => push('success', title, body),
      error: (title, body) => push('error', title, body),
      info: (title, body) => push('info', title, body),
    }),
    [push],
  );

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={api}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}

        {items.map((t) => {
          const { ring, icon, Icon } = TONE_STYLE[t.tone];
          return (
            <ToastPrimitive.Root
              key={t.id}
              duration={DURATION[t.tone]}
              onOpenChange={(open) => {
                if (!open) dismiss(t.id);
              }}
              className={cn('toast', ring)}
            >
              <Icon className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', icon)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <ToastPrimitive.Title className="text-sm font-semibold text-foreground">
                  {t.title}
                </ToastPrimitive.Title>
                {t.body && (
                  <ToastPrimitive.Description className="mt-0.5 break-words text-xs text-muted-foreground">
                    {t.body}
                  </ToastPrimitive.Description>
                )}
              </div>
              <ToastPrimitive.Close
                aria-label="ປິດ"
                className="-my-1 -mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}

        <ToastPrimitive.Viewport className="toast-viewport" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  return (
    ctx ?? {
      success: () => undefined,
      error: () => undefined,
      info: () => undefined,
    }
  );
}
