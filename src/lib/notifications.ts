'use client';

import { api, type SessionUser } from '@/lib/api';
import { navForRole, type Role } from '@/lib/nav';

export type NotificationKind =
  | 'BUYBACK_CREATED'
  | 'EXCHANGE_CREATED'
  | 'CREDIT_CREATED'
  | 'APPROVAL_RESULT'
  | 'CASH_REQUEST'
  | 'SHIFT_CLOSE'
  | 'GOLD_HANDOVER'
  | 'STOCK_OUT_APPROVAL'
  | 'LABOR_FEE_PAYMENT'
  | 'FACTORY_ASSESSMENT';

export interface NotificationItem {
  id: string;
  kind?: NotificationKind;
  title: string;
  body: string | null;
  refType?: string | null;
  refId?: string | null;
  createdAt: string;
  readAt: string | null;
  resolvedAt?: string | null;
  isRead: boolean;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unreadCount: number;
  nextCursor: string | null;
}

export interface ListNotificationsParams {
  unread?: boolean;
  limit?: number;
  cursor?: string;
}

function normalizeListResponse(
  raw: NotificationListResponse | NotificationItem[],
): NotificationListResponse {
  if (Array.isArray(raw)) {
    const items = raw.map((item) => ({
      ...item,
      isRead: item.isRead ?? Boolean(item.readAt || item.resolvedAt),
    }));
    return {
      items,
      unreadCount: items.filter((i) => !i.isRead).length,
      nextCursor: null,
    };
  }
  return {
    items: (raw.items ?? []).map((item) => ({
      ...item,
      isRead: item.isRead ?? Boolean(item.readAt || item.resolvedAt),
    })),
    unreadCount: raw.unreadCount ?? 0,
    nextCursor: raw.nextCursor ?? null,
  };
}

export const notificationsApi = {
  async list(params: ListNotificationsParams = {}): Promise<NotificationListResponse> {
    const query = new URLSearchParams();
    if (params.unread) query.set('unread', 'true');
    if (params.limit) query.set('limit', String(params.limit));
    if (params.cursor) query.set('cursor', params.cursor);
    const qs = query.toString();
    const raw = await api.get<NotificationListResponse | NotificationItem[]>(
      `/notifications${qs ? `?${qs}` : ''}`,
    );
    return normalizeListResponse(raw);
  },

  markRead(id: string) {
    return api.patch<{ id: string; readAt: string; resolvedAt: string | null; isRead: boolean }>(
      `/notifications/${encodeURIComponent(id)}/read`,
    );
  },

  markAllRead() {
    return api.patch<{ count: number }>('/notifications/read-all');
  },
};

export const NOTIFICATION_KIND_LABEL_LO: Record<NotificationKind, string> = {
  BUYBACK_CREATED: 'Buyback',
  EXCHANGE_CREATED: 'ປ່ຽນເປັນເງິນ',
  CREDIT_CREATED: 'ສິນເຊື່ອ',
  APPROVAL_RESULT: 'ຜົນອະນຸມັດ',
  CASH_REQUEST: 'ເບີກ/ມອບເງິນ',
  SHIFT_CLOSE: 'ປິດກະ',
  GOLD_HANDOVER: 'ມອບຄຳ',
  STOCK_OUT_APPROVAL: 'Stock OUT',
  LABOR_FEE_PAYMENT: 'ຄ່າແຮງ',
  FACTORY_ASSESSMENT: 'FACTORY',
};

function candidateHref(item: Pick<NotificationItem, 'kind' | 'refType'>): string | null {
  switch (item.kind) {
    case 'BUYBACK_CREATED':
    case 'EXCHANGE_CREATED':
    case 'CREDIT_CREATED':
      return '/payment/approvals';
    case 'CASH_REQUEST':
    case 'SHIFT_CLOSE':
      return '/fc/approvals';
    case 'GOLD_HANDOVER':
    case 'STOCK_OUT_APPROVAL':
      return '/stock/approvals';
    case 'FACTORY_ASSESSMENT':
      return '/stock/factory';
    case 'APPROVAL_RESULT':
      switch (item.refType) {
        case 'Buyback':
          return '/valuer/buyback';
        case 'GoldExchange':
          return '/valuer/exchange';
        case 'GoldCredit':
          return '/valuer/credit';
        case 'CashRequest':
          return '/payment/wallet';
        case 'Shift':
          return '/dashboard';
        case 'GoldHandover':
          return '/payment/old-gold';
        case 'StockMovement':
          return '/stock/approvals';
        default:
          return null;
      }
    default:
      return null;
  }
}

/**
 * Resolve the destination screen for a notification item, verified against the
 * current user's role permissions so we never navigate to a forbidden route.
 */
export function resolveNotificationHref(
  item: Pick<NotificationItem, 'kind' | 'refType'>,
  role: Role | SessionUser['role'] | undefined,
): string | null {
  const href = candidateHref(item);
  if (!href) return null;
  if (!role) return href;

  const allowed = navForRole(role).some((group) =>
    group.items.some((navItem) => navItem.href === href),
  );
  return allowed ? href : null;
}
