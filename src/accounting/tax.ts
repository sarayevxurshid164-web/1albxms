import { TaxPolicy, TaxType } from './types';
import { fail, minor, nasDate, roundRatio, scaled } from './math';

export interface TaxLawRule {
  taxType: TaxType;
  codeName: string;
  objectDesc: string;
  baseDesc: string;
  rateLabel: string;
  accounts: { expenseOrAsset: string; liability: string; advance: string };
  privilegeSummary: string;
  effectiveNote: string;
}

/**
 * Date-versioned Uzbekistan Tax Code reference policies (2019 -> 2026+).
 * Ensures historical postings use historical rates without corrupting current filings.
 */
export const DEFAULT_TAX_POLICIES: TaxPolicy[] = [
  {
    id: 'pol-2019',
    effectiveFrom: '2019-01-01',
    regime: 'VAT_PROFIT',
    vatRegistered: true,
    vatRate: '20',
    profitRate: '12',
    turnoverRate: '4',
    pitRate: '12',
    socialRate: '12',
    propertyRate: '2',
    inpsRate: '0.1',
    privilegeNote: '2019-yil tahriri (QQS 20%, Foyda 12%)',
  },
  {
    id: 'pol-2020',
    effectiveFrom: '2019-10-01',
    regime: 'VAT_PROFIT',
    vatRegistered: true,
    vatRate: '15',
    profitRate: '15',
    turnoverRate: '4',
    pitRate: '12',
    socialRate: '12',
    propertyRate: '2',
    inpsRate: '0.1',
    privilegeNote: '2019-oktyabr – 2022 tahriri (QQS 15%, Foyda 15%)',
  },
  {
    id: 'pol-2023',
    effectiveFrom: '2023-01-01',
    regime: 'VAT_PROFIT',
    vatRegistered: true,
    vatRate: '12',
    profitRate: '15',
    turnoverRate: '4',
    pitRate: '12',
    socialRate: '12',
    propertyRate: '1.5',
    inpsRate: '0.1',
    privilegeNote: 'Amaldagi Soliq kodeksi (QQS 12%, Foyda 15%, JShODS 12%, Ijtimoiy 12%, Mol-mulk 1.5%)',
  },
];

export function policyAt(policies: TaxPolicy[], date: string): TaxPolicy {
  nasDate(date);
  const sorted = [...policies].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let chosen: TaxPolicy | undefined;
  for (const p of sorted) {
    if (p.effectiveFrom <= date) chosen = p;
  }
  if (!chosen) {
    fail('NAS_POLICY', `${date} sanasi uchun soliq siyosati topilmadi`);
  }
  return chosen;
}

