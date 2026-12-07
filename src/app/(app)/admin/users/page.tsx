'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { Pagination, usePagination } from '@/components/pagination';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, getStoredUser } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { PageHead } from '@/components/page-head';
import { TableStateRow } from '@/components/query-state';
import { Tooltip } from '@/components/tooltip';
import type { Role } from '@/lib/nav';
import { isPhoneOrBlank } from '@/lib/validate';

interface User {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  phone: string | null;
  whatsappNumber: string | null;
  notifyWhatsApp: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  /** ຜູ້ບັນທຶກ (ຜູ້ສ້າງບັນຊີນີ້) — ອ່ານຈາກ Audit Log ຢູ່ server. */
  createdBy: string;
  hasStoredPassword?: boolean;
}

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Admin',
  MANAGER: 'ຜູ້ຈັດການ',
  PAYMENT: 'ພະນັກງານການເງິນ',
  VALUER: 'ຜູ້ປະເມີນລາຄາ',
  FINANCIAL_CONTROLLER: 'Financial Controller',
  WAREHOUSE: 'ຜູ້ຈັດການສາງ',
};

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const ICON_BTN = '!min-h-[36px] !px-0 h-9 w-9 cursor-pointer';
const SMALL_ICON_BTN =
  'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] text-gold transition-colors duration-150 hover:bg-[var(--gold-tint)] disabled:cursor-not-allowed disabled:opacity-50';

function EyeIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {visible && <path d="M4 4l16 16" />}
    </svg>
  );
}

