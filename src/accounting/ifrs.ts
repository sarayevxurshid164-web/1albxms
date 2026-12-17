import {
  IfrsAdjustment,
  IfrsAdjustmentLine,
  IfrsLineCategory,
  IfrsStandardCode,
  LedgerState,
} from './types';
import { cloneState } from './engine';
import { decimalText, fail, minor, nasDate, qty6, roundRatio } from './math';
import { listAccountsAt } from './uzCatalog';

export interface IfrsCategoryMeta {
  code: IfrsLineCategory;
  section: 'NCA' | 'CA' | 'EQ' | 'NCL' | 'CL' | 'PL_INC' | 'PL_EXP' | 'OCI';
  label: string;
  ifrsRef: string;
  bhmsHint: string;
}

export const IFRS_CATEGORIES: IfrsCategoryMeta[] = [
  // Non-current assets
  { code: 'NCA_PPE', section: 'NCA', label: 'Asosiy vositalar (sof balans qiymati)', ifrsRef: 'IAS 16', bhmsHint: '0100–0200, 0710, 0820' },
  { code: 'NCA_ROU', section: 'NCA', label: 'Foydalanish huquqi aktivlari (Ijara)', ifrsRef: 'IFRS 16', bhmsHint: '0310 / MXXS ijara' },
  { code: 'NCA_INTANGIBLE', section: 'NCA', label: 'Nomoddiy aktivlar va gudvil', ifrsRef: 'IAS 38 / IFRS 3', bhmsHint: '0400–0500, 0830' },
  { code: 'NCA_INVEST', section: 'NCA', label: 'Uzoq muddatli moliyaviy aktivlar va investitsiyalar', ifrsRef: 'IFRS 9 / IAS 28', bhmsHint: '0600, 0910–0940, 0990' },
  { code: 'NCA_DTA', section: 'NCA', label: 'Kechiktirilgan soliq aktivlari (DTA)', ifrsRef: 'IAS 12', bhmsHint: '0950 / MXXS vaqtinchalik farq' },
  // Current assets
  { code: 'CA_INVENTORY', section: 'CA', label: 'Zaxiralar (xomashyo, ishlab chiqarish, tayyor mahsulot)', ifrsRef: 'IAS 2', bhmsHint: '1000, 1500, 2000–2900' },
  { code: 'CA_RECEIVABLES', section: 'CA', label: 'Savdo va boshqa debitorlik qarzlari (ECL chegirilgan)', ifrsRef: 'IFRS 9', bhmsHint: '4000–4900' },
  { code: 'CA_CASH', section: 'CA', label: 'Pul mablag‘lari va ekvivalentlari', ifrsRef: 'IAS 7', bhmsHint: '5000–5700' },
  // Equity
  { code: 'EQ_CAPITAL', section: 'EQ', label: 'Ustav va qo‘shilgan kapital', ifrsRef: 'IAS 1', bhmsHint: '8300–8400' },
  { code: 'EQ_RESERVES', section: 'EQ', label: 'Rezerv va qayta baholash kapitali (OCI)', ifrsRef: 'IAS 1 / IAS 16', bhmsHint: '8500–8600 + OCI' },
  { code: 'EQ_RETAINED', section: 'EQ', label: 'Taqsimlanmagan foyda (va davr foydasi)', ifrsRef: 'IAS 1', bhmsHint: '8700 + joriy P&L' },
  // Non-current liabilities
  { code: 'NCL_DEBT', section: 'NCL', label: 'Uzoq muddatli kredit va qarz majburiyatlari', ifrsRef: 'IFRS 9', bhmsHint: '7000–7800' },
  { code: 'NCL_LEASE', section: 'NCL', label: 'Uzoq muddatli ijara majburiyatlari', ifrsRef: 'IFRS 16', bhmsHint: '7900 / MXXS ijara' },
  { code: 'NCL_DTL', section: 'NCL', label: 'Kechiktirilgan soliq majburiyatlari (DTL)', ifrsRef: 'IAS 12', bhmsHint: '7240 / MXXS vaqtinchalik farq' },
  // Current liabilities
  { code: 'CL_PAYABLES', section: 'CL', label: 'Savdo va boshqa kreditorlik qarzlari', ifrsRef: 'IFRS 9 / IAS 19', bhmsHint: '6000–6300, 6500–6700, 6900' },
  { code: 'CL_TAX', section: 'CL', label: 'Joriy soliq majburiyatlari', ifrsRef: 'IAS 12', bhmsHint: '6400' },
  { code: 'CL_SHORT_DEBT', section: 'CL', label: 'Qisqa muddatli qarzlar va joriy ijara qismi', ifrsRef: 'IFRS 9 / IFRS 16', bhmsHint: '6800' },
  // Profit & Loss and OCI
  { code: 'PL_REVENUE', section: 'PL_INC', label: 'Shartnomalar bo‘yicha tushum', ifrsRef: 'IFRS 15', bhmsHint: '9010–9050' },
  { code: 'PL_COGS', section: 'PL_EXP', label: 'Sotilgan mahsulot va xizmatlar tannarxi', ifrsRef: 'IAS 2', bhmsHint: '9110–9130' },
  { code: 'PL_OPEX_SELL', section: 'PL_EXP', label: 'Sotish va tarqatish xarajatlari', ifrsRef: 'IAS 1', bhmsHint: '9410' },
  { code: 'PL_OPEX_ADMIN', section: 'PL_EXP', label: 'Ma’muriy va boshqa operatsion xarajatlar', ifrsRef: 'IAS 1', bhmsHint: '9300, 9420–9430' },
  { code: 'PL_ECL_IMPAIR', section: 'PL_EXP', label: 'Kutilayotgan kredit zarari (ECL) va qadrsizlanish', ifrsRef: 'IFRS 9 / IAS 36', bhmsHint: 'Zaxira va NRV tushirish' },
  { code: 'PL_FIN_INC', section: 'PL_INC', label: 'Moliyaviy daromadlar (foiz, kurs foydasi)', ifrsRef: 'IFRS 9 / IAS 21', bhmsHint: '9500' },
  { code: 'PL_FIN_COST', section: 'PL_EXP', label: 'Moliyaviy xarajatlar (kredit va ijara foizi)', ifrsRef: 'IFRS 9 / IFRS 16', bhmsHint: '9600' },
  { code: 'PL_OTHER', section: 'PL_INC', label: 'Boshqa daromadlar va xarajatlar (sof)', ifrsRef: 'IAS 1', bhmsHint: '9700' },
  { code: 'PL_TAX_EXP', section: 'PL_EXP', label: 'Foyda solig‘i xarajati (joriy va kechiktirilgan)', ifrsRef: 'IAS 12', bhmsHint: '9810–9820 ± DTA/DTL' },
  { code: 'OCI_REVAL', section: 'OCI', label: 'Boshqa umumlashgan daromad (OCI — qayta baholash)', ifrsRef: 'IAS 16 / IAS 1', bhmsHint: 'Aktivlarni qayta baholash' },
];

