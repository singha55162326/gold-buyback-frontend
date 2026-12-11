'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as Collapsible from '@radix-ui/react-collapsible';
import { ChevronRight, Search } from 'lucide-react';
import { navForRole, type NavGroup, type Role } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { LogoLockup } from './logo';

const OPEN_GROUPS_KEY = 'kpv.nav.openGroups';

/** Per-viewer convenience only; a blocked store must not break the nav. */
function readOpenGroups(): string[] | null {
  try {
    const raw = window.localStorage.getItem(OPEN_GROUPS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

function writeOpenGroups(groups: string[]): void {
  try {
    window.localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(groups));
  } catch {
    /* private mode — the nav still works, it just forgets. */
  }
}

/**
 * Searchable accordion navigation list used inside the mobile navigation Sheet
 * (and preserved as `Sidebar` export for backward compatibility).
 */
export function Sidebar({
  role,
  onNavigate,
  showBrand = true,
}: {
  role: Role;
  onNavigate?: () => void;
  showBrand?: boolean;
}) {
  const pathname = usePathname();
  const groups = useMemo(() => navForRole(role), [role]);
  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const activeGroup = useMemo(
    () =>
      groups.find((g) =>
        g.items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`)),
      )?.labelLo ?? null,
    [groups, pathname],
  );

  useEffect(() => {
    const stored = readOpenGroups();
    setOpenGroups(stored ?? (activeGroup ? [activeGroup] : [groups[0]?.labelLo ?? '']));
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated || !activeGroup) return;
    setOpenGroups((prev) => (prev.includes(activeGroup) ? prev : [...prev, activeGroup]));
  }, [activeGroup, hydrated]);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => {
      const next = prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label];
      writeOpenGroups(next);
      return next;
    });
  };

  const filtered: NavGroup[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) =>
            i.labelLo.toLowerCase().includes(q) ||
            i.section.toLowerCase().includes(q) ||
            i.href.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const searching = query.trim().length > 0;

  return (
    <nav className="flex h-full flex-col" aria-label="ເມນູຫຼັກ">
      <div className="space-y-3 border-b border-border pb-3">
        {showBrand && <LogoLockup className="h-9 w-9" />}

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ຄົ້ນຫາເມນູ ຫຼື §ຂໍ້"
            aria-label="ຄົ້ນຫາເມນູ"
            className="pl-9"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-3 pr-1">
        {filtered.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">ບໍ່ພົບເມນູ</p>
        )}

        {filtered.map((group) => {
          const open = searching || openGroups.includes(group.labelLo);

          return (
            <Collapsible.Root
              key={group.labelLo}
              open={open}
              onOpenChange={() => !searching && toggleGroup(group.labelLo)}
              className="mb-1.5"
            >
              <Collapsible.Trigger
                disabled={searching}
                className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-md px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-default"
              >
                <span className="truncate">{group.labelLo}</span>
                <span className="flex items-center gap-1.5">
                  <span className="num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-secondary px-1.5 text-[11px] font-medium text-muted-foreground">
                    {group.items.length}
                  </span>
                  {!searching && (
                    <ChevronRight
                      className={cn(
                        'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
                        open && 'rotate-90',
                      )}
                      aria-hidden="true"
                    />
                  )}
                </span>
              </Collapsible.Trigger>

              <Collapsible.Content className="overflow-hidden">
                <ul className="ml-2.5 mt-1 space-y-0.5 border-l border-border pl-2.5">
                  {group.items.map((item) => {
                    const active =
                      pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex min-h-[38px] items-center justify-between gap-2 rounded-md px-2.5 text-[13.5px] transition-colors',
                            active
                              ? 'border-l-2 border-[var(--gold)] bg-primary/10 font-semibold text-primary'
                              : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                          )}
                        >
                          <span className="truncate">{item.labelLo}</span>
                          {item.section && (
                            <span
                              className={cn(
                                'num shrink-0 text-[10px]',
                                active ? 'text-[var(--gold-text)]' : 'text-muted-foreground',
                              )}
                            >
                              {item.section}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Collapsible.Content>
            </Collapsible.Root>
          );
        })}
      </div>
    </nav>
  );
}
