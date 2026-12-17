import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  calculateSellingPrice,
  closeMonth,
  closeYear,
  createEmptyState,
  defaultOpenDate,
  postDebtPayment,
  postExpense,
  postExternalTransportCost,
  postFxOperation,
  postFxRevaluation,
  postMonthlyDepreciation,
  postOpeningBalance,
  postPayroll,
  postProductionBatch,
  postSale,
  postSaleReturn,
  postStockReceipt,
  postTaxAssessment,
  postTaxPayment,
  postVatOffset,
  postWaybill,
  previewPeriodClose,
  reverseEntry,
  validateAndPostEntry,
} from './engine';
import { computeTaxLiabilities, generateAccountCard, generateFinancialReports } from './reports';
import { createEncryptedBackup, restoreEncryptedBackup } from './backup';
import { buildDocxBytes, buildPdfBytes, buildXlsxBytes } from './exports';
import { createStarterEnterpriseState } from './seed';
import { calculateTaxAmount } from './tax';
import { minor } from './math';

function setupBase() {
  let s = createEmptyState();
  s.parties = [
    { id: 'sup1', name: 'Taminotchi MCHJ', role: 'SUPPLIER', inn: '201112233', phone: '' },
    { id: 'car1', name: 'Logistika MCHJ', role: 'CARRIER', inn: '301112233', phone: '' },
    { id: 'cust1', name: 'Xaridor AJ', role: 'CUSTOMER', inn: '401112233', phone: '' },
  ];
  s.products = [
    { id: 'raw1', name: 'Xomashyo A', sku: 'R1', unit: 'kg', inventoryAccount: '1010', defaultVatMode: 'STANDARD', salePriceMinor: '50000.00', minStock: '10' },
    { id: 'raw2', name: 'Xomashyo B', sku: 'R2', unit: 'kg', inventoryAccount: '1010', defaultVatMode: 'STANDARD', salePriceMinor: '90000.00', minStock: '5' },
    { id: 'fin1', name: 'Tayyor Mahsulot 1', sku: 'F1', unit: 'dona', inventoryAccount: '2810', defaultVatMode: 'STANDARD', salePriceMinor: '180000.00', minStock: '5' },
    { id: 'fin2', name: 'Tayyor Mahsulot 2', sku: 'F2', unit: 'dona', inventoryAccount: '2810', defaultVatMode: 'STANDARD', salePriceMinor: '120000.00', minStock: '5' },
    { id: 'trd1', name: 'Savdo Tovari', sku: 'T1', unit: 'dona', inventoryAccount: '2910', defaultVatMode: 'STANDARD', salePriceMinor: '70000.00', minStock: '2' },
    { id: 'fuel1', name: 'Dizel', sku: 'FL1', unit: 'litr', inventoryAccount: '1030', defaultVatMode: 'STANDARD', salePriceMinor: '12000.00', minStock: '10' },
  ];
  s.employees = [
    { id: 'e1', fullName: 'Ishchi', position: 'Usta', department: 'PRODUCTION', baseSalaryMinor: '5000000.00', pinfl: '1', isActive: true },
    { id: 'e2', fullName: 'Sex xodimi', position: 'Mexanik', department: 'WORKSHOP', baseSalaryMinor: '4000000.00', pinfl: '2', isActive: true },
    { id: 'e3', fullName: 'Buxgalter', position: 'Hisobchi', department: 'ADMIN', baseSalaryMinor: '6000000.00', pinfl: '3', isActive: true },
    { id: 'e4', fullName: 'Sotuvchi', position: 'Menejer', department: 'SALES', baseSalaryMinor: '3000000.00', pinfl: '4', isActive: true },
  ];
  s.fixedAssets = [
    {
      id: 'fa1',
      name: 'Stanok',
      inventoryNumber: 'OS-1',
      assetAccount: '0130',
      depreciationAccount: '0230',
      expenseTarget: '2510',
      initialCostMinor: '60000000.00',
      accumulatedDepMinor: '0.00',
      usefulLifeMonths: 60,
      residualValueMinor: '0.00',
      commissionedDate: '2026-01-01',
      isActive: true,
    },
  ];
  s.vehicles = [
    { id: 'v1', plateNumber: '01A111AA', model: 'Isuzu', fuelProductId: 'fuel1', normLitersPer100Km: '15', odometerKm: '1000.00', costAccount: '9410' },
  ];

  s = postOpeningBalance(s, {
    date: '2026-01-01',
    document: 'OP-1',
    cashAccountId: 'bank-uzs',
    amount: '200000000.00',
  }).nextState;
  s = postOpeningBalance(s, {
    date: '2026-01-01',
    document: 'OP-2',
    cashAccountId: 'cash-uzs',
    amount: '50000000.00',
  }).nextState;
  return s;
}