export const IFRS_META_MAP = new Map(IFRS_CATEGORIES.map((c) => [c.code, c]));

export const IFRS_STANDARDS: {
  code: IfrsStandardCode;
  title: string;
  uzbekLawNote: string;
  bhmsDiff: string;
}[] = [
  {
    code: 'IAS 1',
    title: 'Moliyaviy hisobotlarni taqdim etish',
    uzbekLawNote: 'PQ-4611 (24.02.2020) va Vazirlar Mahkamasi qarorlari bo‘yicha yirik soliq to‘lovchilar va aksiyadorlik jamiyatlari uchun majburiy.',
    bhmsDiff: 'BHMS 1-shakl va 2-shakldan farqli o‘laroq, aktivlar joriy/uzoq muddatli ko‘rinishda, foyda esa umumlashgan daromad (OCI) bilan taqdim etiladi.',
  },
  {
    code: 'IAS 2',
    title: 'Tovar-moddiy zaxiralar',
    uzbekLawNote: '4-son BHMS bilan asosiy jihatlari mos (AVECO), ammo NRV (sof sotish qiymati) nazorati qat’iy talab etiladi.',
    bhmsDiff: 'Agar bozor sotish narxi tannarxdan pastga tushsa, zaxira qiymati NRV gacha tushiriladi va zarar P&L da tan olinadi.',
  },
  {
    code: 'IAS 16',
    title: 'Asosiy vositalar',
    uzbekLawNote: '5-son BHMS dan farqli o‘laroq komponentli amortizatsiya, qoldiq qiymatni qayta ko‘rib chiqish va haqqoniy qiymat modeli ruxsat etiladi.',
    bhmsDiff: 'Qayta baholash o‘sishi foydaga emas, xususiy kapital tarkibidagi OCI rezerviga (va IAS 12 bo‘yicha DTL ga) o‘tkaziladi.',
  },
  {
    code: 'IFRS 9',
    title: 'Moliyaviy instrumentlar va ECL',
    uzbekLawNote: 'Debitorlik qarzlari (4010) bo‘yicha kutilayotgan kredit zarari (Expected Credit Loss) zaxirasini oldindan hisoblashni talab qiladi.',
    bhmsDiff: 'BHMS da odatda faqat umidsiz deb topilganda hisobdan chiqarilsa, IFRS 9 da muddati o‘tgan va joriy qarzlar uchun statistik ECL tuziladi.',
  },
  {
    code: 'IFRS 16',
    title: 'Ijara (ROU aktivi va majburiyat)',
    uzbekLawNote: 'O‘zbekistonda ijaraga olingan bino, do‘kon va texnika bo‘yicha BHMS da operatsion xarajat (9410/9420) sifatida yurishda farq qiladi.',
    bhmsDiff: '12 oydan uzun ijaralar balansga Foydalanish huquqi aktivi (ROU) va diskontlangan Ijara majburiyati sifatida kapitalizatsiya qilinadi.',
  },
  {
    code: 'IAS 12',
    title: 'Foyda solig‘i (Kechiktirilgan soliq)',
    uzbekLawNote: 'O‘zbekiston Soliq kodeksi bo‘yicha amaldagi foyda solig‘i bazasi (15%) va MXXS balans qiymati o‘rtasidagi vaqtinchalik farqlar.',
    bhmsDiff: 'BHMS da asosan joriy soliq (6410/9810) aks etsa, MXXS da DTA (aktiv) va DTL (majburiyat) tan olinadi.',
  },
  {
    code: 'IFRS 15',
    title: 'Xaridorlar bilan shartnomalardan tushum',
    uzbekLawNote: 'Tovar/xizmat ustidan nazorat o‘tgan paytda va chegirma/bonuslarni ajratgan holda daromad tan olish.',
    bhmsDiff: 'Bir nechta majburiyatli shartnomalarda tushum alohida bajarilish bosqichlariga taqsimlanadi.',
  },
  {
    code: 'IAS 21',
    title: 'Valyuta kurslari o‘zgarishi ta’siri',
    uzbekLawNote: '22-son BHMS bilan yaqin — monetar moddalarni hisobot sanasidagi Markaziy bank kursi bo‘yicha qayta baholash.',
    bhmsDiff: 'Funksional valyuta va taqdimot valyutasi o‘zgarishida kurs farqlari P&L yoki OCI orqali ajratiladi.',
  },
];

