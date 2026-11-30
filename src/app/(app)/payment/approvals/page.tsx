'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { formatLak, formatWeight, formatDateTime, formatByCurrency } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { Dialog } from '@/components/dialog';
import { QueryErrorNotice } from '@/components/query-state';
import { StatCard } from '@/components/stat-card';
import { useRealtime } from '@/lib/realtime';
import { today, type PagedResult } from '@/components/date-range';
import { creditApi, creditKeys, type CreditRow } from '@/services/credit.service';
import { ApprovalHistoryTab } from './approval-history-tab';

/**
 * ຄິວລໍຖ້າອະນຸມັດ ບໍ່ຄວນຫາຍຕອນຂຶ້ນມື້ໃໝ່.
 *
 * ລາຍການປະຫວັດຕັ້ງຕົ້ນເປັນ "ມື້ນີ້" ຕາມ TOR, ແຕ່ບິນທີ່ຍັງບໍ່ໄດ້ອະນຸມັດຈາກມື້
 * ວານ ຍັງຕ້ອງເຫັນຢູ່ — ຈຶ່ງຖາມຍ້ອນຫຼັງ 1 ປີ ແລະ ເອົາທຸກແຖວໃນຊ່ວງ.
 */
const PENDING_RANGE = (() => {
  const to = today();
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  const p = (n: number) => String(n).padStart(2, '0');
  const fromIso = `${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}`;
  return `from_date=${fromIso}&to_date=${to}&all=true&status=PENDING`;
})();

type Currency = 'LAK' | 'THB' | 'USD';

interface WalletBalance {
  currency: Currency;
  inflow: string;
  outflow: string;
  balance: string;
  reserved?: string;
  available?: string;
}

interface Wallet {
  shiftId: string | null;
  openedAt: string | null;
  balances: WalletBalance[];
}

interface BankBalance {
  bankAccountId: string;
  bankCode: string;
  bankNameLo: string;
  currency: Currency;
  actual: string;
}

interface PaymentLeg {
  id: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string | null;
  bankAccount?: { nameLo: string } | null;
  currency: Currency;
  rate?: string;
  amount: string;
  amountLak?: string;
  changeLak?: string;
}

interface BuybackLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  goldPercent?: string | null;
  shopBuybackPrice?: string;
  deduction?: string;
  payableAmount?: string;
  goldType?: { nameLo: string };
  goldItem?: { nameLo: string } | null;
}

interface PendingBuyback {
  id: string;
  code: string;
  source?: 'KPV' | 'OTHER_SHOP';
  weightG: string;
  quantity: number;
  goldPercent?: string | null;
  shopBuybackPrice?: string;
  deduction?: string;
  payableAmount: string;
  createdAt: string;
  createdBy?: string;
  customer: { phone: string };
  goldType: { nameLo: string };
  goldItem?: { nameLo: string } | null;
  lines?: BuybackLineDetail[];
  payments?: PaymentLeg[];
}

interface ExchangeOldLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  standardWeightG?: string;
  shopBuybackPrice?: string;
  goldType?: { nameLo: string };
  goldItem?: { nameLo: string } | null;
}

interface ExchangeNewLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  humpFee?: string;
  barConvertFee?: string;
  patternFee?: string;
  goldSku?: { fullSkuName: string };
  cabinet?: { nameLo: string } | null;
}

interface ExchangeRemainingLineDetail {
  id: string;
  weightG: string;
  quantity: number;
  shopBuybackPrice?: string;
}

interface PendingExchange {
  id: string;
  code: string;
  txnType?: 'EXCHANGE' | 'FREE_EXCHANGE';
  shapeCondition?: 'GOOD' | 'DAMAGED';
  softGoldFee?: string;
  totalPayable: string;
  createdAt: string;
  createdBy?: string;
  customer: { phone: string };
  oldLines?: ExchangeOldLineDetail[];
  newLines?: ExchangeNewLineDetail[];
  remainingLines?: ExchangeRemainingLineDetail[];
  payments?: PaymentLeg[];
}

type ApproveTarget =
  | { path: 'buyback'; label: 'Buyback'; row: PendingBuyback }
  | { path: 'exchange'; label: 'ລາຍການປ່ຽນເປັນເງິນ'; row: PendingExchange }
  | { path: 'credit'; label: 'ລາຍການສິນເຊື່ອ'; row: CreditRow };

const SHAPE_LABEL: Record<string, string> = {
  GOOD: 'ຮູບຊົງດີ',
  DAMAGED: 'ບຸບ / ບໍ່ສົມບູນ',
};

function sumLineWeights(lines: Array<{ weightG: string; quantity: number }> | undefined): number {
  if (!lines || lines.length === 0) return 0;
  return lines.reduce((sum, l) => sum + Number(l.weightG) * (l.quantity || 1), 0);
}

/**
 * ກວດສອບວ່າຍອດເງິນໃນ ກະເປົ໋າເງິນສົດ (To Day) ແລະ ທະນາຄານ (Module Bank)
 * ພຽງພໍສຳລັບການ Approve ຫຼື ບໍ່ ເພື່ອປ້ອງກັນບໍ່ໃຫ້ຍອດຕິດລົບ.
 */