test('1-4: Xarid (QQS bilan, QQSsiz, chegirma va transport xarajati tannarxda)', () => {
  let s = setupBase();

  // 1, 3, 4: 336.00 - 33.60 discount + 67.20 acquisition = 369.60 gross; VAT 12% = 39.60; net cost = 330.00 (110 + 220)
  const r1 = postStockReceipt(s, {
    date: '2026-01-10',
    document: 'XR-1',
    warehouseId: 'wh-raw',
    supplierId: 'sup1',
    vatMode: 'STANDARD',
    vatDeductible: true,
    items: [
      { productId: 'raw1', quantity: '1', unitCost: '112' },
      { productId: 'raw2', quantity: '2', unitCost: '112' },
    ],
    discountAmount: '33.60',
    acquisitionCostAmount: '67.20',
    paidAmount: '169.60',
    paymentAccountId: 'bank-uzs',
  });
  s = r1.nextState;

  const sb1 = s.stocks.find((x) => x.productId === 'raw1')!;
  const sb2 = s.stocks.find((x) => x.productId === 'raw2')!;
  assert.equal(sb1.valueMinor, '110.00');
  assert.equal(sb2.valueMinor, '220.00');
  assert.equal(r1.entry.taxMeta?.deductibleMinor, '3960');
  assert.equal(s.debts[0].remainingMinor, '200.00');

  // 2: QQSsiz xarid (NONE)
  s = postStockReceipt(s, {
    date: '2026-01-11',
    document: 'XR-2',
    warehouseId: 'wh-raw',
    supplierId: 'sup1',
    vatMode: 'NONE',
    vatDeductible: false,
    items: [{ productId: 'trd1', quantity: '10', unitCost: '50000' }],
    paidAmount: '500000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;
  assert.equal(s.stocks.find((x) => x.productId === 'trd1')!.valueMinor, '500000.00');

  // 4b: Alohida transport tashuvchi yuk xati tannarxga (66.00 -> 22.00 + 44.00)
  s = postExternalTransportCost(s, {
    date: '2026-01-12',
    document: 'TR-1',
    carrierId: 'car1',
    warehouseId: 'wh-raw',
    productIds: ['raw1', 'raw2'],
    freightGrossAmount: '73.92',
    vatMode: 'STANDARD',
    vatDeductible: true,
    paidAmount: '73.92',
    paymentAccountId: 'bank-uzs',
  }).nextState;

  assert.equal(s.stocks.find((x) => x.productId === 'raw1')!.valueMinor, '132.00');
  assert.equal(s.stocks.find((x) => x.productId === 'raw2')!.valueMinor, '264.00');
});

test('5-7 & 13: Ish haqi taqsimoti, amortizatsiya, 2510 taqsimoti va ko‘p mahsulotli ishlab chiqarish', () => {
  let s = setupBase();
  s = postStockReceipt(s, {
    date: '2026-01-05',
    document: 'XR-1',
    warehouseId: 'wh-raw',
    supplierId: 'sup1',
    vatMode: 'NONE',
    vatDeductible: false,
    items: [{ productId: 'raw1', quantity: '100', unitCost: '10000' }],
    paidAmount: '1000000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;

  // 6: Payroll across all 4 departments
  s = postPayroll(s, {
    date: '2026-01-20',
    document: 'PAY-1',
    monthLabel: '2026-01',
    payImmediately: true,
    paymentAccountId: 'bank-uzs',
    entries: [
      { employeeId: 'e1', grossSalaryMinor: '5000000.00' }, // 2010: 5M + 600k social = 5.6M
      { employeeId: 'e2', grossSalaryMinor: '4000000.00' }, // 2510: 4M + 480k social = 4.48M
      { employeeId: 'e3', grossSalaryMinor: '6000000.00' }, // 9420: 6M + 720k social = 6.72M
      { employeeId: 'e4', grossSalaryMinor: '3000000.00' }, // 9410: 3M + 360k social = 3.36M
    ],
  }).nextState;

  // 13: Monthly depreciation (60M / 60 = 1M -> 2510)
  s = postMonthlyDepreciation(s, {
    date: '2026-01-25',
    document: 'DEP-1',
    monthLabel: '2026-01',
  }).nextState;

  // 7: Period close must block while 2510 is unallocated (4.48M + 1M = 5.48M)
  const preBlocked = previewPeriodClose(s, '2026-01');
  assert.ok(preBlocked.blockers.some((b) => b.includes('2510')));

  // 5 & 7: Produce 2 finished products allocating all 2510 (5,480,000.00) + materials (500,000) + existing 2010 labor (5,600,000) - 580,000 WIP
  s = postProductionBatch(s, {
    date: '2026-01-28',
    document: 'PR-1',
    rawWarehouseId: 'wh-raw',
    finishedWarehouseId: 'wh-fin',
    materials: [{ productId: 'raw1', quantity: '50' }],
    overhead2510AllocateMinor: '5480000.00',
    wipRetentionMinor: '580000.00',
    outputs: [
      { productId: 'fin1', quantity: '50', weightShare: 0.6 },
      { productId: 'fin2', quantity: '50', weightShare: 0.4 },
    ],
  }).nextState;

  // Finished pool = (5,600,000 + 500,000 + 5,480,000) - 580,000 = 11,000,000.00
  const f1 = s.stocks.find((x) => x.productId === 'fin1')!;
  const f2 = s.stocks.find((x) => x.productId === 'fin2')!;
  assert.equal(f1.valueMinor, '6600000.00');
  assert.equal(f2.valueMinor, '4400000.00');

  const preClean = previewPeriodClose(s, '2026-01');
  assert.equal(preClean.blockers.length, 0);
});

test('8-12: Sotuv narxi kalkulyatori, sotish, qisman to‘lov, sotuvdan qaytish, debitor/kreditor va valyuta', () => {
  let s = setupBase();
  s = postStockReceipt(s, {
    date: '2026-01-05',
    document: 'XR-1',
    warehouseId: 'wh-fin',
    supplierId: 'sup1',
    vatMode: 'NONE',
    vatDeductible: false,
    items: [{ productId: 'trd1', quantity: '10', unitCost: '100000' }],
    paidAmount: '1000000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;

  // Pricing calculator check
  const price = calculateSellingPrice({
    unitCostMinor: '100000.00',
    sellingExpensePct: 10, // +10,000 -> 110,000
    targetMarginPct: 20, // +22,000 -> 132,000
    discountPct: 0,
    vatMode: 'STANDARD',
    vatRatePct: 12, // +15,840 -> 147,840
  });
  assert.equal(price.finalSalePriceMinor, '147840.00');

  // 8 & 10 & 11: Sale 4 units for 560,000 gross (500k rev + 60k VAT), 200k paid, 360k debt
  const saleRes = postSale(s, {
    date: '2026-01-10',
    document: 'SL-1',
    warehouseId: 'wh-fin',
    customerId: 'cust1',
    vatMode: 'STANDARD',
    items: [{ productId: 'trd1', quantity: '4', lineTotalGross: '560000.00' }],
    paidAmount: '200000.00',
    paymentAccountId: 'cash-uzs',
    dueDate: '2026-02-10',
  });
  const custDebt = () => s.debts.find((d) => d.type === 'RECEIVABLE')!;
  s = saleRes.nextState;
  assert.equal(s.stocks.find((x) => x.productId === 'trd1')!.quantity, '6.000000');
  assert.equal(custDebt().remainingMinor, '360000.00');

  // 9: Sale return 1 unit (140,000 gross, 100,000 COGS restored) reducing receivable
  s = postSaleReturn(s, {
    date: '2026-01-12',
    document: 'SR-1',
    warehouseId: 'wh-fin',
    customerId: 'cust1',
    productId: 'trd1',
    quantity: '1',
    returnGrossAmount: '140000.00',
    restoreCostMinor: '100000.00',
    vatMode: 'STANDARD',
    debtId: custDebt().id,
  }).nextState;
  assert.equal(s.stocks.find((x) => x.productId === 'trd1')!.quantity, '7.000000');
  assert.equal(custDebt().remainingMinor, '220000.00');

  // 10 & 11: Pay remaining 220,000 receivable
  s = postDebtPayment(s, {
    date: '2026-01-15',
    document: 'DP-1',
    debtId: custDebt().id,
    amount: '220000.00',
    accountId: 'bank-uzs',
  }).nextState;
  assert.equal(custDebt().status, 'PAID');

  // 12: FX operation + revaluation
  s = postFxOperation(s, {
    date: '2026-01-16',
    document: 'FX-1',
    cashAccountId: 'bank-usd',
    direction: 'IN',
    foreignAmount: '1000.00',
    exchangeRate: '12800.00',
    counterAccount: '8330',
  }).nextState;
  s = postFxRevaluation(s, {
    date: '2026-01-31',
    document: 'FX-REV-1',
    cashAccountId: 'bank-usd',
    newRate: '12900.00',
  }).nextState;
  assert.equal(s.cashAccounts.find((c) => c.id === 'bank-usd')!.balanceMinor, '12900000.00');

  // 12b: Transport waybill fuel & odometer regression test
  s = postStockReceipt(s, {
    date: '2026-01-20',
    document: 'FUEL-1',
    warehouseId: 'wh-raw',
    supplierId: 'sup1',
    vatMode: 'NONE',
    vatDeductible: false,
    items: [{ productId: 'fuel1', quantity: '100', unitCost: '12000' }],
    paidAmount: '1200000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;
  s = postWaybill(s, {
    date: '2026-01-22',
    document: 'WB-1',
    vehicleId: 'v1',
    warehouseId: 'wh-raw',
    distanceKm: '180',
    actualFuelLiters: '27',
    routeNote: 'Toshkent — Samarqand',
  }).nextState;
  assert.equal(s.vehicles.find((v) => v.id === 'v1')!.odometerKm, '1180.00');
});

test('14-16: Sanaga bog‘langan soliq stavkalari, davr yopish, balans/hisobotlar va PDF/DOCX/XLSX eksport', async () => {
  let s = createStarterEnterpriseState();

  // Date-versioned Tax Code test (2019 = 20% VAT, 2021 = 15% VAT, 2026 = 12% VAT)
  const vat2019 = calculateTaxAmount(s.policies, { taxType: 'VAT', date: '2019-05-01', baseMinor: '100000.00' });
  const vat2021 = calculateTaxAmount(s.policies, { taxType: 'VAT', date: '2021-05-01', baseMinor: '100000.00' });
  const vat2026 = calculateTaxAmount(s.policies, { taxType: 'VAT', date: '2026-05-01', baseMinor: '100000.00' });
  assert.equal(vat2019.ratePct, '20');
  assert.equal(vat2021.ratePct, '15');
  assert.equal(vat2026.ratePct, '12');

  // VAT offset & Profit tax assessment + payment
  s = postVatOffset(s, { date: '2026-02-20', document: 'ZACH-1', amount: '1000000.00' }).nextState;
  s = postTaxAssessment(s, {
    date: '2026-02-25',
    document: 'TAX-PF-1',
    taxType: 'PROFIT',
    baseAmount: '10000000.00',
  }).nextState;
  s = postTaxPayment(s, {
    date: '2026-02-26',
    document: 'PAY-TAX-1',
    taxType: 'PROFIT',
    amount: '1500000.00',
    accountId: 'bank-uzs',
  }).nextState;

  // Close month & verify lock enforcement
  s = closeMonth(s, { month: '2026-02', document: 'YOP-2026-02', reason: 'Fevral yopilishi' }).nextState;
  assert.throws(() =>
    postExpense(s, {
      date: '2026-02-15',
      document: 'ERR-LOCK',
      expenseAccount: '9420',
      amount: '1000.00',
      vatMode: 'NONE',
      vatDeductible: false,
      paymentAccountId: 'cash-uzs',
      memo: 'Yopilgan oyga urinish',
    }),
  );

  // Close year 2026 & verify 9910 -> 8710 reformation + Balance Sheet equality
  s = closeYear(s, { year: 2026, document: 'YIL-2026', reason: 'Yil yopilishi' }).nextState;
  const rep = generateFinancialReports(s, '2026-01-01', '2026-12-31');
  assert.equal(rep.balanceMatched, true, `Balans teng emas: Aktiv=${rep.assetsTotal}, Passiv=${rep.liabilitiesTotal}`);
  assert.equal(rep.osv.balanced, true);

  const card = generateAccountCard(s, '5110', '2026-01-01', '2026-12-31');
  assert.ok(card.movements.length > 0);

  // Real PDF, DOCX, XLSX exports + Excel formula injection protection
  const table = {
    title: 'Buxgalteriya balansi (1-shakl)',
    subtitle: '2026-01-01 - 2026-12-31',
    headers: ['Kod', 'Ko‘rsatkich', 'Davr boshi', 'Davr oxiri'],
    rows: [
      ...rep.balance.slice(0, 10).map((r) => [r.code, r.name, r.openingMinor, r.closingMinor]),
      ['000', '=HYPERLINK("http://evil")', '0.00', '0.00'],
    ],
    numericColumns: [2, 3],
  };

  const pdfBytes = buildPdfBytes(table, s.company.name, s.company.inn);
  assert.equal(new TextDecoder().decode(pdfBytes.slice(0, 4)), '%PDF');

  const docxBytes = await buildDocxBytes(table, s.company.name, s.company.inn);
  const docxZip = await JSZip.loadAsync(docxBytes);
  const docxXml = await docxZip.file('word/document.xml')!.async('string');
  assert.ok(docxXml.includes('Buxgalteriya balansi'));

  const xlsxBytes = await buildXlsxBytes(table, s.company.name, s.company.inn);
  const xlsxZip = await JSZip.loadAsync(xlsxBytes);
  const xlsxXml = await xlsxZip.file('xl/worksheets/sheet1.xml')!.async('string');
  assert.ok(xlsxXml.includes('&apos;=HYPERLINK')); // formula injection neutralized
});

test('17: Shifrlangan AES-256-GCM zaxira, parol/buzilish himoyasi va 100% tiklash', async () => {
  const s = createStarterEnterpriseState();
  const repBefore = generateFinancialReports(s, '2026-01-01', '2026-12-31');

  const encrypted = await createEncryptedBackup(s, 'Buxgalter!2026');
  await assert.rejects(() => restoreEncryptedBackup(encrypted, 'WrongPassword1'));

  const tampered = new TextDecoder().decode(encrypted).replace('AES-256-GCM', 'AES-128-CBC');
  await assert.rejects(() => restoreEncryptedBackup(new TextEncoder().encode(tampered), 'Buxgalter!2026'));

  const restored = await restoreEncryptedBackup(encrypted, 'Buxgalter!2026');
  const repAfter = generateFinancialReports(restored.state, '2026-01-01', '2026-12-31');
  assert.equal(repAfter.assetsTotal, repBefore.assetsTotal);
  assert.equal(repAfter.netProfit, repBefore.netProfit);
  assert.equal(restored.state.entries.length, s.entries.length);
});

test('18: CHUQUR STRESS TEST — 2,500+ murakkab operatsiya (10,000+ provodka satri), atomik rad etish va balans yaxlitligi', () => {
  let s = setupBase();
  // Seed stock & cash heavily
  s = postStockReceipt(s, {
    date: '2026-01-05',
    document: 'STRESS-BUY',
    warehouseId: 'wh-fin',
    supplierId: 'sup1',
    vatMode: 'STANDARD',
    vatDeductible: true,
    items: [{ productId: 'trd1', quantity: '10000', unitCost: '10000' }],
    paidAmount: '100000000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;

  const t0 = performance.now();
  // Post 2,500 rapid compound entries (10,000+ journal lines) + waybills + sales
  for (let i = 0; i < 2000; i++) {
    const res = validateAndPostEntry(s, {
      date: '2026-01-15',
      document: `STR-${i}`,
      memo: `Stress murakkab provodka #${i}`,
      kind: 'NORMAL',
      originKind: 'MANUAL',
      lines: [
        { account: '9410', debit: '100.25', credit: '0.00', explanation: 'Savdo xarajati' },
        { account: '9420', debit: '200.50', credit: '0.00', explanation: 'Ma’muriy xarajat' },
        { account: '2510', debit: '50.25', credit: '0.00', explanation: 'Sex xarajati' },
        { account: '5110', debit: '0.00', credit: '200.00', cashAccountId: 'bank-uzs', cashFlow: '040', explanation: 'Bank chiqim' },
        { account: '5010', debit: '0.00', credit: '151.00', cashAccountId: 'cash-uzs', cashFlow: '040', explanation: 'Kassa chiqim' },
      ],
    });
    s = res.nextState;
  }

  // Test 500 rapid sales with AVECO
  for (let i = 0; i < 500; i++) {
    s = postSale(s, {
      date: '2026-01-20',
      document: `STR-SL-${i}`,
      warehouseId: 'wh-fin',
      vatMode: 'STANDARD',
      items: [{ productId: 'trd1', quantity: '1.5', lineTotalGross: '22500.00' }],
      paidAmount: '22500.00',
      paymentAccountId: 'cash-uzs',
    }).nextState;
  }
  const elapsedMs = performance.now() - t0;

  // Verify zero corruption on invalid operations
  const beforeEntries = s.entries.length;
  assert.throws(() =>
    postSale(s, {
      date: '2026-01-21',
      document: 'BAD-SALE',
      warehouseId: 'wh-fin',
      vatMode: 'STANDARD',
      items: [{ productId: 'trd1', quantity: '999999', lineTotalGross: '1000.00' }],
      paidAmount: '1000.00',
      paymentAccountId: 'cash-uzs',
    }),
  );
  assert.equal(s.entries.length, beforeEntries);

  // Also test storno (reversal) preserves ledger integrity & allocate 2510 -> 2010
  const lastId = s.entries[s.entries.length - 1].id;
  s = reverseEntry(s, lastId, '2026-01-21', 'Stress test storno').nextState;
  s = validateAndPostEntry(s, {
    date: '2026-01-31',
    document: 'STR-2510-CLOSE',
    memo: '2510 umumishlab chiqarish xarajatini 2010 ga taqsimlash',
    kind: 'NORMAL',
    originKind: 'PRODUCTION',
    lines: [
      { account: '2010', debit: '100500.00', credit: '0.00', explanation: 'Asosiy ishlab chiqarishga taqsimot' },
      { account: '2510', debit: '0.00', credit: '100500.00', explanation: '2510 hisobini yopish' },
    ],
  }).nextState;

  const rep = generateFinancialReports(s, '2026-01-01', '2026-01-31');
  assert.equal(rep.osv.balanced, true);
  assert.equal(rep.balanceMatched, true);
  assert.equal(minor(rep.assetsTotal) > 0n, true);
  assert.ok(elapsedMs < 5000, `Stress test too slow: ${elapsedMs}ms`);
});

test('19: Regressiya — defaultOpenDate, computeTaxLiabilities mosligi, qarz to‘lovini storno qilish va dublikat mahsulot himoyasi', () => {
  assert.equal(defaultOpenDate(null, '2026-02-20'), '2026-02-20');
  assert.equal(defaultOpenDate('2026-02-28', '2026-02-20'), '2026-03-01');
  assert.equal(defaultOpenDate('2026-12-31', '2026-02-20'), '2027-01-01');

  let s = createStarterEnterpriseState();
  const fullRep = generateFinancialReports(s, '2026-01-01', '2026-12-31');
  const fastTaxes = computeTaxLiabilities(s, '2026-12-31');
  assert.deepEqual(fastTaxes, fullRep.taxLiabilities);

  const sup = s.parties.find((p) => p.role === 'SUPPLIER')!;
  const rawWh = s.warehouses[0];
  const rawProd = s.products.find((p) => p.inventoryAccount === '1010')!;
  const saleStock = s.stocks.find((st) => {
    const prod = s.products.find((p) => p.id === st.productId);
    return prod && (prod.inventoryAccount === '2810' || prod.inventoryAccount === '2910');
  })!;

  // Duplicate product IDs in stock receipt / sale must be rejected atomically
  assert.throws(
    () =>
      postStockReceipt(s, {
        date: '2026-02-21',
        document: 'DUP-BUY',
        warehouseId: rawWh.id,
        supplierId: sup.id,
        vatMode: 'STANDARD',
        vatDeductible: true,
        items: [
          { productId: rawProd.id, quantity: '10', unitCost: '5000' },
          { productId: rawProd.id, quantity: '5', unitCost: '5000' },
        ],
        paidAmount: '0.00',
      }),
    /NAS_DUPLICATE_ITEM/,
  );

  assert.throws(
    () =>
      postSale(s, {
        date: '2026-02-21',
        document: 'DUP-SALE',
        warehouseId: saleStock.warehouseId,
        vatMode: 'STANDARD',
        items: [
          { productId: saleStock.productId, quantity: '1', lineTotalGross: '50000.00' },
          { productId: saleStock.productId, quantity: '1', lineTotalGross: '50000.00' },
        ],
        paidAmount: '0.00',
      }),
    /NAS_DUPLICATE_ITEM/,
  );

  // Create an open payable, pay it in full, then reverse payment -> restores OPEN status & remainingMinor
  s = postStockReceipt(s, {
    date: '2026-02-21',
    document: 'DEBT-SRC-01',
    warehouseId: rawWh.id,
    supplierId: sup.id,
    vatMode: 'NONE',
    vatDeductible: false,
    items: [{ productId: rawProd.id, quantity: '2', unitCost: '100000' }],
    paidAmount: '0.00',
  }).nextState;
  const openDebt = s.debts.find((d) => d.document === 'DEBT-SRC-01')!;
  assert.equal(openDebt.status, 'OPEN');

  const payRes = postDebtPayment(s, {
    date: '2026-02-22',
    document: 'DEBT-PAY-TEST',
    debtId: openDebt.id,
    amount: openDebt.remainingMinor,
    accountId: 'bank-uzs',
  });
  s = payRes.nextState;
  const closedDebt = s.debts.find((d) => d.id === openDebt.id)!;
  assert.equal(closedDebt.status, 'PAID');
  assert.equal(minor(closedDebt.remainingMinor), 0n);

  s = reverseEntry(s, payRes.entry.id, '2026-02-23', 'Xato to‘lovni qaytarish').nextState;
  const restoredDebt = s.debts.find((d) => d.id === openDebt.id)!;
  assert.equal(restoredDebt.status, 'OPEN');
  assert.equal(restoredDebt.remainingMinor, openDebt.remainingMinor);
});