function nextIfrsId(prefix = 'ifrs'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultIfrsCategoryForAccount(accountCode: string): IfrsLineCategory {
  const p2 = accountCode.slice(0, 2);
  if (accountCode === '0190' || accountCode === '0310') return 'NCA_ROU';
  if (['01', '02', '07'].includes(p2) || accountCode === '0810' || accountCode === '0820') return 'NCA_PPE';
  if (['04', '05'].includes(p2) || accountCode === '0830') return 'NCA_INTANGIBLE';
  if (accountCode === '0950') return 'NCA_DTA';
  if (['06', '08', '09'].includes(p2)) return 'NCA_INVEST';
  if (['10', '15', '16', '20', '21', '23', '25', '28', '29'].includes(p2)) return 'CA_INVENTORY';
  if (['40', '41', '42', '43', '44', '45', '46', '47', '48', '49'].includes(p2)) return 'CA_RECEIVABLES';
  if (['50', '51', '52', '55', '56', '57'].includes(p2)) return 'CA_CASH';
  if (['83', '84'].includes(p2)) return 'EQ_CAPITAL';
  if (['85', '86'].includes(p2)) return 'EQ_RESERVES';
  if (['87', '88', '89', '99'].includes(p2)) return 'EQ_RETAINED';
  if (accountCode === '7240') return 'NCL_DTL';
  if (p2 === '79') return 'NCL_LEASE';
  if (['70', '71', '72', '73', '74', '75', '76', '77', '78'].includes(p2)) return 'NCL_DEBT';
  if (p2 === '64') return 'CL_TAX';
  if (p2 === '68') return 'CL_SHORT_DEBT';
  if (['60', '61', '62', '63', '65', '66', '67', '69'].includes(p2)) return 'CL_PAYABLES';
  if (p2 === '90') return 'PL_REVENUE';
  if (p2 === '91') return 'PL_COGS';
  if (accountCode === '9410') return 'PL_OPEX_SELL';
  if (['93', '94'].includes(p2)) return 'PL_OPEX_ADMIN';
  if (p2 === '95') return 'PL_FIN_INC';
  if (p2 === '96') return 'PL_FIN_COST';
  if (p2 === '97') return 'PL_OTHER';
  if (p2 === '98') return 'PL_TAX_EXP';
  return 'PL_OPEX_ADMIN';
}

export function resolveIfrsCategory(state: LedgerState, accountCode: string): IfrsLineCategory {
  return state.ifrsOverrides?.[accountCode] ?? defaultIfrsCategoryForAccount(accountCode);
}

export function validateAndCreateIfrsAdjustment(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    standard: IfrsStandardCode;
    title: string;
    rationale: string;
    source?: IfrsAdjustment['source'];
    lines: IfrsAdjustmentLine[];
  },
): { nextState: LedgerState; adjustment: IfrsAdjustment } {
  const date = nasDate(input.date);
  const document = input.document.trim();
  const title = input.title.trim();
  if (!document) fail('IFRS_DOCUMENT', 'MXXS tuzatish hujjat raqami kiritilishi shart');
  if (!title) fail('IFRS_TITLE', 'MXXS tuzatish sarlavhasi kiritilishi shart');
  if (!Array.isArray(input.lines) || input.lines.length < 2) {
    fail('IFRS_LINES', 'MXXS tuzatishi kamida 2 ta balanslangan satrdan iborat bo‘lishi kerak');
  }

  let totalDr = 0n;
  let totalCr = 0n;
  const cleanLines: IfrsAdjustmentLine[] = input.lines.map((l) => {
    if (!IFRS_META_MAP.has(l.category)) {
      fail('IFRS_CATEGORY', `Noto‘g‘ri MXXS moddasi: ${l.category}`);
    }
    const dr = minor(l.debit || '0');
    const cr = minor(l.credit || '0');
    if (dr < 0n || cr < 0n || (dr > 0n && cr > 0n) || (dr === 0n && cr === 0n)) {
      fail('IFRS_LINE_AMOUNT', 'Har bir MXXS satrda faqat Debet yoki faqat Kredit musbat summa bo‘lishi kerak');
    }
    totalDr += dr;
    totalCr += cr;
    return {
      category: l.category,
      debit: decimalText(dr),
      credit: decimalText(cr),
      note: l.note?.trim() || undefined,
    };
  });

  if (totalDr <= 0n || totalDr !== totalCr) {
    fail(
      'IFRS_UNBALANCED',
      `MXXS tuzatish muvozanatsiz: Debet (${decimalText(totalDr)}) ≠ Kredit (${decimalText(totalCr)})`,
    );
  }

  const next = cloneState(state);
  const list = [...(next.ifrsAdjustments ?? [])];
  const adjustment: IfrsAdjustment = {
    id: nextIfrsId('ifrs'),
    date,
    document,
    standard: input.standard,
    title,
    rationale: input.rationale.trim() || `${input.standard} talabi asosida tuzatish`,
    isActive: true,
    source: input.source ?? 'MANUAL',
    lines: cleanLines,
    createdAt: new Date().toISOString(),
  };
  list.unshift(adjustment);
  next.ifrsAdjustments = list;
  next.activity.unshift({
    id: nextIfrsId('act'),
    timestamp: adjustment.createdAt,
    actor: 'Bosh buxgalter',
    action: 'CREATE',
    entityType: 'ifrs',
    entityId: adjustment.id,
    documentRef: adjustment.document,
    summary: `MXXS (${adjustment.standard}) tuzatishi qo‘shildi: ${adjustment.title} (${decimalText(totalDr)} so‘m)`,
  });
  return { nextState: next, adjustment };
}

