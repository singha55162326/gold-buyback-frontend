'use client';

import { useQuery } from '@tanstack/react-query';
import { Pagination, usePagination } from '@/components/pagination';
import { api } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface DeletedRow {
  entity: string; labelLo: string; id: string; code: string;
  detail: string; deletedAt: string | null;
  /** ຜູ້ທີ່ກົດລຶບ — ມາຈາກ Audit Log. */
  deletedBy: string;
}

/** TOR §3.7 — Deleted List. */
export default function DeletedListPage() {
  const { data = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'deleted'],
    queryFn: () => api.get<DeletedRow[]>('/admin/deleted'),
  });

  const pager = usePagination(data);


  return (
    <div className="space-y-6">
      <PageHead
        title="Deleted List"
        subtitle="ລາຍການທີ່ຖືກລຶບທັງໝົດ — ຂໍ້ມູນຍັງຢູ່ໃນຖານຂໍ້ມູນ (soft delete) (TOR §3.7)"
      />

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">ລາຍການທີ່ຖືກລຶບ</h2>
          <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
            {data.length} ລາຍການ
          </Badge>
        </div>
        <div tabIndex={0} role="region" aria-label="ລາຍການທີ່ຖືກລຶບ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ປະເພດລາຍການ</TableHead>
                <TableHead>ລະຫັດລາຍການ</TableHead>
                <TableHead>ລາຍລະອຽດ</TableHead>
                <TableHead>ວັນທີລຶບ</TableHead>
                <TableHead>ຜູ້ລຶບ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={5}
                isLoading={isLoading}
                isError={isError}
                error={error}
                isEmpty={data.length === 0}
                emptyText="ບໍ່ມີລາຍການທີ່ຖືກລຶບ"
                onRetry={() => void refetch()}
              />
              {pager.pageItems.map((row) => (
                <TableRow key={`${row.entity}-${row.id}`}>
                  <TableCell><Badge variant="secondary">{row.labelLo}</Badge></TableCell>
                  <TableCell className="font-mono text-xs">{row.code}</TableCell>
                  <TableCell className="num tabular-nums text-muted-foreground">{row.detail || '—'}</TableCell>
                  <TableCell className="num tabular-nums text-muted-foreground">{formatDateTime(row.deletedAt)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.deletedBy}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}
