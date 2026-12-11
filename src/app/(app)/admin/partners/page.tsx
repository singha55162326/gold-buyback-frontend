'use client';

import { useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { RowActions } from '@/components/row-actions';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type PartnerType = 'FACTORY' | 'SMITH' | 'SUPPLIER' | 'INTERNAL';

interface Partner {
  id: string;
  code: string;
  nameLo: string;
  type: PartnerType;
  direction: 'IN' | 'OUT' | 'BOTH';
  tracksGoldApAr: boolean;
  tracksCashApAr: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy: string;
}

const DIRECTION_LABEL: Record<Partner['direction'], string> = {
  IN: 'ແຫຼ່ງຮັບເຂົ້າ',
  OUT: 'ແຫຼ່ງສົ່ງອອກ',
  BOTH: 'ຮັບເຂົ້າ & ສົ່ງອອກ',
};

const PARTNER_TYPE_LABEL: Record<PartnerType, string> = {
  SMITH: 'ຊ່າງ / ຊ່າງນອກ (ກຳນົດ %ຄຳ)',
  FACTORY: 'ໂຮງງານ (ຕິດຕາມ FACTORY)',
  SUPPLIER: 'ຜູ້ສະໜອງ (Vendor / ຮ້ານສົ່ງ)',
  INTERNAL: 'ຈຸດພາຍໃນ / ອື່ນໆ (Internal)',
};

const PARTNER_TYPE_BADGE: Record<PartnerType, { label: string; variant: BadgeProps['variant'] }> = {
  SMITH: {
    label: 'ຊ່າງ (SMITH)',
    variant: 'gold',
  },
  FACTORY: {
    label: 'ໂຮງງານ (FACTORY)',
    variant: 'warning',
  },
  SUPPLIER: {
    label: 'ຜູ້ສະໜອງ',
    variant: 'info',
  },
  INTERNAL: {
    label: 'ພາຍໃນ / ອື່ນໆ',
    variant: 'secondary',
  },
};

const TYPE_HINT: Record<PartnerType, string> = {
  SMITH: '💡 ຊ່າງ: Stock OUT ຈະເປີດຊ່ອງປ້ອນ %ຄຳ ເພື່ອຄຳນວນນ້ຳໜັກຄາດວ່າຈະໄດ້ຮັບ ແລະ ຕັດຍອດ AP Gold ຕາມນ້ຳໜັກຄາດວ່າຈະໄດ້ຮັບ.',
  FACTORY: '💡 ໂຮງງານ: Stock OUT ຈະເຂົ້າສູ່ Module ຕິດຕາມ Stock Out ໄປ FACTORY — ລະບົບຍັງບໍ່ຕັດຍອດ ຈົນກວ່າຈະປ້ອນນ້ຳໜັກທີ່ໂຮງງານປະເມີນກັບມາ.',
  SUPPLIER: '💡 ຜູ້ສະໜອງ: ສໍາລັບຮັບຄຳໃໝ່ເຂົ້າສາງ (Stock IN) ຫຼື ສົ່ງຄຳຊຳລະ (ບໍ່ຕ້ອງລໍຖ້າປະເມີນ ແລະ ບໍ່ຕ້ອງລະບຸ %ຄຳ).',
  INTERNAL: '💡 ຈຸດພາຍໃນ: ຈຸດໝູນວຽນພາຍໃນຮ້ານ (ເຊັ່ນ ຕູ້ເຄື່ອງ, ເບີກຖອນ, Cashier).',
};

/** TOR §3.7 — Module ແຫຼ່ງຮັບເຂົ້າ / ແຫຼ່ງສົ່ງອອກ. */
export default function PartnersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [nameLo, setNameLo] = useState('');
  const [type, setType] = useState<PartnerType>('SMITH');
  const [direction, setDirection] = useState<Partner['direction']>('BOTH');
  const [tracksGoldApAr, setTracksGoldApAr] = useState(true);
  const [tracksCashApAr, setTracksCashApAr] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { data: rows = [], isError: rowsFailed, error: rowsError, refetch: refetchRows } = useQuery({
    queryKey: ['catalog', 'partners', 'admin'],
    queryFn: () => api.get<Partner[]>('/catalog/partners?withActor=true'),
  });

  const create = useMutation({
    mutationFn: () =>
      // ລະຫັດອອກອັດຕະໂນມັດຈາກ server.
      api.post('/catalog/partners', { nameLo, type, direction, tracksGoldApAr, tracksCashApAr }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setNameLo('');
      setType('SMITH');
      setDirection('BOTH');
      setTracksGoldApAr(true);
      setTracksCashApAr(true);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'partners'] });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const pager = usePagination(rows);

  // Edit state
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<PartnerType>('SMITH');
  const [editDirection, setEditDirection] = useState<Partner['direction']>('BOTH');
  const [editTracksGoldApAr, setEditTracksGoldApAr] = useState(false);
  const [editTracksCashApAr, setEditTracksCashApAr] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: ({
      id,
      nameLo: name,
      type: pType,
      direction: pDir,
      tracksGoldApAr: pTracksGold,
      tracksCashApAr: pTracksCash,
    }: {
      id: string;
      nameLo: string;
      type: PartnerType;
      direction: Partner['direction'];
      tracksGoldApAr: boolean;
      tracksCashApAr: boolean;
    }) =>
      api.patch(`/catalog/partners/${id}`, {
        nameLo: name,
        type: pType,
        direction: pDir,
        tracksGoldApAr: pTracksGold,
        tracksCashApAr: pTracksCash,
      }),
    onSuccess: () => {
      setEditing(null);
      toast.success('ແກ້ໄຂແລ້ວ');
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'partners'] });
    },
    onError: (e) => toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/catalog/partners/${id}`),
    onSuccess: () => {
      setConfirming(null);
      toast.success('ລຶບແລ້ວ');
      void queryClient.invalidateQueries({ queryKey: ['catalog', 'partners'] });
    },
    onError: (e) => {
      setConfirming(null);
      toast.error('ລຶບແຫຼ່ງບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const handleTypeChange = (newType: PartnerType) => {
    setType(newType);
    const shouldTrack = newType === 'SMITH' || newType === 'FACTORY' || newType === 'SUPPLIER';
    setTracksGoldApAr(shouldTrack);
    setTracksCashApAr(shouldTrack);
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="ແຫຼ່ງຮັບເຂົ້າ / ແຫຼ່ງສົ່ງອອກ"
        subtitle="ຄູ່ຄ້າ ແລະ ຈຸດໝາຍຂອງການເຄື່ອນໄຫວຄຳ — ໃຊ້ໃນ Stock, AP/AR (GOLD) ແລະ AP/AR (Cash) (TOR §3.7)"
      />

      <Card data-fade className="rounded-xl p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="p-name">ຊື່ແຫຼ່ງ</Label>
            <Input
              id="p-name"
              aria-describedby={error ? 'partner-error' : undefined}
              placeholder="ຊ່າງສົມພອນ / ໂຮງງານວຽງຈັນ"
              value={nameLo}
              onChange={(e) => setNameLo(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-type">ປະເພດຄູ່ຄ້າ (Business Logic)</Label>
            <select
              id="p-type"
              className="input font-medium"
              value={type}
              onChange={(e) => handleTypeChange(e.target.value as PartnerType)}
            >
              <option value="SMITH">🔨 ຊ່າງ / ຊ່າງນອກ (ກຳນົດ %ຄຳ)</option>
              <option value="FACTORY">🏭 ໂຮງງານ (ຕິດຕາມ FACTORY)</option>
              <option value="SUPPLIER">📦 ຜູ້ສະໜອງ (Vendor / ຮ້ານສົ່ງ)</option>
              <option value="INTERNAL">🏢 ຈຸດພາຍໃນ / ອື່ນໆ (Internal)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-dir">ທິດທາງ</Label>
            <select
              id="p-dir"
              className="input"
              value={direction}
              onChange={(e) => setDirection(e.target.value as Partner['direction'])}
            >
              <option value="BOTH">ຮັບເຂົ້າ & ສົ່ງອອກ</option>
              <option value="OUT">ແຫຼ່ງສົ່ງອອກ (OUT)</option>
              <option value="IN">ແຫຼ່ງຮັບເຂົ້າ (IN)</option>
            </select>
          </div>

          <div className="flex items-end">
            <Button
              variant="default"
              className="w-full sm:w-auto"
              disabled={!nameLo || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ເພີ່ມແຫຼ່ງ'}
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--gold)]"
                checked={tracksGoldApAr}
                onChange={(e) => setTracksGoldApAr(e.target.checked)}
              />
              <span>ຕິດຕາມ AP/AR (GOLD) (ພັນທະໜີ້ຄຳ)</span>
            </label>
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--gold)]"
                checked={tracksCashApAr}
                onChange={(e) => setTracksCashApAr(e.target.checked)}
              />
              <span>ຕິດຕາມ AP/AR (Cash) (ພັນທະໜີ້ເງິນສົດ / ຄ່າແຮງ)</span>
            </label>
          </div>
          <div className="rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs text-muted-foreground">
            {TYPE_HINT[type]}
          </div>
        </div>

        {error && (
          <Alert id="partner-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ລາຍການແຫຼ່ງ</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="ລາຍການແຫຼ່ງ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ຊື່ແຫຼ່ງ</TableHead>
                <TableHead>ປະເພດ</TableHead>
                <TableHead>ທິດທາງ</TableHead>
                <TableHead>AP/AR (GOLD)</TableHead>
                <TableHead>AP/AR (Cash)</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={8}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={pager.pageItems.length === 0}
                emptyText="ບໍ່ມີລາຍການແຫຼ່ງ"
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const isThisEditing = editing === row.id;
                const badge = PARTNER_TYPE_BADGE[row.type ?? 'INTERNAL'];

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{row.code}</TableCell>
                    <TableCell className="font-medium">
                      {isThisEditing ? (
                        <Input
                          className="h-8 text-xs"
                          value={editName}
                          aria-label="ຊື່ແຫຼ່ງ"
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      ) : (
                        row.nameLo
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <select
                          className="input h-8 py-0 text-xs"
                          value={editType}
                          onChange={(e) => setEditType(e.target.value as PartnerType)}
                        >
                          <option value="SMITH">ຊ່າງ (SMITH)</option>
                          <option value="FACTORY">ໂຮງງານ (FACTORY)</option>
                          <option value="SUPPLIER">ຜູ້ສະໜອງ</option>
                          <option value="INTERNAL">ພາຍໃນ / ອື່ນໆ</option>
                        </select>
                      ) : (
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <select
                          className="input h-8 py-0 text-xs"
                          value={editDirection}
                          onChange={(e) => setEditDirection(e.target.value as Partner['direction'])}
                        >
                          <option value="BOTH">ຮັບເຂົ້າ & ສົ່ງອອກ</option>
                          <option value="OUT">ສົ່ງອອກ</option>
                          <option value="IN">ຮັບເຂົ້າ</option>
                        </select>
                      ) : (
                        DIRECTION_LABEL[row.direction]
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={editTracksGoldApAr}
                            onChange={(e) => setEditTracksGoldApAr(e.target.checked)}
                          />
                          <span>ຕິດຕາມ</span>
                        </label>
                      ) : (
                        row.tracksGoldApAr ? (
                          <Badge variant="success">ຕິດຕາມ</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={editTracksCashApAr}
                            onChange={(e) => setEditTracksCashApAr(e.target.checked)}
                          />
                          <span>ຕິດຕາມ</span>
                        </label>
                      ) : (
                        row.tracksCashApAr ? (
                          <Badge variant="success">ຕິດຕາມ</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.createdBy}</TableCell>
                    <TableCell className="text-right">
                      <RowActions
                        id={row.id}
                        editing={editing}
                        confirming={confirming}
                        busy={update.isPending || remove.isPending}
                        canSave={Boolean(editName.trim())}
                        onEdit={() => {
                          setConfirming(null);
                          setEditing(row.id);
                          setEditName(row.nameLo);
                          setEditType(row.type ?? 'INTERNAL');
                          setEditDirection(row.direction);
                          setEditTracksGoldApAr(row.tracksGoldApAr);
                          setEditTracksCashApAr(row.tracksCashApAr);
                        }}
                        onSave={() =>
                          update.mutate({
                            id: row.id,
                            nameLo: editName,
                            type: editType,
                            direction: editDirection,
                            tracksGoldApAr: editTracksGoldApAr,
                            tracksCashApAr: editTracksCashApAr,
                          })
                        }
                        onCancel={() => {
                          setEditing(null);
                          setConfirming(null);
                        }}
                        onAskDelete={() => {
                          setEditing(null);
                          setConfirming(row.id);
                        }}
                        onDelete={() => remove.mutate(row.id)}
                      />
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