export const TAX_LAW_METADATA: Record<TaxType, TaxLawRule> = {
  VAT: {
    taxType: 'VAT',
    codeName: 'Qo‘shilgan qiymat solig‘i (QQS)',
    objectDesc: 'O‘zbekiston hududida tovarlar (ishlar, xizmatlar) realizatsiyasi aylanmasi va import',
    baseDesc: 'Realizatsiya qiymati (QQSsiz) yoki import bojxona qiymati',
    rateLabel: '12% (2023-yildan), Eksport 0%, Ozod',
    accounts: { expenseOrAsset: '9010 / 1010', liability: '6410', advance: '4410' },
    privilegeSummary: 'SK 243–246-moddalar: tibbiyot, ta’lim, eksport (0%) va qonunchilikdagi imtiyozlar',
    effectiveNote: '2023-01-01 dan 12% (2019–2022 yillarda 15%–20%)',
  },
  PROFIT: {
    taxType: 'PROFIT',
    codeName: 'Yuridik shaxslardan olinadigan foyda solig‘i',
    objectDesc: 'Korxonaning soliq davrida olgan soliq solinadigan foydasi',
    baseDesc: 'Jami daromad − Chegiriladigan xarajatlar (SK 305–317-moddalar)',
    rateLabel: '15% bazaviy (bank/tsement/mobil 20%, dividend 5%)',
    accounts: { expenseOrAsset: '9810', liability: '6410', advance: '4410' },
    privilegeSummary: 'Eksport qismiga, IT-park rezidentlariga, qayta tiklanuvchi energiyaga nol/pasaytirilgan stavka',
    effectiveNote: 'Amaldagi bazaviy stavka 15%',
  },
  TURNOVER: {
    taxType: 'TURNOVER',
    codeName: 'Aylanmadan olinadigan soliq (AOS)',
    objectDesc: 'Soddalashtirilgan tartibdagi soliq to‘lovchining jami daromadi',
    baseDesc: 'Tovar/xizmat realizatsiyasi va boshqa operatsion daromadlar (SK 463-modda)',
    rateLabel: '4% bazaviy (ayrim hudud/chakana turlarda 1%–2%)',
    accounts: { expenseOrAsset: '9820', liability: '6410', advance: '4410' },
    privilegeSummary: 'Yillik aylanmasi qonuniy chegaradan oshmagan kichik korxonalar uchun',
    effectiveNote: 'Moliyaviy natijada 260-satr (9820) orqali aks ettiriladi',
  },
  PIT: {
    taxType: 'PIT',
    codeName: 'Jismoniy shaxslardan olinadigan daromad solig‘i (JShODS)',
    objectDesc: 'Xodimlarning mehnatga haq to‘lash va mulkiy daromadlari',
    baseDesc: 'Hisoblangan daromad − SK 378-modda bo‘yicha imtiyozli chegirmalar',
    rateLabel: '12% (dividendlar 5%, norezidentlar 20%)',
    accounts: { expenseOrAsset: '6710 (ushlanma)', liability: '6410', advance: '4410' },
    privilegeSummary: 'SK 378, 380-moddalar: bolalar ta’limi, ipoteka, moddiy yordam (yillik me’yor doirasida)',
    effectiveNote: 'Shu jumladan 0.1% ShJBPH (INPS) JShODS hisobidan o‘tkaziladi',
  },
  SOCIAL: {
    taxType: 'SOCIAL',
    codeName: 'Ijtimoiy soliq',
    objectDesc: 'Ish beruvchining mehnatga haq to‘lash fondi (SK 403-modda)',
    baseDesc: 'Xodimlarga hisoblangan mehnat haqi summasi',
    rateLabel: '12% umumiy korxonalar (25% budjet tashkilotlari)',
    accounts: { expenseOrAsset: '2010 / 2510 / 9410 / 9420', liability: '6520', advance: '4410' },
    privilegeSummary: 'Nogironligi bo‘lgan shaxslar va ayrim yosh toifalarida pasaytirilgan stavka imtiyozlari',
    effectiveNote: '6520 hisobvarag‘ida alohida hisobga olinadi',
  },
  PROPERTY: {
    taxType: 'PROPERTY',
    codeName: 'Yuridik shaxslarning mol-mulkiga solinadigan soliq',
    objectDesc: 'Ko‘chmas mulk va balansdagi asosiy vositalar (SK 411-modda)',
    baseDesc: 'Ko‘chmas mulkning o‘rtacha yillik qoldiq qiymati (eng kam qiymat me’yoridan kam bo‘lmagan)',
    rateLabel: '1.5% yillik',
    accounts: { expenseOrAsset: '9430 / 2510', liability: '6410', advance: '4410' },
    privilegeSummary: 'Yangi texnologik uskunalar va ijtimoiy obyektlar uchun imtiyozlar (SK 414-modda)',
    effectiveNote: 'Oylik 1/12 joriy bo‘nak to‘lovlari shaklida hisoblanadi',
  },
  LAND: {
    taxType: 'LAND',
    codeName: 'Yuridik shaxslardan olinadigan yer solig‘i',
    objectDesc: 'Mulk, egalik yoki foydalanish huquqidagi yer uchastkalari',
    baseDesc: 'Yer uchastkasi maydoni (gektar / kv.m) va hududiy koeffitsiyent',
    rateLabel: 'Hudud va toifa bo‘yicha qat’iy stavka (bazaviy stavka × koeffitsiyent)',
    accounts: { expenseOrAsset: '9430 / 2510', liability: '6410', advance: '4410' },
    privilegeSummary: 'SK 428-modda: qishloq xo‘jaligi va ekologik imtiyozlar',
    effectiveNote: 'Soliq bazasidan kelib chiqib oylik/choraklik taqsimlanadi',
  },
  OTHER: {
    taxType: 'OTHER',
    codeName: 'Boshqa soliq va majburiy to‘lovlar (Suv, Aksiz va b.)',
    objectDesc: 'Suv resurslari, yer qa’ri yoki aksiz solinadigan operatsiyalar',
    baseDesc: 'Foydalanilgan hajm yoki sotuv summasi',
    rateLabel: 'Qonunchilikdagi stavka',
    accounts: { expenseOrAsset: '9430 / 2010', liability: '6410', advance: '4410' },
    privilegeSummary: 'Soliq kodeksining tegishli bo‘limlari bo‘yicha',
    effectiveNote: 'Sanaga bog‘langan me’yor bilan hisoblanadi',
  },
};

