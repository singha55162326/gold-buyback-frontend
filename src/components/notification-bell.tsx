'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { formatDateTime } from '@/lib/format';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** ນອກ component ເພື່ອໃຫ້ເປັນອ້າງອີງດຽວກັນທຸກຮອບ render. */
const LIVE_KEYS = ['notifications'] as const;

interface NotificationRow {
  id: string;
  title: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
}

/**
 * TOR §10 — real-time alerts along the approval chain. The socket only
 * invalidates the query; the list itself is always served from the API.
 */
export function NotificationBell({ variant = 'navbar' }: { variant?: 'navbar' | 'default' }) {
  const [open, setOpen] = useState(false);

  const { data = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<NotificationRow[]>('/notifications'),
    refetchInterval: 60_000,
  });

  useRealtimeInvalidate(LIVE_KEYS);

  const unread = data.filter((n) => !n.readAt).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            variant === 'navbar'
              ? 'border-[var(--nav-border)] bg-[var(--nav-hover)] text-[var(--nav-fg)] hover:bg-[var(--nav-active)]'
              : 'border-border bg-card text-foreground shadow-sm hover:bg-secondary',
          )}
          aria-label="ການແຈ້ງເຕືອນ"
          aria-expanded={open}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">ແຈ້ງເຕືອນ</span>
          {unread > 0 && (
            <span className="num absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[10px] font-bold leading-none text-[var(--on-gold)] shadow-sm">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[min(360px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="text-sm font-semibold text-foreground">ການແຈ້ງເຕືອນ</span>
          {unread > 0 && (
            <Badge variant="gold" className="num text-[11px]">
              {unread} ໃໝ່
            </Badge>
          )}
        </div>

        {data.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            ບໍ່ມີການແຈ້ງເຕືອນ
          </div>
        ) : (
          <ScrollArea className="max-h-96">
            <ul className="divide-y divide-border">
              {data.map((n) => (
                <li
                  key={n.id}
                  className={cn(
                    'px-4 py-3 text-sm transition-colors',
                    n.readAt ? 'bg-card text-muted-foreground' : 'bg-accent/60',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-foreground">{n.title}</div>
                    {!n.readAt && (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--gold)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {n.body && <div className="mt-0.5 text-xs text-muted-foreground">{n.body}</div>}
                  <div className="num mt-1 text-[11px] text-muted-foreground">
                    {formatDateTime(n.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
