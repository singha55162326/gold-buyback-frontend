'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { RowActions } from '@/components/row-actions';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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

interface Employee {
  id: string;
  code: string;
  fullName: string;
  position: string | null;
  isActive: boolean;
  /** ຜູ້ບັນທຶກ — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy: string;
}

/** TOR §3.7 — Module ຈັດການຂໍ້ມູນພະນັກງານ (Employee). */
export default function EmployeesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  // Create employee form state
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Inline edit / delete employee state
  const [editing, setEditing] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  const {
    data: rows = [],
    isLoading,
    isError: rowsFailed,
    error: rowsError,
    refetch: refetchRows,
  } = useQuery({
    queryKey: ['catalog', 'employees', 'admin'],
    queryFn: () => api.get<Employee[]>('/catalog/employees?withActor=true&includeInactive=true'),
  });

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.fullName.toLowerCase().includes(q) ||
        (r.position ?? '').toLowerCase().includes(q),
    );
  }, [rows, searchTerm]);

  const pager = usePagination(filteredRows);

  const invalidateEmployees = () => {
    void queryClient.invalidateQueries({ queryKey: ['catalog', 'employees'] });
  };

  const canCreate = Boolean(fullName.trim());

  const create = useMutation({
    mutationFn: () =>
      api.post('/catalog/employees', {
        fullName: fullName.trim(),
        position: position.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ', 'ເພີ່ມຂໍ້ມູນພະນັກງານແລ້ວ');
      setFullName('');
      setPosition('');
      setError(null);
      invalidateEmployees();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const update = useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        fullName?: string;
        position?: string;
        isActive?: boolean;
      };
    }) => api.patch(`/catalog/employees/${input.id}`, input.patch),
    onSuccess: () => {
      setEditing(null);
      toast.success('ແກ້ໄຂແລ້ວ');
      invalidateEmployees();
    },
    onError: (e) => {
      toast.error('ບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ');
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/catalog/employees/${id}`),
    onSuccess: () => {
      setConfirming(null);
      toast.success('ລຶບແລ້ວ');
      invalidateEmployees();
    },
    onError: (e) => {
      setConfirming(null);
      toast.error('ລຶບຂໍ້ມູນພະນັກງານບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const activeCount = useMemo(() => rows.filter((r) => r.isActive).length, [rows]);

  return (
    <div className="space-y-6">
      <PageHead
        title="ຈັດການຂໍ້ມູນພະນັກງານ"
        subtitle="ລາຍຊື່ພະນັກງານຮັບ Order ແລະ ຮັບຝາກສິນຄ້າ — ສະແດງໃນ dropdown ເລືອກພະນັກງານຮັບ (TOR §3.7)"
      />

      <Card data-fade className="rounded-xl p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="emp-fullName">
              ຊື່ ແລະ ນາມສະກຸນ <span className="text-destructive">*</span>
            </Label>
            <Input
              id="emp-fullName"
              aria-describedby={error ? 'employee-error' : undefined}
              placeholder="ນາງ ສຸດາ ພົມມະວົງ"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="emp-position">ຕຳແໜ່ງ / ພະແນກ</Label>
            <Input
              id="emp-position"
              placeholder="ພະນັກງານໜ້າຮ້ານ"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
            />
          </div>

          <div className="flex items-end">
            <Button
              type="button"
              variant="default"
              className="w-full"
              disabled={!canCreate || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'ກຳລັງບັນທຶກ...' : '+ ເພີ່ມພະນັກງານ'}
            </Button>
          </div>
        </div>

        {error && (
          <Alert id="employee-error" variant="destructive" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      <Card data-fade className="overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">ລາຍຊື່ພະນັກງານ</h2>
            <Badge variant="secondary" className="num tabular-nums text-xs font-normal">
              ໃຊ້ງານ {activeCount} / {rows.length} ຄົນ
            </Badge>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Input
              type="search"
              className="h-9 w-full text-xs sm:w-64"
              placeholder="ຄົ້ນຫາ ລະຫັດ / ຊື່ / ຕຳແໜ່ງ / ພະແນກ..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="ລາຍຊື່ພະນັກງານ">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ລະຫັດ</TableHead>
                <TableHead>ຊື່ ແລະ ນາມສະກຸນ</TableHead>
                <TableHead>ຕຳແໜ່ງ / ພະແນກ</TableHead>
                <TableHead>ສະຖານະ</TableHead>
                <TableHead>ຜູ້ບັນທຶກ</TableHead>
                <TableHead className="text-right">ຈັດການ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableStateRow
                colSpan={6}
                isLoading={isLoading}
                isError={rowsFailed}
                error={rowsError}
                isEmpty={pager.pageItems.length === 0}
                emptyText={searchTerm ? 'ບໍ່ພົບພະນັກງານທີ່ຄົ້ນຫາ' : 'ຍັງບໍ່ມີຂໍ້ມູນພະນັກງານ'}
                onRetry={() => void refetchRows()}
              />
              {pager.pageItems.map((row) => {
                const isThisEditing = editing === row.id;
                const canSaveEdit = Boolean(editFullName.trim());

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{row.code}</TableCell>
                    <TableCell className="font-medium">
                      {isThisEditing ? (
                        <Input
                          className="h-8 min-w-[180px] text-xs"
                          value={editFullName}
                          aria-label={`ຊື່ພະນັກງານ — ${row.code}`}
                          onChange={(e) => setEditFullName(e.target.value)}
                          autoFocus
                        />
                      ) : (
                        row.fullName
                      )}
                    </TableCell>
                    <TableCell>
                      {isThisEditing ? (
                        <Input
                          className="h-8 min-w-[160px] text-xs"
                          value={editPosition}
                          placeholder="ຕຳແໜ່ງ / ພະແນກ"
                          aria-label={`ຕຳແໜ່ງ / ພະແນກ — ${row.code}`}
                          onChange={(e) => setEditPosition(e.target.value)}
                        />
                      ) : (
                        <span className={row.position ? 'text-foreground' : 'text-muted-foreground'}>
                          {row.position ?? '—'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.isActive ? 'success' : 'secondary'}>
                        {row.isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.createdBy}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                        {!isThisEditing && confirming !== row.id && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className={
                              row.isActive
                                ? 'text-xs text-muted-foreground hover:text-destructive'
                                : 'text-xs text-[var(--success)] hover:text-[var(--success)]'
                            }
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({
                                id: row.id,
                                patch: { isActive: !row.isActive },
                              })
                            }
                          >
                            {row.isActive ? 'ປິດໃຊ້' : 'ເປີດໃຊ້'}
                          </Button>
                        )}
                        <RowActions
                          id={row.id}
                          editing={editing}
                          confirming={confirming}
                          busy={update.isPending || remove.isPending}
                          canSave={canSaveEdit}
                          onEdit={() => {
                            setConfirming(null);
                            setEditing(row.id);
                            setEditFullName(row.fullName);
                            setEditPosition(row.position ?? '');
                          }}
                          onSave={() =>
                            update.mutate({
                              id: row.id,
                              patch: {
                                fullName: editFullName.trim(),
                                position: editPosition.trim(),
                              },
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
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <Pagination {...pager} />
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          ພະນັກງານທີ່ເປີດໃຊ້ງານຢູ່ຈະປາກົດໃນ dropdown ເລືອກ ພະນັກງານຮັບ ຂອງໜ້າ Order ແລະ ຝາກສິນຄ້າ.
          ຖ້າປິດໃຊ້ງານ ຈະເຊື່ອງຈາກ dropdown ແຕ່ຍັງຮັກສາປະຫວັດບິນເກົ່າໄວ້ຄົບຖ້ວນ.
        </p>
      </Card>
    </div>
  );
}
