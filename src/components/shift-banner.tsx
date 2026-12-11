'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { dec, trimTrailingZeros, type Decimal } from '@kpv/domain';
import { api, ApiError } from '@/lib/api';
import { formatByCurrency, formatLak, formatWeight } from '@/lib/format';
import type { Role } from '@/lib/nav';
import { sanitizeNumeric } from '@/lib/number-input';
import { oldGoldApi, oldGoldKeys, type GoldType } from '@/services/old-gold.service';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useToast } from './toast';
import { Dialog } from './dialog';
import { NumberInput } from './number-input';

type Currency = 'LAK' | 'THB' | 'USD';
const CURRENCIES: Currency[] = ['LAK', 'THB', 'USD'];
const GOLD_HANDOVER_ROLES: Role[] = ['PAYMENT', 'ADMIN', 'MANAGER'];
const DECIMAL_INPUT_RE = /^\d{1,15}(\.\d{1,2})?$/;
const SYSTEM_WEIGHT_RE = /^\d{1,15}(\.\d{1,4})?$/;

const dSafe = (v: string | null | undefined): Decimal => {
  const s = v?.trim();
  if (!s) return dec(0);
  try {
    return dec(s);
  } catch {
    return dec(0);
  }
};

interface Shift {
  id: string;
  status: 'OPEN' | 'PENDING_APPROVAL' | 'CLOSED' | 'REJECTED';
  openedAt: string;
  closedAt: string | null;
}

interface Balance {
  currency: Currency;
  inflow: string;
  outflow: string;
  balance: string;
}

interface Wallet {
  shiftId: string | null;
  openedAt: string | null;
  balances: Balance[];
}

// Admin/Manager ບໍ່ຖືກບັງຄັບໃຫ້ເປີດກະ ແຕ່ຕ້ອງເປີດໄດ້ ຖ້າຢາກເຮັດທຸລະກຳເອງ.
const SHIFT_ROLES: Role[] = ['PAYMENT', 'VALUER', 'ADMIN', 'MANAGER'];

/**
 * TOR §4 / §5: PAYMENT and VALUER must open a shift before transacting, and
 * cannot transact after closing until the next day.
 */
