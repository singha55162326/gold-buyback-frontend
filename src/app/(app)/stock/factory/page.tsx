'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import {
  DateRangeFilter,
  useHistoryRange,
  type PagedResult,
} from '@/components/date-range';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { formatLak, formatWeight, formatDate, formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { NumberInput } from '@/components/number-input';
import { statusClass } from '@/lib/status';
import { isPositive, clean } from '@/lib/validate';
import { dec } from '@kpv/domain';
import { Alert } from '@/components/ui/alert';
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

interface Tracking {
  id: string;
  goldOutG: string;
  factoryAssessedG: string | null;
  cost: string;
  status: 'AWAITING_ASSESSMENT' | 'COMPLETED';
  createdAt: string;
  completedAt: string | null;
  /** ປະເພດຄຳ ຂອງລາຍການນີ້ — ແຖວໜຶ່ງອາດມີຫຼາຍປະເພດ, server ລວມໃຫ້ແລ້ວ. */
  goldTypesLo: string;
  /** ຜູ້ບັນທຶກ (ຜູ້ສົ່ງຄຳອອກ FACTORY). */
  createdBy: string;
  /** ຜູ້ອັບເດດລ່າສຸດ (ຜູ້ປ້ອນນ້ຳໜັກ FACTORY). */
  updatedBy: string;
  partner: { nameLo: string };
  movement: { code: string; transformType: string | null };
}

/**
 * ແຖວມາຈາກຄົນອື່ນ (ຜູ້ອະນຸມັດ) ບໍ່ແມ່ນຈາກຜູ້ທີ່ກຳລັງເບິ່ງຢູ່ ຈຶ່ງຕ້ອງໂຫຼດເອງ.
 * 15 ວິນາທີ ໄວພໍທີ່ຈະຮູ້ສຶກວ່າ "ຂຶ້ນເອງ" ແລະ ຊ້າພໍທີ່ຈະບໍ່ກວນ API.
 */
const LIVE_MS = 15_000;

/** ນອກ component ເພື່ອໃຫ້ເປັນອ້າງອີງດຽວກັນທຸກຮອບ render. */
const LIVE_KEYS = ['stock'] as const;

type View = 'QUEUE' | 'HISTORY';

/**
 * TOR §7.3 — ຕິດຕາມ Stock Out ໄປ FACTORY.
 *
 * A FACTORY OUT does not deduct stock when approved: it waits here until the
 * factory reports the assessed weight. Once Completed only Admin/Manager may
 * edit, which the API enforces regardless of what this page allows.
 *
 * ສອງທາງທີ່ຂໍ້ມູນມາຮອດໜ້ານີ້:
 *
 *  1. **ຄິວລໍຖ້າປະເມີນ** — ທຸກແຖວທີ່ຍັງຄ້າງ ບໍ່ວ່າອະນຸມັດມື້ໃດ, ໂຫຼດເອງ.
 *     ນີ້ຄືທາງທີ່ຖືກຕ້ອງສຳລັບວຽກປະຈຳວັນ: ອະນຸມັດແລ້ວແຖວຂຶ້ນເອງ ບໍ່ຕ້ອງຄົ້ນຫາ.
 *  2. **ປະຫວັດ** — ກອງຕາມຊ່ວງວັນທີ ສຳລັບການກວດຍ້ອນຫຼັງ.
 *
 * ແຕ່ກ່ອນມີແຕ່ທາງທີ 2 ແລະ ຄ່າເລີ່ມຕົ້ນເປັນ "ມື້ນີ້" — ແຖວທີ່ອະນຸມັດມື້ວານຈຶ່ງ
 * ຫາຍໄປທັງທີ່ຍັງບໍ່ທັນໄດ້ເຮັດ, ແລະ ເບິ່ງຄືວ່າ "ອະນຸມັດແລ້ວຂໍ້ມູນບໍ່ຂຶ້ນ".
 */
export default function FactoryTrackingPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<View>('QUEUE');
  const [editing, setEditing] = useState<string | null>(null);
  const [weight, setWeight] = useState('');
  const [error, setError] = useState<string | null>(null);
  const user = getStoredUser();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  /*
   * ທາງທີ 1 — ຄິວ. ບໍ່ສົ່ງວັນທີມາເລີຍ: server ຕີຄວາມວ່າ "ທຸກແຖວທີ່ຍັງຄ້າງ".
   * ຖາມຕໍ່ເນື່ອງເຖິງຈະຢູ່ແຖບປະຫວັດ ເພາະຕົວເລກເທິງແຖບຕ້ອງຖືກຕ້ອງຢູ່ສະເໝີ.
   */
  const queue = useQuery({
    queryKey: ['stock', 'factory', 'queue'],
    queryFn: () =>
      api.get<PagedResult<Tracking>>('/stock/factory?status=AWAITING_ASSESSMENT&all=true'),
    refetchInterval: LIVE_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

  // ທາງທີ 2 — ປະຫວັດຕາມວັນທີ. ຖາມສະເພາະເມື່ອເປີດແຖບນີ້.
  const history = useHistoryRange<Tracking>(['stock', 'factory', 'history'], '/stock/factory', {
    enabled: view === 'HISTORY',
    refetchInterval: LIVE_MS,
  });

  /*
   * ແລະ ດ່ານທີ່ສາມ ທີ່ຜູ້ໃຊ້ບໍ່ເຫັນ: ເມື່ອຜູ້ອະນຸມັດກົດ Approve, server ແຈ້ງ
   * ເຕືອນມາທາງ socket — ສາງຈະເຫັນແຖວໃໝ່ທັນທີ ບໍ່ຕ້ອງລໍຮອບຕໍ່ໄປ. ສາຍຫຼຸດກໍ່
   * ຍັງມີການໂຫຼດຕາມເວລາຄໍ້າໄວ້.
   */
  useRealtimeInvalidate(LIVE_KEYS);

  const queueRows = queue.data?.rows ?? [];
  const onQueue = view === 'QUEUE';

  const rows = onQueue ? queueRows : history.rows;
  const rowsFailed = onQueue ? queue.isError : history.isError;
  const rowsError = onQueue ? queue.error : history.error;
  const refetchRows = onQueue ? () => void queue.refetch() : history.refetch;
  const isFetching = onQueue ? queue.isFetching : history.isFetching;

  const save = useMutation({
    mutationFn: (id: string) =>
      api.post(`/stock/factory/${id}/assessment`, { factoryAssessedG: clean(weight) }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setEditing(null);
      setWeight('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['stock'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const handleSave = (row: Tracking) => {
    const raw = clean(weight);
    if (!isPositive(raw)) {
      setError('ກະລຸນາປ້ອນນ້ຳໜັກທີ່ຖືກຕ້ອງ');
      return;
    }
    if (dec(raw).gt(dec(row.goldOutG))) {
      const msg = `ນ້ຳໜັກທີ່ FACTORY ປະເມີນ ຕ້ອງບໍ່ເກີນ ຄຳເກົ່າອອກລວມ (${formatWeight(row.goldOutG)} g)`;
      setError(msg);
      toast.error('ບໍ່ສຳເລັດ', msg);
      return;
    }
    setError(null);
    save.mutate(row.id);
  };

  const pager = usePagination(rows);

  return (
    <div className="space-y-6">
      <PageHead
        title="ຕິດຕາມ Stock Out ໄປ FACTORY"
        subtitle="ລາຍການທີ່ Approve ແລ້ວ ລໍຖ້າ FACTORY ປະເມີນນ້ຳໜັກ (TOR §7.3)"
      />

      <Alert data-fade variant="warning">
        ລະບົບຍັງບໍ່ຕັດຍອດຈົນກວ່າຈະປ້ອນນ້ຳໜັກທີ່ FACTORY ປະເມີນ.
        ເມື່ອບັນທຶກແລ້ວ ສະຖານະຈະເປັນ Completed ແລະ ຕັດຍອດ Stock (OLD) ພ້ອມບັນທຶກ AP-AR (GOLD).
      </Alert>

      {error && (
        <Alert id="factory-error" variant="destructive">{error}</Alert>
      )}

      <Card data-fade className="overflow-hidden rounded-xl shadow-xs">
        <div className="card-header flex-wrap">
          <h2 className="card-title">ລາຍການຕິດຕາມ</h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="live-dot">
              {isFetching ? 'ກຳລັງໂຫຼດ...' : 'ອັບເດດເອງ'}
            </span>
            <div className="seg" role="tablist" aria-label="ມຸມມອງ">
              <button
                type="button"
                role="tab"
                className="seg-btn"
                aria-selected={onQueue}
                onClick={() => setView('QUEUE')}
              >
                ລໍຖ້າປະເມີນ
                {queueRows.length > 0 && <span className="seg-count">{queueRows.length}</span>}
              </button>
              <button
                type="button"
                role="tab"
                className="seg-btn"
                aria-selected={!onQueue}
                onClick={() => setView('HISTORY')}
              >
                ປະຫວັດ
              </button>
            </div>
          </div>
        </div>

        {onQueue ? (
          <div className="filter-bar">
            <span className="filter-select-label">
              ທຸກລາຍການທີ່ຍັງລໍຖ້າ FACTORY ປະເມີນ — ບໍ່ຈຳກັດວັນທີ
            </span>
            <div className="filter-tail">
              <Button type="button" variant="ghost" size="sm" className="text-xs text-primary hover:text-primary" onClick={refetchRows}>
                ໂຫຼດຄືນ
              </Button>
              <span className="filter-note">
                {queueRows.length.toLocaleString('en-US')} ລາຍການ
              </span>
            </div>
          </div>
        ) : (
          <DateRangeFilter history={history} />
        )}

        <div tabIndex={0} role="region" aria-label="ລາຍການຕິດຕາມ">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ວັນທີ</TableHead>
                <TableHead>ແຫຼ່ງສົ່ງອອກ</TableHead>
                <TableHead>ປະເພດຄຳ</TableHead>
                <TableHead>ແປງສະພາບ</TableHead>
                <TableHead className="text-right">ຄຳເກົ່າອອກ (g) ລວມ</TableHead>
                <TableHead className="text-right">ນ້ຳໜັກ (g) FACTORY ປະເມີນ</TableHead>
                <TableHead className="text-right">ຕົ້ນທຶນຄຳ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead>ຜູ້ແກ້ໄຂ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={12}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={rows.length === 0}
                emptyText={onQueue ? 'ບໍ່ມີລາຍການລໍຖ້າປະເມີນ' : 'ຍັງບໍ່ມີລາຍການ'}
                onRetry={refetchRows}
              />
              {pager.pageItems.map((row) => {
                const locked = row.status === 'COMPLETED' && !isAdmin;
                const isEditing = editing === row.id;
                const rawWeight = clean(weight);
                const isOverMax = isEditing && isPositive(rawWeight) && dec(rawWeight).gt(dec(row.goldOutG));
                const canSave = isEditing && isPositive(rawWeight) && !isOverMax;
                const createdTime = formatDateTime(row.createdAt).split(' ')[1];

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">{row.movement.code}</TableCell>
                    <TableCell className="num whitespace-nowrap">
                      <span>{formatDate(row.createdAt)}</span>
                      {createdTime && (
                        <span className="ml-1.5 text-xs text-muted-foreground">{createdTime}</span>
                      )}
                    </TableCell>
                    <TableCell>{row.partner.nameLo}</TableCell>
                    <TableCell>{row.goldTypesLo || '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{row.movement.transformType ?? '—'}</TableCell>
                    <TableCell className="num text-right font-medium text-[var(--gold-text)]">{formatWeight(row.goldOutG)}</TableCell>
                    <TableCell className="num text-right">
                      {isEditing ? (
                        <div className="flex flex-col items-end">
                          <NumberInput
                            className={`input num w-36 text-right ${isOverMax ? '!border-danger text-danger' : ''}`}
                            aria-label={`ນໍ້າໜັກg FACTORY ປະເມີນ ${row.movement.code}`}
                            aria-describedby={error ? 'factory-error' : undefined}
                            decimals={4}
                            max={row.goldOutG}
                            placeholder={`ສູງສຸດ ${formatWeight(row.goldOutG)} g`}
                            value={weight}
                            onValueChange={(v) => {
                              setWeight(v);
                              if (error) setError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && canSave && !save.isPending) {
                                e.preventDefault();
                                handleSave(row);
                              }
                            }}
                            autoFocus
                          />
                          <span className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                            ສູງສຸດ: {formatWeight(row.goldOutG)} g
                          </span>
                          {isOverMax && (
                            <span className="whitespace-nowrap text-[11px] text-danger">
                              ເກີນຄຳເກົ່າອອກລວມ
                            </span>
                          )}
                        </div>
                      ) : (
                        formatWeight(row.factoryAssessedG)
                      )}
                    </TableCell>
                    <TableCell className="num text-right">{formatLak(row.cost)}</TableCell>
                    <TableCell className="text-muted-foreground">{row.createdBy}</TableCell>
                    <TableCell className="text-muted-foreground">{row.updatedBy}</TableCell>
                    <TableCell>
                      <span className={statusClass(row.status, { AWAITING_ASSESSMENT: 'status-warning' })}>
                        {row.status === 'COMPLETED' ? 'Completed' : 'ລໍຖ້າ FACTORY ປະເມີນ'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {isEditing ? (
                        <div className="flex flex-nowrap justify-end gap-1.5 whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSave(row)}
                            disabled={save.isPending || !canSave}
                          >
                            ບັນທຶກ
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditing(null);
                              setError(null);
                            }}
                          >
                            ຍົກເລີກ
                          </Button>
                        </div>
                      ) : locked ? (
                        <span className="text-xs text-muted-foreground">ສະເພາະ Admin</span>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`${row.status === 'COMPLETED' ? 'ແກ້ໄຂ' : 'ອັບເດດ'} ${row.movement.code}`}
                          onClick={() => {
                            setEditing(row.id);
                            setWeight(row.factoryAssessedG ?? '');
                            setError(null);
                          }}
                        >
                          {row.status === 'COMPLETED' ? 'ແກ້ໄຂ' : 'ອັບເດດ'}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}