export function toggleIfrsAdjustment(state: LedgerState, adjustmentId: string): LedgerState {
  const next = cloneState(state);
  const list = [...(next.ifrsAdjustments ?? [])];
  const idx = list.findIndex((a) => a.id === adjustmentId);
  if (idx < 0) fail('IFRS_NOT_FOUND', 'MXXS tuzatishi topilmadi');
  list[idx] = { ...list[idx], isActive: !list[idx].isActive };
  next.ifrsAdjustments = list;
  next.activity.unshift({
    id: nextIfrsId('act'),
    timestamp: new Date().toISOString(),
    actor: 'Bosh buxgalter',
    action: 'UPDATE',
    entityType: 'ifrs',
    entityId: adjustmentId,
    documentRef: list[idx].document,
    summary: `MXXS tuzatish holati o‘zgartirildi: ${list[idx].isActive ? 'Faol' : 'O‘chirilgan'}`,
  });
  return next;
}

export function deleteIfrsAdjustment(state: LedgerState, adjustmentId: string): LedgerState {
  const next = cloneState(state);
  const existing = (next.ifrsAdjustments ?? []).find((a) => a.id === adjustmentId);
  if (!existing) fail('IFRS_NOT_FOUND', 'MXXS tuzatishi topilmadi');
  next.ifrsAdjustments = (next.ifrsAdjustments ?? []).filter((a) => a.id !== adjustmentId);
  next.activity.unshift({
    id: nextIfrsId('act'),
    timestamp: new Date().toISOString(),
    actor: 'Bosh buxgalter',
    action: 'REVERSE',
    entityType: 'ifrs',
    entityId: adjustmentId,
    documentRef: existing.document,
    summary: `MXXS tuzatishi o‘chirildi: ${existing.title}`,
  });
  return next;
}

export function updateIfrsAccountOverride(
  state: LedgerState,
  accountCode: string,
  category: IfrsLineCategory | 'DEFAULT',
): LedgerState {
  const next = cloneState(state);
  const overrides = { ...(next.ifrsOverrides ?? {}) };
  if (category === 'DEFAULT') {
    delete overrides[accountCode];
  } else {
    overrides[accountCode] = category;
  }
  next.ifrsOverrides = overrides;
  next.activity.unshift({
    id: nextIfrsId('act'),
    timestamp: new Date().toISOString(),
    actor: 'Bosh buxgalter',
    action: 'UPDATE',
    entityType: 'ifrs',
    entityId: accountCode,
    documentRef: `MAP-${accountCode}`,
    summary:
      category === 'DEFAULT'
        ? `${accountCode} hisobi standart MXXS mappingiga qaytarildi`
        : `${accountCode} hisobi ${category} moddasiga bog‘landi`,
  });
  return next;
}