export function ShiftBanner({ role }: { role: Role }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const enabled = SHIFT_ROLES.includes(role);
  const canHandoverGold = GOLD_HANDOVER_ROLES.includes(role);

  const { data: shift, isLoading } = useQuery({
    queryKey: ['shift', 'me'],
    queryFn: () => api.get<Shift | null>('/shifts/me'),
    enabled,
  });

  const { data: wallet, refetch: refetchWallet } = useQuery({
    queryKey: ['cash', 'wallet'],
    queryFn: () => api.get<Wallet>('/cash/wallet'),
    enabled: enabled && shift?.status === 'OPEN',
  });

  const open = useMutation({
    mutationFn: () => api.post<Shift>('/shifts/open'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shift', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
    },
  });

  const [closing, setClosing] = useState(false);
  const [counts, setCounts] = useState<Record<Currency, string>>({ LAK: '', THB: '', USD: '' });
  const [note, setNote] = useState('');

  // ── ມອບຄຳເກົ່າເຂົ້າສາງພ້ອມຕອນປິດກະ (PAYMENT / ADMIN / MANAGER)
  const [goldSelected, setGoldSelected] = useState<Record<string, boolean>>({});
  const [goldWeights, setGoldWeights] = useState<
    Record<string, { out: string; pure: string; glass: string }>
  >({});
  const [pickedBoiled, setPickedBoiled] = useState<string[]>([]);
  const roundInitRef = useRef(false);
  const boiledInitRef = useRef(false);

  const goldTypesQ = useQuery({
    queryKey: oldGoldKeys.goldTypes(),
    queryFn: oldGoldApi.getGoldTypes,
    enabled: enabled && closing && canHandoverGold,
  });
  const goldSummaryQ = useQuery({
    queryKey: oldGoldKeys.summary(),
    queryFn: oldGoldApi.getSummary,
    enabled: enabled && closing && canHandoverGold,
  });
  const pendingBoiledQ = useQuery({
    queryKey: oldGoldKeys.pendingItems(),
    queryFn: oldGoldApi.getPendingItems,
    enabled: enabled && closing && canHandoverGold,
  });

  const goldTypes = useMemo(
    () => (Array.isArray(goldTypesQ.data) ? goldTypesQ.data : []),
    [goldTypesQ.data],
  );
  const goldSummary = useMemo(
    () => (Array.isArray(goldSummaryQ.data) ? goldSummaryQ.data : []),
    [goldSummaryQ.data],
  );
  const pendingBoiled = useMemo(
    () => (Array.isArray(pendingBoiledQ.data) ? pendingBoiledQ.data : []),
    [pendingBoiledQ.data],
  );
  const roundTypes = useMemo(() => goldTypes.filter((t) => t.code !== 'BOILED'), [goldTypes]);
  const remainingByType = useMemo(
    () => new Map(goldSummary.map((r) => [r.goldTypeId, dSafe(r.weightG)])),
    [goldSummary],
  );

  const populateCountsFromWallet = (balances?: Balance[]) => {
    const list = balances ?? wallet?.balances;
    if (!list) return;
    const next: Record<Currency, string> = { LAK: '0', THB: '0', USD: '0' };
    for (const currency of CURRENCIES) {
      const b = list.find((item) => item.currency === currency);
      if (b && b.balance !== undefined && b.balance !== null && b.balance !== '') {
        next[currency] = sanitizeNumeric(b.balance, {
          decimals: currency === 'LAK' ? 0 : 2,
        });
      }
    }
    setCounts(next);
  };

  const handleOpenCloseModal = () => {
    if (wallet?.balances) {
      populateCountsFromWallet(wallet.balances);
    }
    roundInitRef.current = false;
    boiledInitRef.current = false;
    setGoldSelected({});
    setGoldWeights({});
    setPickedBoiled([]);
    void refetchWallet();
    setClosing(true);
  };

  const handleCloseDialog = () => {
    setClosing(false);
    setCounts({ LAK: '', THB: '', USD: '' });
    setNote('');
    setGoldSelected({});
    setGoldWeights({});
    setPickedBoiled([]);
    roundInitRef.current = false;
    boiledInitRef.current = false;
  };

  useEffect(() => {
    if (closing && wallet?.balances) {
      populateCountsFromWallet(wallet.balances);
    }
  }, [closing, wallet]);

  useEffect(() => {
    if (!closing || !canHandoverGold || roundInitRef.current) return;
    if (goldTypes.length === 0 || goldSummaryQ.isLoading) return;
    roundInitRef.current = true;
    const initSel: Record<string, boolean> = {};
    const initWeights: Record<string, { out: string; pure: string; glass: string }> = {};
    for (const type of roundTypes) {
      const rem = remainingByType.get(type.id) ?? dec(0);
      if (rem.gt(0)) {
        initSel[type.id] = true;
        initWeights[type.id] = {
          out: trimTrailingZeros(rem.toDecimalPlaces(4).toFixed(4)),
          pure: '',
          glass: '',
        };
      }
    }
    setGoldSelected(initSel);
    setGoldWeights(initWeights);
  }, [closing, canHandoverGold, goldTypes.length, goldSummaryQ.isLoading, roundTypes, remainingByType]);

  useEffect(() => {
    if (!closing || !canHandoverGold || boiledInitRef.current) return;
    if (pendingBoiledQ.isLoading) return;
    boiledInitRef.current = true;
    setPickedBoiled(pendingBoiled.map((p) => p.id));
  }, [closing, canHandoverGold, pendingBoiledQ.isLoading, pendingBoiled]);

  const goldLine = (id: string) => goldWeights[id] ?? { out: '', pure: '', glass: '' };
  const setGoldLine = (
    id: string,
    patch: Partial<{ out: string; pure: string; glass: string }>,
  ) =>
    setGoldWeights((prev) => ({ ...prev, [id]: { ...goldLine(id), ...patch } }));

  const checkGoldLine = (
    type: GoldType,
    input: { out: string; pure: string; glass: string },
  ): { ready: boolean; message: string } => {
    const outStr = input.out.trim();
    const pureStr = input.pure.trim();
    const glassStr = input.glass.trim();
    const split = type.code !== 'BAR';

    if (!outStr) return { ready: false, message: 'ກະລຸນາປ້ອນນ້ຳໜັກອອກ' };
    if (!SYSTEM_WEIGHT_RE.test(outStr)) {
      return { ready: false, message: 'ນ້ຳໜັກລວມອອກບໍ່ຖືກຕ້ອງ' };
    }
    const out = dSafe(outStr);
    if (out.lte(0)) return { ready: false, message: 'ນ້ຳໜັກຕ້ອງຫຼາຍກວ່າ 0' };

    if (!split) return { ready: true, message: '' };
    if (!pureStr || !glassStr) {
      return { ready: false, message: 'ກະລຸນາປ້ອນ ເນື້ອລ້ວນ ແລະ ມີແກ້ວ ໃຫ້ຄົບຖ້ວນ' };
    }
    if (!DECIMAL_INPUT_RE.test(pureStr) || !DECIMAL_INPUT_RE.test(glassStr)) {
      return { ready: false, message: 'ເນື້ອລ້ວນ / ມີແກ້ວ ບໍ່ຖືກຕ້ອງ (ສູງສຸດ 2 ຫຼັກຫຼັງຈຸດ)' };
    }
    const parts = dSafe(pureStr).plus(dSafe(glassStr));
    if (parts.lt(out)) {
      return {
        ready: false,
        message: `ເນື້ອລ້ວນ + ມີແກ້ວ (${formatWeight(parts)} g) ນ້ອຍກວ່ານ້ຳໜັກລວມອອກ (${formatWeight(out)} g)`,
      };
    }
    return { ready: true, message: '' };
  };

  const chosenRoundTypes = useMemo(
    () => roundTypes.filter((t) => goldSelected[t.id]),
    [roundTypes, goldSelected],
  );
  const goldInvalid =
    canHandoverGold &&
    chosenRoundTypes.some((t) => !checkGoldLine(t, goldLine(t.id)).ready);
  const hasGoldHandover =
    canHandoverGold && (chosenRoundTypes.length > 0 || pickedBoiled.length > 0);
  const totalBoiledWeight = useMemo(
    () =>
      pendingBoiled
        .filter((p) => pickedBoiled.includes(p.id))
        .reduce((acc, p) => acc.plus(dSafe(p.totalWeightG)), dec(0)),
    [pendingBoiled, pickedBoiled],
  );
  const totalRoundWeight = useMemo(
    () =>
      chosenRoundTypes.reduce((acc, t) => {
        const s = goldLine(t.id).out.trim();
        return acc.plus(SYSTEM_WEIGHT_RE.test(s) ? dSafe(s) : dec(0));
      }, dec(0)),
    [chosenRoundTypes, goldWeights],
  );

  const close = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        balances: CURRENCIES.map((currency) => ({
          currency,
          amount: counts[currency].replace(/,/g, '').trim() || '0',
        })),
        note: note || undefined,
      };
      if (hasGoldHandover) {
        payload.goldHandover = {
          ...(chosenRoundTypes.length > 0
            ? {
                lines: chosenRoundTypes.map((t) => ({
                  goldTypeId: t.id,
                  outWeightG: goldLine(t.id).out.trim(),
                  ...(t.code === 'BAR'
                    ? {}
                    : {
                        pureWeightG: goldLine(t.id).pure.trim(),
                        glassWeightG: goldLine(t.id).glass.trim(),
                      }),
                })),
              }
            : {}),
          ...(pickedBoiled.length > 0 ? { boiledBuybackIds: pickedBoiled } : {}),
          note: note.trim() || undefined,
        };
      }
      return api.post('/shifts/close', payload);
    },
    onSuccess: () => {
      const handedGold = hasGoldHandover;
      handleCloseDialog();
      void queryClient.invalidateQueries({ queryKey: ['shift', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      void queryClient.invalidateQueries({ queryKey: oldGoldKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success(
        handedGold ? 'ປິດກະ ແລະ ມອບຄຳເຂົ້າສາງສຳເລັດ' : 'ປິດກະສຳເລັດ',
      );
    },
  });

  if (!enabled || isLoading) return null;

  if (!shift) {
    return (
      <Banner tone="warn">
        <span>ຍັງບໍ່ໄດ້ເປີດກະ — ບໍ່ສາມາດເຮັດທຸລະກຳໄດ້</span>
        <Button
          size="sm"
          onClick={() => open.mutate()}
          disabled={open.isPending}
        >
          {open.isPending ? 'ກຳລັງເປີດ...' : 'ເປີດກະ'}
        </Button>
        {open.error instanceof ApiError && (
          <span className="text-xs text-danger">{open.error.message}</span>
        )}
      </Banner>
    );
  }

  if (shift.status === 'OPEN') {
    const anyRemainingGold =
      roundTypes.some((t) => (remainingByType.get(t.id) ?? dec(0)).gt(0)) ||
      pendingBoiled.length > 0;

    return (
      <>
        <Banner tone="ok">
          <span>ກະເປີດຢູ່ — ສາມາດເຮັດທຸລະກຳໄດ້</span>
          <Button size="sm" variant="outline" onClick={handleOpenCloseModal}>
            ປິດກະ
          </Button>
        </Banner>

        <Dialog
          open={closing}
          onClose={handleCloseDialog}
          title={canHandoverGold ? 'ປິດກະ — ນັບເງິນ ແລະ ມອບຄຳທ້າຍກະ' : 'ປິດກະ — ນັບເງິນທ້າຍກະ'}
          size="lg"
          footer={
            <>
              <Button variant="secondary" onClick={handleCloseDialog}>
                ຍົກເລີກ
              </Button>
              <Button
                disabled={close.isPending || goldInvalid}
                onClick={() => close.mutate()}
              >
                {close.isPending
                  ? 'ກຳລັງສົ່ງ...'
                  : hasGoldHandover
                  ? 'ສົ່ງໃຫ້ FC & ສາງອະນຸມັດ'
                  : 'ສົ່ງໃຫ້ FC ອະນຸມັດ'}
              </Button>
            </>
          }
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              ລະບົບດຶງຍອດຄົງເຫຼືອໃນກະເປົ໋າມາໃສ່ໃຫ້ອັດຕະໂນມັດ (ບໍ່ສາມາດແກ້ໄຂໄດ້)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                const res = await refetchWallet();
                if (res.data?.balances) {
                  populateCountsFromWallet(res.data.balances);
                }
                if (canHandoverGold) {
                  const [sumRes] = await Promise.all([
                    goldSummaryQ.refetch(),
                    pendingBoiledQ.refetch(),
                  ]);
                  if (Array.isArray(sumRes.data)) {
                    const nextRemMap = new Map(sumRes.data.map((r) => [r.goldTypeId, dSafe(r.weightG)]));
                    setGoldWeights((prev) => {
                      const next = { ...prev };
                      for (const t of roundTypes) {
                        const nextRem = nextRemMap.get(t.id) ?? dec(0);
                        const cur = prev[t.id] ?? { out: '', pure: '', glass: '' };
                        next[t.id] = {
                          ...cur,
                          out: nextRem.gt(0)
                            ? trimTrailingZeros(nextRem.toDecimalPlaces(4).toFixed(4))
                            : '',
                        };
                      }
                      return next;
                    });
                    setGoldSelected((prev) => {
                      const next = { ...prev };
                      for (const t of roundTypes) {
                        const nextRem = nextRemMap.get(t.id) ?? dec(0);
                        if (nextRem.lte(0)) delete next[t.id];
                      }
                      return next;
                    });
                  }
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ດຶງຍອດຄົງເຫຼືອຄືນໃໝ່
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {CURRENCIES.map((currency) => {
              const remBalance = wallet?.balances?.find((b) => b.currency === currency)?.balance;
              return (
                <div key={currency} className="space-y-1.5">
                  <Label htmlFor={`close-${currency}`}>ຍອດນັບໄດ້ ({currency})</Label>
                  <NumberInput
                    id={`close-${currency}`}
                    className="input num cursor-not-allowed select-none font-medium"
                    decimals={currency === 'LAK' ? 0 : 2}
                    value={counts[currency]}
                    onValueChange={() => {}}
                    readOnly
                    disabled
                  />
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>ຍອດຄົງເຫຼືອໃນລະບົບ:</span>
                    <span className="num font-medium text-foreground">
                      {remBalance !== undefined ? formatByCurrency(remBalance, currency) : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {canHandoverGold && (
            <div className="mt-5 space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    ມອບຄຳເກົ່າເຂົ້າສາງ (ທ້າຍກະ)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    ເລືອກປະເພດຄຳ ຫຼື ລາຍການຄຳຕົ້ມທີ່ຕ້ອງການມອບເຂົ້າສາງພ້ອມການປິດກະ (ຖ້າບໍ່ມອບສາມາດຕິ๊กອອກໄດ້)
                  </p>
                </div>
                {hasGoldHandover && (
                  <Badge variant="gold" className="num">
                    ລວມມອບ: {formatWeight(totalRoundWeight.plus(totalBoiledWeight))} g
                  </Badge>
                )}
              </div>

              {!anyRemainingGold && !goldSummaryQ.isLoading && !pendingBoiledQ.isLoading && (
                <div className="rounded-lg border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
                  ບໍ່ມີຄຳເກົ່າຄົງເຫຼືອຄ້າງມອບໃນມື້ນີ້
                </div>
              )}

              {roundTypes.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    {roundTypes.map((type) => {
                      const rem = remainingByType.get(type.id) ?? dec(0);
                      const checked = Boolean(goldSelected[type.id]);
                      const disabled = rem.lte(0) && !checked;
                      return (
                        <label
                          key={type.id}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors',
                            disabled
                              ? 'cursor-not-allowed border-border bg-secondary/40 opacity-60'
                              : checked
                              ? 'cursor-pointer border-[var(--gold)] bg-accent text-accent-foreground'
                              : 'cursor-pointer border-border bg-card hover:bg-secondary',
                          )}
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[var(--gold)]"
                            checked={checked}
                            disabled={disabled}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              setGoldSelected((prev) => ({ ...prev, [type.id]: nextChecked }));
                              if (nextChecked && rem.gt(0)) {
                                setGoldLine(type.id, {
                                  out: trimTrailingZeros(rem.toDecimalPlaces(4).toFixed(4)),
                                });
                              }
                            }}
                          />
                          <span className="font-medium text-foreground">{type.nameLo}</span>
                          <span className="num text-muted-foreground">
                            (ຄົງເຫຼືອ {formatWeight(rem)} g)
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {chosenRoundTypes.map((type) => {
                    const split = type.code !== 'BAR';
                    const current = goldLine(type.id);
                    const check = checkGoldLine(type, current);
                    const outOk = SYSTEM_WEIGHT_RE.test(current.out.trim());
                    const pureOk = DECIMAL_INPUT_RE.test(current.pure.trim());
                    const glassOk = DECIMAL_INPUT_RE.test(current.glass.trim());
                    const diff =
                      split && outOk && pureOk && glassOk
                        ? dSafe(current.out.trim()).minus(
                            dSafe(current.pure.trim()).plus(dSafe(current.glass.trim())),
                          )
                        : null;

                    return (
                      <fieldset key={type.id} className="rounded-lg border border-border bg-secondary/30 p-3">
                        <legend className="px-1 text-xs font-semibold text-foreground">
                          {type.nameLo}
                        </legend>
                        <div className={`grid gap-3 ${split ? 'sm:grid-cols-3' : 'sm:grid-cols-1'}`}>
                          <div>
                            <label className="label text-xs" htmlFor={`close-gold-out-${type.id}`}>
                              {split ? 'ນ້ຳໜັກລວມອອກ (g)' : 'ນ້ຳໜັກ (g)'}
                            </label>
                            <NumberInput
                              decimals={4}
                              id={`close-gold-out-${type.id}`}
                              className="input num cursor-not-allowed select-none font-medium"
                              placeholder="0.00"
                              value={current.out}
                              onValueChange={() => {}}
                              readOnly
                              disabled
                            />
                          </div>
                          {split && (
                            <>
                              <div>
                                <label className="label text-xs" htmlFor={`close-gold-pure-${type.id}`}>
                                  ເນື້ອລ້ວນ (g)
                                </label>
                                <NumberInput
                                  decimals={2}
                                  id={`close-gold-pure-${type.id}`}
                                  className="input num"
                                  placeholder="0.00"
                                  value={current.pure}
                                  onValueChange={(v) => setGoldLine(type.id, { pure: v })}
                                />
                              </div>
                              <div>
                                <label className="label text-xs" htmlFor={`close-gold-glass-${type.id}`}>
                                  ມີແກ້ວ (g)
                                </label>
                                <NumberInput
                                  decimals={2}
                                  id={`close-gold-glass-${type.id}`}
                                  className="input num"
                                  placeholder="0.00"
                                  value={current.glass}
                                  onValueChange={(v) => setGoldLine(type.id, { glass: v })}
                                />
                              </div>
                            </>
                          )}
                        </div>
                        {split && diff !== null && (
                          <div className="mt-2 text-xs text-muted-foreground">
                            ນ້ຳໜັກຂາດດຸ:{' '}
                            <b className={diff.lt(0) ? 'text-danger' : 'text-foreground'}>
                              {diff.lt(0) ? '−' : ''}
                              {formatWeight(diff.abs())} g
                            </b>
                          </div>
                        )}
                        {!check.ready && check.message && (
                          <Alert variant="destructive" className="mt-2 py-2 text-xs">
                            <AlertDescription>{check.message}</AlertDescription>
                          </Alert>
                        )}
                      </fieldset>
                    );
                  })}
                </div>
              )}

              {pendingBoiled.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      ຄຳຕົ້ມລໍຖ້າມອບ ({pickedBoiled.length}/{pendingBoiled.length} ລາຍການ)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setPickedBoiled(
                          pickedBoiled.length === pendingBoiled.length
                            ? []
                            : pendingBoiled.map((p) => p.id),
                        )
                      }
                    >
                      {pickedBoiled.length === pendingBoiled.length ? 'ຍົກເລີກທັງໝົດ' : 'ເລືອກທັງໝົດ'}
                    </Button>
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-border">
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-8" />
                          <TableHead>ລະຫັດ</TableHead>
                          <TableHead>ລາຍການຄຳ</TableHead>
                          <TableHead className="text-right">ນ້ຳໜັກ (g)</TableHead>
                          <TableHead className="text-right">ລາຄາ (ກີບ)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pendingBoiled.map((item) => {
                          const checked = pickedBoiled.includes(item.id);
                          return (
                            <TableRow key={item.id} className={checked ? 'bg-accent/50' : undefined}>
                              <TableCell>
                                <input
                                  type="checkbox"
                                  aria-label={`ເລືອກ ${item.code}`}
                                  checked={checked}
                                  onChange={(e) =>
                                    setPickedBoiled((prev) =>
                                      e.target.checked
                                        ? [...prev, item.id]
                                        : prev.filter((id) => id !== item.id),
                                    )
                                  }
                                />
                              </TableCell>
                              <TableCell className="font-mono">{item.code}</TableCell>
                              <TableCell>{item.goldItem?.nameLo ?? '—'}</TableCell>
                              <TableCell className="num text-right">
                                {formatWeight(item.totalWeightG)}
                              </TableCell>
                              <TableCell className="num text-right">
                                {formatLak(item.payableAmount)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 space-y-1.5">
            <Label htmlFor="close-note">ໝາຍເຫດ</Label>
            <Input
              id="close-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {close.error instanceof ApiError && (
            <Alert variant="destructive" className="mt-3">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{close.error.message}</AlertDescription>
            </Alert>
          )}
          <p className="mt-2.5 text-xs text-muted-foreground">
            ປິດກະແລ້ວ ເຮັດທຸລະກຳຕໍ່ບໍ່ໄດ້ຈົນກວ່າມື້ໃໝ່ · ຍອດເງິນທີ່ນັບໄດ້ຈະສົ່ງໃຫ້
            Financial Controller ກວດ ແລະ ອະນຸມັດ
            {hasGoldHandover ? ' · ລາຍການມອບຄຳຈະສົ່ງໃຫ້ສາງກວດ ແລະ ຢືນຢັນ' : ''}
          </p>
        </Dialog>
      </>
    );
  }

  if (shift.status === 'PENDING_APPROVAL') {
    return <Banner tone="warn">ປິດກະແລ້ວ — ລໍຖ້າ Financial Controller ອະນຸມັດ</Banner>;
  }

  return <Banner tone="muted">ກະຂອງມື້ນີ້ຖືກປິດແລ້ວ — ເຮັດທຸລະກຳໄດ້ໃນມື້ໃໝ່</Banner>;
}

function Banner({ tone, children }: { tone: 'ok' | 'warn' | 'muted'; children: React.ReactNode }) {
  const styles = {
    ok: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]',
    warn: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning)]',
    muted: 'border-border bg-secondary text-muted-foreground',
  }[tone];

  const Icon = {
    ok: CheckCircle2,
    warn: AlertTriangle,
    muted: Clock,
  }[tone];

  return (
    <div
      data-fade
      className={cn(
        'no-print mb-5 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2.5 text-sm font-medium',
        styles,
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </div>
  );
}
