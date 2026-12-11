'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
} from 'lucide-react';
import type { SessionUser } from '@/lib/api';
import { findNavItem, navForRole, type NavGroup, type NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { LogoMark } from './logo';
import { NotificationBell } from './notification-bell';
import { Sidebar } from './sidebar';
import { ThemeToggle } from './theme-toggle';

export const ROLE_LABEL_LO: Record<SessionUser['role'], string> = {
  ADMIN: 'Admin',
  MANAGER: 'ຜູ້ຈັດການ',
  PAYMENT: 'ພະນັກງານການເງິນ',
  VALUER: 'ຜູ້ປະເມີນລາຄາ',
  FINANCIAL_CONTROLLER: 'Financial Controller',
  WAREHOUSE: 'ຜູ້ຈັດການສາງ',
};

const GROUP_SHORT_LABEL: Record<string, string> = {
  'ຂໍ້ມູນຫຼັກ (Admin)': 'Admin',
  'ການເງິນ (Payment)': 'Payment',
  'ຜູ້ປະເມີນລາຄາ (Valuer)': 'Valuer',
  'Financial Controller': 'FC',
  'ສາງຄຳ (Warehouse)': 'ສາງຄຳ',
  'ບັນຊີ & ລາຍງານ': 'ບັນຊີ & ລາຍງານ',
};

function initials(name: string): string {
  return name.trim().slice(0, 2);
}

function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Navbar({
  user,
  onLogout,
}: {
  user: SessionUser;
  onLogout: () => Promise<void> | void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const groups = useMemo(() => navForRole(user.role), [user.role]);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Close mobile drawer when route changes
  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  // Global Quick-Jump keyboard shortcut: Ctrl/Cmd+K or `/` outside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const editable = (e.target as HTMLElement | null)?.isContentEditable;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editable) return;
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setHighlightIdx(0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  const overviewGroup = useMemo(
    () => groups.find((g) => g.labelLo === 'ພາບລວມ'),
    [groups],
  );
  const dashboardItem = overviewGroup?.items.find((i) => i.href === '/dashboard');
  const helpItem = overviewGroup?.items.find((i) => i.href === '/help');
  const moduleGroups = useMemo(
    () => groups.filter((g) => g.labelLo !== 'ພາບລວມ'),
    [groups],
  );

  const currentItem = useMemo(() => {
    const exact = findNavItem(pathname);
    if (exact) return exact;
    return groups
      .flatMap((g) => g.items)
      .find((i) => isRouteActive(pathname, i.href));
  }, [groups, pathname]);

  const activeGroup: NavGroup | undefined = useMemo(
    () =>
      groups.find((g) =>
        g.items.some((i) => isRouteActive(pathname, i.href)),
      ),
    [groups, pathname],
  );

  const filteredItems: Array<{ group: string; item: NavItem }> = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = groups.flatMap((g) => g.items.map((item) => ({ group: g.labelLo, item })));
    if (!q) return all;
    return all.filter(
      ({ item, group }) =>
        item.labelLo.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q) ||
        group.toLowerCase().includes(q),
    );
  }, [groups, query]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => (i - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredItems[highlightIdx];
      if (target) {
        setSearchOpen(false);
        router.push(target.item.href);
      }
    }
  };

  return (
    <div className="no-print sticky top-0 z-30">
      {/* ── Primary Top Navbar (30% Rich KPV Crimson + 1px Gold Bottom Edge) ── */}
      <header className="h-16 border-b border-[#C99B35]/35 bg-[var(--nav-bg)] text-[var(--nav-fg)] shadow-sm">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          {/* Left: Mobile Drawer Trigger + Brand */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label="ເປີດເມນູ"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--nav-border)] bg-[var(--nav-hover)] text-[var(--nav-fg)] transition-colors hover:bg-[var(--nav-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(320px,88vw)] p-4">
                <SheetHeader className="sr-only">
                  <SheetTitle>ເມນູຫຼັກ</SheetTitle>
                  <SheetDescription>ນຳທາງລະບົບຮ້ານຄຳພູວົງ</SheetDescription>
                </SheetHeader>
                <Sidebar role={user.role} onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>

            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 rounded-md py-1 pr-1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogoMark className="h-8 w-8 shrink-0 text-[var(--gold-bright)]" />
              <div className="hidden min-w-0 sm:block">
                <div className="truncate font-serif text-[16px] font-bold leading-tight text-[var(--nav-fg)]">
                  ຄຳພູວົງ
                </div>
                <div className="font-latin text-[9.5px] font-semibold uppercase tracking-[0.34em] text-[var(--gold-bright)]">
                  KPV
                </div>
              </div>
            </Link>
          </div>

          {/* Center: Horizontal Role-Filtered Navigation (lg+) */}
          <nav
            aria-label="ເມນູຫຼັກ"
            className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex"
          >
            {dashboardItem && (
              <Link
                href={dashboardItem.href}
                aria-current={isRouteActive(pathname, dashboardItem.href) ? 'page' : undefined}
                className={cn(
                  'relative inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[13.5px] font-medium transition-colors',
                  isRouteActive(pathname, dashboardItem.href)
                    ? 'bg-[var(--nav-active)] font-semibold text-[var(--nav-fg)] after:absolute after:bottom-0 after:left-2.5 after:right-2.5 after:h-[2px] after:rounded-full after:bg-[var(--gold-bright)]'
                    : 'text-[var(--nav-muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--nav-fg)]',
                )}
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{dashboardItem.labelLo}</span>
              </Link>
            )}

            {moduleGroups.map((group) => {
              const groupActive = group.items.some((i) => isRouteActive(pathname, i.href));
              const isWide = group.items.length > 8;
              const shortLabel = GROUP_SHORT_LABEL[group.labelLo] ?? group.labelLo;

              return (
                <DropdownMenu key={group.labelLo}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        'relative inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:px-3',
                        groupActive
                          ? 'bg-[var(--nav-active)] font-semibold text-[var(--nav-fg)] after:absolute after:bottom-0 after:left-2.5 after:right-2.5 after:h-[2px] after:rounded-full after:bg-[var(--gold-bright)]'
                          : 'text-[var(--nav-muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--nav-fg)]',
                      )}
                    >
                      <span className="truncate">{shortLabel}</span>
                      <ChevronDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>

                  <DropdownMenuContent
                    align="start"
                    className={cn('p-2', isWide ? 'w-[560px]' : 'w-[310px]')}
                  >
                    <DropdownMenuLabel className="flex items-center justify-between px-2 py-1.5">
                      <span className="text-xs font-semibold text-foreground">{group.labelLo}</span>
                      <Badge variant="secondary" className="num px-1.5 py-0 text-[10px]">
                        {group.items.length}
                      </Badge>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />

                    <div
                      className={cn(
                        'mt-1 grid gap-0.5',
                        isWide ? 'grid-cols-2 gap-x-1.5' : 'grid-cols-1',
                      )}
                    >
                      {group.items.map((item) => {
                        const active = isRouteActive(pathname, item.href);
                        return (
                          <DropdownMenuItem key={item.href} asChild>
                            <Link
                              href={item.href}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[13px]',
                                active
                                  ? 'bg-primary/10 font-semibold text-primary'
                                  : 'text-foreground',
                              )}
                            >
                              <span className="truncate">{item.labelLo}</span>
                              {item.section && (
                                <span
                                  className={cn(
                                    'num shrink-0 text-[10px]',
                                    active
                                      ? 'font-semibold text-[var(--gold-text)]'
                                      : 'text-muted-foreground',
                                  )}
                                >
                                  {item.section}
                                </span>
                              )}
                            </Link>
                          </DropdownMenuItem>
                        );
                      })}
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })}

            {helpItem && (
              <Link
                href={helpItem.href}
                aria-current={isRouteActive(pathname, helpItem.href) ? 'page' : undefined}
                title={helpItem.labelLo}
                className={cn(
                  'relative inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13.5px] font-medium transition-colors',
                  isRouteActive(pathname, helpItem.href)
                    ? 'bg-[var(--nav-active)] font-semibold text-[var(--nav-fg)] after:absolute after:bottom-0 after:left-2.5 after:right-2.5 after:h-[2px] after:rounded-full after:bg-[var(--gold-bright)]'
                    : 'text-[var(--nav-muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--nav-fg)]',
                )}
              >
                <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">ຄູ່ມື</span>
              </Link>
            )}
          </nav>

          {/* Right: Quick Search + Notifications + Theme + User Profile */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="ຄົ້ນຫາເມນູ"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--nav-border)] bg-[var(--nav-hover)] px-2.5 text-xs text-[var(--nav-muted)] transition-colors hover:bg-[var(--nav-active)] hover:text-[var(--nav-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">ຄົ້ນຫາເມນູ</span>
              <kbd className="hidden rounded border border-[var(--nav-border)] px-1 py-0.5 font-mono text-[10px] text-[var(--gold-bright)] xl:inline">
                Ctrl K
              </kbd>
            </button>

            <NotificationBell variant="navbar" />
            <ThemeToggle variant="navbar" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="ເມນູຜູ້ໃຊ້"
                  className="flex h-9 items-center gap-2 rounded-md border border-[var(--nav-border)] bg-[var(--nav-hover)] pl-1 pr-1 text-left transition-colors hover:bg-[var(--nav-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pr-2.5"
                >
                  <Avatar className="h-7 w-7 border-[var(--gold-bright)]/50 bg-[var(--gold)]">
                    <AvatarFallback className="bg-[var(--gold)] text-[11px] font-bold text-[var(--on-gold)]">
                      {initials(user.fullName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden min-w-0 sm:block">
                    <span className="block max-w-[130px] truncate text-xs font-semibold leading-tight text-[var(--nav-fg)]">
                      {user.fullName}
                    </span>
                    <span className="block max-w-[130px] truncate text-[10.5px] leading-tight text-[var(--nav-muted)]">
                      {ROLE_LABEL_LO[user.role]}
                    </span>
                  </span>
                  <ChevronDown
                    className="hidden h-3.5 w-3.5 text-[var(--nav-muted)] sm:block"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2.5 py-2">
                  <div className="truncate text-sm font-semibold text-foreground">
                    {user.fullName}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {user.username} · {ROLE_LABEL_LO[user.role]}
                  </div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void onLogout()}
                  className="text-danger focus:bg-[var(--danger-bg)] focus:text-danger"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>ອອກຈາກລະບົບ</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* ── Contextual Sub-Navbar Strip (Warm White/Linen Surface + 1-Click Sibling Tabs) ── */}
      {activeGroup && (
        <div className="border-b border-border bg-card/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
              <span className="mr-2 hidden shrink-0 text-xs font-semibold text-muted-foreground md:inline">
                {activeGroup.labelLo}
              </span>
              <span
                className="mr-2 hidden h-4 w-px shrink-0 bg-border md:inline-block"
                aria-hidden="true"
              />
              {activeGroup.items.map((item) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] transition-colors',
                      active
                        ? 'font-semibold text-primary after:absolute after:-bottom-1 after:left-2 after:right-2 after:h-[2px] after:rounded-full after:bg-[var(--gold)]'
                        : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                    )}
                  >
                    {item.labelLo}
                  </Link>
                );
              })}
            </div>

            {currentItem?.section && (
              <Badge variant="gold" className="num hidden shrink-0 sm:inline-flex">
                TOR {currentItem.section}
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* ── Quick-Jump Search Dialog (Ctrl+K / `/`) ── */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>ຄົ້ນຫາເມນູ</DialogTitle>
            <DialogDescription>ຄົ້ນຫາໜ້າຈໍຕາມຊື່ ຫຼື ຂໍ້ TOR</DialogDescription>
          </DialogHeader>

          <div className="flex items-center border-b border-border px-4 py-3">
            <Search className="mr-2.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="ຄົ້ນຫາເມນູ ຫຼື §ຂໍ້"
              aria-label="ຄົ້ນຫາເມນູ"
              className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>

          <div className="max-h-[380px] overflow-y-auto p-2">
            {filteredItems.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                ບໍ່ພົບເມນູ
              </div>
            ) : (
              <ul className="space-y-0.5">
                {filteredItems.map(({ group, item }, idx) => {
                  const active = isRouteActive(pathname, item.href);
                  const highlighted = idx === highlightIdx;
                  return (
                    <li key={item.href}>
                      <button
                        type="button"
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => {
                          setSearchOpen(false);
                          router.push(item.href);
                        }}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors',
                          highlighted
                            ? 'bg-secondary text-foreground'
                            : 'text-foreground hover:bg-secondary/60',
                          active && 'font-semibold text-primary',
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{item.labelLo}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {group}
                          </span>
                        </span>
                        {item.section && (
                          <Badge variant="gold" className="num shrink-0 text-[10px]">
                            {item.section}
                          </Badge>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