export interface Ifrs16ScheduleResult {
  presentValueMinor: string;
  monthlyInterestMinor: string;
  monthlyPrincipalMinor: string;
  monthlyDepreciationMinor: string;
  shortTermLeaseMinor: string;
  longTermLeaseMinor: string;
  totalNominalPaymentsMinor: string;
}

/**
 * Computes exact IFRS 16 Right-of-Use Asset and Lease Liability Present Value using ordinary annuity formula.
 */
export function calculateIfrs16LeaseSchedule(input: {
  monthlyPayment: string;
  annualDiscountPct: string;
  termMonths: number;
}): Ifrs16ScheduleResult {
  const pmtMinor = minor(input.monthlyPayment);
  if (pmtMinor <= 0n) fail('IFRS16_PAYMENT', 'Oylik ijara to‘lovi musbat bo‘lishi shart');
  const n = Math.trunc(input.termMonths);
  if (!Number.isFinite(n) || n < 1 || n > 360) {
    fail('IFRS16_TERM', 'Ijara muddati 1 dan 360 oygacha bo‘lishi kerak');
  }
  const annualRate = Number(input.annualDiscountPct);
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) {
    fail('IFRS16_RATE', 'Yillik diskont stavkasi 0% dan 100% gacha bo‘lishi kerak');
  }

  const pmtNum = Number(pmtMinor);
  const r = annualRate / 100 / 12;
  const pvRaw = r === 0 ? pmtNum * n : pmtNum * ((1 - Math.pow(1 + r, -n)) / r);
  const pvMinor = BigInt(Math.round(pvRaw));
  const firstInterestMinor = BigInt(Math.round(Number(pvMinor) * r));
  const firstPrincipalMinor = pmtMinor > firstInterestMinor ? pmtMinor - firstInterestMinor : 0n;
  const monthlyDepMinor = roundRatio(pvMinor, BigInt(n));

  // Next 12 months principal portion approximates current lease liability (CL_SHORT_DEBT)
  let rem = Number(pvMinor);
  let shortTermSum = 0;
  const curMonths = Math.min(12, n);
  for (let m = 0; m < curMonths; m++) {
    const intr = rem * r;
    const princ = Math.max(0, Math.min(rem, pmtNum - intr));
    shortTermSum += princ;
    rem -= princ;
  }
  const shortTermMinor = BigInt(Math.round(shortTermSum));
  const longTermMinor = pvMinor > shortTermMinor ? pvMinor - shortTermMinor : 0n;

  return {
    presentValueMinor: decimalText(pvMinor),
    monthlyInterestMinor: decimalText(firstInterestMinor),
    monthlyPrincipalMinor: decimalText(firstPrincipalMinor),
    monthlyDepreciationMinor: decimalText(monthlyDepMinor),
    shortTermLeaseMinor: decimalText(shortTermMinor),
    longTermLeaseMinor: decimalText(longTermMinor),
    totalNominalPaymentsMinor: decimalText(pmtMinor * BigInt(n)),
  };
}

export interface IfrsSuggestion {
  key: string;
  standard: IfrsStandardCode;
  document: string;
  title: string;
  rationale: string;
  impactAmountMinor: string;
  alreadyApplied: boolean;
  lines: IfrsAdjustmentLine[];
}

