'use client';

import { Moon, Sun } from 'lucide-react';
import { getTheme, setTheme, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';

export function ThemeToggle({
  className = '',
  variant = 'default',
}: {
  className?: string;
  variant?: 'default' | 'navbar';
}) {
  // Stateless: pre-paint script sets <html data-theme> before hydration, and CSS
  // `.theme-icon-light` / `.theme-icon-dark` selects the right icon with zero flash.
  const toggle = () => {
    const next: Theme = getTheme() === 'light' ? 'dark' : 'light';
    setTheme(next);
  };

  return (
    <button
      type="button"
      aria-label="ສະຫຼັບຮູບແບບສີ"
      onClick={toggle}
      className={cn(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        variant === 'navbar'
          ? 'border-[var(--nav-border)] bg-[var(--nav-hover)] text-[var(--nav-fg)] hover:bg-[var(--nav-active)]'
          : 'border-border bg-card text-foreground shadow-sm hover:bg-secondary',
        className,
      )}
    >
      {/* Moon while light is active, Sun while dark is active */}
      <Moon className="theme-icon-light h-4 w-4" aria-hidden="true" />
      <Sun className="theme-icon-dark h-4 w-4 text-[var(--gold-bright)]" aria-hidden="true" />
    </button>
  );
}
