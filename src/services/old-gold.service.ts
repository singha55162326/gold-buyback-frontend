'use client';

import { api } from '@/lib/api';
import type { PagedResult } from '@/components/date-range';

export type HandoverStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export interface GoldType {
  id: string;
  code: string;
  nameLo: string;
}

export interface SummaryRow {
  goldTypeId: string;
  goldTypeCode: string;
  goldTypeNameLo: string;
  /** ຍອດຍົກມາຈາກມື້ກ່ອນໜ້າທີ່ລືມກົດປິດກະ. */
  carriedInG?: string;
  carriedInPaid?: string;
  /** ຕາຕະລາງ 1 — ຮັບມາຈາກຜູ້ປະເມີນ. */
  receivedG: string;
  receivedBahtWeight: string;
  receivedPaid: string;
  receivedAveragePerGram: string | null;
  receivedAveragePerBaht: string | null;
  receivedAverageMessageLo?: string | null;
  /** ຕາຕະລາງ 2 — ຫຼັງສົ່ງມອບເຂົ້າສາງ. */
  handedG: string;
  handedPaid: string;
  weightG: string;
  bahtWeight: string;
  totalPaid: string;
  averagePerGram: string | null;
  averagePerBaht: string | null;
  averageMessageLo: string | null;
  quantity: number;
  /** ນ້ຳໜັກຄຳໃໝ່ທີ່ຈ່າຍອອກໃນການປ່ຽນ — ໄວ້ໃຫ້ລາຍງານອື່ນໃຊ້. */
  newWeightG: string;
  /** ລາຄາຊື້ຄືນ 1 ບາດ ຈາກ /admin/products. */
  productBuyback1Baht?: string;
  /** ລາຄາຊື້ຄືນ/g ຈາກ /admin/products (ລາຄາຊື້ຄືນ 1 ບາດ ÷ 15). */
  productBuybackPerGram?: string;
}

/** ລາຍການ Buyback ຄຳຕົ້ມ ທີ່ຮັບຊື້ຄືນແລ້ວ ແຕ່ຍັງບໍ່ໄດ້ມອບເຂົ້າສາງ. */
export interface PendingItem {
  id: string;
  code: string;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  payableAmount: string;
  totalWeightG: string;
  createdAt: string;
  goldItem: { nameLo: string } | null;
  goldType: { nameLo: string };
  customer: { phone: string };
}

export interface HandoverItemRow {
  id: string;
  buybackId?: string;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  payableAmount: string;
  buyback: {
    id?: string;
    code: string;
    weightG?: string;
    quantity?: number;
    goldPercent?: string | null;
    payableAmount?: string;
    goldItem: { nameLo: string } | null;
  };
}

export interface HandoverRow {
  id: string;
  code: string;
  roundNo: number | null;
  businessDayId?: string;
  weightG: string;
  grossWeightG: string | null;
  pureWeightG: string | null;
  glassWeightG: string | null;
  shortfallG: string | null;
  warehouseCost: string | null;
  status: HandoverStatus;
  note: string | null;
  rejectReason?: string | null;
  approvedAt?: string | null;
  approvedById?: string | null;
  createdById?: string;
  createdAt: string;
  goldType: { id: string; code: string; nameLo: string };
  shift: { user: { fullName: string } };
  createdBy: string;
  updatedBy?: string;
  items: HandoverItemRow[];
}

export interface HandoverAuditItem {
  id: string;
  action: string;
  summary: string | null;
  createdAt: string;
  actor?: { fullName: string } | null;
}

export interface HandoverDetail extends HandoverRow {
  audits?: HandoverAuditItem[];
}

export interface ShiftInfo {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
}

export interface HandoverRoundLinePayload {
  goldTypeId: string;
  outWeightG: string;
  pureWeightG?: string;
  glassWeightG?: string;
}

export interface CreateRoundHandoverPayload {
  lines: HandoverRoundLinePayload[];
  note?: string;
}

export interface CreateBoiledHandoverPayload {
  goldTypeId: string;
  buybackIds: string[];
  note?: string;
}

export interface UpdateHandoverPayload {
  outWeightG?: string;
  pureWeightG?: string;
  glassWeightG?: string;
  buybackIds?: string[];
  note?: string;
}

export interface CancelHandoverPayload {
  reason?: string;
}

export interface OldGoldTransferRow {
  id: string;
  code: string;
  weightG: string;
  cost: string;
  note: string | null;
  createdAt: string;
  createdBy: string;
  fromGoldType: { id: string; code: string; nameLo: string };
  toGoldType: { id: string; code: string; nameLo: string };
}

export interface CreateOldGoldTransferPayload {
  fromGoldTypeId: string;
  toGoldTypeId: string;
  weightG: string;
  note?: string;
}

export interface OldGoldReceivedRow {
  id: string;
  refId: string;
  sourceType: 'BUYBACK' | 'EXCHANGE';
  code: string;
  receivedAt: string;
  customerPhone: string;
  goldType: { id: string; code: string; nameLo: string };
  goldItem: { nameLo: string } | null;
  weightG: string;
  quantity: number;
  goldPercent: string | null;
  costLak: string;
  createdBy: string;
  updatedBy: string;
}

export const oldGoldKeys = {
  all: ['stock'] as const,
  goldTypes: () => ['catalog', 'gold-types', 'stock-only'] as const,
  summary: () => ['stock', 'old-gold-summary'] as const,
  pendingItems: () => ['stock', 'handovers', 'pending-items'] as const,
  delivery: (fromDate: string, toDate: string) =>
    ['stock', 'handovers', 'delivery', fromDate, toDate] as const,
  historyBase: () => ['stock', 'handovers'] as const,
  transfersBase: () => ['stock', 'old-gold-transfers'] as const,
  receivedHistoryBase: () => ['stock', 'old-gold-received'] as const,
  detail: (id: string | null) => ['stock', 'handovers', 'detail', id] as const,
  shiftMe: () => ['shift', 'me'] as const,
};

export const oldGoldApi = {
  getGoldTypes: () => api.get<GoldType[]>('/catalog/gold-types?stockOnly=true'),
  getSummary: () => api.get<SummaryRow[]>('/stock/old-gold-summary'),
  getPendingItems: () => api.get<PendingItem[]>('/stock/handovers/pending-items'),
  listDelivery: (fromDate: string, toDate: string) =>
    api.get<PagedResult<HandoverRow>>(
      `/stock/handovers?from_date=${fromDate}&to_date=${toDate}&all=true`,
    ),
  getHandover: (id: string) => api.get<HandoverDetail>(`/stock/handovers/${id}`),
  createHandover: (payload: CreateRoundHandoverPayload | CreateBoiledHandoverPayload) =>
    api.post('/stock/handovers', payload),
  updateHandover: (id: string, payload: UpdateHandoverPayload) =>
    api.patch(`/stock/handovers/${id}`, payload),
  cancelHandover: (id: string, payload: CancelHandoverPayload) =>
    api.post(`/stock/handovers/${id}/cancel`, payload),
  deleteHandover: (id: string) => api.delete(`/stock/handovers/${id}`),
  transferOldGold: (payload: CreateOldGoldTransferPayload) =>
    api.post<OldGoldTransferRow>('/stock/old-gold-transfers', payload),
  getMyShift: () => api.get<ShiftInfo | null>('/shifts/me'),
};
