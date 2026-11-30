import { Decimal, dec, GRAMS_PER_BAHT, RATE_DECIMALS, trimTrailingZeros } from '@kpv/domain';

/**
 * Display helpers.
 *
 * The API sends every money and weight field as a STRING so it never passes
 * through a JS float. These helpers take those strings, so nothing on the way
 * to the screen converts to `number` first.
 */

function cleanDecimalInput(
  value: string | number | Decimal | null | undefined,
): string | number | Decimal | null | undefined {
  if (typeof value === 'string') {
    return value.replace(/,/g, '').trim();
  }
  return value;
}

export function formatLak(value: string | number | Decimal | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const clean = cleanDecimalInput(value);
  if (clean === '') return '—';
  try {
    const d = dec(clean as never);
    if (!d.isFinite()) return '—';
    return addThousands(d.toDecimalPlaces(0).toFixed());
  } catch {
    return '—';
  }
}

export function formatByCurrency(
  value: string | number | Decimal | null | undefined,
  currency: string | null | undefined,
): string {
  return currency === 'LAK' ? formatLak(value) : formatMoney(value);
}

export function formatMoney(
  value: string | number | Decimal | null | undefined,
  decimals = 2,
): string {
  if (value === null || value === undefined || value === '') return '—';
  const clean = cleanDecimalInput(value);
  if (clean === '') return '—';
  try {
    const d = dec(clean as never);
    if (!d.isFinite()) return '—';
    const [whole, frac] = d.toDecimalPlaces(decimals).toFixed(decimals).split('.');
    return frac ? addThousands(whole) + '.' + frac : addThousands(whole);
  } catch {
    return '—';
  }
}

/**
 * ອັດຕາແລກປ່ຽນ — always two decimals (TOR §3.3).
 *
 * Rates are the one money-ish figure that is not a whole kip: 745.25 must not
 * render as "745". Two places are shown even when they are zeros, so a column
 * of rates lines up digit for digit.
 */
export function formatRate(value: string | number | Decimal | null | undefined): string {
  return formatMoney(value, RATE_DECIMALS);
}

/** Integer count with thousands separators: 1500 -> "1,500". */
export function formatInt(
  value: string | number | Decimal | null | undefined,
): string {
  return formatLak(value);
}

/** Weight in grams or baht, trailing zeros trimmed and thousands grouped: "1,875" / "1.875". */
export function formatWeight(
  value: string | number | Decimal | null | undefined,
  decimals = 4,
): string {
  if (value === null || value === undefined || value === '') return '—';
  const clean = cleanDecimalInput(value);
  if (clean === '') return '—';
  try {
    const d = dec(clean as never);
    if (!d.isFinite()) return '—';
    const trimmed = trimZeros(d.toDecimalPlaces(decimals).toFixed(decimals));
    const [whole, frac] = trimmed.split('.');
    return frac ? `${addThousands(whole)}.${frac}` : addThousands(whole);
  } catch {
    return '—';
  }
}

/**
 * ນ້ຳໜັກ ຫຼັງຈຸດ — fixed decimal places, zeros kept, thousands grouped.
 *
 * For SKU weights, where a column is read down and trailing zeros keep
 * decimal places aligned. Everywhere else formatWeight trims, which suits a
 * single figure in a sentence.
 */
export function formatGrams(
  value: string | number | Decimal | null | undefined,
  decimals = 3,
): string {
  if (value === null || value === undefined || value === '') return '—';
  const clean = cleanDecimalInput(value);
  if (clean === '') return '—';
  try {
    const d = dec(clean as never);
    if (!d.isFinite()) return '—';
    const [whole, frac] = d.toDecimalPlaces(decimals).toFixed(decimals).split('.');
    return frac ? `${addThousands(whole)}.${frac}` : addThousands(whole);
  } catch {
    return '—';
  }
}

/** ບາດຄຳ = g / 15, trimmed and thousands grouped. */
export function gramsToBaht(value: string | number | Decimal | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const clean = cleanDecimalInput(value);
  if (clean === '') return '—';
  try {
    const d = dec(clean as never);
    if (!d.isFinite()) return '—';
    const trimmed = trimZeros(d.div(GRAMS_PER_BAHT).toDecimalPlaces(4).toFixed(4));
    const [whole, frac] = trimmed.split('.');
    return frac ? `${addThousands(whole)}.${frac}` : addThousands(whole);
  } catch {
    return '—';
  }
}

function addThousands(input: string): string {
  const negative = input.startsWith('-');
  const digits = negative ? input.slice(1) : input;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return negative ? `-${grouped}` : grouped;
}

function trimZeros(input: string): string {
  return trimTrailingZeros(input);
}

/** Lao-style short date: 05/09/2026 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ແປງ ISO timestamp ເປັນ YYYY-MM-DD ຕາມເວລາທ້ອງຖິ່ນ ເພື່ອກວດວ່າເປັນລາຍການຂ້າມມື້ຫຼືບໍ່. */
export function localDateString(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