/** TOR §3.7 / §2 — User Setting. */
export default function UsersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [resetting, setResetting] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string | null>>({});
  const [loadingPasswordId, setLoadingPasswordId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | ''>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // ແກ້ໄຂຊື່ / ເບີໂທ / ເບີ WhatsApp ຢູ່ໃນແຖວ. ສິດຜູ້ໃຊ້ ປ່ຽນໄດ້ຈາກ dropdown
  // ຢູ່ແລ້ວ ຈຶ່ງບໍ່ເອົາມາໄວ້ໃນໂໝດນີ້ຊ້ຳ.
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhats, setEditWhats] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('PAYMENT');
  const [newPassword, setNewPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');

  const {
    data: users = [],
    isLoading: usersLoading,
    isError: usersFailed,
    error: usersError,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api.get<User[]>('/admin/users'),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });

  const create = useMutation({
    mutationFn: () =>
      api.post('/admin/users', {
        username,
        fullName,
        role,
        password: newPassword,
        phone: phone || undefined,
        whatsappNumber: whatsappNumber || undefined,
      }),
    onSuccess: () => {
      toast.success('ດຳເນີນການສຳເລັດ');
      setShowAdd(false);
      setUsername('');
      setFullName('');
      setNewPassword('');
      setShowNewPassword(false);
      setPhone('');
      setWhatsappNumber('');
      setError(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ບັນທຶກບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const [deleting, setDeleting] = useState<string | null>(null);
  const me = getStoredUser();

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/users/${id}`),
    onSuccess: () => {
      setDeleting(null);
      toast.success('ລຶບແລ້ວ');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (e) => {
      // "ລຶບຕົນເອງບໍ່ໄດ້" and "Admin ຄົນສຸດທ້າຍ" both come back from the API.
      setDeleting(null);
      toast.error('ລຶບບໍ່ໄດ້', e instanceof ApiError ? e.message : 'ລຶບບໍ່ສຳເລັດ');
    },
  });

  const update = useMutation({
    mutationFn: (input: { id: string; patch: Partial<User> }) =>
      api.patch(`/admin/users/${input.id}`, input.patch),
    onSuccess: () => {
      setError(null);
      setEditing(null);
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ອັບເດດບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const reset = useMutation({
    mutationFn: (id: string) => api.post(`/admin/users/${id}/password`, { password }),
    onSuccess: (_data, id) => {
      setResetting(null);
      setPassword('');
      setShowResetPassword(false);
      setError(null);
      setRevealedPasswords((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      toast.success('ປ່ຽນລະຫັດຜ່ານແລ້ວ');
      invalidate();
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? e.message : 'ປ່ຽນລະຫັດຜ່ານບໍ່ສຳເລັດ';
      setError(detail);
      toast.error('ບໍ່ສຳເລັດ', detail);
    },
  });

  const toggleRevealPassword = async (user: User) => {
    if (user.id in revealedPasswords) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
      return;
    }

    setLoadingPasswordId(user.id);
    try {
      const res = await api.get<{ id: string; username: string; password: string | null }>(
        `/admin/users/${user.id}/password`,
      );
      setRevealedPasswords((prev) => ({ ...prev, [user.id]: res.password }));
      if (!res.password) {
        toast.error('ຍັງບໍ່ມີລະຫັດຜ່ານ', 'ບັນຊີນີ້ສ້າງກ່ອນອັບເດດ — ກະລຸນາກົດປ່ຽນລະຫັດຜ່ານໃໝ່');
      }
    } catch (e) {
      toast.error('ເປີດເບິ່ງລະຫັດຜ່ານບໍ່ສຳເລັດ', e instanceof ApiError ? e.message : 'ເກີດຂໍ້ຜິດພາດ');
    } finally {
      setLoadingPasswordId(null);
    }
  };

  const copyPassword = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('ສຳເນົາລະຫັດຜ່ານແລ້ວ');
    } catch {
      toast.error('ສຳເນົາບໍ່ສຳເລັດ');
    }
  };

  const activeCount = useMemo(() => users.filter((u) => u.isActive).length, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        (u.phone ?? '').toLowerCase().includes(q) ||
        (u.whatsappNumber ?? '').toLowerCase().includes(q) ||
        ROLE_LABEL[u.role].toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const hasFilters = Boolean(search.trim() || roleFilter || statusFilter !== 'ALL');
  const pager = usePagination(filteredUsers);

  return (
    <div className="space-y-6">
      <PageHead
        title="User Setting"
        subtitle="ຈັດການຜູ້ໃຊ້ງານ ແລະ ສິດການເຂົ້າເຖິງຕາມ Role (TOR §2, §3.7)"
        actions={
          <button type="button" className="btn-primary cursor-pointer" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'ປິດຟອມ' : 'ເພີ່ມຜູ້ໃຊ້'}
          </button>
        }
      />

      {error && (
        <div id="users-error" role="alert" className="notice status-danger">
          {error}
        </div>
      )}

      {showAdd && (
        <div data-fade className="card p-5">
          <h2 className="card-title mb-4">ເພີ່ມຜູ້ໃຊ້ໃໝ່</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="label" htmlFor="username">ຊື່ຜູ້ໃຊ້</label>
              <input
                id="username"
                aria-describedby={error ? 'users-error' : undefined}
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="fullName">ຊື່ ແລະ ນາມສະກຸນ</label>
              <input
                id="fullName"
                aria-describedby={error ? 'users-error' : undefined}
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="role">Role</label>
              <select
                id="role"
                aria-describedby={error ? 'users-error' : undefined}
                className="input"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="newPassword">ລະຫັດຜ່ານ (8+ ໂຕ)</label>
              <div className="relative">
                <input
                  id="newPassword"
                  aria-describedby={error ? 'users-error' : undefined}
                  type={showNewPassword ? 'text' : 'password'}
                  className="input pr-11"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'ເຊື່ອງລະຫັດຜ່ານ' : 'ສະແດງລະຫັດຜ່ານ'}
                  aria-pressed={showNewPassword}
                  className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-gold transition-colors hover:bg-[var(--recessed)]"
                >
                  <EyeIcon visible={showNewPassword} />
                </button>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="phone">ເບີໂທ</label>
              <input
                id="phone"
                aria-describedby={error ? 'users-error' : undefined}
                className="input num"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="whatsappNumber">ເບີ WhatsApp</label>
              <input
                id="whatsappNumber"
                aria-describedby={error ? 'users-error' : undefined}
                className="input num"
                placeholder="ຫວ່າງ = ໃຊ້ເບີໂທ"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary cursor-pointer"
              disabled={
                !username ||
                !fullName ||
                newPassword.length < 8 ||
                !isPhoneOrBlank(phone) ||
                !isPhoneOrBlank(whatsappNumber) ||
                create.isPending
              }
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </button>
            <button type="button" className="btn-secondary cursor-pointer" onClick={() => setShowAdd(false)}>
              ຍົກເລີກ
            </button>
          </div>
        </div>
      )}

      <div data-fade className="card">
        <div className="card-header flex-wrap gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="card-title">ລາຍຊື່ຜູ້ໃຊ້ງານ</h2>
            <span className="badge num text-xs text-muted">{users.length} ຄົນ</span>
            <span className="status-success num text-xs">{activeCount} ໃຊ້ງານຢູ່</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                className="input !min-h-[38px] !py-1.5 w-52 pl-9 text-xs sm:w-60"
                placeholder="ຄົ້ນຫາຊື່, username, ເບີໂທ..."
                aria-label="ຄົ້ນຫາຜູ້ໃຊ້ງານ"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  pager.reset();
                }}
              />
            </div>
            <select
              className="input !min-h-[38px] !w-auto !py-1.5 text-xs"
              aria-label="ກັ່ນຕອງຕາມສິດຜູ້ໃຊ້"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as Role | '');
                pager.reset();
              }}
            >
              <option value="">ທຸກສິດ (Role)</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
            <select
              className="input !min-h-[38px] !w-auto !py-1.5 text-xs"
              aria-label="ກັ່ນຕອງຕາມສະຖານະ"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
                pager.reset();
              }}
            >
              <option value="ALL">ທຸກສະຖານະ</option>
              <option value="ACTIVE">ໃຊ້ງານຢູ່</option>
              <option value="INACTIVE">ປິດການນຳໃຊ້</option>
            </select>
            {hasFilters && (
              <button
                type="button"
                className="btn-ghost !min-h-[38px] !px-2.5 cursor-pointer text-xs"
                onClick={() => {
                  setSearch('');
                  setRoleFilter('');
                  setStatusFilter('ALL');
                  pager.reset();
                }}
              >
                ລ້າງຕົວກອງ
              </button>
            )}
          </div>
        </div>

        <div className="table-wrap" tabIndex={0} role="region" aria-label="ລາຍຊື່ຜູ້ໃຊ້ງານ">
          <table className="table">
            <thead>
              <tr>
                <th>ຜູ້ໃຊ້ງານ</th>
                <th>ສິດຜູ້ໃຊ້</th>
                <th>ລະຫັດຜ່ານ</th>
                <th>ຕິດຕໍ່ & WhatsApp</th>
                <th>ສະຖານະ</th>
                <th>ເຂົ້າລະບົບ / ຜູ້ບັນທຶກ</th>
                <th className="text-right">ຈັດການ</th>
              </tr>
            </thead>
            <tbody>
              <TableStateRow
                colSpan={7}
                isLoading={usersLoading}
                isError={usersFailed}
                error={usersError}
                isEmpty={!usersLoading && filteredUsers.length === 0}
                emptyText={hasFilters ? 'ບໍ່ພົບຜູ້ໃຊ້ງານທີ່ຕົງກັບເງື່ອນໄຂ' : 'ຍັງບໍ່ມີຜູ້ໃຊ້ງານ'}
                onRetry={() => void refetchUsers()}
              />
              {pager.pageItems.map((user) => {
                const isRevealed = user.id in revealedPasswords;
                const revealedValue = revealedPasswords[user.id];
                const isLoadingPassword = loadingPasswordId === user.id;
                const isMe = user.id === me?.id;
                const isEditingRow = editing === user.id;
                const isResettingRow = resetting === user.id;
                const isDeletingRow = deleting === user.id;

                return (
                  <tr key={user.id}>
                    {/* 1. User identity (Name + @username) */}
                    <td>
                      {isEditingRow ? (
                        <div className="space-y-1">
                          <input
                            className="input !min-h-[36px] !py-1 w-48 text-sm"
                            value={editName}
                            aria-label={`ຊື່ ແລະ ນາມສະກຸນ — ${user.username}`}
                            onChange={(e) => setEditName(e.target.value)}
                            autoFocus
                          />
                          <div className="font-mono text-xs text-muted">@{user.username}</div>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className={user.isActive ? 'font-medium text-fg' : 'font-medium text-muted'}>
                              {user.fullName}
                            </span>
                            {isMe && (
                              <span className="rounded-md border border-[var(--line)] bg-[var(--gold-tint)] px-1.5 py-0.5 text-[10.5px] font-medium text-gold">
                                ທ່ານ
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-muted">@{user.username}</div>
                        </div>
                      )}
                    </td>

                    {/* 2. Role selector */}
                    <td>
                      <select
                        aria-label={`ສິດຜູ້ໃຊ້ — ${user.username}`}
                        className="input !min-h-[36px] !py-1 w-44 cursor-pointer text-xs"
                        value={user.role}
                        onChange={(e) =>
                          update.mutate({ id: user.id, patch: { role: e.target.value as Role } })
                        }
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 3. Password visibility & copy */}
                    <td>
                      {!user.hasStoredPassword ? (
                        <span className="text-xs text-muted">ຍັງບໍ່ໄດ້ບັນທຶກ</span>
                      ) : isRevealed ? (
                        revealedValue ? (
                          <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--recessed)] px-2.5 py-1">
                            <code className="font-mono text-xs font-medium text-fg">{revealedValue}</code>
                            <Tooltip content="ສຳເນົາ">
                              <button
                                type="button"
                                className={SMALL_ICON_BTN}
                                aria-label={`ສຳເນົາລະຫັດຜ່ານ — ${user.username}`}
                                onClick={() => void copyPassword(revealedValue)}
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  className="h-3.5 w-3.5"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <rect x="9" y="9" width="11" height="11" rx="2" />
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                              </button>
                            </Tooltip>
                            <Tooltip content="ເຊື່ອງລະຫັດຜ່ານ">
                              <button
                                type="button"
                                className={SMALL_ICON_BTN}
                                aria-label={`ເຊື່ອງລະຫັດຜ່ານ — ${user.username}`}
                                aria-pressed={true}
                                onClick={() => void toggleRevealPassword(user)}
                              >
                                <EyeIcon visible={true} />
                              </button>
                            </Tooltip>
                          </div>
                        ) : (
                          <span className="text-xs text-muted">ຍັງບໍ່ໄດ້ບັນທຶກ</span>
                        )
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--recessed)] px-2.5 py-1">
                          <span className="font-mono text-xs tracking-wider text-muted" aria-hidden="true">
                            ••••••••
                          </span>
                          <Tooltip content="ສະແດງລະຫັດຜ່ານ">
                            <button
                              type="button"
                              disabled={isLoadingPassword}
                              className={SMALL_ICON_BTN}
                              aria-label={`ສະແດງລະຫັດຜ່ານ — ${user.username}`}
                              aria-pressed={false}
                              onClick={() => void toggleRevealPassword(user)}
                            >
                              <EyeIcon visible={false} />
                            </button>
                          </Tooltip>
                        </div>
                      )}
                    </td>

                    {/* 4. Contact & WhatsApp */}
                    <td>
                      {isEditingRow ? (
                        <div className="space-y-1.5">
                          <input
                            className="input num !min-h-[34px] !py-1 w-36 text-xs"
                            value={editPhone}
                            placeholder="ເບີໂທ"
                            aria-label={`ເບີໂທ — ${user.username}`}
                            onChange={(e) => setEditPhone(e.target.value)}
                          />
                          <input
                            className="input num !min-h-[34px] !py-1 w-36 text-xs"
                            value={editWhats}
                            placeholder="ເບີ WhatsApp"
                            aria-label={`ເບີ WhatsApp — ${user.username}`}
                            onChange={(e) => setEditWhats(e.target.value)}
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col">
                          <div className="num text-xs text-fg">
                            <span className="text-muted">ໂທ: </span>
                            {user.phone ?? '—'}
                          </div>
                          {/* TOR §10 — opt-in. Off by default: staff are never
                              messaged without being added deliberately. */}
                          <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              className="h-4 w-4 cursor-pointer accent-[var(--gold)]"
                              checked={user.notifyWhatsApp}
                              onChange={(e) =>
                                update.mutate({
                                  id: user.id,
                                  patch: { notifyWhatsApp: e.target.checked },
                                })
                              }
                            />
                            <span className={user.notifyWhatsApp ? 'num text-success' : 'num text-muted'}>
                              WA: {user.whatsappNumber ?? user.phone ?? 'ບໍ່ມີເບີ'}
                            </span>
                          </label>
                        </div>
                      )}
                    </td>

                    {/* 5. Status */}
                    <td>
                      <span className={user.isActive ? 'status-success' : 'badge recessed text-muted'}>
                        {user.isActive ? 'ໃຊ້ງານຢູ່' : 'ປິດການນຳໃຊ້'}
                      </span>
                    </td>

                    {/* 6. Activity & Creator */}
                    <td>
                      <div className="space-y-0.5">
                        <div className={user.lastLoginAt ? 'num text-xs text-fg' : 'text-xs text-muted'}>
                          {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'ຍັງບໍ່ເຄີຍເຂົ້າລະບົບ'}
                        </div>
                        <div className="text-[11px] text-muted">ບັນທຶກໂດຍ: {user.createdBy}</div>
                      </div>
                    </td>

                    {/* 7. Actions */}
                    <td className="text-right">
                      {isEditingRow ? (
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          <Tooltip content="ບັນທຶກ">
                            <button
                              type="button"
                              className={`btn-primary ${ICON_BTN}`}
                              disabled={!editName.trim() || update.isPending}
                              aria-label={`ບັນທຶກ — ${user.username}`}
                              onClick={() =>
                                update.mutate({
                                  id: user.id,
                                  patch: {
                                    fullName: editName.trim(),
                                    phone: editPhone.trim(),
                                    whatsappNumber: editWhats.trim(),
                                  },
                                })
                              }
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </button>
                          </Tooltip>
                          <Tooltip content="ຍົກເລີກ">
                            <button
                              type="button"
                              className={`btn-secondary ${ICON_BTN}`}
                              aria-label={`ຍົກເລີກ — ${user.username}`}
                              onClick={() => setEditing(null)}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12" />
                              </svg>
                            </button>
                          </Tooltip>
                        </div>
                      ) : isResettingRow ? (
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          <div className="relative">
                            <input
                              type={showResetPassword ? 'text' : 'password'}
                              className="input !min-h-[36px] !py-1 w-40 pr-9 text-xs"
                              aria-label={`ລະຫັດຜ່ານໃໝ່ — ${user.username}`}
                              placeholder="ລະຫັດໃໝ່ (8+ ໂຕ)"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPassword((v) => !v)}
                              aria-label={showResetPassword ? 'ເຊື່ອງລະຫັດຜ່ານ' : 'ສະແດງລະຫັດຜ່ານ'}
                              aria-pressed={showResetPassword}
                              className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[7px] text-gold transition-colors hover:bg-[var(--recessed)]"
                            >
                              <EyeIcon visible={showResetPassword} />
                            </button>
                          </div>
                          <Tooltip content="ບັນທຶກລະຫັດຜ່ານໃໝ່">
                            <button
                              type="button"
                              className={`btn-primary ${ICON_BTN}`}
                              aria-label={`ບັນທຶກລະຫັດຜ່ານໃໝ່ — ${user.username}`}
                              onClick={() => reset.mutate(user.id)}
                              disabled={password.length < 8 || reset.isPending}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </button>
                          </Tooltip>
                          <Tooltip content="ຍົກເລີກ">
                            <button
                              type="button"
                              className={`btn-secondary ${ICON_BTN}`}
                              aria-label={`ຍົກເລີກປ່ຽນລະຫັດຜ່ານ — ${user.username}`}
                              onClick={() => {
                                setResetting(null);
                                setShowResetPassword(false);
                              }}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12" />
                              </svg>
                            </button>
                          </Tooltip>
                        </div>
                      ) : isDeletingRow ? (
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          <Tooltip content="ຢືນຢັນລຶບຜູ້ໃຊ້">
                            <button
                              type="button"
                              className={`btn-danger ${ICON_BTN}`}
                              disabled={remove.isPending}
                              aria-label={`ຢືນຢັນລຶບ — ${user.username}`}
                              onClick={() => remove.mutate(user.id)}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </button>
                          </Tooltip>
                          <Tooltip content="ຍົກເລີກ">
                            <button
                              type="button"
                              className={`btn-secondary ${ICON_BTN}`}
                              aria-label={`ຍົກເລີກລຶບ — ${user.username}`}
                              onClick={() => setDeleting(null)}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12" />
                              </svg>
                            </button>
                          </Tooltip>
                        </div>
                      ) : (
                        <div className="flex flex-nowrap items-center justify-end gap-1">
                          <Tooltip content={user.isActive ? 'ປິດການນຳໃຊ້' : 'ເປີດໃຊ້ງານ'}>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={user.isActive}
                              className={`btn-ghost ${ICON_BTN} ${user.isActive ? 'text-success' : 'text-muted'}`}
                              aria-label={`${user.isActive ? 'ປິດການນຳໃຊ້' : 'ເປີດໃຊ້ງານ'} — ${user.username}`}
                              onClick={() =>
                                update.mutate({ id: user.id, patch: { isActive: !user.isActive } })
                              }
                            >
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="2" y="6" width="20" height="12" rx="6" />
                                <circle cx={user.isActive ? 16 : 8} cy="12" r="3" fill="currentColor" stroke="none" />
                              </svg>
                            </button>
                          </Tooltip>
                          <Tooltip content="ປ່ຽນລະຫັດຜ່ານ">
                            <button
                              type="button"
                              className={`btn-ghost ${ICON_BTN}`}
                              aria-label={`ປ່ຽນລະຫັດຜ່ານ — ${user.username}`}
                              onClick={() => {
                                setEditing(null);
                                setDeleting(null);
                                setResetting(user.id);
                                setPassword('');
                                setShowResetPassword(false);
                              }}
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="7.5" cy="15.5" r="5.5" />
                                <path d="m21 2-9.6 9.6" />
                                <path d="m15.5 7.5 3 3L22 7l-3-3" />
                              </svg>
                            </button>
                          </Tooltip>
                          <Tooltip content="ແກ້ໄຂຂໍ້ມູນ">
                            <button
                              type="button"
                              className={`btn-ghost ${ICON_BTN}`}
                              aria-label={`ແກ້ໄຂ — ${user.username}`}
                              onClick={() => {
                                setResetting(null);
                                setDeleting(null);
                                setEditing(user.id);
                                setEditName(user.fullName);
                                setEditPhone(user.phone ?? '');
                                setEditWhats(user.whatsappNumber ?? '');
                              }}
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                                <path d="m15 5 4 4" />
                              </svg>
                            </button>
                          </Tooltip>
                          {/* Deleting your own account would sign you out mid-click,
                              so the button is simply not offered for yourself. */}
                          {!isMe && (
                            <Tooltip content="ລຶບຜູ້ໃຊ້">
                              <button
                                type="button"
                                className={`btn-ghost ${ICON_BTN} text-danger`}
                                aria-label={`ລຶບ — ${user.username}`}
                                onClick={() => {
                                  setEditing(null);
                                  setResetting(null);
                                  setDeleting(user.id);
                                }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M3 6h18" />
                                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                                  <line x1="10" x2="10" y1="11" y2="17" />
                                  <line x1="14" x2="14" y1="11" y2="17" />
                                </svg>
                              </button>
                            </Tooltip>
                          )}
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
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          ການປ່ຽນລະຫັດຜ່ານຈະຍົກເລີກ session ທັງໝົດຂອງຜູ້ໃຊ້ນັ້ນທັນທີ.
          Admin ຄົນສຸດທ້າຍບໍ່ສາມາດຖືກປິດການນຳໃຊ້ໄດ້.
          ຕິກ WA ເພື່ອໃຫ້ຜູ້ໃຊ້ນັ້ນໄດ້ຮັບການແຈ້ງເຕືອນທາງ WhatsApp ນຳ.
        </p>
      </div>
    </div>
  );
}