export function suggestIfrsAdjustmentsFromLedger(state: LedgerState, asOfDate: string): IfrsSuggestion[] {
  nasDate(asOfDate);
  const existingDocs = new Set((state.ifrsAdjustments ?? []).map((a) => a.document));
  const suggestions: IfrsSuggestion[] = [];

  // 1. IFRS 9 Expected Credit Loss (ECL) on open trade receivables + IAS 12 DTA (15%)
  let currentRec = 0n;
  let overdueRec = 0n;
  for (const d of state.debts) {
    if (d.type !== 'RECEIVABLE' || d.status === 'PAID') continue;
    const rem = minor(d.remainingMinor);
    if (rem <= 0n) continue;
    if (d.dueDate && d.dueDate < asOfDate) {
      overdueRec += rem;
    } else {
      currentRec += rem;
    }
  }
  const eclMinor = roundRatio(currentRec * 2n, 100n) + roundRatio(overdueRec * 10n, 100n);
  if (eclMinor > 0n) {
    const dtaMinor = roundRatio(eclMinor * 15n, 100n);
    const lines: IfrsAdjustmentLine[] = [
      { category: 'PL_ECL_IMPAIR', debit: decimalText(eclMinor), credit: '0.00', note: 'IFRS 9 ECL zaxirasi' },
      { category: 'CA_RECEIVABLES', debit: '0.00', credit: decimalText(eclMinor), note: '4010 sof qiymatini kamaytirish' },
    ];
    if (dtaMinor > 0n) {
      lines.push(
        { category: 'NCA_DTA', debit: decimalText(dtaMinor), credit: '0.00', note: 'IAS 12 (15% DTA)' },
        { category: 'PL_TAX_EXP', debit: '0.00', credit: decimalText(dtaMinor), note: 'Kechiktirilgan soliq foydasi' },
      );
    }
    const doc = 'MXXS-ECL-01';
    suggestions.push({
      key: 'ecl-receivables',
      standard: 'IFRS 9',
      document: doc,
      title: 'Debitorlik qarzlari bo‘yicha kutilayotgan kredit zarari (ECL)',
      rationale: `Joriy (${decimalText(currentRec)}) qarzga 2% va muddati o‘tgan (${decimalText(overdueRec)}) qarzga 10% ECL + 15% DTA (IAS 12).`,
      impactAmountMinor: decimalText(eclMinor),
      alreadyApplied: existingDocs.has(doc),
      lines,
    });
  }

  // 2. IAS 2 Net Realizable Value (NRV) check across stocks
  const prodMap = new Map(state.products.map((p) => [p.id, p]));
  let nrvLoss = 0n;
  for (const s of state.stocks) {
    const q = qty6(s.quantity);
    if (q <= 0n) continue;
    const prod = prodMap.get(s.productId);
    if (!prod || !['2810', '2910'].includes(prod.inventoryAccount)) continue;
    const val = minor(s.valueMinor);
    const estSaleVal = roundRatio(q * minor(prod.salePriceMinor), 1_000_000n);
    if (val > estSaleVal) {
      nrvLoss += val - estSaleVal;
    }
  }
  if (nrvLoss > 0n) {
    const dtaMinor = roundRatio(nrvLoss * 15n, 100n);
    const lines: IfrsAdjustmentLine[] = [
      { category: 'PL_ECL_IMPAIR', debit: decimalText(nrvLoss), credit: '0.00', note: 'IAS 2 NRV tushirish' },
      { category: 'CA_INVENTORY', debit: '0.00', credit: decimalText(nrvLoss), note: 'Zaxira qiymatini NRV gacha tushirish' },
    ];
    if (dtaMinor > 0n) {
      lines.push(
        { category: 'NCA_DTA', debit: decimalText(dtaMinor), credit: '0.00', note: 'IAS 12 (15% DTA)' },
        { category: 'PL_TAX_EXP', debit: '0.00', credit: decimalText(dtaMinor), note: 'Kechiktirilgan soliq foydasi' },
      );
    }
    const doc = 'MXXS-NRV-01';
    suggestions.push({
      key: 'ias2-nrv',
      standard: 'IAS 2',
      document: doc,
      title: 'Zaxiralarni sof sotish qiymatigacha (NRV) qadrsizlantirish',
      rationale: 'Ombordagi tayyor mahsulot/tovar tannarxi joriy sotuv narxidan yuqori qoldiqlar uchun.',
      impactAmountMinor: decimalText(nrvLoss),
      alreadyApplied: existingDocs.has(doc),
      lines,
    });
  }

  // 3. IAS 16 Fixed Asset Fair Value Revaluation (10% uplift -> 85% OCI + 15% DTL)
  let ppeNet = 0n;
  for (const fa of state.fixedAssets) {
    if (!fa.isActive) continue;
    const res = minor(fa.initialCostMinor) - minor(fa.accumulatedDepMinor);
    if (res > 0n) ppeNet += res;
  }
  if (ppeNet > 0n) {
    const uplift = roundRatio(ppeNet * 10n, 100n);
    const dtl = roundRatio(uplift * 15n, 100n);
    const ociNet = uplift - dtl;
    const doc = 'MXXS-REVAL-01';
    suggestions.push({
      key: 'ias16-reval',
      standard: 'IAS 16',
      document: doc,
      title: 'Asosiy vositalarni haqqoniy qiymatda qayta baholash (+10%)',
      rationale: `Qoldiq qiymati ${decimalText(ppeNet)} so‘m asosiy vositalarni +10% qayta baholash: 85% OCI rezervi va 15% DTL (IAS 12).`,
      impactAmountMinor: decimalText(uplift),
      alreadyApplied: existingDocs.has(doc),
      lines: [
        { category: 'NCA_PPE', debit: decimalText(uplift), credit: '0.00', note: 'IAS 16 haqqoniy qiymat o‘sishi' },
        { category: 'OCI_REVAL', debit: '0.00', credit: decimalText(ociNet), note: 'Qayta baholash rezervi (OCI)' },
        { category: 'NCL_DTL', debit: '0.00', credit: decimalText(dtl), note: 'IAS 12 (15% DTL)' },
      ],
    });
  }

  return suggestions;
}

export interface IfrsStatementRow {
  category: IfrsLineCategory;
  section: IfrsCategoryMeta['section'];
  label: string;
  ifrsRef: string;
  bhmsMinor: string;
  adjustmentMinor: string;
  ifrsMinor: string;
}

export interface IfrsBridgeItem {
  id: string;
  document: string;
  standard: IfrsStandardCode;
  title: string;
  equityDeltaMinor: string;
  profitDeltaMinor: string;
}

export interface IfrsAccountMappingRow {
  code: string;
  name: string;
  bhmsBalanceMinor: string;
  category: IfrsLineCategory;
  categoryLabel: string;
  isOverridden: boolean;
}

