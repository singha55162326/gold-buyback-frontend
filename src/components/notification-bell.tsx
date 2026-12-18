'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { ApiError, getStoredUser, type SessionUser } from '@/lib/api';
import {
  NOTIFICATION_KIND_LABEL_LO,
  notificationsApi,
  resolveNotificationHref,
  type NotificationItem,
  type NotificationListResponse,
} from '@/lib/notifications';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { formatDateTime } from '@/lib/format';
import { useToast } from '@/components/toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** ນອກ component ເພື່ອໃຫ້ເປັນອ້າງອີງດຽວກັນທຸກຮອບ render. */
const LIVE_KEYS = ['notifications'] as const;
const PAGE_SIZE = 20;

type NotificationFilter = 'all' | 'unread';

/**
 * TOR §10 — real-time alerts along the approval chain. The socket only
 * invalidates the query; the list itself is always served from the API.
 */
export function NotificationBell({
  user,
  variant = 'navbar',
}: {
  user?: SessionUser;
  variant?: 'navbar' | 'default';
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('unread');

  const activeUser = user ?? getStoredUser();
  const userId = activeUser?.id ?? 'anonymous';
  const role = activeUser?.role;

  const queryKey = ['notifications', userId, filter] as const;

  const {
    data,
    isLoading,
    isError,
    error,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      notificationsApi.list({
        unread: filter === 'unread',
        limit: PAGE_SIZE,
        cursor: pageParam,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(activeUser),
    refetchInterval: 60_000,
  });

  useRealtimeInvalidate(LIVE_KEYS);

  const items: NotificationItem[] = data?.pages.flatMap((page) => page.items) ?? [];
  const cachedUnread = queryClient.getQueryData<InfiniteData<NotificationListResponse>>([
    'notifications',
    userId,
    'unread',
  ]);
  const cachedAll = queryClient.getQueryData<InfiniteData<NotificationListResponse>>([
    'notifications',
    userId,
    'all',
  ]);
  const unreadCount =
    data?.pages[0]?.unreadCount ??
    cachedUnread?.pages[0]?.unreadCount ??
    cachedAll?.pages[0]?.unreadCount ??
    0;

  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications', userId] });
      const nowIso = new Date().toISOString();

      const applyOptimistic = (
        prev: InfiniteData<NotificationListResponse> | undefined,
        removeIfUnreadFilter: boolean,
      ): InfiniteData<NotificationListResponse> | undefined => {
        if (!prev) return prev;
        let wasUnread = false;
        const pages = prev.pages.map((page) => {
          const nextItems = page.items
            .map((item) => {
              if (item.id !== id) return item;
              if (!item.isRead) wasUnread = true;
              return { ...item, readAt: item.readAt ?? nowIso, isRead: true };
            })
            .filter((item) => !(removeIfUnreadFilter && item.id === id));
          return { ...page, items: nextItems };
        });

        if (!wasUnread) return prev;
        return {
          ...prev,
          pages: pages.map((page) => ({
            ...page,
            unreadCount: Math.max(0, page.unreadCount - 1),
          })),
        };
      };

      queryClient.setQueryData<InfiniteData<NotificationListResponse>>(
        ['notifications', userId, 'all'],
        (prev) => applyOptimistic(prev, false),
      );
      queryClient.setQueryData<InfiniteData<NotificationListResponse>>(
        ['notifications', userId, 'unread'],
        (prev) => applyOptimistic(prev, true),
      );
    },
    onError: (err) => {
      toast.error(
        'ບໍ່ສຳເລັດ',
        err instanceof ApiError ? err.message : 'ບໍ່ສາມາດບັນທຶກສະຖານະການອ່ານໄດ້',
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', userId] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications', userId] });
    },
    onError: (err) => {
      toast.error(
        'ບໍ່ສຳເລັດ',
        err instanceof ApiError ? err.message : 'ບໍ່ສາມາດໝາຍວ່າອ່ານທັງໝົດໄດ້',
      );
    },
  });

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setFilter('unread');
      void queryClient.invalidateQueries({ queryKey: ['notifications', userId] });
    }
  };

  const handleSelectItem = (item: NotificationItem) => {
    if (!item.isRead) {
      markRead.mutate(item.id);
    }

    const href = resolveNotificationHref(item, role);
    if (href) {
      setOpen(false);
      router.push(href);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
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
          {unreadCount > 0 && (
            <span className="num absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[10px] font-bold leading-none text-[var(--on-gold)] shadow-sm">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[min(390px,calc(100vw-2rem))] p-0">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">ການແຈ້ງເຕືອນ</span>
            {unreadCount > 0 && (
              <Badge variant="gold" className="num text-[11px]">
                {unreadCount} ໃໝ່
              </Badge>
            )}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--gold-text)] transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {markAllRead.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>ອ່ານທັງໝົດ</span>
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 border-b border-border bg-secondary/40 px-3 py-1.5">
          <button
            type="button"
            onClick={() => setFilter('unread')}
            aria-pressed={filter === 'unread'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              filter === 'unread'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span>ຍັງບໍ່ອ່ານ</span>
            {unreadCount > 0 && (
              <span className="num rounded-full bg-[var(--gold)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--gold-text)]">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              filter === 'all'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            ທັງໝົດ
          </button>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>ກຳລັງໂຫຼດການແຈ້ງເຕືອນ...</span>
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-8 text-center">
            <AlertCircle className="h-5 w-5 text-danger" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-foreground">ໂຫຼດການແຈ້ງເຕືອນບໍ່ສຳເລັດ</div>
              <div className="text-xs text-muted-foreground">
                {error instanceof ApiError ? error.message : 'ກະລຸນາລອງໃໝ່ອີກຄັ້ງ'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ລອງໃໝ່</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 px-4 py-8 text-center">
            <div className="text-sm text-muted-foreground">
              {filter === 'unread' ? 'ບໍ່ມີການແຈ້ງເຕືອນທີ່ຍັງບໍ່ອ່ານ' : 'ບໍ່ມີການແຈ້ງເຕືອນ'}
            </div>
            {filter === 'unread' && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                ເບິ່ງການແຈ້ງເຕືອນທັງໝົດ
              </button>
            )}
          </div>
        ) : (
          <ScrollArea className="max-h-96">
            <ul className="divide-y divide-border">
              {items.map((n) => {
                const href = resolveNotificationHref(n, role);
                const kindLabel = n.kind ? NOTIFICATION_KIND_LABEL_LO[n.kind] : null;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectItem(n)}
                      className={cn(
                        'group block w-full px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        n.isRead
                          ? 'bg-card text-muted-foreground hover:bg-secondary/60'
                          : 'bg-accent/60 hover:bg-accent',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {kindLabel && (
                              <span className="inline-flex items-center rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {kindLabel}
                              </span>
                            )}
                            {n.resolvedAt && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                <span>ດຳເນີນການແລ້ວ</span>
                              </span>
                            )}
                          </div>
                          <div
                            className={cn(
                              'mt-1 leading-snug',
                              n.isRead ? 'font-normal text-foreground/85' : 'font-semibold text-foreground',
                            )}
                          >
                            {n.title}
                          </div>
                        </div>

                        <div className="mt-1 flex shrink-0 items-center gap-1.5">
                          {!n.isRead && (
                            <span
                              className="h-2 w-2 rounded-full bg-[var(--gold)]"
                              aria-label="ຍັງບໍ່ອ່ານ"
                            />
                          )}
                          {href && (
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>

                      {n.body && (
                        <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {n.body}
                        </div>
                      )}
                      <div className="num mt-1 text-[11px] text-muted-foreground">
                        {formatDateTime(n.createdAt)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {hasNextPage && (
              <div className="border-t border-border p-2">
                <button
                  type="button"
                  onClick={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
                >
                  {isFetchingNextPage ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>ກຳລັງໂຫຼດ...</span>
                    </>
                  ) : (
                    <span>ໂຫຼດເພີ່ມ</span>
                  )}
                </button>
              </div>
            )}
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
