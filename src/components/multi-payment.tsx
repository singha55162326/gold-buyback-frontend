'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Plus, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatLak, formatRate, formatByCurrency } from '@/lib/format';
import { resolveBuybackLakSettlement, resolveCashLakSettlement, roundDownCashLak } from '@kpv/domain';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NumberInput } from './number-input';

export type PayMethod = 'CASH' | 'BANK';
export type PayCurrency = 'LAK' | 'THB' | 'USD';

export interface PaymentLine {
  method: PayMethod;
  bankAccountId?: string;
  currency: PayCurrency;
  amount: string;
}

interface Bank {
  id: string;
  nameLo: string;
}

export interface CashBalance {
  currency: PayCurrency;
  balance: string;
}

export interface CounterWalletBalance {
  currency: PayCurrency;
  inflow: string;
  outflow: string;
  balance: string;
  reserved?: string;
  available?: string;
}

export interface CounterWallet {
  shiftId: string | null;
  hasOpenPaymentShift: boolean;
  openedAt: string | null;
  balances: CounterWalletBalance[];
}

export interface BankBalance {
  bankAccountId: string;
  currency: PayCurrency;
  actual: string;
  bankNameLo: string;
}

/** The shape /rates/current returns — the snapshot row itself. */
export interface Rates {
  thbSellRate: string;
  thbBuybackRate: string;
  usdSellRate: string;
  usdBuybackRate: string;
}

const CURRENCIES: PayCurrency[] = ['LAK', 'THB', 'USD'];

const blank = (): PaymentLine => ({ method: 'CASH', currency: 'LAK', amount: '' });

/** Strip the grouping commas staff type out of habit. */
const clean = (s: string | number | undefined | null) => String(s ?? '').replace(/,/g, '').trim();

/**
 * ກວດສອບວ່າລາຍການຈ່າຍເງິນອອກ (direction = 'out') ເກີນຍອດຄົງເຫຼືອໃນ
 * `Module Cash` (`cashSource = 'cash'`) ຫຼື `ກະເປົ໋າເງິນສົດ (To Day)` (`cashSource = 'wallet'`)
 * ແລະ Module Bank ຫຼືບໍ່ — ເພື່ອບລັອກປຸ່ມຢືນຢັນ ແລະ ແຈ້ງເຕືອນທັນທີກ່ອນຍິງ API.
 */
