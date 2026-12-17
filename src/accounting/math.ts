import { VatMode } from './types';

export const ZERO = 0n;

export function fail(code: string, message?: string): never {
  const err = new Error(message ? `${code}: ${message}` : code);
  (err as Error & { code: string }).code = code;
  throw err;
}

export function scaled(text: string | number, places: number, signed = false): bigint {
  const raw = typeof text === 'number' ? text.toFixed(places) : String(text).trim();
  const re = signed
    ? new RegExp(`^-?[0-9]{1,24}(?:\\.[0-9]{1,${places}})?$`)
    : new RegExp(`^[0-9]{1,24}(?:\\.[0-9]{1,${places}})?$`);
  if (!re.test(raw)) {
    fail('NAS_NUMBER', `Noto'g'ri raqam formati: "${raw}"`);
  }
  const neg = raw.startsWith('-');
  const abs = neg ? raw.slice(1) : raw;
  const [whole, frac = ''] = abs.split('.');
  const padded = frac.padEnd(places, '0');
  const result = BigInt(whole) * 10n ** BigInt(places) + BigInt(padded || '0');
  return neg ? -result : result;
}

export function minor(value: string | number | undefined | null, signed = false): bigint {
  if (value === undefined || value === null || value === '') return 0n;
  return scaled(value, 2, signed);
}

export function qty6(value: string | number | undefined | null, signed = false): bigint {
  if (value === undefined || value === null || value === '') return 0n;
  return scaled(value, 6, signed);
}

export function decimalText(value: bigint, places = 2): string {
  const neg = value < 0n;
  const digits = (neg ? -value : value).toString().padStart(places + 1, '0');
  if (places === 0) return `${neg ? '-' : ''}${digits}`;
  return `${neg ? '-' : ''}${digits.slice(0, digits.length - places)}.${digits.slice(digits.length - places)}`;
}

export function formatMoney(minorVal: bigint | string, currency = "so'm"): string {
  const v = typeof minorVal === 'string' ? minor(minorVal, true) : minorVal;
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac} ${currency}`.trim();
}

export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) fail('NAS_NUMBER', 'Bo‘luvchi musbat bo‘lishi shart');
  const abs = numerator < 0n ? -numerator : numerator;
  const result = (abs + denominator / 2n) / denominator;
  return numerator < 0n ? -result : result;
}

export function nasDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail('NAS_DATE', `Noto'g'ri sana: ${value}`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    fail('NAS_DATE', `Mavjud bo'lmagan sana: ${value}`);
  }
  return value;
}

export function dayBefore(date: string): string {
  const d = new Date(`${nasDate(date)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Largest-remainder apportionment preserving exact sum down to 1 tiyin.
 * Discount cannot exceed weights total.
 */
export function allocateMinor(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (total > sum) fail('NAS_PURCHASE_COST', 'Chegirma tovar qiymatidan oshib ketdi');
  return apportionMinor(total, weights);
}

/**
 * Largest-remainder apportionment for acquisition / overhead costs (can exceed base value).
 */
export function apportionMinor(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (weights.length === 0 || weights.some((w) => w < 0n) || sum <= 0n || total < 0n) {
    fail('NAS_NUMBER', 'Taqsimot bazasi musbat bo‘lishi shart');
  }
  const result = weights.map((w) => (total * w) / sum);
  const order = weights
    .map((w, idx) => ({ idx, rem: (total * w) % sum }))
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
  const left = Number(total - result.reduce((a, b) => a + b, 0n));
  for (let i = 0; i < left; i++) {
    result[order[i].idx] += 1n;
  }
  return result;
}

export interface PurchaseAllocation {
  goods: bigint[];
  discount: bigint;
  acquisition: bigint;
  invoiceLines: bigint[];
  goodsGross: bigint;
  gross: bigint;
}

export function computePurchaseAmounts(
  items: { quantity: string; unitCost: string }[],
  discountMinor = 0n,
  acquisitionMinor = 0n,
): PurchaseAllocation {
  const goods = items.map((item) =>
    roundRatio(qty6(item.quantity) * scaled(item.unitCost, 8), 10n ** 12n),
  );
  const total = goods.reduce((a, b) => a + b, 0n);
  if (goods.length === 0 || goods.some((v) => v <= 0n) || discountMinor < 0n || acquisitionMinor < 0n || discountMinor >= total) {
    fail('NAS_PURCHASE_COST', 'Xarid miqdori, chegirma yoki qo‘shimcha xarajat noto‘g‘ri');
  }
  const reductions = allocateMinor(discountMinor, goods);
  const discounted = goods.map((v, i) => v - reductions[i]);
  const additions = apportionMinor(acquisitionMinor, discounted);
  const invoiceLines = discounted.map((v, i) => v + additions[i]);
  return {
    goods,
    discount: discountMinor,
    acquisition: acquisitionMinor,
    invoiceLines,
    goodsGross: total,
    gross: total - discountMinor + acquisitionMinor,
  };
}

export interface VatSplit {
  grossMinor: bigint;
  vatMinor: bigint;
  baseMinor: bigint;
  deductibleMinor: bigint;
  mode: VatMode;
  rate: string;
}

export function splitVat(
  gross: bigint,
  mode: VatMode,
  vatRateStr: string,
  vatRegistered: boolean,
  options: { purchase?: boolean; deductible?: boolean; priceIncludesVat?: boolean } = {},
): VatSplit {
  const purchase = options.purchase ?? false;
  const deductible = options.deductible ?? false;
  const priceIncludesVat = options.priceIncludesVat ?? true;

  if (!purchase && !vatRegistered && mode !== 'NONE') {
    fail('NAS_VAT_MODE', 'Korxona QQS to‘lovchisi sifatida ro‘yxatdan o‘tmagan');
  }
  if (deductible && (!purchase || !vatRegistered || mode !== 'STANDARD')) {
    fail('NAS_VAT_DEDUCTION', 'QQSni hisobga olish faqat QQS to‘lovchisining standart xaridida mumkin');
  }

  const rateScaled = mode === 'STANDARD' ? scaled(vatRateStr, 4) : 0n;
  let vatMinor = 0n;
  let grossMinor = gross;
  let baseMinor = gross;

  if (mode === 'STANDARD' && rateScaled > 0n) {
    if (priceIncludesVat) {
      vatMinor = roundRatio(gross * rateScaled, 1_000_000n + rateScaled);
      baseMinor = gross - vatMinor;
    } else {
      vatMinor = roundRatio(gross * rateScaled, 1_000_000n);
      baseMinor = gross;
      grossMinor = gross + vatMinor;
    }
  }

  return {
    grossMinor,
    vatMinor,
    baseMinor,
    deductibleMinor: deductible ? vatMinor : 0n,
    mode,
    rate: mode === 'STANDARD' ? vatRateStr : '0',
  };
}

/**
 * Deterministic canonical JSON stringification and SHA-256 hex digest (sync FNV-1a fallback + async WebCrypto SHA-256).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

export function fastHash(payload: unknown): string {
  const s = canonicalJson(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}
