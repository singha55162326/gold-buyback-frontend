'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDateTime, formatByCurrency } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { QueryErrorNotice, TableStateRow } from '@/components/query-state';
import { BankBalanceCards } from '@/components/bank-balance-cards';
import { today, type PagedResult } from '@/components/date-range';
import { useRealtimeInvalidate } from '@/lib/realtime';

const REALTIME_KEYS = ['cash'] as const;

interface BankBalance {
  bankAccountId: string; bankCode: string; bankNameLo: string;
  currency: 'LAK' | 'THB' | 'USD';
  inflow: string; outflow: string; actual: string;
}
interface Row {
  id: string; type: string; currency: string; amount: string;
  refType: string | null; note: string | null; createdAt: string;
  bankAccount: { nameLo: string };
  /** ຜູ້ບັນທຶກທຸລະກຳນີ້. */
  createdBy: string;
}

/**
 * TOR §4.1 — Module Bank for the cashier.
 *
 * Read-only by design: the cashier needs to see today's counter bank movement
 * (inflow - outflow, resetting to 0 each new day), while cumulative actuals
 * and ເງິນ Bank ສຸດທິ belong to the Financial Controller and Admin respectively.
 */
export default function PaymentBankPage() {
  const [currentDate, setCurrentDate] = useState(today);

  useRealtimeInvalidate(REALTIME_KEYS);

  // ຖ້າເປີດໜ້າຈໍຄ້າງໄວ້ຂ້າມທ່ຽງຄືນ ໃຫ້ປ່ຽນ queryKey ທັນທີເມື່ອຂຶ້ນມື້ໃໝ່ ເພື່ອລີເຊັດຍອດເປັນ 0.
  useEffect(() => {
    const syncDate = () => {
      const next = today();
      setCurrentDate((prev) => (prev === next ? prev : next));
    };

    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1,
    );
    const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const timer = window.setTimeout(syncDate, delay);
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', syncDate);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', syncDate);
    };
  }, [currentDate]);

  const { data: balances = [], isError: balancesFailed, error: balancesError, refetch: refetchBalances } = useQuery({
    queryKey: ['cash', 'bank', 'balances', 'counter', currentDate],
    // ໜ້ານີ້ນັບສະເພາະເງິນໜ້າຮ້ານໃນມື້ນີ້: Buyback / ປ່ຽນເປັນເງິນ / ສິນເຊື່ອ (ລີເຊັດເປັນ 0 ເມື່ອຂຶ້ນມື້ໃໝ່).
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances?sources=counter'),
  });
  const { data: rows = [], isError: rowsFailed, error: rowsError, refetch: refetchRows } = useQuery({
    queryKey: ['cash', 'bank', 'history', 'counter', currentDate],
    queryFn: () => api.get<PagedResult<Row>>('/cash/bank/history?sources=counter').then((r) => r.rows),
  });

  const banks = [...new Set(balances.map((b) => b.bankNameLo))];

  return (
    <div className="space-y-6">
      <PageHead
        title="Bank (To Day)"
        subtitle="ຍອດສຸດທິ Bank ໃນມື້ນີ້ (ເຂົ້າ − ອອກ) ແຍກຕາມທະນາຄານ ແລະ ສະກຸນເງິນ — ລີເຊັດເປັນ 0 ເມື່ອຂຶ້ນມື້ໃໝ່ (TOR §4.1)"
      />

      <div data-fade className="card">
        <div className="card-header">
          <h2 className="card-title">ຍອດ Bank ໃນມື້ (To Day)</h2>
          <span className="text-xs text-muted">ອ່ານຢ່າງດຽວ</span>
        </div>
        {balancesFailed ? (
          <QueryErrorNotice error={balancesError} onRetry={() => void refetchBalances()} />
        ) : (
          /* The same cards as Module Bank. Read-only, and without the
             variance — that is the Financial Controller's reconciliation,
             not something the cashier acts on. */
          <BankBalanceCards rows={balances} showVariance={false} />
        )}
        {banks.length > 0 && (
          <p className="border-t border-line px-5 py-3 text-xs text-muted">
            {banks.join(' · ')} — ເງິນ Bank ສຸດທິ ແລະ ຍອດຂາດດຸນ ເບິ່ງໄດ້ທີ່ Module Bank (Admin)
          </p>
        )}
      </div>

      <div data-fade className="card">
        <div className="card-header"><h2 className="card-title">History ທຸລະກຳ Bank ໃນມື້</h2></div>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="History ທຸລະກຳ Bank ໃນມື້">
          <table className="table">
            <thead>
              <tr>
                <th>ວັນທີ</th>
                <th>ທະນາຄານ</th>
                <th>ປະເພດ</th>
                <th>ສະກຸນເງິນ</th>
                <th className="text-right">ຈຳນວນເງິນ</th>
                <th>ອ້າງອີງ</th>
                <th>ໝາຍເຫດ</th>
                <th>ຜູ້ບັນທຶກ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow colSpan={8} isError={rowsFailed} error={rowsError} isEmpty={rows.length === 0} emptyText="ຍັງບໍ່ມີລາຍການ" onRetry={() => void refetchRows()} />
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatDateTime(row.createdAt)}</td>
                  <td>{row.bankAccount.nameLo}</td>
                  <td className="text-muted">{row.type}</td>
                  <td>{row.currency}</td>
                  <td className="num text-right font-medium">{formatByCurrency(row.amount, row.currency)}</td>
                  <td className="text-muted">{row.refType ?? '—'}</td>
                  <td className="text-muted">{row.note ?? '—'}</td>
                  <td className="text-muted">{row.createdBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
