import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterEnterpriseState } from './seed';
import { minor } from './math';
import {
  calculateIfrs16LeaseSchedule,
  computeIfrsStatements,
  deleteIfrsAdjustment,
  suggestIfrsAdjustmentsFromLedger,
  toggleIfrsAdjustment,
  updateIfrsAccountOverride,
  validateAndCreateIfrsAdjustment,
} from './ifrs';
import { generateFinancialReports } from './reports';

test('MXXS-1: BHMS balansidan MXXS (IAS 1) hisobotiga aniq konvertatsiya va tenglik', () => {
  const s = createStarterEnterpriseState();
  const bhms = generateFinancialReports(s, '2026-01-01', '2026-12-31');
  const ifrs = computeIfrsStatements(s, '2026-01-01', '2026-12-31');

  assert.equal(ifrs.balanceMatched, true);
  assert.equal(ifrs.bhmsAssetsTotal, ifrs.ifrsAssetsTotal);
  assert.equal(ifrs.bhmsNetProfit, bhms.netProfit);
  assert.equal(
    minor(ifrs.ifrsAssetsTotal, true),
    minor(ifrs.ifrsEquityTotal, true) + minor(ifrs.ifrsLiabilitiesTotal, true),
  );
});

test('MXXS-2: IFRS 16 ijara diskontlash kalkulyatori, IFRS 9 ECL va IAS 12 DTA balans yaxlitligi', () => {
  let s = createStarterEnterpriseState();
  const lease = calculateIfrs16LeaseSchedule({
    monthlyPayment: '10000000.00',
    annualDiscountPct: '18',
    termMonths: 24,
  });
  assert.ok(minor(lease.presentValueMinor) > 190_000_000_00n);
  assert.equal(
    minor(lease.shortTermLeaseMinor) + minor(lease.longTermLeaseMinor),
    minor(lease.presentValueMinor),
  );

  // Post IFRS 16 initial recognition (ROU asset vs current + long-term lease liability)
  s = validateAndCreateIfrsAdjustment(s, {
    date: '2026-02-20',
    document: 'IFRS16-001',
    standard: 'IFRS 16',
    title: 'Bosh ofis ijarasini kapitalizatsiya qilish (24 oy)',
    rationale: 'IFRS 16 diskontlangan ijara majburiyati',
    source: 'IFRS16_CALC',
    lines: [
      { category: 'NCA_ROU', debit: lease.presentValueMinor, credit: '0.00' },
      { category: 'CL_SHORT_DEBT', debit: '0.00', credit: lease.shortTermLeaseMinor },
      { category: 'NCL_LEASE', debit: '0.00', credit: lease.longTermLeaseMinor },
    ],
  }).nextState;

  // Auto-suggest IFRS 9 ECL & IAS 16 revaluation and apply them
  const suggestions = suggestIfrsAdjustmentsFromLedger(s, '2026-02-25');
  assert.ok(suggestions.length >= 2);
  for (const sug of suggestions) {
    s = validateAndCreateIfrsAdjustment(s, {
      date: '2026-02-25',
      document: sug.document,
      standard: sug.standard,
      title: sug.title,
      rationale: sug.rationale,
      source: 'AUTO_SUGGEST',
      lines: sug.lines,
    }).nextState;
  }

  const rep = computeIfrsStatements(s, '2026-01-01', '2026-12-31');
  assert.equal(rep.balanceMatched, true, 'MXXS balans Aktiv = Kapital + Majburiyatlar teng bo‘lishi shart');
  assert.ok(rep.activeAdjustmentsCount >= 3);
  assert.notEqual(rep.ifrsNetProfit, rep.bhmsNetProfit);
  assert.notEqual(rep.ifrsTotalComprehensiveIncome, rep.ifrsNetProfit);

  // Toggle off and delete an adjustment safely
  const firstId = s.ifrsAdjustments![0].id;
  s = toggleIfrsAdjustment(s, firstId);
  assert.equal(computeIfrsStatements(s, '2026-01-01', '2026-12-31').balanceMatched, true);
  s = deleteIfrsAdjustment(s, firstId);
  assert.equal(computeIfrsStatements(s, '2026-01-01', '2026-12-31').balanceMatched, true);
});

test('MXXS-3: Muvozanatsiz tuzatishni rad etish va BHMS -> IFRS hisob mappingi o‘zgartirish', () => {
  let s = createStarterEnterpriseState();
  assert.throws(
    () =>
      validateAndCreateIfrsAdjustment(s, {
        date: '2026-02-20',
        document: 'ERR-IFRS',
        standard: 'IAS 2',
        title: 'Muvozanatsiz yozuv',
        rationale: 'Test',
        lines: [
          { category: 'PL_ECL_IMPAIR', debit: '1000.00', credit: '0.00' },
          { category: 'CA_INVENTORY', debit: '0.00', credit: '900.00' },
        ],
      }),
    /IFRS_UNBALANCED/,
  );

  s = updateIfrsAccountOverride(s, '9420', 'PL_OPEX_SELL');
  assert.equal(s.ifrsOverrides?.['9420'], 'PL_OPEX_SELL');
  const rep = computeIfrsStatements(s, '2026-01-01', '2026-12-31');
  assert.equal(rep.balanceMatched, true);

  s = updateIfrsAccountOverride(s, '9420', 'DEFAULT');
  assert.equal(s.ifrsOverrides?.['9420'], undefined);
});