export function useInsufficientFundsError(
  lines: PaymentLine[],
  enabled = true,
  actionLabelLo = 'ຈ່າຍອອກ',
  cashSource: 'cash' | 'wallet' = 'cash',
): string | null {
  const { data: banks = [] } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<Bank[]>('/catalog/bank-accounts'),
    enabled,
  });

  const { data: cashBalances = [] } = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<CashBalance[]>('/cash/balances'),
    enabled: enabled && cashSource === 'cash',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const { data: counterWallet } = useQuery({
    queryKey: ['cash', 'wallet', 'counter'],
    queryFn: () => api.get<CounterWallet>('/cash/wallet/counter'),
    enabled: enabled && cashSource === 'wallet',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const { data: bankBalances = [] } = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances'),
    enabled,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  return useMemo(() => {
    if (!enabled) return null;

    const cashTotals: Record<string, number> = {};
    const bankTotals: Record<string, number> = {};

    for (const p of lines) {
      const amt = Number(clean(p.amount));
      if (Number.isFinite(amt) && amt > 0) {
        if (p.method === 'CASH') {
          cashTotals[p.currency] = (cashTotals[p.currency] ?? 0) + amt;
        } else if (p.method === 'BANK' && p.bankAccountId) {
          const key = `${p.bankAccountId}:${p.currency}`;
          bankTotals[key] = (bankTotals[key] ?? 0) + amt;
        }
      }
    }

    if (cashSource === 'wallet') {
      if (Object.keys(cashTotals).length > 0 && counterWallet !== undefined) {
        if (!counterWallet.hasOpenPaymentShift) {
          return `ຍັງບໍ່ໄດ້ເປີດກະ Payment — ບໍ່ສາມາດຈ່າຍເງິນສົດຈາກກະເປົ໋າເງິນສົດ (To Day) ສຳລັບ${actionLabelLo}ໄດ້`;
        }
        const walletBalances = Array.isArray(counterWallet.balances) ? counterWallet.balances : [];
        for (const [cur, total] of Object.entries(cashTotals)) {
          const wb = walletBalances.find((c) => c.currency === cur);
          const avail = Number(wb?.available ?? wb?.balance ?? 0);
          if (total > avail + 0.0001) {
            return `ຍອດເງິນສົດ ${cur} ໃນກະເປົ໋າເງິນສົດ (To Day) ບໍ່ພໍສຳລັບ${actionLabelLo} (ພ້ອມໃຊ້ ${formatByCurrency(avail, cur)} ${cur}, ຕ້ອງການຈ່າຍ ${formatByCurrency(total, cur)} ${cur})`;
          }
        }
      }
    } else {
      for (const [cur, total] of Object.entries(cashTotals)) {
        const cb = cashBalances.find((c) => c.currency === cur);
        const avail = Number(cb?.balance ?? 0);
        if (total > avail + 0.0001) {
          return `ເງິນສົດ ${cur} ໃນຮ້ານ (Module Cash) ບໍ່ພໍສຳລັບ${actionLabelLo} (ມີເຫຼືອ ${formatByCurrency(avail, cur)} ${cur}, ຕ້ອງການຈ່າຍ ${formatByCurrency(total, cur)} ${cur})`;
        }
      }
    }

    for (const [key, total] of Object.entries(bankTotals)) {
      const [bankAccountId, cur] = key.split(':');
      const bb = bankBalances.find((b) => b.bankAccountId === bankAccountId && b.currency === cur);
      const avail = Number(bb?.actual ?? 0);
      const bankName =
        bb?.bankNameLo ?? banks.find((b) => b.id === bankAccountId)?.nameLo ?? 'ທະນາຄານ';
      if (total > avail + 0.0001) {
        return `ຍອດເງິນ ${cur} ໃນບັນຊີ ${bankName} (Module Bank) ບໍ່ພໍສຳລັບ${actionLabelLo} (ມີເຫຼືອ ${formatByCurrency(avail, cur)} ${cur}, ຕ້ອງການຈ່າຍ ${formatByCurrency(total, cur)} ${cur})`;
      }
    }

    return null;
  }, [enabled, cashSource, lines, cashBalances, counterWallet, bankBalances, banks, actionLabelLo]);
}

/**
 * ກວດສອບວ່າເງິນທອນ (LAK) ເກີນຍອດ LAK ໃນກະເປົ໋າເງິນສົດ (To Day) ຫຼືບໍ່
 * ເມື່ອຮັບເງິນຈາກລູກຄ້າໃນ Module Valuer (Credit / Exchange ຂາຮັບ).
 */
export function useWalletChangeFundsError(
  changeLak: string | number,
  enabled = true,
  actionLabelLo = 'ເງິນທອນ (LAK)',
): string | null {
  const numericChange = Number(clean(changeLak)) || 0;
  const shouldCheck = enabled && numericChange > 0.0001;

  const { data: counterWallet } = useQuery({
    queryKey: ['cash', 'wallet', 'counter'],
    queryFn: () => api.get<CounterWallet>('/cash/wallet/counter'),
    enabled: shouldCheck,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  return useMemo(() => {
    if (!shouldCheck || counterWallet === undefined) return null;
    if (!counterWallet.hasOpenPaymentShift) {
      return `ຍັງບໍ່ໄດ້ເປີດກະ Payment — ບໍ່ສາມາດຈ່າຍ${actionLabelLo}ຈາກກະເປົ໋າເງິນສົດ (To Day) ໄດ້`;
    }
    const walletBalances = Array.isArray(counterWallet.balances) ? counterWallet.balances : [];
    const lakBal = walletBalances.find((b) => b.currency === 'LAK');
    const avail = Number(lakBal?.available ?? lakBal?.balance ?? 0);
    if (numericChange > avail + 0.0001) {
      return `ຍອດເງິນສົດ LAK ໃນກະເປົ໋າເງິນສົດ (To Day) ບໍ່ພໍສຳລັບ${actionLabelLo} (ພ້ອມໃຊ້ ${formatLak(avail)} LAK, ຕ້ອງທອນ ${formatLak(numericChange)} LAK)`;
    }
    return null;
  }, [shouldCheck, numericChange, counterWallet, actionLabelLo]);
}

/** Convert payment lines to LAK equivalent based on direction rates. */
export function calcTotalLak(
  lines: PaymentLine[],
  rates?: Rates | null,
  direction: 'in' | 'out' = 'in',
): number {
  return lines.reduce((sum, l) => {
    const n = Number(clean(l.amount));
    if (!Number.isFinite(n) || n <= 0) return sum;
    if (l.currency === 'LAK') return sum + n;
    if (!rates) return sum;
    const key = `${l.currency.toLowerCase()}${direction === 'in' ? 'Sell' : 'Buyback'}Rate` as keyof Rates;
    const rate = Number(rates[key] ?? 0);
    return sum + n * rate;
  }, 0);
}

/**
 * ກວດສອບກົດການຈ່າຍ/ຮັບຫຼາຍສະກຸນເງິນ (ຫ້າມ LAK ເກີນຍອດ ແລະ ຈຳກັດເງິນທອນສະກຸນຕ່າງປະເທດ).
 *
 * Returns a Lao error string if a rule is broken, or null when valid.
 */
export function validatePaymentRules(
  lines: PaymentLine[],
  owedLak: number,
  rates: Rates | null | undefined,
  direction: 'in' | 'out' = 'in',
  options?: {
    disallowLakOverpay?: boolean;
    changeLimits?: Partial<Record<PayCurrency, number>>;
    roundCashLak?: boolean;
  },
): string | null {
  const disallowLakOverpay = options?.disallowLakOverpay ?? direction === 'out';
  const changeLimits = options?.changeLimits;
  const roundCashLak = options?.roundCashLak ?? true;

  let lakLegsTotal = 0;
  let foreignLakTotal = 0;
  let hasUnknownForeignRate = false;
  const resolved: Array<{ currency: PayCurrency; rate: number; amountLak: number }> = [];

  for (const l of lines) {
    const rawAmt = Number(clean(l.amount));
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) continue;
    const amt =
      roundCashLak && l.method === 'CASH' && l.currency === 'LAK'
        ? roundDownCashLak(rawAmt).toNumber()
        : rawAmt;
    if (amt <= 0) continue;
    if (l.currency === 'LAK') {
      lakLegsTotal += amt;
      resolved.push({ currency: 'LAK', rate: 1, amountLak: amt });
    } else {
      const key = `${l.currency.toLowerCase()}${direction === 'in' ? 'Sell' : 'Buyback'}Rate` as keyof Rates;
      const rate = rates ? Number(rates[key] ?? 0) : 0;
      if (rate <= 0) {
        hasUnknownForeignRate = true;
      }
      const amountLak = amt * rate;
      foreignLakTotal += amountLak;
      resolved.push({ currency: l.currency, rate, amountLak });
    }
  }

  if (hasUnknownForeignRate && (disallowLakOverpay || changeLimits)) {
    return 'ຍັງບໍ່ມີອັດຕາແລກປ່ຽນສຳລັບສະກຸນເງິນຕ່າງປະເທດ — ກະລຸນາລໍຖ້າ ຫຼື ກວດສອບອັດຕາ';
  }

  const totalLak = lakLegsTotal + foreignLakTotal;
  const rawChange = totalLak > owedLak + 0.0001 ? totalLak - owedLak : 0;
  const change = roundCashLak ? roundDownCashLak(rawChange).toNumber() : rawChange;

  if (disallowLakOverpay) {
    if (lakLegsTotal > owedLak + 0.0001) {
      return `ຈຳນວນເງິນ LAK (${formatLak(lakLegsTotal)}) ຕ້ອງບໍ່ເກີນຍອດທີ່ຕ້ອງ${direction === 'in' ? 'ຮັບ' : 'ຈ່າຍ'} (${formatLak(owedLak)} LAK)`;
    }
    if (lakLegsTotal > 0 && foreignLakTotal >= owedLak - 0.0001) {
      return `ຍອດສະກຸນເງິນຕ່າງປະເທດຄົບຍອດແລ້ວ — ບໍ່ຄວນ${direction === 'in' ? 'ຮັບ' : 'ຈ່າຍ'} LAK ເພີ່ມ`;
    }
  }

  if (change > 0.0001 && changeLimits) {
    // When LAK overpayment is allowed (`!disallowLakOverpay`), only foreign excess above owedLak
    // is subject to `changeLimits`; any remaining change comes from LAK legs without a cap.
    const foreignExcess = disallowLakOverpay
      ? change
      : Math.min(change, Math.max(0, foreignLakTotal - owedLak));
    let remainingChange = foreignExcess;
    for (let i = resolved.length - 1; i >= 0 && remainingChange > 0.0001; i--) {
      const leg = resolved[i]!;
      if (leg.currency === 'LAK' || leg.rate <= 0) continue;
      const legChange = Math.min(remainingChange, leg.amountLak);
      const limit = changeLimits[leg.currency];
      if (limit !== undefined && legChange > limit * leg.rate + 0.0001) {
        return `ເງິນທອນຈາກ ${leg.currency} ປ້ອນໄດ້ບໍ່ເກີນ ${limit.toLocaleString('en-US')} ${leg.currency}`;
      }
      remainingChange -= legChange;
    }
    if (remainingChange > 0.0001) {
      return 'ເງິນທອນເກີນຂອບເຂດທີ່ກຳນົດ';
    }
  }

  return null;
}

/**
 * ຈ່າຍ / ຮັບ ທັງເງິນສົດ ແລະ ໂອນ, ຫຼາຍສະກຸນເງິນ ໃນ 1 ທຸລະກຳ.
 *
 * Every leg carries its own method, currency and bank, and is converted at
 * the rate that applies to the direction of the money: `sell` when the shop
 * is taking money in, `buyback` when it is paying out. The server re-reads
 * those rates and recomputes the total — what is shown here is a preview, so
 * a stale rate in a long-open tab cannot change what is booked.
 */
export function MultiPayment({
  lines,
  onChange,
  owedLak,
  owedAmount,
  owedCurrency,
  direction = 'in',
  labelLo = 'ການຈ່າຍເງິນ',
  fixedCurrency,
  hideEquivalent,
  hideInputRateHints,
  preventOverpay,
  hideInsufficientNotice,
  onlyCashBalanceGuide,
  compact,
  headerSlot,
  changeLimits,
  disallowLakOverpay,
  partialAllowed = false,
  roundCashLak = true,
  settlementMode = 'cash-leg',
  cashSource = 'cash',
  skipFundsCheck = false,
  cashIntegerOnly = false,
}: {
  lines: PaymentLine[];
  onChange: (lines: PaymentLine[]) => void;
  /** What the transaction comes to, in LAK. */
  owedLak?: string | number;
  /** What the transaction comes to in the target currency (e.g. USD, THB, LAK). */
  owedAmount?: string | number;
  /** Currency of owedAmount. Defaults to fixedCurrency or 'LAK'. */
  owedCurrency?: PayCurrency;
  /** `in` = the shop receives; `out` = the shop pays out. */
  direction?: 'in' | 'out';
  labelLo?: string;
  /** When set, all legs are locked to this currency and cannot be changed individually. */
  fixedCurrency?: PayCurrency;
  /** When set, hides "ລວມທຽບເທົ່າ ... LAK" and individual conversion rates. */
  hideEquivalent?: boolean;
  /** When set, hides the "ໃຫ້ຍອດຂາດເປັນ 0" and rate-conversion lines under each amount input while keeping the footer summary. */
  hideInputRateHints?: boolean;
  /** When true, caps/prevents entering an amount that exceeds the remaining amount owed. */
  preventOverpay?: boolean;
  /** When true, hides the built-in insufficient funds notice (e.g. when the parent renders its own). */
  hideInsufficientNotice?: boolean;
  /** When true, the balance guide under amount only shows for cash (ເງິນສົດຄົງເຫຼືອ), hiding bank balance guide. */
  onlyCashBalanceGuide?: boolean;
  /** 2-row card layout for narrow columns (e.g. split modal right pane). */
  compact?: boolean;
  /** Optional custom left header node (used with compact split layout). */
  headerSlot?: React.ReactNode;
  /** Optional per-currency change cap for `direction="in"` (e.g. `{ THB: 1000, USD: 100 }`). */
  changeLimits?: Partial<Record<PayCurrency, number>>;
  /** When true on `direction="in"`, prevents LAK legs from exceeding the owed amount. */
  disallowLakOverpay?: boolean;
  /** When true (e.g. credit instalment), paying less than `owedLak` is valid and styled as remaining balance rather than shortage. */
  partialAllowed?: boolean;
  /** Round physical CASH LAK amounts & cash change DOWN to 500 LAK (true for Exchange/Buyback/Credit; false for Orders). */
  roundCashLak?: boolean;
  /** `'cash-leg'` waives <500 shortfall only when a CASH+LAK leg exists; `'waive-sub-500'` waives <500 shortfall for any active payment leg (LAK/THB/USD, CASH/BANK); `'always-500'` rounds any shortfall down in 500 LAK steps for all currencies/methods (Buyback). */
  settlementMode?: 'cash-leg' | 'always-500' | 'waive-sub-500';
  /** Source of cash balance checks & display: `'cash'` = Module Cash, `'wallet'` = Payment Wallet (To Day). */
  cashSource?: 'cash' | 'wallet';
  /** Skip checking or displaying cash/wallet/bank balances (e.g. when Payment approves payout later). */
  skipFundsCheck?: boolean;
  /** When true, CASH legs disallow decimal input regardless of currency (THB/USD/LAK = integer only). */
  cashIntegerOnly?: boolean;
}) {
  const { data: banks = [] } = useQuery({
    queryKey: ['catalog', 'bank-accounts'],
    queryFn: () => api.get<Bank[]>('/catalog/bank-accounts'),
  });

  const { data: rates } = useQuery({
    queryKey: ['rates', 'current'],
    queryFn: () => api.get<Rates>('/rates/current'),
    retry: false,
  });

  const isOut = direction === 'out';
  const checkFunds = !skipFundsCheck;

  const { data: cashBalances = [] } = useQuery({
    queryKey: ['cash', 'balances'],
    queryFn: () => api.get<CashBalance[]>('/cash/balances'),
    enabled: isOut && checkFunds && cashSource === 'cash',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const { data: counterWallet } = useQuery({
    queryKey: ['cash', 'wallet', 'counter'],
    queryFn: () => api.get<CounterWallet>('/cash/wallet/counter'),
    enabled: isOut && checkFunds && cashSource === 'wallet',
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const { data: bankBalances = [] } = useQuery({
    queryKey: ['cash', 'bank', 'balances'],
    queryFn: () => api.get<BankBalance[]>('/cash/bank/balances'),
    enabled: isOut && checkFunds,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const insufficientFundsError = useInsufficientFundsError(
    lines,
    isOut && checkFunds,
    labelLo,
    cashSource,
  );

  const getAvailableForLine = (line: PaymentLine): number | null => {
    if (!isOut || !checkFunds) return null;
    if (line.method === 'CASH') {
      if (cashSource === 'wallet') {
        const walletBalances = Array.isArray(counterWallet?.balances) ? counterWallet.balances : [];
        const wb = walletBalances.find((c) => c.currency === line.currency);
        return counterWallet ? Number(wb?.available ?? wb?.balance ?? 0) : null;
      }
      const cb = cashBalances.find((c) => c.currency === line.currency);
      return Number(cb?.balance ?? 0);
    }
    if (line.method === 'BANK') {
      if (!line.bankAccountId) return null;
      const bb = bankBalances.find(
        (b) => b.bankAccountId === line.bankAccountId && b.currency === line.currency,
      );
      return Number(bb?.actual ?? 0);
    }
    return null;
  };

  const rateFor = (currency: PayCurrency): number => {
    if (currency === 'LAK') return 1;
    if (!rates) return 0;
    const key = `${currency.toLowerCase()}${direction === 'in' ? 'Sell' : 'Buyback'}Rate` as keyof Rates;
    return Number(rates[key] ?? 0);
  };

  const totalLak = useMemo(() => calcTotalLak(lines, rates, direction), [lines, rates, direction]);

  const targetCurrency: PayCurrency = owedCurrency ?? fixedCurrency ?? 'LAK';
  const isForeign = targetCurrency !== 'LAK';

  const totalInTargetCurrency = useMemo(() => {
    if (!isForeign) return totalLak;
    return lines.reduce((sum, l) => {
      const n = Number(clean(l.amount));
      if (!Number.isFinite(n) || n <= 0) return sum;
      if (l.currency === targetCurrency) return sum + n;
      const rate = rateFor(l.currency);
      const targetRate = rateFor(targetCurrency);
      if (targetRate > 0) {
        return sum + (n * rate) / targetRate;
      }
      return sum;
    }, 0);
  }, [isForeign, targetCurrency, totalLak, lines, rates, direction]);

  const hasOwed = owedAmount !== undefined || owedLak !== undefined;
  const numOwed = useMemo(() => {
    if (owedAmount !== undefined) {
      return Number(clean(owedAmount)) || 0;
    }
    if (owedLak !== undefined) {
      if (!isForeign) return Number(clean(owedLak)) || 0;
      const targetRate = rateFor(targetCurrency);
      return targetRate > 0 ? (Number(clean(owedLak)) || 0) / targetRate : 0;
    }
    return 0;
  }, [owedAmount, owedLak, isForeign, targetCurrency, rates, direction]);

  const remaining = numOwed - totalInTargetCurrency;
  const hasCashLakLeg =
    roundCashLak &&
    lines.some(
      (l) => l.method === 'CASH' && l.currency === 'LAK' && (Number(clean(l.amount)) || 0) > 0,
    );
  const hasAnyPaymentLeg = lines.some((l) => (Number(clean(l.amount)) || 0) > 0);
  const cashSettlement =
    !isForeign && hasOwed && (settlementMode === 'always-500' || settlementMode === 'waive-sub-500' || roundCashLak)
      ? settlementMode === 'always-500'
        ? resolveBuybackLakSettlement(numOwed, totalLak)
        : resolveCashLakSettlement(
            numOwed,
            totalLak,
            settlementMode === 'waive-sub-500' ? hasAnyPaymentLeg : hasCashLakLeg,
          )
      : null;
  const strictPreventOverpay = preventOverpay === true;
  const roundedRemaining = isForeign
    ? Math.round(remaining * 100) / 100
    : cashSettlement
      ? remaining > 0.0001
        ? cashSettlement.remainingLak.toNumber()
        : remaining < -0.0001
          ? strictPreventOverpay && cashSettlement.changeLak.eq(0)
            ? -Math.ceil(Math.abs(remaining))
            : -cashSettlement.changeLak.toNumber()
          : 0
      : Math.round(remaining);

  const changeLakNeeded =
    direction === 'in' && checkFunds && cashSource === 'wallet' && !isForeign && cashSettlement && cashSettlement.changeLak.gt(0)
      ? cashSettlement.changeLak.toFixed(0)
      : '0';
  const walletChangeError = useWalletChangeFundsError(
    changeLakNeeded,
    direction === 'in' && checkFunds && cashSource === 'wallet' && Number(changeLakNeeded) > 0,
    'ເງິນທອນ (LAK)',
  );

  const shouldCapCurrency = (curr: PayCurrency) => {
    if (preventOverpay === false) return false;
    if (strictPreventOverpay) return true;
    // Buyback/Exchange (`direction="out"`): `LAK` ຫ້າມເກີນ TOTAL(LAK), ສ່ວນ `THB/USD` ຈ່າຍເກີນເພື່ອທອນເປັນ LAK ໄດ້.
    if (direction === 'out' && hasOwed) {
      return fixedCurrency ? true : curr === 'LAK';
    }
    return false;
  };
  const showMaxFillForOut =
    (strictPreventOverpay || (direction === 'out' && preventOverpay !== false)) && hasOwed;

  const lakLegsTotal = useMemo(
    () =>
      lines.reduce((sum, l) => {
        if (l.currency !== 'LAK') return sum;
        const n = Number(clean(l.amount));
        return Number.isFinite(n) && n > 0 ? sum + n : sum;
      }, 0),
    [lines],
  );
  const foreignLegsTotalLak = totalLak - lakLegsTotal;
  const hasForeignLeg = lines.some(
    (l) => l.currency !== 'LAK' && Number(clean(l.amount)) > 0,
  );
  const isInvalidLakOverpay =
    direction === 'out' && hasOwed && !isForeign && lakLegsTotal > numOwed + 0.0001;
  const isInvalidTotalOverpay =
    direction === 'out' &&
    hasOwed &&
    !isForeign &&
    strictPreventOverpay &&
    totalLak > numOwed + 0.0001;
  const isInvalidMixedLak =
    direction === 'out' &&
    hasOwed &&
    !isForeign &&
    !strictPreventOverpay &&
    lakLegsTotal > 0 &&
    foreignLegsTotalLak >= numOwed - 0.0001;
  const isValidForeignChange =
    direction === 'out' &&
    hasOwed &&
    !strictPreventOverpay &&
    !fixedCurrency &&
    !isInvalidLakOverpay &&
    hasForeignLeg &&
    roundedRemaining < -0.0001;
  const directionInRuleError = useMemo(() => {
    if (direction !== 'in' || !hasOwed || isForeign) return null;
    if (!disallowLakOverpay && !changeLimits) return null;
    return validatePaymentRules(lines, numOwed, rates, 'in', {
      disallowLakOverpay,
      changeLimits,
    });
  }, [direction, hasOwed, isForeign, disallowLakOverpay, changeLimits, lines, numOwed, rates]);

  const getOtherLinesTotalInTarget = (excludeIndex: number) => {
    return lines.reduce((sum, l, idx) => {
      if (idx === excludeIndex) return sum;
      const n = Number(clean(l.amount));
      if (!Number.isFinite(n) || n <= 0) return sum;
      if (l.currency === targetCurrency) return sum + n;
      const r = rateFor(l.currency);
      const tr = rateFor(targetCurrency);
      return tr > 0 ? sum + (n * r) / tr : sum;
    }, 0);
  };

  const getRawRemainingForLine = (lineIndex: number, lineCurrency: PayCurrency) => {
    if (!hasOwed || numOwed <= 0) return Infinity;
    const otherTotal = getOtherLinesTotalInTarget(lineIndex);
    const remInTarget = Math.max(0, numOwed - otherTotal);
    if (lineCurrency === targetCurrency) return remInTarget;
    const lr = rateFor(lineCurrency);
    const tr = rateFor(targetCurrency);
    if (lr <= 0 || tr <= 0) return Infinity;
    return (remInTarget * tr) / lr;
  };

  const isCashIntegerLine = (method: PayMethod, currency: PayCurrency) =>
    currency === 'LAK' || (cashIntegerOnly && method === 'CASH');

  const formatLineTarget = (value: number, method: PayMethod, currency: PayCurrency) =>
    isCashIntegerLine(method, currency) ? formatLak(value) : formatByCurrency(value, currency);

  const getMaxForLine = (lineIndex: number, lineCurrency: PayCurrency, lineMethod: PayMethod) => {
    const maxVal = getRawRemainingForLine(lineIndex, lineCurrency);
    if (!Number.isFinite(maxVal)) return Infinity;
    if (lineCurrency !== 'LAK') {
      return cashIntegerOnly && lineMethod === 'CASH'
        ? Math.floor(maxVal)
        : Math.floor(maxVal * 100) / 100;
    }
    return roundCashLak && lineMethod === 'CASH'
      ? roundDownCashLak(maxVal).toNumber()
      : Math.floor(maxVal);
  };

  /** ຈຳນວນຕ່ຳສຸດທີ່ປ້ອນໃນແຖວນີ້ ເພື່ອໃຫ້ຍອດ "ຍັງຂາດ" ເປັນ 0 (ປັດລົງຂັ້ນ 500 ສຳລັບເງິນສົດ LAK). */
  const getExactZeroForLine = (lineIndex: number, lineCurrency: PayCurrency, lineMethod: PayMethod) => {
    const rawVal = getRawRemainingForLine(lineIndex, lineCurrency);
    if (!Number.isFinite(rawVal) || rawVal <= 0) return 0;
    if (lineCurrency !== 'LAK') {
      return cashIntegerOnly && lineMethod === 'CASH'
        ? Math.ceil(rawVal - 1e-9)
        : Math.ceil(rawVal * 100 - 1e-9) / 100;
    }
    return roundCashLak && lineMethod === 'CASH'
      ? roundDownCashLak(rawVal).toNumber()
      : Math.ceil(rawVal - 1e-9);
  };

  const handleAmountChange = (i: number, v: string) => {
    const rawClean = clean(v);
    const line = lines[i];
    const curr = line.currency;
    if (shouldCapCurrency(curr) && hasOwed && numOwed > 0 && rawClean !== '') {
      const n = Number(rawClean);
      const maxVal = getMaxForLine(i, curr, line.method);

      if (Number.isFinite(n) && n > maxVal) {
        const capped = isCashIntegerLine(line.method, curr)
          ? String(maxVal)
          : String(Math.round(maxVal * 100) / 100);
        set(i, { amount: capped });
        return;
      }
    }
    set(i, { amount: v });
  };

  const handleAmountBlur = (i: number) => {
    if (!roundCashLak) return;
    const line = lines[i];
    if (line.method !== 'CASH' || line.currency !== 'LAK') return;
    const rawClean = clean(line.amount);
    if (rawClean === '') return;
    const n = Number(rawClean);
    if (!Number.isFinite(n) || n < 0) return;
    const rounded = roundDownCashLak(n).toFixed(0);
    if (rounded !== rawClean) {
      set(i, { amount: rounded });
    }
  };

  const handleMethodChange = (i: number, nextMethod: PayMethod) => {
    const line = lines[i];
    const patch: Partial<PaymentLine> = {
      method: nextMethod,
      // A cash leg has no bank; clearing it stops a stale id
      // travelling with the request.
      bankAccountId: nextMethod === 'CASH' ? undefined : line.bankAccountId,
    };
    const rawClean = clean(line.amount);
    if (rawClean !== '' && Number.isFinite(Number(rawClean))) {
      let nextNum = Number(rawClean);
      if (roundCashLak && nextMethod === 'CASH' && line.currency === 'LAK') {
        nextNum = roundDownCashLak(nextNum).toNumber();
        patch.amount = String(nextNum);
      } else if (cashIntegerOnly && nextMethod === 'CASH' && !Number.isInteger(nextNum)) {
        nextNum = Math.trunc(nextNum);
        patch.amount = String(nextNum);
      }
      if (shouldCapCurrency(line.currency) && hasOwed && numOwed > 0) {
        const maxVal = getMaxForLine(i, line.currency, nextMethod);
        if (Number.isFinite(maxVal) && nextNum > maxVal) {
          patch.amount = isCashIntegerLine(nextMethod, line.currency)
            ? String(maxVal)
            : String(Math.round(maxVal * 100) / 100);
        }
      }
    }
    set(i, patch);
  };

  const handleCurrencyChange = (i: number, nextCurrency: PayCurrency) => {
    const line = lines[i];
    const rawClean = clean(line.amount);
    if (shouldCapCurrency(nextCurrency) && hasOwed && numOwed > 0 && rawClean !== '') {
      const n = Number(rawClean);
      const maxVal = getMaxForLine(i, nextCurrency, line.method);
      if (Number.isFinite(n) && n > maxVal) {
        const capped = isCashIntegerLine(line.method, nextCurrency)
          ? String(maxVal)
          : String(Math.round(maxVal * 100) / 100);
        set(i, { currency: nextCurrency, amount: capped });
        return;
      }
    }
    if (roundCashLak && line.method === 'CASH' && nextCurrency === 'LAK' && rawClean !== '') {
      const n = Number(rawClean);
      if (Number.isFinite(n) && n >= 0) {
        set(i, { currency: nextCurrency, amount: roundDownCashLak(n).toFixed(0) });
        return;
      }
    }
    set(i, { currency: nextCurrency });
  };

  const set = (i: number, patch: Partial<PaymentLine>) =>
    onChange(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {headerSlot ?? <Label className="mb-0 text-sm font-medium text-foreground">{labelLo}</Label>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={compact ? 'h-8 px-2.5 text-xs' : ''}
          onClick={() => onChange([...lines, { method: 'CASH', currency: fixedCurrency ?? 'LAK', amount: '' }])}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {compact ? 'ແຍກຊ່ອງທາງ' : 'ເພີ່ມແຖວ'}
        </Button>
      </div>

      <div className={compact ? 'space-y-2.5' : 'space-y-2'}>
        {lines.map((line, i) => {
          const rate = rateFor(line.currency);
          const lineAmtNum = Number(clean(line.amount)) || 0;
          const lak = lineAmtNum * rate;
          const maxVal = getMaxForLine(i, line.currency, line.method);
          const lineCapped = shouldCapCurrency(line.currency);
          const exactZeroVal = getExactZeroForLine(i, line.currency, line.method);
          const fillTargetVal = lineCapped ? maxVal : exactZeroVal;
          const amountPlaceholder =
            hasOwed && numOwed > 0 && Number.isFinite(fillTargetVal) && fillTargetVal > 0
              ? formatLineTarget(fillTargetVal, line.method, line.currency)
              : '0';
          const showForeignGuide =
            !hideInputRateHints &&
            hasOwed &&
            numOwed > 0 &&
            !fixedCurrency &&
            line.currency !== 'LAK' &&
            rate > 0 &&
            Number.isFinite(fillTargetVal) &&
            fillTargetVal > 0;
          const showInputRateHint =
            !hideInputRateHints &&
            !hideEquivalent &&
            !fixedCurrency &&
            line.currency !== 'LAK' &&
            lineAmtNum > 0;
          const availBal = getAvailableForLine(line);
          const lineExceedsAvail = availBal !== null && lineAmtNum > availBal + 0.0001;
          const canFillAll =
            showMaxFillForOut &&
            Number.isFinite(fillTargetVal) &&
            fillTargetVal > 0 &&
            Number(clean(line.amount)) !== fillTargetVal;

          if (compact) {
            return (
              <div key={i} className="space-y-2 rounded-xl border border-border bg-secondary/60 p-3">
                <div className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-5">
                    <select
                      id={`pay-method-${i}`}
                      aria-label={`ວິທີ ແຖວ ${i + 1}`}
                      className="input h-9 text-xs"
                      value={line.method}
                      onChange={(e) => handleMethodChange(i, e.target.value as PayMethod)}
                    >
                      <option value="CASH">ເງິນສົດ</option>
                      <option value="BANK">ໂອນທະນາຄານ</option>
                    </select>
                  </div>

                  <div className="col-span-5">
                    <select
                      id={`pay-bank-${i}`}
                      aria-label={`ທະນາຄານ ແຖວ ${i + 1}`}
                      className="input h-9 text-xs"
                      value={line.bankAccountId ?? ''}
                      disabled={line.method !== 'BANK'}
                      onChange={(e) => set(i, { bankAccountId: e.target.value || undefined })}
                    >
                      <option value="">{line.method === 'BANK' ? '— ເລືອກທະນາຄານ —' : '— ບໍ່ຕ້ອງເລືອກ —'}</option>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nameLo}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-2 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-full text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                      aria-label="ລຶບແຖວ"
                      disabled={lines.length <= 1}
                      onClick={() => onChange(lines.filter((_, idx) => idx !== i))}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-4">
                    {fixedCurrency ? (
                      <div className="flex h-9 select-none items-center justify-center rounded-md border border-border bg-secondary text-xs font-bold text-foreground">
                        {fixedCurrency}
                      </div>
                    ) : (
                      <select
                        id={`pay-cur-${i}`}
                        aria-label={`ສະກຸນ ແຖວ ${i + 1}`}
                        className="input h-9 text-xs font-semibold"
                        value={line.currency}
                        onChange={(e) => handleCurrencyChange(i, e.target.value as PayCurrency)}
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="relative col-span-8">
                    <NumberInput
                      id={`pay-amt-${i}`}
                      aria-label={`ຈຳນວນ ແຖວ ${i + 1}`}
                      className={`input num h-9 font-semibold tabular-nums ${canFillAll ? 'pr-16' : ''}`}
                      decimals={isCashIntegerLine(line.method, line.currency) ? 0 : 2}
                      placeholder={amountPlaceholder}
                      value={line.amount}
                      onValueChange={(v) => handleAmountChange(i, v)}
                      onBlur={() => handleAmountBlur(i)}
                    />
                    {canFillAll && (
                      <button
                        type="button"
                        onClick={() => handleAmountChange(i, String(fillTargetVal))}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md border border-[var(--gold)]/35 bg-accent px-2 py-1 text-[10px] font-semibold text-[var(--gold-text)] transition-colors hover:border-[var(--gold)]"
                      >
                        ເຕັມຍອດ
                      </button>
                    )}
                  </div>
                </div>

                {(showForeignGuide ||
                  (isOut && availBal !== null && (!onlyCashBalanceGuide || line.method === 'CASH')) ||
                  showInputRateHint) && (
                  <div className="space-y-0.5 text-[11px]">
                    {showForeignGuide && (
                      <div className="flex items-center justify-between gap-2 text-[var(--gold-text)]">
                        <span>ໃຫ້ຍອດຂາດເປັນ 0</span>
                        <span className="num font-semibold tabular-nums">
                          ≈ {formatLineTarget(fillTargetVal, line.method, line.currency)} {line.currency}
                        </span>
                      </div>
                    )}
                    {((isOut && availBal !== null && (!onlyCashBalanceGuide || line.method === 'CASH')) ||
                      showInputRateHint) && (
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        {isOut && availBal !== null && (!onlyCashBalanceGuide || line.method === 'CASH') ? (
                          <span className={`num tabular-nums ${lineExceedsAvail ? 'font-medium text-[var(--danger)]' : 'text-muted-foreground'}`}>
                            {line.method === 'CASH'
                              ? cashSource === 'wallet'
                                ? 'ສົດໃນກະເປົ໋າ (To Day)'
                                : 'ສົດຄົງເຫຼືອ'
                              : 'ບັນຊີຄົງເຫຼືອ'}: {formatByCurrency(availBal, line.currency)} {line.currency}
                          </span>
                        ) : <span />}
                        {showInputRateHint && (
                          <span className="num tabular-nums text-muted-foreground">
                            {rate > 0 ? `× ${formatRate(rate)} = ${formatLak(lak)} LAK` : 'ຍັງບໍ່ມີອັດຕາແລກປ່ຽນ'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <Label className="mb-1.5 block text-[13px]" htmlFor={`pay-method-${i}`}>ວິທີ</Label>
                <select
                  id={`pay-method-${i}`}
                  className="input"
                  value={line.method}
                  onChange={(e) => handleMethodChange(i, e.target.value as PayMethod)}
                >
                  <option value="CASH">ເງິນສົດ</option>
                  <option value="BANK">ໂອນ</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <Label className="mb-1.5 block text-[13px]" htmlFor={`pay-bank-${i}`}>ທະນາຄານ</Label>
                <select
                  id={`pay-bank-${i}`}
                  className="input"
                  value={line.bankAccountId ?? ''}
                  disabled={line.method !== 'BANK'}
                  onChange={(e) => set(i, { bankAccountId: e.target.value || undefined })}
                >
                  <option value="">{line.method === 'BANK' ? '— ເລືອກ —' : '—'}</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nameLo}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <Label className="mb-1.5 block text-[13px]" htmlFor={`pay-cur-${i}`}>ສະກຸນ</Label>
                {fixedCurrency ? (
                  <div className="flex h-10 select-none items-center justify-center rounded-md border border-border bg-secondary font-bold text-foreground">
                    {fixedCurrency}
                  </div>
                ) : (
                  <select
                    id={`pay-cur-${i}`}
                    className="input"
                    value={line.currency}
                    onChange={(e) => handleCurrencyChange(i, e.target.value as PayCurrency)}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="sm:col-span-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <Label className="mb-0 text-[13px]" htmlFor={`pay-amt-${i}`}>ຈຳນວນ</Label>
                  {canFillAll && (
                    <button
                      type="button"
                      className="text-xs font-medium text-[var(--gold-text)] hover:underline"
                      onClick={() => handleAmountChange(i, String(fillTargetVal))}
                    >
                      ໃສ່ທັງໝົດ ({formatLineTarget(fillTargetVal, line.method, line.currency)})
                    </button>
                  )}
                </div>
                {/* ຕົວຂັ້ນຫຼັກພັນ ແລະ ຈຸດທົດສະນິຍົມຕາມສະກຸນເງິນ: ກີບ (ຫຼື ເງິນສົດເມື່ອ cashIntegerOnly) ບໍ່ມີທົດສະນິຍົມ. */}
                <NumberInput
                  id={`pay-amt-${i}`}
                  className="input num tabular-nums"
                  decimals={isCashIntegerLine(line.method, line.currency) ? 0 : 2}
                  placeholder={amountPlaceholder}
                  value={line.amount}
                  onValueChange={(v) => handleAmountChange(i, v)}
                  onBlur={() => handleAmountBlur(i)}
                />
                {showForeignGuide && (
                  <div className="num mt-1 text-xs tabular-nums text-[var(--gold-text)]">
                    ໃຫ້ຍອດຂາດເປັນ 0 ≈ {formatLineTarget(fillTargetVal, line.method, line.currency)} {line.currency}
                  </div>
                )}
                {lineCapped && hasOwed && Number.isFinite(maxVal) && maxVal > 0 && (
                  <div className="num mt-1 text-xs tabular-nums text-muted-foreground">
                    ສູງສຸດ: {formatLineTarget(maxVal, line.method, line.currency)} {line.currency}
                  </div>
                )}
                {isOut && availBal !== null && (!onlyCashBalanceGuide || line.method === 'CASH') && (
                  <div className={`num mt-1 text-xs tabular-nums ${lineExceedsAvail ? 'font-medium text-[var(--danger)]' : 'text-muted-foreground'}`}>
                    {line.method === 'CASH'
                      ? cashSource === 'wallet'
                        ? 'ສົດໃນກະເປົ໋າ (To Day)'
                        : 'ເງິນສົດຄົງເຫຼືອ'
                      : 'ບັນຊີຄົງເຫຼືອ'}: {formatByCurrency(availBal, line.currency)} {line.currency}
                  </div>
                )}
                {showInputRateHint && (
                  <div className="num mt-1 text-xs tabular-nums text-muted-foreground">
                    {rate > 0 ? `× ${formatRate(rate)} = ${formatLak(lak)} LAK` : 'ຍັງບໍ່ມີອັດຕາແລກປ່ຽນ'}
                  </div>
                )}
              </div>

              <div className="sm:col-span-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                  aria-label="ລຶບແຖວ"
                  disabled={lines.length <= 1}
                  onClick={() => onChange(lines.filter((_, idx) => idx !== i))}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {insufficientFundsError && !hideInsufficientNotice && (
        <Alert variant="destructive" className="py-2.5 text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">{insufficientFundsError}</AlertDescription>
        </Alert>
      )}

      {walletChangeError && !hideInsufficientNotice && (
        <Alert variant="destructive" className="py-2.5 text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">{walletChangeError}</AlertDescription>
        </Alert>
      )}

      {(isInvalidLakOverpay || isInvalidTotalOverpay || isInvalidMixedLak) && (
        <Alert variant="destructive" className="py-2.5 text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">
            {isInvalidTotalOverpay
              ? `ຈຳນວນເງິນທີ່ຈ່າຍລວມ (${formatLak(totalLak)} LAK) ຕ້ອງບໍ່ເກີນລວມເງິນທີ່ຕ້ອງຈ່າຍ (${formatLak(numOwed)} LAK)`
              : isInvalidLakOverpay
                ? `ຈຳນວນເງິນ LAK (${formatLak(lakLegsTotal)}) ຕ້ອງບໍ່ເກີນລວມເງິນທີ່ຕ້ອງຈ່າຍ (${formatLak(numOwed)} LAK)`
                : 'ຍອດສະກຸນເງິນຕ່າງປະເທດຄົບຍອດແລ້ວ — ບໍ່ຄວນຈ່າຍ LAK ເພີ່ມ'}
          </AlertDescription>
        </Alert>
      )}

      {directionInRuleError && (
        <Alert variant="destructive" className="py-2.5 text-xs">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">{directionInRuleError}</AlertDescription>
        </Alert>
      )}

      {hasOwed ? (
        compact ? (
          <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-xs">
            <div>
              <span className="block text-[11px] text-muted-foreground">
                {isForeign || fixedCurrency ? `ຍອດລວມ (${targetCurrency})` : 'ຍອດຈ່າຍລວມ (LAK)'}
              </span>
              <span className="num text-sm font-semibold tabular-nums text-foreground">
                {isForeign || fixedCurrency
                  ? `${formatByCurrency(totalInTargetCurrency, targetCurrency)} ${targetCurrency}`
                  : `${formatLak(totalLak)} LAK`}
              </span>
            </div>
            <div className="text-right">
              <span className="block text-[11px] text-muted-foreground">
                {isValidForeignChange ? 'CHANGE (LAK ONLY)' : 'ສະຖານະຍອດ'}
              </span>
              <span
                className={`num text-sm font-semibold tabular-nums ${
                  roundedRemaining > 0.0001
                    ? partialAllowed
                      ? 'text-foreground'
                      : 'text-[var(--danger)]'
                    : roundedRemaining < -0.0001
                      ? direction === 'out'
                        ? isValidForeignChange
                          ? 'text-[var(--success)]'
                          : 'text-[var(--danger)]'
                        : directionInRuleError
                          ? 'text-[var(--danger)]'
                          : 'text-[var(--success)]'
                      : 'text-[var(--success)]'
                }`}
              >
                {roundedRemaining > 0.0001
                  ? partialAllowed
                    ? 'ຄ້າງຫຼັງງວດນີ້'
                    : 'ຍັງຂາດ'
                  : roundedRemaining < -0.0001
                    ? direction === 'out'
                      ? isValidForeignChange
                        ? 'ເງິນທອນ'
                        : 'ເກີນຍອດ'
                      : directionInRuleError
                        ? 'ເງິນທອນເກີນກຳນົດ'
                        : 'ເງິນທອນ'
                    : 'ຄົບຖ້ວນ'}{' '}
                {formatByCurrency(Math.abs(roundedRemaining), targetCurrency)} {targetCurrency}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
            <div>
              {!hideEquivalent && !isForeign && !fixedCurrency && (
                <span className="text-muted-foreground">
                  ລວມທຽບເທົ່າ <span className="num font-medium tabular-nums text-foreground">{formatLak(totalLak)} LAK</span>
                </span>
              )}
              {lines.length > 1 && (isForeign || fixedCurrency) && (
                <span className="text-muted-foreground">
                  ລວມ:{' '}
                  <strong className="num font-medium tabular-nums text-foreground">
                    {formatByCurrency(totalInTargetCurrency, targetCurrency)} {targetCurrency}
                  </strong>
                </span>
              )}
            </div>
            <span
              className={
                roundedRemaining > 0.0001
                  ? partialAllowed
                    ? 'text-foreground'
                    : 'text-[var(--danger)]'
                  : roundedRemaining < -0.0001
                    ? direction === 'out'
                      ? isValidForeignChange
                        ? 'text-[var(--success)]'
                        : 'text-[var(--danger)]'
                      : directionInRuleError
                        ? 'text-[var(--danger)]'
                        : 'text-[var(--success)]'
                    : 'text-[var(--success)]'
              }
            >
              {roundedRemaining > 0.0001
                ? partialAllowed
                  ? 'ຄ້າງຫຼັງງວດນີ້'
                  : 'ຍັງຂາດ'
                : roundedRemaining < -0.0001
                  ? direction === 'out'
                    ? isValidForeignChange
                      ? 'ເງິນທອນ (LAK ONLY)'
                      : 'ເກີນຍອດຮັບ'
                    : directionInRuleError
                      ? 'ເງິນທອນເກີນກຳນົດ'
                      : 'ເງິນທອນ'
                  : 'ຄົບຖ້ວນ'}{' '}
              <span className="num font-medium tabular-nums">
                {formatByCurrency(Math.abs(roundedRemaining), targetCurrency)} {targetCurrency}
              </span>
            </span>
          </div>
        )
      ) : !hideEquivalent && !fixedCurrency ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">
            ລວມທຽບເທົ່າ <span className="num font-medium tabular-nums text-foreground">{formatLak(totalLak)} LAK</span>
          </span>
        </div>
      ) : lines.length > 1 && fixedCurrency ? (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-2 text-xs text-muted-foreground">
          <span>
            ລວມມັດຈໍາ:{' '}
            <strong className="num font-medium tabular-nums text-[var(--success)]">
              {formatByCurrency(
                lines.reduce((s, l) => s + (Number(clean(l.amount)) || 0), 0),
                fixedCurrency,
              )}{' '}
              {fixedCurrency}
            </strong>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** A fresh one-leg list, for a form's initial state. */
export function newPaymentLines(currency: PayCurrency = 'LAK'): PaymentLine[] {
  return [{ method: 'CASH', currency, amount: '' }];
}

/** Strip the display formatting before the lines go to the API. */
export function paymentPayload(lines: PaymentLine[]) {
  return lines
    .filter((l) => clean(l.amount) !== '' && Number(clean(l.amount)) > 0)
    .map((l) => ({
      method: l.method,
      ...(l.method === 'BANK' && l.bankAccountId ? { bankAccountId: l.bankAccountId } : {}),
      currency: l.currency,
      amount: clean(l.amount),
    }));
}