function getApprovalBlockers(
  target: ApproveTarget,
  wallet: Wallet | undefined,
  bankBalances: BankBalance[],
): string[] {
  const cashNeeded = new Map<Currency, number>();
  const bankNeeded = new Map<string, { amount: number; bankName?: string }>();

  const addCash = (currency: Currency, amt: number) => {
    if (!(amt > 0)) return;
    cashNeeded.set(currency, (cashNeeded.get(currency) ?? 0) + amt);
  };

  if (target.path === 'credit') {
    const receipts = target.row.receipts ?? [];
    const changeTotal = receipts.reduce((sum, r) => sum + Number(r.changeLak ?? 0), 0);
    if (changeTotal > 0) addCash('LAK', changeTotal);
    if (cashNeeded.size === 0) return [];
  } else {
    const payments = target.row.payments ?? [];
    if (payments.length === 0) return [];

    if (target.path === 'buyback') {
      for (const leg of payments) {
        const amt = Number(leg.amount);
        if (!(amt > 0)) continue;
        if (leg.method === 'CASH') {
          addCash(leg.currency, amt);
        } else if (leg.method === 'BANK' && leg.bankAccountId) {
          const key = `${leg.bankAccountId}:${leg.currency}`;
          const prev = bankNeeded.get(key);
          bankNeeded.set(key, {
            amount: (prev?.amount ?? 0) + amt,
            bankName: prev?.bankName ?? leg.bankAccount?.nameLo,
          });
        }
      }
    } else {
      const payable = Number(target.row.totalPayable);
      if (payable > 0) {
        for (const leg of payments) {
          const amt = Number(leg.amount);
          if (!(amt > 0)) continue;
          if (leg.method === 'CASH') {
            addCash(leg.currency, amt);
          } else if (leg.method === 'BANK' && leg.bankAccountId) {
            const key = `${leg.bankAccountId}:${leg.currency}`;
            const prev = bankNeeded.get(key);
            bankNeeded.set(key, {
              amount: (prev?.amount ?? 0) + amt,
              bankName: prev?.bankName ?? leg.bankAccount?.nameLo,
            });
          }
        }
      } else if (payable < 0) {
        const changeTotal = payments.reduce((sum, leg) => sum + Number(leg.changeLak ?? 0), 0);
        if (changeTotal > 0) addCash('LAK', changeTotal);
      }
    }
  }

  const reasons: string[] = [];
  const walletBalances = Array.isArray(wallet?.balances) ? wallet.balances : [];

  if (cashNeeded.size > 0) {
    if (!wallet?.shiftId) {
      reasons.push('ຍັງບໍ່ໄດ້ເປີດກະ — ກະລຸນາເປີດກະ ແລະ ເບີກເງິນເຂົ້າກະເປົ໋າເງິນສົດ (To Day) ກ່ອນ');
    } else {
      for (const [currency, reqAmount] of cashNeeded) {
        const bal = walletBalances.find((b) => b.currency === currency);
        const available = Number(bal?.available ?? bal?.balance ?? '0');
        if (reqAmount > available + 0.0001) {
          const shortage = reqAmount - available;
          reasons.push(
            `ຍອດເງິນສົດ ${currency} ໃນກະເປົ໋າເງິນສົດ (To Day) ບໍ່ພໍ (ພ້ອມໃຊ້ ${formatByCurrency(String(available), currency)}, ຕ້ອງການ ${formatByCurrency(String(reqAmount), currency)}, ຍັງຂາດ ${formatByCurrency(String(shortage), currency)})`,
          );
        }
      }
    }
  }

  for (const [key, info] of bankNeeded) {
    const [bankAccountId, currency] = key.split(':') as [string, Currency];
    const bal = bankBalances.find(
      (b) => b.bankAccountId === bankAccountId && b.currency === currency,
    );
    const actual = Number(bal?.actual ?? '0');
    const bankName = bal?.bankNameLo ?? info.bankName ?? 'ທະນາຄານ';
    if (info.amount > actual + 0.0001) {
      const shortage = info.amount - actual;
      reasons.push(
        `ຍອດເງິນ ${currency} ໃນບັນຊີ ${bankName} (Module Bank) ບໍ່ພໍ (ມີ ${formatByCurrency(String(actual), currency)}, ຕ້ອງການ ${formatByCurrency(String(info.amount), currency)}, ຍັງຂາດ ${formatByCurrency(String(shortage), currency)})`,
      );
    }
  }

  return reasons;
}