export interface TaxCalculationInput {
  taxType: TaxType;
  date: string;
  baseMinor: string;
  privilegeDeductionMinor?: string;
  customRatePct?: string; // optional reduced rate / regional rate / property 1/12th
  monthlyInstallment?: boolean; // e.g., property 1/12th per month
}

export interface TaxCalculationResult {
  taxType: TaxType;
  policyDate: string;
  objectDesc: string;
  baseMinor: string;
  privilegeMinor: string;
  taxableBaseMinor: string;
  ratePct: string;
  taxAmountMinor: string;
  formulaText: string;
  debitAccount: string;
  creditAccount: string;
}

export function calculateTaxAmount(
  policies: TaxPolicy[],
  input: TaxCalculationInput,
): TaxCalculationResult {
  const p = policyAt(policies, input.date);
  const meta = TAX_LAW_METADATA[input.taxType];
  const base = minor(input.baseMinor);
  const priv = minor(input.privilegeDeductionMinor ?? '0');
  if (priv > base) {
    fail('NAS_TAX_PRIVILEGE', 'Soliq imtiyozi soliq bazasidan katta bo‘lishi mumkin emas');
  }
  const taxable = base - priv;

  let ratePct = input.customRatePct?.trim() || '0';
  if (!input.customRatePct?.trim()) {
    switch (input.taxType) {
      case 'VAT':
        ratePct = p.vatRate;
        break;
      case 'PROFIT':
        ratePct = p.profitRate;
        break;
      case 'TURNOVER':
        ratePct = p.turnoverRate;
        break;
      case 'PIT':
        ratePct = p.pitRate;
        break;
      case 'SOCIAL':
        ratePct = p.socialRate;
        break;
      case 'PROPERTY':
        ratePct = p.propertyRate;
        break;
      default:
        ratePct = '0';
    }
  }

  const rateScaled = scaled(ratePct, 4);
  let taxMinor = roundRatio(taxable * rateScaled, 1_000_000n);
  let formulaNote = `(${taxable / 100n} so‘m × ${ratePct}%)`;

  if (input.taxType === 'PROPERTY' && input.monthlyInstallment) {
    taxMinor = roundRatio(taxMinor, 12n);
    formulaNote = `(${taxable / 100n} so‘m × ${ratePct}%) / 12 oy`;
  }

  const debitAccount =
    input.taxType === 'PROFIT'
      ? '9810'
      : input.taxType === 'TURNOVER'
        ? '9820'
        : input.taxType === 'PIT'
          ? '6710'
          : input.taxType === 'SOCIAL'
            ? '9420'
            : '9430';

  const creditAccount = input.taxType === 'SOCIAL' ? '6520' : '6410';

  return {
    taxType: input.taxType,
    policyDate: p.effectiveFrom,
    objectDesc: meta.objectDesc,
    baseMinor: base.toString(),
    privilegeMinor: priv.toString(),
    taxableBaseMinor: taxable.toString(),
    ratePct,
    taxAmountMinor: taxMinor.toString(),
    formulaText: formulaNote,
    debitAccount,
    creditAccount,
  };
}
