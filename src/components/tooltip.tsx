'use client';

import * as TooltipPrimitive from '@radix-ui/react-tooltip';

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={150} skipDelayDuration={200}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

/**
 * ກ່ອງຄຳອະທິບາຍ (Tooltip) ເມື່ອເອົາເມົາໄປຊີ້ປຸ່ມ.
 */
export function Tooltip({
  content,
  side = 'top',
  children,
}: {
  content: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: React.ReactNode;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-50 rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] shadow-[var(--card-shadow)]"
        >
          {content}
          <TooltipPrimitive.Arrow className="fill-[var(--surface-solid)]" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