export interface IfrsStatementsReport {
  from: string;
  to: string;
  activeAdjustmentsCount: number;
  assetsRows: IfrsStatementRow[];
  equityLiabRows: IfrsStatementRow[];
  pnlRows: IfrsStatementRow[];
  bhmsAssetsTotal: string;
  ifrsAssetsTotal: string;
  bhmsEquityTotal: string;
  ifrsEquityTotal: string;
  bhmsLiabilitiesTotal: string;
  ifrsLiabilitiesTotal: string;
  bhmsNetProfit: string;
  ifrsNetProfit: string;
  ifrsOciTotal: string;
  ifrsTotalComprehensiveIncome: string;
  balanceMatched: boolean;
  bridge: IfrsBridgeItem[];
  mappings: IfrsAccountMappingRow[];
}

export function computeIfrsStatements(state: LedgerState, from: string, to: string): IfrsStatementsReport {
  nasDate(from);
  nasDate(to);

  // 1. Collect signed BHMS balances up to `to`, plus period P&L balances in [from, to]
  const bsAccSigned = new Map<string, bigint>();
  const plAccSigned = new Map<string, bigint>();

  for (const e of state.entries) {
    if (e.date > to) continue;
    const inPeriod = e.date >= from && e.date <= to && e.kind !== 'CLOSING';
    for (const l of e.lines) {
      const s = minor(l.debit) - minor(l.credit);
      bsAccSigned.set(l.account, (bsAccSigned.get(l.account) ?? 0n) + s);
      if (inPeriod) {
        plAccSigned.set(l.account, (plAccSigned.get(l.account) ?? 0n) + s);
      }
    }
  }

  // 2. Map BHMS account balances into IFRS categories
  const bhmsCatBsSigned = new Map<IfrsLineCategory, bigint>();
  const bhmsCatPlSigned = new Map<IfrsLineCategory, bigint>();

  for (const [accCode, signed] of bsAccSigned.entries()) {
    if (signed === 0n) continue;
    const cat = resolveIfrsCategory(state, accCode);
    const meta = IFRS_META_MAP.get(cat);
    // Unclosed 9xxx P&L accounts roll into EQ_RETAINED on Balance Sheet, matching BHMS
    const targetBsCat: IfrsLineCategory =
      meta && (meta.section === 'PL_INC' || meta.section === 'PL_EXP')
        ? 'EQ_RETAINED'
        : meta && meta.section === 'OCI'
          ? 'EQ_RESERVES'
          : cat;
    bhmsCatBsSigned.set(targetBsCat, (bhmsCatBsSigned.get(targetBsCat) ?? 0n) + signed);
  }

  for (const [accCode, signed] of plAccSigned.entries()) {
    if (signed === 0n) continue;
    const cat = resolveIfrsCategory(state, accCode);
    const meta = IFRS_META_MAP.get(cat);
    if (meta && (meta.section === 'PL_INC' || meta.section === 'PL_EXP' || meta.section === 'OCI')) {
      bhmsCatPlSigned.set(cat, (bhmsCatPlSigned.get(cat) ?? 0n) + signed);
    }
  }

  // 3. Apply active IFRS adjustments
  const adjCatBsSigned = new Map<IfrsLineCategory, bigint>();
  const adjCatPlSigned = new Map<IfrsLineCategory, bigint>();
  const bridge: IfrsBridgeItem[] = [];
  let activeCount = 0;

  for (const adj of state.ifrsAdjustments ?? []) {
    if (!adj.isActive || adj.date > to) continue;
    activeCount++;
    const inPeriod = adj.date >= from && adj.date <= to;
    let eqDeltaSigned = 0n;
    let plDeltaSigned = 0n;

    for (const l of adj.lines) {
      const s = minor(l.debit) - minor(l.credit);
      const meta = IFRS_META_MAP.get(l.category);
      const targetBsCat: IfrsLineCategory =
        meta && (meta.section === 'PL_INC' || meta.section === 'PL_EXP')
          ? 'EQ_RETAINED'
          : meta && meta.section === 'OCI'
            ? 'EQ_RESERVES'
            : l.category;

      adjCatBsSigned.set(targetBsCat, (adjCatBsSigned.get(targetBsCat) ?? 0n) + s);

      if (targetBsCat === 'EQ_CAPITAL' || targetBsCat === 'EQ_RESERVES' || targetBsCat === 'EQ_RETAINED') {
        eqDeltaSigned += s;
      }

      if (inPeriod && meta && (meta.section === 'PL_INC' || meta.section === 'PL_EXP' || meta.section === 'OCI')) {
        adjCatPlSigned.set(l.category, (adjCatPlSigned.get(l.category) ?? 0n) + s);
        if (meta.section !== 'OCI') {
          plDeltaSigned += s;
        }
      }
    }

    bridge.push({
      id: adj.id,
      document: adj.document,
      standard: adj.standard,
      title: adj.title,
      // Credit-normal equity/profit means negative signed increases value
      equityDeltaMinor: decimalText(-eqDeltaSigned),
      profitDeltaMinor: decimalText(-plDeltaSigned),
    });
  }

  // 4. Assemble Balance Sheet & P&L rows with signed -> display conversion
  const buildRow = (meta: IfrsCategoryMeta, isPeriod: boolean): IfrsStatementRow => {
    const bMap = isPeriod ? bhmsCatPlSigned : bhmsCatBsSigned;
    const aMap = isPeriod ? adjCatPlSigned : adjCatBsSigned;
    const bSigned = bMap.get(meta.code) ?? 0n;
    const aSigned = aMap.get(meta.code) ?? 0n;
    // Assets (NCA, CA) and Expenses (PL_EXP) are debit-normal (+); Equity, Liabilities, Income, OCI are credit-normal (-)
    const sign = meta.section === 'NCA' || meta.section === 'CA' || meta.section === 'PL_EXP' ? 1n : -1n;
    return {
      category: meta.code,
      section: meta.section,
      label: meta.label,
      ifrsRef: meta.ifrsRef,
      bhmsMinor: decimalText(bSigned * sign),
      adjustmentMinor: decimalText(aSigned * sign),
      ifrsMinor: decimalText((bSigned + aSigned) * sign),
    };
  };

  const assetsRows = IFRS_CATEGORIES.filter((c) => c.section === 'NCA' || c.section === 'CA').map((c) =>
    buildRow(c, false),
  );
  const equityLiabRows = IFRS_CATEGORIES.filter((c) => ['EQ', 'NCL', 'CL'].includes(c.section)).map((c) =>
    buildRow(c, false),
  );
  const pnlRows = IFRS_CATEGORIES.filter((c) => ['PL_INC', 'PL_EXP', 'OCI'].includes(c.section)).map((c) =>
    buildRow(c, true),
  );

  const sumMinor = (rows: IfrsStatementRow[], field: 'bhmsMinor' | 'ifrsMinor', pred?: (r: IfrsStatementRow) => boolean) =>
    rows.reduce((acc, r) => (pred && !pred(r) ? acc : acc + minor(r[field], true)), 0n);

  const bhmsAssets = sumMinor(assetsRows, 'bhmsMinor');
  const ifrsAssets = sumMinor(assetsRows, 'ifrsMinor');
  const bhmsEq = sumMinor(equityLiabRows, 'bhmsMinor', (r) => r.section === 'EQ');
  const ifrsEq = sumMinor(equityLiabRows, 'ifrsMinor', (r) => r.section === 'EQ');
  const bhmsLiab = sumMinor(equityLiabRows, 'bhmsMinor', (r) => r.section === 'NCL' || r.section === 'CL');
  const ifrsLiab = sumMinor(equityLiabRows, 'ifrsMinor', (r) => r.section === 'NCL' || r.section === 'CL');

  const netProfitFromRows = (field: 'bhmsMinor' | 'ifrsMinor') =>
    pnlRows.reduce((acc, r) => {
      if (r.section === 'PL_INC') return acc + minor(r[field], true);
      if (r.section === 'PL_EXP') return acc - minor(r[field], true);
      return acc;
    }, 0n);

  const bhmsNet = netProfitFromRows('bhmsMinor');
  const ifrsNet = netProfitFromRows('ifrsMinor');
  const ifrsOci = sumMinor(pnlRows, 'ifrsMinor', (r) => r.section === 'OCI');

  // 5. Build active account mapping table
  const allAccounts = listAccountsAt(to, true);
  const mappings: IfrsAccountMappingRow[] = allAccounts.map((acc) => {
    const cat = resolveIfrsCategory(state, acc.code);
    const meta = IFRS_META_MAP.get(cat);
    const bal = bsAccSigned.get(acc.code) ?? 0n;
    return {
      code: acc.code,
      name: acc.name,
      bhmsBalanceMinor: decimalText(bal),
      category: cat,
      categoryLabel: meta ? `${meta.ifrsRef} · ${meta.label}` : cat,
      isOverridden: Boolean(state.ifrsOverrides?.[acc.code]),
    };
  });

  return {
    from,
    to,
    activeAdjustmentsCount: activeCount,
    assetsRows,
    equityLiabRows,
    pnlRows,
    bhmsAssetsTotal: decimalText(bhmsAssets),
    ifrsAssetsTotal: decimalText(ifrsAssets),
    bhmsEquityTotal: decimalText(bhmsEq),
    ifrsEquityTotal: decimalText(ifrsEq),
    bhmsLiabilitiesTotal: decimalText(bhmsLiab),
    ifrsLiabilitiesTotal: decimalText(ifrsLiab),
    bhmsNetProfit: decimalText(bhmsNet),
    ifrsNetProfit: decimalText(ifrsNet),
    ifrsOciTotal: decimalText(ifrsOci),
    ifrsTotalComprehensiveIncome: decimalText(ifrsNet + ifrsOci),
    balanceMatched: ifrsAssets === ifrsEq + ifrsLiab,
    bridge,
    mappings,
  };
}