function PaymentLegsSummary({
  payments,
  blockers,
}: {
  payments?: PaymentLeg[];
  blockers: string[];
}) {
  const legs = payments ?? [];
  const totalChangeLak = legs.reduce((sum, l) => sum + Number(l.changeLak ?? 0), 0);
  return (
    <div className="space-y-1">
      {legs.length === 0 ? (
        <span className="text-xs text-muted">—</span>
      ) : (
        <div className="flex flex-col gap-0.5 text-xs">
          {legs.map((leg) => (
            <span key={leg.id} className="num whitespace-nowrap">
              <span className="font-medium text-fg">
                {leg.method === 'CASH' ? 'ສົດ' : `ໂອນ ${leg.bankAccount?.nameLo ?? ''}`.trim()}
              </span>{' '}
              {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
            </span>
          ))}
          {totalChangeLak > 0 && (
            <span className="num whitespace-nowrap text-muted">
              ທອນ: {formatLak(String(totalChangeLak))} ກີບ
            </span>
          )}
        </div>
      )}
      {blockers.length > 0 && (
        <div className="space-y-0.5 pt-0.5">
          <span className="badge status-danger text-xs">ຍອດເງິນບໍ່ພໍ Approve</span>
          {blockers.map((msg, idx) => (
            <div key={idx} className="text-xs text-danger whitespace-normal">
              {msg}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TargetDetailBlocks({ target }: { target: ApproveTarget }) {
  if (target.path === 'buyback') {
    const row = target.row;
    const lines = row.lines ?? [];
    const deductionNum = Number(row.deduction ?? 0);
    return (
      <div className="space-y-3 text-xs">
        <div className="recessed rounded-lg p-3 grid gap-1.5 sm:grid-cols-2">
          <div>
            ປະເພດ: <b className="text-fg">{row.source === 'OTHER_SHOP' ? 'ຊື້ຄືນ (ຮ້ານອື່ນ / ຄຳຕົ້ມ)' : 'ຊື້ຄືນ (ຮ້ານ KPV)'}</b>
          </div>
          <div>
            ວັນທີສ້າງ: <b className="text-fg">{formatDateTime(row.createdAt)}</b>
          </div>
          <div>
            ເບີໂທລູກຄ້າ: <b className="num text-fg">{row.customer.phone}</b>
          </div>
          <div>
            ຜູ້ປະເມີນ/ສ້າງ: <b className="text-fg">{row.createdBy ?? '—'}</b>
          </div>
          <div>
            ນ້ຳໜັກລວມ: <b className="num text-fg">{formatWeight(row.weightG)} g</b> ({row.quantity} ຊິ້ນ)
          </div>
          {row.goldPercent && (
            <div>
              % ຄຳ: <b className="num text-fg">{formatWeight(row.goldPercent)}%</b>
            </div>
          )}
          {row.shopBuybackPrice && (
            <div>
              ລາຄາຊື້ຄືນໜ້າຮ້ານ: <b className="num text-fg">{formatLak(row.shopBuybackPrice)} ກີບ</b>
            </div>
          )}
          {deductionNum > 0 && (
            <div>
              ຄ່າຫັກ / ຄ່າອ່ອນ: <b className="num text-danger">−{formatLak(row.deduction)} ກີບ</b>
            </div>
          )}
          <div className="sm:col-span-2 pt-1 border-t border-line flex items-center justify-between">
            <span className="text-muted">ລວມເງິນຕ້ອງຈ່າຍ</span>
            <b className="num text-sm text-gold">{formatLak(row.payableAmount)} ກີບ</b>
          </div>
        </div>

        {lines.length > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ລາຍການຄຳໃນບິນ ({lines.length} ແຖວ)</div>
            <div className="recessed rounded-lg p-3 space-y-1.5">
              {lines.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {l.goldType?.nameLo ?? row.goldType.nameLo}
                    {l.goldItem?.nameLo ? ` · ${l.goldItem.nameLo}` : ''}{' '}
                    <span className="num text-muted">
                      ({formatWeight(l.weightG)} g × {l.quantity}
                      {l.goldPercent ? ` · ${formatWeight(l.goldPercent)}%` : ''})
                    </span>
                  </span>
                  {l.payableAmount && (
                    <span className="num font-medium text-fg">{formatLak(l.payableAmount)} ກີບ</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {(row.payments?.length ?? 0) > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ຊ່ອງທາງຈ່າຍເງິນ</div>
            <div className="recessed rounded-lg p-3 space-y-1">
              {row.payments!.map((leg) => (
                <div key={leg.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {leg.method === 'CASH' ? 'ເງິນສົດ' : `ໂອນ ${leg.bankAccount?.nameLo ?? ''}`.trim()}
                  </span>
                  <span className="num font-medium text-fg">
                    {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
                    {leg.amountLak && leg.currency !== 'LAK' ? ` (${formatLak(leg.amountLak)} ກີບ)` : ''}
                    {Number(leg.changeLak ?? 0) > 0 ? ` · ທອນ ${formatLak(leg.changeLak)} ກີບ` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (target.path === 'exchange') {
    const row = target.row;
    const oldLines = row.oldLines ?? [];
    const newLines = row.newLines ?? [];
    const remainingLines = row.remainingLines ?? [];
    const payableNum = Number(row.totalPayable);
    const totalFees =
      Number(row.softGoldFee ?? 0) +
      newLines.reduce(
        (s, l) => s + Number(l.humpFee ?? 0) + Number(l.barConvertFee ?? 0) + Number(l.patternFee ?? 0),
        0,
      );

    return (
      <div className="space-y-3 text-xs">
        <div className="recessed rounded-lg p-3 grid gap-1.5 sm:grid-cols-2">
          <div>
            ປະເພດ: <b className="text-fg">{row.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}</b>
          </div>
          <div>
            ສະພາບຄຳເກົ່າ:{' '}
            <b className="text-fg">{row.shapeCondition ? (SHAPE_LABEL[row.shapeCondition] ?? row.shapeCondition) : '—'}</b>
          </div>
          <div>
            ວັນທີສ້າງ: <b className="text-fg">{formatDateTime(row.createdAt)}</b>
          </div>
          <div>
            ເບີໂທລູກຄ້າ: <b className="num text-fg">{row.customer.phone}</b>
          </div>
          <div>
            ຜູ້ປະເມີນ/ສ້າງ: <b className="text-fg">{row.createdBy ?? '—'}</b>
          </div>
          {totalFees > 0 && (
            <div>
              ລວມຄ່າທຳນຽມ: <b className="num text-fg">{formatLak(String(totalFees))} ກີບ</b>
            </div>
          )}
          <div className="sm:col-span-2 pt-1 border-t border-line flex items-center justify-between">
            <span className="text-muted">
              {payableNum > 0
                ? 'ຮ້ານຕ້ອງຈ່າຍໃຫ້ລູກຄ້າ'
                : payableNum < 0
                  ? 'ລູກຄ້າຕ້ອງຈ່າຍເພີ່ມ'
                  : 'ສ່ວນຕ່າງເງິນ'}
            </span>
            <b className="num text-sm text-gold">{formatLak(String(Math.abs(payableNum)))} ກີບ</b>
          </div>
        </div>

        {oldLines.length > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ຄຳເກົ່າທີ່ນຳມາປ່ຽນ ({oldLines.length} ແຖວ)</div>
            <div className="recessed rounded-lg p-3 space-y-1">
              {oldLines.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {l.goldType?.nameLo ?? 'ຄຳເກົ່າ'}
                    {l.goldItem?.nameLo ? ` · ${l.goldItem.nameLo}` : ''}
                  </span>
                  <span className="num text-fg">
                    {formatWeight(l.weightG)} g × {l.quantity}
                    {l.standardWeightG ? ` (ເກນ ${formatWeight(l.standardWeightG)} g)` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {newLines.length > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ຄຳໃໝ່ທີ່ລູກຄ້າຮັບ ({newLines.length} ແຖວ)</div>
            <div className="recessed rounded-lg p-3 space-y-1">
              {newLines.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {l.goldSku?.fullSkuName ?? 'ຄຳໃໝ່'}
                    {l.cabinet?.nameLo ? ` · ຕູ້ ${l.cabinet.nameLo}` : ''}
                  </span>
                  <span className="num text-fg">
                    {formatWeight(l.weightG)} g × {l.quantity}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {remainingLines.length > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ຄຳເກົ່າຄົງເຫຼືອ ({remainingLines.length} ແຖວ)</div>
            <div className="recessed rounded-lg p-3 space-y-1">
              {remainingLines.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="num">
                    {formatWeight(l.weightG)} g × {l.quantity}
                  </span>
                  {l.shopBuybackPrice && (
                    <span className="num font-medium text-fg">{formatLak(l.shopBuybackPrice)} ກີບ</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {(row.payments?.length ?? 0) > 0 && (
          <div className="space-y-1">
            <div className="font-medium text-gold">ຊ່ອງທາງຈ່າຍ / ຮັບເງິນ</div>
            <div className="recessed rounded-lg p-3 space-y-1">
              {row.payments!.map((leg) => (
                <div key={leg.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {leg.method === 'CASH' ? 'ເງິນສົດ' : `ໂອນ ${leg.bankAccount?.nameLo ?? ''}`.trim()}
                  </span>
                  <span className="num font-medium text-fg">
                    {formatByCurrency(leg.amount, leg.currency)} {leg.currency}
                    {Number(leg.changeLak ?? 0) > 0 ? ` · ທອນ ${formatLak(leg.changeLak)} ກີບ` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const row = target.row;
  const lines = row.lines ?? [];
  const receipts = row.receipts ?? [];
  return (
    <div className="space-y-3 text-xs">
      <div className="recessed rounded-lg p-3 grid gap-1.5 sm:grid-cols-2">
        <div>
          ປະເພດ: <b className="text-fg">ລາຍການສິນເຊື່ອ</b>
        </div>
        <div>
          ວັນທີສ້າງ: <b className="text-fg">{formatDateTime(row.createdAt)}</b>
        </div>
        <div>
          ເບີໂທລູກຄ້າ: <b className="num text-fg">{row.customer.phone}</b>
        </div>
        <div>
          ຜູ້ປະເມີນ/ສ້າງ: <b className="text-fg">{row.createdBy ?? '—'}</b>
        </div>
        <div>
          ລາຄາຂາຍ: <b className="num sell-price">{formatLak(row.sellPrice)} ກີບ</b>
        </div>
        <div>
          ເງິນວາງດາວ: <b className="num text-fg">{formatLak(row.downPayment)} ກີບ</b>
        </div>
        {Number(row.patternFee ?? 0) > 0 && (
          <div>
            ຄ່າລາຍລວມ: <b className="num text-fg">{formatLak(row.patternFee)} ກີບ</b>
          </div>
        )}
        <div>
          ຍອດຕິດໜີ້: <b className="num text-gold">{formatLak(row.outstanding)} ກີບ</b>
        </div>
      </div>

      <div className="space-y-1">
        <div className="font-medium text-gold">
          ລາຍການຄຳ ({lines.length > 0 ? lines.length : 1} ແຖວ)
        </div>
        <div className="recessed rounded-lg p-3 space-y-1">
          {lines.length > 0 ? (
            lines.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {l.goldItem.nameLo}
                  {l.cabinet?.nameLo ? ` · ຕູ້ ${l.cabinet.nameLo}` : ''}{' '}
                  <span className="num text-muted">
                    ({formatWeight(l.weightG)} g × {l.quantity})
                  </span>
                </span>
                <span className="num font-medium text-fg">{formatLak(l.sellPrice)} ກີບ</span>
              </div>
            ))
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {row.goldItem.nameLo}
                {row.cabinet?.nameLo ? ` · ຕູ້ ${row.cabinet.nameLo}` : ''}{' '}
                <span className="num text-muted">
                  ({formatWeight(row.weightG)} g × {row.quantity})
                </span>
              </span>
              <span className="num font-medium text-fg">{formatLak(row.sellPrice)} ກີບ</span>
            </div>
          )}
        </div>
      </div>

      {receipts.length > 0 && (
        <div className="space-y-1">
          <div className="font-medium text-gold">ຊ່ອງທາງຮັບເງິນວາງດາວ</div>
          <div className="recessed rounded-lg p-3 space-y-1">
            {receipts.map((rc) => (
              <div key={rc.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {rc.method === 'CASH' ? 'ເງິນສົດ' : `ໂອນ ${rc.bankAccount?.nameLo ?? ''}`.trim()}
                </span>
                <span className="num font-medium text-fg">
                  {formatByCurrency(rc.amount, rc.currency)} {rc.currency}
                  {Number(rc.changeLak ?? 0) > 0 ? ` · ທອນ ${formatLak(rc.changeLak)} ກີບ` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * TOR §4.2 — payment reviews what the Valuer created.
 *
 * All three transaction types share one approve/reject shape, so they share
 * one screen rather than three near-identical ones.
 */
export default function PaymentApprovalsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'HISTORY'>('QUEUE');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [approving, setApproving] = useState<ApproveTarget | null>(null);
  const [viewing, setViewing] = useState<ApproveTarget | null>(null);

  const walletQuery = useQuery({
    queryKey: ['cash', 'wallet'],
    queryFn: () => api.get<Wallet>('/cash/wallet'),
  });
  const bankBalancesQuery = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances'),
  });
  const buybacks = useQuery({
    queryKey: ['buyback', 'PENDING'],
    queryFn: () => api.get<PagedResult<PendingBuyback>>(`/buyback?${PENDING_RANGE}`),
  });
  const exchanges = useQuery({
    queryKey: ['exchange', 'PENDING'],
    queryFn: () => api.get<PagedResult<PendingExchange>>(`/exchange?${PENDING_RANGE}`),
  });
  const pendingFromDate = (() => {
    const from = new Date();
    from.setFullYear(from.getFullYear() - 1);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${from.getFullYear()}-${p(from.getMonth() + 1)}-${p(from.getDate())}`;
  })();

  const credits = useQuery({
    queryKey: creditKeys.list({ status: 'PENDING', from_date: pendingFromDate, to_date: today(), all: true }),
    queryFn: () =>
      creditApi.list({ status: 'PENDING', from_date: pendingFromDate, to_date: today(), all: true }),
  });

  const wallet = walletQuery.data;
  const walletBalances = Array.isArray(wallet?.balances) ? wallet.balances : [];
  const bankBalances = Array.isArray(bankBalancesQuery.data) ? bankBalancesQuery.data : [];
  const balancesPending = walletQuery.isPending || bankBalancesQuery.isPending;

  const buybackRows = buybacks.data?.rows ?? [];
  const exchangeRows = exchanges.data?.rows ?? [];
  const creditRows = credits.data?.rows ?? [];

  const q = searchTerm.trim().toLowerCase();
  const filteredBuybacks = useMemo(
    () =>
      !q
        ? buybackRows
        : buybackRows.filter((r) =>
            [r.code, r.customer.phone, r.goldType.nameLo, r.goldItem?.nameLo, r.createdBy]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [buybackRows, q],
  );
  const filteredExchanges = useMemo(
    () =>
      !q
        ? exchangeRows
        : exchangeRows.filter((r) =>
            [r.code, r.customer.phone, r.createdBy]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [exchangeRows, q],
  );
  const filteredCredits = useMemo(
    () =>
      !q
        ? creditRows
        : creditRows.filter((r) =>
            [r.code, r.customer.phone, r.goldItem.nameLo, r.createdBy]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q)),
          ),
    [creditRows, q],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    void queryClient.invalidateQueries({ queryKey: ['buyback'] });
    void queryClient.invalidateQueries({ queryKey: ['exchange'] });
    void queryClient.invalidateQueries({ queryKey: ['credit'] });
    void queryClient.invalidateQueries({ queryKey: ['cash'] });
    void queryClient.invalidateQueries({ queryKey: ['stock'] });
    void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  useRealtime(() => {
    invalidate();
  });

  const review = useMutation({
    mutationFn: (input: {
      path: string;
      id: string;
      decision: 'APPROVED' | 'REJECTED';
      reason?: string;
    }) =>
      input.path === 'credit'
        ? creditApi.review(input.id, { decision: input.decision, reason: input.reason })
        : api.post(`/${input.path}/${input.id}/review`, {
            decision: input.decision,
            reason: input.reason,
          }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setApproving(null);
      setViewing(null);
      setRejecting(null);
      setReason('');
      setError(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ດຳເນີນການບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const closeApproveModal = () => {
    if (review.isPending) return;
    setApproving(null);
    setError(null);
  };

  const actions = (target: ApproveTarget, blockers: string[]) => {
    const { path, row } = target;
    const isBlocked = blockers.length > 0;
    return rejecting === row.id ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input
          className="input w-44"
          aria-label="ເຫດຜົນ"
          aria-describedby={error ? 'approvals-error' : undefined}
          placeholder="ເຫດຜົນ"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
        <button
          type="button"
          className="btn-danger"
          onClick={() => review.mutate({ path, id: row.id, decision: 'REJECTED', reason })}
          disabled={review.isPending}
        >
          ຢືນຢັນ Reject
        </button>
        <button type="button" className="btn-secondary" onClick={() => setRejecting(null)}>
          ຍົກເລີກ
        </button>
      </div>
    ) : (
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn-ghost px-3"
          aria-label={`ເບິ່ງ ${row.code}`}
          onClick={() => {
            setError(null);
            setViewing(target);
          }}
        >
          ເບິ່ງ
        </button>
        <button
          type="button"
          className="btn-primary"
          aria-describedby={error ? 'approvals-error' : undefined}
          title={isBlocked ? blockers.join(' · ') : undefined}
          onClick={() => {
            if (isBlocked) return;
            setError(null);
            setRejecting(null);
            setReason('');
            setApproving(target);
          }}
          disabled={review.isPending || balancesPending || isBlocked}
        >
          Approve
        </button>
        <button
          type="button"
          className="btn-danger"
          aria-describedby={error ? 'approvals-error' : undefined}
          onClick={() => {
            setRejecting(row.id);
            setReason('');
          }}
        >
          Reject
        </button>
      </div>
    );
  };

  const total = buybackRows.length + exchangeRows.length + creditRows.length;
  const filteredTotal = filteredBuybacks.length + filteredExchanges.length + filteredCredits.length;
  const approvingBlockers = approving ? getApprovalBlockers(approving, wallet, bankBalances) : [];
  const viewingBlockers = viewing ? getApprovalBlockers(viewing, wallet, bankBalances) : [];

  return (
    <div className="space-y-6">
      <PageHead
        title={activeTab === 'QUEUE' ? 'ລາຍການລໍຖ້າ Approve' : 'ປະຫວັດ Approve'}
        subtitle="Buyback, ປ່ຽນເປັນເງິນ ແລະ ສິນເຊື່ອ ທີ່ຜູ້ປະເມີນສ້າງໄວ້ (TOR §4.2)"
        actions={
          <div className="seg" role="tablist" aria-label="ມຸມມອງການ Approve">
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={activeTab === 'QUEUE'}
              onClick={() => setActiveTab('QUEUE')}
            >
              ລໍຖ້າ Approve
              {total > 0 && <span className="seg-count">{total}</span>}
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={activeTab === 'HISTORY'}
              onClick={() => setActiveTab('HISTORY')}
            >
              ປະຫວັດ Approve
            </button>
          </div>
        }
      />

      {activeTab === 'HISTORY' ? (
        <ApprovalHistoryTab />
      ) : (
        <>
          {walletQuery.isError && <QueryErrorNotice error={walletQuery.error} onRetry={() => void walletQuery.refetch()} />}
          {bankBalancesQuery.isError && (
            <QueryErrorNotice error={bankBalancesQuery.error} onRetry={() => void bankBalancesQuery.refetch()} />
          )}
          {buybacks.isError && <QueryErrorNotice error={buybacks.error} onRetry={() => void buybacks.refetch()} />}
          {exchanges.isError && <QueryErrorNotice error={exchanges.error} onRetry={() => void exchanges.refetch()} />}
          {credits.isError && <QueryErrorNotice error={credits.error} onRetry={() => void credits.refetch()} />}

          {!walletQuery.isPending && !walletQuery.isError && wallet && !wallet.shiftId && (
            <div data-fade className="notice status-warning">
              ຍັງບໍ່ໄດ້ເປີດກະ — ລາຍການທີ່ມີການຈ່າຍເງິນສົດຈະບໍ່ສາມາດ Approve ໄດ້ຈົນກວ່າຈະເປີດກະ ແລະ ເບີກເງິນເຂົ້າກະເປົ໋າເງິນສົດ (To Day)
            </div>
          )}

          {walletBalances.length > 0 && (
            <div className="stat-grid">
              {walletBalances.map((b) => {
                const reservedNum = Number(b.reserved ?? '0');
                const availableVal = b.available ?? b.balance;
                return (
                  <StatCard
                    key={b.currency}
                    label={`ກະເປົ໋າເງິນສົດ ${b.currency}`}
                    value={formatByCurrency(availableVal, b.currency)}
                    sub={
                      reservedNum > 0
                        ? `ຄົງເຫຼືອ ${formatByCurrency(b.balance, b.currency)} · ຈອງລໍຖ້າຢືນຢັນ ${formatByCurrency(b.reserved!, b.currency)}`
                        : `(+) ${formatByCurrency(b.inflow, b.currency)} · (−) ${formatByCurrency(b.outflow, b.currency)}`
                    }
                  />
                );
              })}
            </div>
          )}

          {total > 0 && (
            <div data-fade className="card px-5 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="badge status-warning">ລໍຖ້າທັງໝົດ {total} ລາຍການ</span>
                {buybackRows.length > 0 && (
                  <span className="badge recessed text-fg">Buyback {buybackRows.length}</span>
                )}
                {exchangeRows.length > 0 && (
                  <span className="badge recessed text-fg">ປ່ຽນເປັນເງິນ {exchangeRows.length}</span>
                )}
                {creditRows.length > 0 && (
                  <span className="badge recessed text-fg">ສິນເຊື່ອ {creditRows.length}</span>
                )}
              </div>
              <div className="flex items-center gap-2 sm:w-80">
                <input
                  type="search"
                  className="filter-date w-full"
                  placeholder="ຄົ້ນຫາ ລະຫັດ / ເບີໂທ / ຜູ້ສ້າງ..."
                  aria-label="ຄົ້ນຫາລາຍການລໍຖ້າ Approve"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="filter-clear text-xs shrink-0"
                    onClick={() => setSearchTerm('')}
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
            </div>
          )}

          {error && !approving && (
            <div id="approvals-error" role="alert" className="notice status-danger">
              {error}
            </div>
          )}

          {total === 0 && !buybacks.isError && !exchanges.isError && !credits.isError && (
            <div data-fade className="card p-10 text-center text-muted">ບໍ່ມີລາຍການລໍຖ້າອະນຸມັດ</div>
          )}

          {total > 0 && filteredTotal === 0 && (
            <div data-fade className="card p-10 text-center text-muted">
              ບໍ່ພົບລາຍການລໍຖ້າອະນຸມັດທີ່ຕົງກັບ “{searchTerm.trim()}”
            </div>
          )}

          {filteredBuybacks.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Buyback</h2>
                  <p className="text-xs text-muted">ລາຍການຊື້ຄຳຄືນທີ່ລໍຖ້າການກວດສອບ ແລະ ຕັດຈ່າຍ</p>
                </div>
                <span className="num text-xs text-muted">{filteredBuybacks.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Buyback">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ລະຫັດລາຍການ</th>
                      <th>ວັນທີ / ຜູ້ສ້າງ</th>
                      <th>ເບີໂທ</th>
                      <th>ລາຍການຄຳ</th>
                      <th className="text-right">ນ້ຳໜັກ (g)</th>
                      <th className="text-right">ຈຳນວນ</th>
                      <th className="text-right">ລາຄາຈ່າຍ</th>
                      <th>ຊ່ອງທາງຈ່າຍ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBuybacks.map((row) => {
                      const target: ApproveTarget = { path: 'buyback', label: 'Buyback', row };
                      const blockers = getApprovalBlockers(target, wallet, bankBalances);
                      const lineCount = row.lines?.length ?? 0;
                      const primaryItem = row.lines?.[0]?.goldItem?.nameLo ?? row.goldItem?.nameLo;
                      const deductionNum = Number(row.deduction ?? 0);
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono text-xs font-medium text-fg">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {row.source === 'OTHER_SHOP' && (
                                <span className="badge recessed text-[11px] text-gold">ຮ້ານອື່ນ</span>
                              )}
                              {row.goldPercent && (
                                <span className="badge recessed text-[11px] num text-muted">
                                  {formatWeight(row.goldPercent)}%
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            {row.createdBy && <div className="text-xs text-muted">{row.createdBy}</div>}
                          </td>
                          <td className="num">{row.customer.phone}</td>
                          <td>
                            <div className="text-fg">
                              {row.goldType.nameLo}
                              {primaryItem ? ` · ${primaryItem}` : ''}
                            </div>
                            {lineCount > 1 && (
                              <div className="text-xs text-gold">+{lineCount - 1} ລາຍການ (ກົດເບິ່ງ)</div>
                            )}
                          </td>
                          <td className="num text-right">{formatWeight(row.weightG)}</td>
                          <td className="num text-right">{row.quantity}</td>
                          <td className="num text-right">
                            <div className="font-medium text-fg">{formatLak(row.payableAmount)}</div>
                            {deductionNum > 0 && (
                              <div className="text-xs text-danger">ຫັກ −{formatLak(row.deduction)}</div>
                            )}
                          </td>
                          <td><PaymentLegsSummary payments={row.payments} blockers={blockers} /></td>
                          <td className="text-right">{actions(target, blockers)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filteredExchanges.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ລາຍການປ່ຽນເປັນເງິນ</h2>
                  <p className="text-xs text-muted">ສະຫຼຸບຄຳເກົ່າເຂົ້າ, ຄຳໃໝ່ອອກ ແລະ ສ່ວນຕ່າງເງິນທີ່ຕ້ອງຈ່າຍ/ຮັບ</p>
                </div>
                <span className="num text-xs text-muted">{filteredExchanges.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການປ່ຽນເປັນເງິນ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ລະຫັດລາຍການ</th>
                      <th>ວັນທີ / ຜູ້ສ້າງ</th>
                      <th>ເບີໂທ</th>
                      <th>ລາຍລະອຽດຄຳ (ເກົ່າ → ໃໝ່)</th>
                      <th className="text-right">ລວມເງິນຕ້ອງຈ່າຍ</th>
                      <th>ຊ່ອງທາງຈ່າຍ/ຮັບ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExchanges.map((row) => {
                      const target: ApproveTarget = { path: 'exchange', label: 'ລາຍການປ່ຽນເປັນເງິນ', row };
                      const blockers = getApprovalBlockers(target, wallet, bankBalances);
                      const oldW = sumLineWeights(row.oldLines);
                      const newW = sumLineWeights(row.newLines);
                      const remW = sumLineWeights(row.remainingLines);
                      const payableNum = Number(row.totalPayable);
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono text-xs font-medium text-fg">{row.code}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              <span className="badge recessed text-[11px] text-fg">
                                {row.txnType === 'FREE_EXCHANGE' ? 'ປ່ຽນຟຣີ' : 'ປ່ຽນເປັນເງິນ'}
                              </span>
                              {row.shapeCondition && (
                                <span className="badge recessed text-[11px] text-muted">
                                  {SHAPE_LABEL[row.shapeCondition] ?? row.shapeCondition}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            {row.createdBy && <div className="text-xs text-muted">{row.createdBy}</div>}
                          </td>
                          <td className="num">{row.customer.phone}</td>
                          <td className="text-xs space-y-0.5">
                            <div className="num">
                              <span className="text-muted">ເກົ່າ:</span>{' '}
                              <b className="text-fg">{formatWeight(String(oldW))} g</b>
                              {row.oldLines?.[0]?.goldType?.nameLo ? ` (${row.oldLines[0].goldType.nameLo})` : ''}
                              {' → '}
                              <span className="text-muted">ໃໝ່:</span>{' '}
                              <b className="text-fg">{formatWeight(String(newW))} g</b>
                              {row.newLines?.[0]?.goldSku?.fullSkuName
                                ? ` (${row.newLines[0].goldSku.fullSkuName})`
                                : ''}
                            </div>
                            {remW > 0 && (
                              <div className="num text-muted">
                                ຄຳເກົ່າຄົງເຫຼືອ: {formatWeight(String(remW))} g
                              </div>
                            )}
                          </td>
                          <td className="num text-right">
                            <div className="font-medium text-fg">
                              {formatLak(String(Math.abs(payableNum)))}
                            </div>
                            <div className="text-xs text-muted">
                              {payableNum > 0
                                ? 'ຮ້ານຈ່າຍລູກຄ້າ'
                                : payableNum < 0
                                  ? 'ລູກຄ້າຈ່າຍເພີ່ມ'
                                  : 'ບໍ່ມີສ່ວນຕ່າງ'}
                            </div>
                          </td>
                          <td><PaymentLegsSummary payments={row.payments} blockers={blockers} /></td>
                          <td className="text-right">{actions(target, blockers)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filteredCredits.length > 0 && (
            <div data-fade className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">ລາຍການສິນເຊື່ອ</h2>
                  <p className="text-xs text-muted">ຂໍ້ມູນສິນຄ້າ, ເງິນວາງດາວ, ຍອດຕິດໜີ້ ແລະ ຊ່ອງທາງຮັບເງິນ</p>
                </div>
                <span className="num text-xs text-muted">{filteredCredits.length} ລາຍການ</span>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍການສິນເຊື່ອ">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ລະຫັດລາຍການ</th>
                      <th>ວັນທີ / ຜູ້ສ້າງ</th>
                      <th>ເບີໂທ</th>
                      <th>ລາຍການຄຳ</th>
                      <th className="text-right">ລາຄາຂາຍ</th>
                      <th className="text-right">ເງິນວາງດາວ</th>
                      <th className="text-right">ຍອດຕິດໜີ້</th>
                      <th>ຊ່ອງທາງຮັບເງິນ</th>
                      <th className="text-right">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCredits.map((row) => {
                      const target: ApproveTarget = { path: 'credit', label: 'ລາຍການສິນເຊື່ອ', row };
                      const blockers = getApprovalBlockers(target, wallet, bankBalances);
                      const lineCount = row.lines?.length ?? 0;
                      const receiptLegs: PaymentLeg[] = (row.receipts ?? []).map((r) => ({
                        id: r.id,
                        method: r.method,
                        bankAccountId: r.bankAccountId,
                        bankAccount: r.bankAccount,
                        currency: r.currency,
                        amount: r.amount,
                        amountLak: r.amountLak,
                        changeLak: r.changeLak,
                      }));
                      return (
                        <tr key={row.id}>
                          <td className="font-mono text-xs font-medium text-fg">{row.code}</td>
                          <td>
                            <div className="whitespace-nowrap">{formatDateTime(row.createdAt)}</div>
                            {row.createdBy && <div className="text-xs text-muted">{row.createdBy}</div>}
                          </td>
                          <td className="num">{row.customer.phone}</td>
                          <td className="text-xs">
                            <div className="text-sm text-fg">
                              {row.goldItem.nameLo}
                              {lineCount > 1 ? ` (+${lineCount - 1} ແຖວ)` : ''}
                            </div>
                            <div className="num text-muted">
                              {formatWeight(row.weightG)} g × {row.quantity}
                              {row.cabinet?.nameLo ? ` · ${row.cabinet.nameLo}` : ''}
                            </div>
                          </td>
                          <td className="num sell-price text-right">{formatLak(row.sellPrice)}</td>
                          <td className="num text-right">{formatLak(row.downPayment)}</td>
                          <td className="num text-right font-medium">{formatLak(row.outstanding)}</td>
                          <td><PaymentLegsSummary payments={receiptLegs} blockers={blockers} /></td>
                          <td className="text-right">{actions(target, blockers)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Read-only Detail Modal */}
          <Dialog
            open={Boolean(viewing)}
            onClose={() => setViewing(null)}
            title={`ລາຍລະອຽດ ${viewing?.row.code ?? ''}`}
            subtitle={viewing?.label}
            size="lg"
            footer={
              viewing && (
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                  <button type="button" className="btn-secondary" onClick={() => setViewing(null)}>
                    ປິດ
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => {
                        const targetId = viewing.row.id;
                        setViewing(null);
                        setRejecting(targetId);
                        setReason('');
                      }}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={review.isPending || balancesPending || viewingBlockers.length > 0}
                      onClick={() => {
                        const t = viewing;
                        setViewing(null);
                        setError(null);
                        setApproving(t);
                      }}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              )
            }
          >
            {viewing && (
              <div className="space-y-3">
                <TargetDetailBlocks target={viewing} />
                {viewingBlockers.length > 0 && (
                  <div role="alert" className="notice status-danger text-xs space-y-1">
                    {viewingBlockers.map((msg, idx) => (
                      <div key={idx}>{msg}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Dialog>

          {/* Approve Confirmation Modal */}
          <Dialog
            open={Boolean(approving)}
            onClose={closeApproveModal}
            title={`ຢືນຢັນ Approve ${approving?.row.code ?? ''}`}
            subtitle={approving?.label}
            size="lg"
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={review.isPending}
                  onClick={closeApproveModal}
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={review.isPending || balancesPending || approvingBlockers.length > 0}
                  onClick={() =>
                    approving &&
                    approvingBlockers.length === 0 &&
                    review.mutate({
                      path: approving.path,
                      id: approving.row.id,
                      decision: 'APPROVED',
                    })
                  }
                >
                  {review.isPending ? 'ກຳລັງດຳເນີນການ...' : 'Confirm'}
                </button>
              </div>
            }
          >
            {approving && (
              <div className="space-y-3 text-sm">
                <p>
                  ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການ Approve ລາຍການ{' '}
                  <b className="font-mono text-fg">{approving.row.code}</b>?
                </p>
                {approving.path === 'buyback' && (
                  <div className="notice recessed text-xs">
                    ການ Approve ຈະຕັດເງິນອອກຈາກກະເປົ໋າ/ທະນາຄານທັນທີ ແລະ ສົ່ງຄຳເກົ່າເຂົ້າໜ້າ “ຄຳເກົ່າທັງໝົດ” ເພື່ອລໍຖ້າມອບເຂົ້າສາງ.
                  </div>
                )}
                <TargetDetailBlocks target={approving} />
                {approvingBlockers.length > 0 && (
                  <div role="alert" className="notice status-danger text-xs space-y-1">
                    {approvingBlockers.map((msg, idx) => (
                      <div key={idx}>{msg}</div>
                    ))}
                  </div>
                )}
                {error && (
                  <div role="alert" className="notice status-danger text-xs">
                    {error}
                  </div>
                )}
              </div>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
