'use client';

import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { PageHead } from '@/components/page-head';
import { api } from '@/lib/api';
import { TableStateRow } from '@/components/query-state';
import { formatWeight, formatByCurrency } from '@/lib/format';
import { canPickDates, today } from '@/components/date-range';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface BankItem {
  bankAccountId: string;
  bankCode: string;
  bankNameLo: string;
  amount: string;
}

interface BankAccountInfo {
  id: string;
  code: string;
  nameLo: string;
}

interface Coh {
  cash: Array<{
    currency: 'LAK' | 'THB' | 'USD';
    cash: string;
    bcel: string;
    ldb: string;
    otherBank: string;
    bankTotal?: string;
    banks?: BankItem[];
    ap: string;
    ar: string;
    advance: string;
    coh: string;
  }>;
  gold: { newG: string; oldG: string; apG: string; arG: string; cohG: string; cohBaht: string };
  bankAccounts?: BankAccountInfo[];
}

/** TOR §3.7 — COH Cash ແລະ COH Gold. */
export default function CohPage() {
  /*
   * COH ເປັນຍອດ "ຢູ່ເວລາໜຶ່ງ" ບໍ່ແມ່ນປະຫວັດ, ສະນັ້ນ filter ຈຶ່ງເປັນວັນທີດຽວ
   * (ຢູ່ວັນທີ...) ບໍ່ແມ່ນ ຈາກ–ຫາ: ຊ່ວງວັນທີຂອງຍອດຄົງເຫຼືອ ບໍ່ມີຄວາມໝາຍ.
   */
  const [draft, setDraft] = useState(today());
  const [asOf, setAsOf] = useState(today());
  const isToday = asOf === today();

  /** รูปแบบที่ 2: View Mode Toggle ระหว่าง "ภาพรวม (Summary)" กับ "แยกธนาคาร (Detailed)" */
  const [viewMode, setViewMode] = useState<'summary' | 'detailed'>('summary');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['ledger', 'coh', asOf],
    queryFn: () => api.get<Coh>(isToday ? '/ledger/coh' : `/ledger/coh?as_of=${asOf}`),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (draft && draft !== asOf && !isFetching) {
      setAsOf(draft);
    }
  };

  const cashRows = data?.cash ?? [];

  // รายการบัญชีธนาคารทั้งหมด (Dynamic จาก API หากมี หรือ Fallback เป็น 3 ธนาคารมาตรฐาน)
  const bankAccounts: BankAccountInfo[] =
    data?.bankAccounts && data.bankAccounts.length > 0
      ? data.bankAccounts
      : [
          { id: 'bcel', code: 'BCEL', nameLo: 'BCEL' },
          { id: 'ldb', code: 'LDB', nameLo: 'LDB' },
          { id: 'other', code: 'OTHER_BANK', nameLo: 'ທະນາຄານອື່ນ' },
        ];

  const cashColSpan = viewMode === 'summary' ? 7 : 6 + bankAccounts.length;

  return (
    <div className="space-y-6">
      <PageHead
        title="COH — Cash & Gold On Hand"
        subtitle="ຍອດເງິນ ແລະ ຄຳທີ່ຖືຢູ່ຈິງ ຫຼັງຫັກ AP ແລະ ບວກ AR (TOR §3.7)"
      />

      {canPickDates() && (
        <Card className="overflow-hidden rounded-xl">
          <form onSubmit={handleSearch} className="filter-bar border-b-0">
            <div className="filter-dates">
              <span className="filter-select-label">ຢູ່ວັນທີ</span>
              <input
                className="filter-date"
                type="date"
                aria-label="ຢູ່ວັນທີ"
                value={draft}
                max={today()}
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                className="h-9 px-3.5"
                disabled={!draft || draft === asOf || isFetching}
              >
                ຄົ້ນຫາ
              </Button>
              {!isToday && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-primary"
                  onClick={() => {
                    setDraft(today());
                    setAsOf(today());
                  }}
                >
                  ລ້າງ
                </Button>
              )}
            </div>
            <div className="filter-tail">
              <Badge variant="secondary" className="num tabular-nums font-normal">
                {isFetching ? 'ກຳລັງໂຫຼດ...' : isToday ? 'ຍອດມື້ນີ້' : `ຍອດ ຢູ່ ${asOf}`}
              </Badge>
            </div>
          </form>
        </Card>
      )}

      {/* COH Cash Card */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">COH Cash</h2>

          {/* View Mode Toggle: Summary vs Detailed */}
          <Tabs
            value={viewMode}
            onValueChange={(v) => setViewMode(v as 'summary' | 'detailed')}
          >
            <TabsList aria-label="ມຸມມອງ COH Cash">
              <TabsTrigger value="summary" className="text-xs">
                ພາບລວມ (Summary)
              </TabsTrigger>
              <TabsTrigger value="detailed" className="text-xs">
                ແຍກທະນາຄານ (Detailed)
                {bankAccounts.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[10px] tabular-nums">
                    {bankAccounts.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div tabIndex={0} role="region" aria-label="COH Cash">
          <Table>
            <TableHeader>
              {viewMode === 'summary' ? (
                /* โหมดสรุป: รวมยอดธนาคารเป็นคอลัมน์เดียว */
                <TableRow>
                  <TableHead>ສະກຸນເງິນ</TableHead>
                  <TableHead className="text-right">ເງິນສົດ</TableHead>
                  <TableHead className="text-right">ລວມທະນາຄານ</TableHead>
                  <TableHead className="text-right">AP (−)</TableHead>
                  <TableHead className="text-right">AR (+)</TableHead>
                  <TableHead className="text-right">Advance (−)</TableHead>
                  <TableHead className="text-right">COH Cash</TableHead>
                </TableRow>
              ) : (
                /* โหมดย่อย: แจกแจงทุกธนาคารที่มีในระบบแบบ Dynamic (พร้อม Sticky Columns ป้องกันเลื่อนหลุดจอ) */
                <TableRow>
                  <TableHead className="sticky left-0 z-20 bg-secondary shadow-[1px_0_0_var(--line)]">
                    ສະກຸນເງິນ
                  </TableHead>
                  <TableHead className="text-right">ເງິນສົດ</TableHead>
                  {bankAccounts.map((b) => (
                    <TableHead key={b.id} className="max-w-[140px] truncate text-right" title={b.nameLo || b.code}>
                      {b.nameLo || b.code}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">AP (−)</TableHead>
                  <TableHead className="text-right">AR (+)</TableHead>
                  <TableHead className="text-right">Advance (−)</TableHead>
                  <TableHead className="sticky right-0 z-20 bg-secondary text-right shadow-[-1px_0_0_var(--line)]">
                    COH Cash
                  </TableHead>
                </TableRow>
              )}
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={cashColSpan}
                isLoading={isLoading}
                isError={isError}
                error={error}
                isEmpty={!isLoading && cashRows.length === 0}
                emptyText="ບໍ່ມີຂໍ້ມູນຍອດເງິນສົດ"
                onRetry={() => void refetch()}
              />
              {cashRows.map((row) => {
                const bankTotal =
                  row.bankTotal ??
                  String(Number(row.bcel || 0) + Number(row.ldb || 0) + Number(row.otherBank || 0));

                return (
                  <TableRow key={row.currency}>
                    <TableCell
                      className={`font-semibold ${
                        viewMode === 'detailed'
                          ? 'sticky left-0 z-10 bg-card shadow-[1px_0_0_var(--row-line)]'
                          : ''
                      }`}
                    >
                      <Badge variant="outline" className="font-mono text-xs">{row.currency}</Badge>
                    </TableCell>
                    <TableCell className="num tabular-nums text-right">{formatByCurrency(row.cash, row.currency)}</TableCell>

                    {viewMode === 'summary' ? (
                      /* แสดงยอดรวมธนาคาร */
                      <TableCell className="num tabular-nums text-right font-medium text-[var(--gold-text)]">
                        {formatByCurrency(bankTotal, row.currency)}
                      </TableCell>
                    ) : (
                      /* แสดงยอดแยกแต่ละธนาคาร */
                      bankAccounts.map((b) => {
                        const bankAmt =
                          row.banks?.find((x) => x.bankAccountId === b.id)?.amount ??
                          (b.code === 'BCEL'
                            ? row.bcel
                            : b.code === 'LDB'
                              ? row.ldb
                              : row.otherBank);
                        return (
                          <TableCell key={b.id} className="num tabular-nums text-right">
                            {formatByCurrency(bankAmt, row.currency)}
                          </TableCell>
                        );
                      })
                    )}

                    <TableCell className="num tabular-nums text-right text-[var(--danger)]">{formatByCurrency(row.ap, row.currency)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--success)]">{formatByCurrency(row.ar, row.currency)}</TableCell>
                    <TableCell className="num tabular-nums text-right text-[var(--danger)]">{formatByCurrency(row.advance, row.currency)}</TableCell>
                    <TableCell
                      className={`num tabular-nums text-right font-semibold ${
                        viewMode === 'detailed'
                          ? 'sticky right-0 z-10 bg-card shadow-[-1px_0_0_var(--row-line)]'
                          : ''
                      } ${Number(row.coh) < 0 ? 'text-[var(--danger)]' : 'text-foreground'}`}
                    >
                      {formatByCurrency(row.coh, row.currency)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          {viewMode === 'summary'
            ? 'COH Cash = Cash + Bank Total − AP + AR − Advance · ຍອດເງິນສົດ ແລະ ທະນາຄານ ເປັນຍອດສະສົມ (ຍົກມາຈາກມື້ກ່ອນ + ການເຄື່ອນໄຫວຂອງມື້ນີ້)'
            : 'COH Cash = Cash + (ທຸກທະນາຄານ) − AP + AR − Advance · ຍອດເງິນສົດ ແລະ ທະນາຄານ ເປັນຍອດສະສົມ (ຍົກມາຈາກມື້ກ່ອນ + ການເຄື່ອນໄຫວຂອງມື້ນີ້)'}
        </p>
      </Card>

      {/* COH Gold Card */}
      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">COH Gold</h2>
          <Badge variant="gold" className="text-[11px]">ຄຳແທ້ (g / ບາດ)</Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="COH Gold">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">ຄຳໃໝ່ (g)</TableHead>
                <TableHead className="text-right">ຄຳເກົ່າ (g)</TableHead>
                <TableHead className="text-right">AP (g)</TableHead>
                <TableHead className="text-right">AR (g)</TableHead>
                <TableHead className="text-right">COH Gold (g)</TableHead>
                <TableHead className="text-right">ບາດຄຳ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={6}
                isLoading={isLoading}
                isError={isError}
                error={error}
                isEmpty={!isLoading && !data?.gold}
                emptyText="ບໍ່ມີຂໍ້ມູນຍອດຄຳ"
                onRetry={() => void refetch()}
              />
              {data && (
                <TableRow>
                  <TableCell className="num tabular-nums text-right">{formatWeight(data.gold.newG)}</TableCell>
                  <TableCell className="num tabular-nums text-right">{formatWeight(data.gold.oldG)}</TableCell>
                  <TableCell className="num tabular-nums text-right text-[var(--danger)]">{formatWeight(data.gold.apG)}</TableCell>
                  <TableCell className="num tabular-nums text-right text-[var(--success)]">{formatWeight(data.gold.arG)}</TableCell>
                  <TableCell className={`num tabular-nums text-right font-bold ${Number(data.gold.cohG) < 0 ? 'text-[var(--danger)]' : 'text-[var(--gold-text)]'}`}>
                    {formatWeight(data.gold.cohG)}
                  </TableCell>
                  <TableCell className={`num tabular-nums text-right font-semibold ${Number(data.gold.cohBaht) < 0 ? 'text-[var(--danger)]' : 'text-[var(--gold-text)]'}`}>
                    {formatWeight(data.gold.cohBaht)}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          COH Gold = Gold NEW(g) + Gold OLD(g) − AP + AR
        </p>
      </Card>
    </div>
  );
}
