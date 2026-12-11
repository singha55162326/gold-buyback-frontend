'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Plus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { TableStateRow } from '@/components/query-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pagination, usePagination } from './pagination';
import { PageHead } from './page-head';
import { useToast } from './toast';

export interface CatalogField {
  key: string;
  labelLo: string;
  placeholder?: string;
  /** Renders a <select> instead of a text input. */
  options?: Array<{ value: string; labelLo: string }>;
  optional?: boolean;
}

export interface CatalogColumn {
  key: string;
  labelLo: string;
  /** Maps a raw value to what the cell should show. */
  render?: (row: Record<string, unknown>) => string;
}

export function SimpleCatalog({
  titleLo,
  descriptionLo,
  section,
  listPath,
  createPath,
  queryKey,
  fields,
  columns,
  addLabelLo,
  editPath,
  editableKeys,
  showRecorder = false,
}: {
  titleLo: string;
  descriptionLo: string;
  section: string;
  listPath: string;
  createPath: string;
  queryKey: string[];
  fields: CatalogField[];
  columns: CatalogColumn[];
  addLabelLo: string;
  editPath?: string;
  editableKeys?: string[];
  showRecorder?: boolean;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState<string | null>(null);

  const { data: rows = [], isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey,
    queryFn: () => api.get<Array<Record<string, unknown>>>(listPath),
  });

  const create = useMutation({
    mutationFn: () => {
      const body: Record<string, string> = {};
      for (const field of fields) {
        const value = form[field.key]?.trim();
        if (value) body[field.key] = value;
      }
      return api.post(createPath, body);
    },
    onSuccess: () => {
      setForm({});
      setError(null);
      toast.success('ບັນທຶກແລ້ວ', addLabelLo);
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບັນທຶກບໍ່ສຳເລັດ', detail);
    },
  });

  const rowPath = editPath ?? createPath;
  const editable = fields.filter(
    (f) => f.key !== 'code' && (!editableKeys || editableKeys.includes(f.key)),
  );

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, string> }) =>
      api.patch(`${rowPath}/${id}`, body),
    onSuccess: () => {
      setEditing(null);
      setEditForm({});
      toast.success('ແກ້ໄຂແລ້ວ');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ແກ້ໄຂບໍ່ສຳເລັດ';
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${rowPath}/${id}`),
    onSuccess: () => {
      setConfirming(null);
      toast.success('ລຶບແລ້ວ');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ';
      setConfirming(null);
      toast.error('ລຶບບໍ່ໄດ້', detail);
    },
  });

  const pager = usePagination(rows);

  const canSave = fields
    .filter((f) => !f.optional)
    .every((f) => (form[f.key] ?? '').trim().length > 0);

  return (
    <div className="space-y-6">
      <PageHead
        title={titleLo}
        subtitle={descriptionLo}
        actions={<Badge variant="gold">TOR {section}</Badge>}
      />

      <Card data-fade>
        <CardContent className="p-5">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {fields.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={field.key}>
                  {field.labelLo}
                  {field.optional && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      (ບໍ່ບັງຄັບ)
                    </span>
                  )}
                </Label>
                {field.options ? (
                  <select
                    id={field.key}
                    className="input"
                    value={form[field.key] ?? ''}
                    aria-describedby={error ? 'catalog-error' : undefined}
                    onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                  >
                    <option value="">— ເລືອກ —</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.labelLo}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={field.key}
                    placeholder={field.placeholder}
                    aria-describedby={error ? 'catalog-error' : undefined}
                    value={form[field.key] ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          </div>

          {error && (
            <Alert id="catalog-error" variant="destructive" className="mt-4">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="mt-4">
            <Button
              disabled={!canSave || create.isPending}
              onClick={() => create.mutate()}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {create.isPending ? 'ກຳລັງບັນທຶກ...' : addLabelLo}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-fade className="overflow-hidden">
        <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-border py-3.5">
          <CardTitle className="text-sm font-semibold">ລາຍການທັງໝົດ</CardTitle>
          <span className="num text-xs text-muted-foreground">{rows.length} ລາຍການ</span>
        </CardHeader>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={titleLo}>
          <table className="table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col.key}>{col.labelLo}</th>
                ))}
                {showRecorder && <th>ຜູ້ບັນທຶກ</th>}
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={columns.length + (showRecorder ? 2 : 1)}
                isLoading={isLoading}
                isError={isError}
                error={loadError}
                isEmpty={rows.length === 0}
                emptyText="ຍັງບໍ່ມີລາຍການ"
                onRetry={() => void refetch()}
              />
              {pager.pageItems.map((row, index) => {
                const id = String(row.id ?? '');
                const isEditing = editing === id;
                const busy = update.isPending || remove.isPending;
                return (
                  <tr key={id || index}>
                    {columns.map((col) => {
                      const field = editable.find((f) => f.key === col.key);
                      if (isEditing && field) {
                        return (
                          <td key={col.key}>
                            {field.options ? (
                              <select
                                className="input"
                                value={editForm[col.key] ?? ''}
                                aria-label={field.labelLo}
                                onChange={(e) =>
                                  setEditForm((f) => ({ ...f, [col.key]: e.target.value }))
                                }
                              >
                                {field.options.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.labelLo}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                value={editForm[col.key] ?? ''}
                                aria-label={field.labelLo}
                                onChange={(e) =>
                                  setEditForm((f) => ({ ...f, [col.key]: e.target.value }))
                                }
                              />
                            )}
                          </td>
                        );
                      }
                      return (
                        <td key={col.key} className={col.key === 'code' ? 'font-mono text-xs' : ''}>
                          {col.render ? col.render(row) : String(row[col.key] ?? '—')}
                        </td>
                      );
                    })}
                    {showRecorder && (
                      <td className="text-muted-foreground">{String(row.createdBy ?? '—')}</td>
                    )}
                    <td className="text-right">
                      {isEditing ? (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => update.mutate({ id, body: editForm })}
                          >
                            ບັນທຶກ
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditing(null);
                              setEditForm({});
                            }}
                          >
                            ຍົກເລີກ
                          </Button>
                        </div>
                      ) : confirming === id ? (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busy}
                            onClick={() => remove.mutate(id)}
                          >
                            ຢືນຢັນລຶບ
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setConfirming(null)}
                          >
                            ຍົກເລີກ
                          </Button>
                        </div>
                      ) : (
                        <div className="flex justify-end gap-1">
                          {editable.length > 0 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setConfirming(null);
                                setEditing(id);
                                setEditForm(
                                  Object.fromEntries(
                                    editable.map((f) => [f.key, String(row[f.key] ?? '')]),
                                  ),
                                );
                              }}
                            >
                              ແກ້ໄຂ
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-[var(--danger-bg)] hover:text-danger"
                            onClick={() => {
                              setEditing(null);
                              setConfirming(id);
                            }}
                          >
                            ລຶບ
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pager} />
      </Card>
    </div>
  );
}
