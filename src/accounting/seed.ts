import { LedgerState } from './types';
import {
  createEmptyState,
  createSalesOrder,
  postOpeningBalance,
  postPayroll,
  postProductionBatch,
  postSale,
  postStockReceipt,
  postWaybill,
} from './engine';

export function createStarterEnterpriseState(): LedgerState {
  let state = createEmptyState({
    name: 'Baraka Tekstil MCHJ',
    inn: '308451290',
    oked: '14130',
    address: 'Toshkent sh., Yunusobod tumani, 12-uy',
    director: 'Alimov Sardorbek',
    chiefAccountant: 'Karimova Dilnoza',
    booksStart: '2026-01-01',
  });

  state.parties = [
    { id: 'sup-paxta', name: 'Vodiy Ip-Kalava AJ', role: 'SUPPLIER', inn: '201445511', phone: '+998 90 123 45 67' },
    { id: 'sup-dizel', name: 'UzOil Ta’minot MCHJ', role: 'SUPPLIER', inn: '204881122', phone: '+998 91 456 78 90' },
    { id: 'car-trans', name: 'Tezkor Logistika MCHJ', role: 'CARRIER', inn: '305112233', phone: '+998 93 222 11 00' },
    { id: 'cust-savdo', name: 'Chorsu Savdo Markazi', role: 'CUSTOMER', inn: '306778899', phone: '+998 97 700 88 99' },
    { id: 'cust-buxoro', name: 'Buxoro Ulgurji Savdo', role: 'CUSTOMER', inn: '307665544', phone: '+998 99 300 44 55' },
  ];

  state.products = [
    { id: 'pr-ip', name: 'Paxta ip-kalava 30/1', sku: 'RAW-001', unit: 'kg', inventoryAccount: '1010', defaultVatMode: 'STANDARD', salePriceMinor: '48000.00', minStock: '100' },
    { id: 'pr-boyoq', name: 'To‘qimachilik bo‘yog‘i', sku: 'RAW-002', unit: 'kg', inventoryAccount: '1010', defaultVatMode: 'STANDARD', salePriceMinor: '95000.00', minStock: '20' },
    { id: 'pr-koylak', name: 'Erkaklar ko‘ylagi (Klassik)', sku: 'FIN-101', unit: 'dona', inventoryAccount: '2810', defaultVatMode: 'STANDARD', salePriceMinor: '185000.00', minStock: '50' },
    { id: 'pr-futbolka', name: 'Paxtali futbolka (O‘zbekiston)', sku: 'FIN-102', unit: 'dona', inventoryAccount: '2810', defaultVatMode: 'STANDARD', salePriceMinor: '84000.00', minStock: '80' },
    { id: 'pr-aks', name: 'Tayyor galstuk (Import)', sku: 'TRD-201', unit: 'dona', inventoryAccount: '2910', defaultVatMode: 'STANDARD', salePriceMinor: '65000.00', minStock: '30' },
    { id: 'pr-dizel', name: 'Dizel yoqilg‘isi (Evro-5)', sku: 'FUEL-01', unit: 'litr', inventoryAccount: '1030', defaultVatMode: 'STANDARD', salePriceMinor: '12500.00', minStock: '200' },
  ];

  state.employees = [
    { id: 'emp-1', fullName: 'Toshmatov Bekzod', position: 'Tikuv ustasi', department: 'PRODUCTION', baseSalaryMinor: '6500000.00', pinfl: '31205881230011', isActive: true },
    { id: 'emp-2', fullName: 'Qodirova Nargiza', position: 'Sex mexanigi / nazoratchi', department: 'WORKSHOP', baseSalaryMinor: '5500000.00', pinfl: '40508914560022', isActive: true },
    { id: 'emp-3', fullName: 'Karimova Dilnoza', position: 'Bosh hisobchi', department: 'ADMIN', baseSalaryMinor: '9000000.00', pinfl: '41511857890033', isActive: true },
    { id: 'emp-4', fullName: 'Rahimov Jasur', position: 'Savdo menejeri', department: 'SALES', baseSalaryMinor: '6000000.00', pinfl: '32004933210044', isActive: true },
  ];

  state.fixedAssets = [
    {
      id: 'fa-1',
      name: 'Juki tikuv liniyasi (10 dona)',
      inventoryNumber: 'OS-0001',
      assetAccount: '0130',
      depreciationAccount: '0230',
      expenseTarget: '2510',
      initialCostMinor: '120000000.00',
      accumulatedDepMinor: '10000000.00',
      usefulLifeMonths: 60,
      residualValueMinor: '0.00',
      commissionedDate: '2026-01-01',
      isActive: true,
    },
    {
      id: 'fa-2',
      name: 'Ofis server va kompyuterlar',
      inventoryNumber: 'OS-0002',
      assetAccount: '0140',
      depreciationAccount: '0240',
      expenseTarget: '9420',
      initialCostMinor: '36000000.00',
      accumulatedDepMinor: '5000000.00',
      usefulLifeMonths: 36,
      residualValueMinor: '0.00',
      commissionedDate: '2026-01-01',
      isActive: true,
    },
  ];

  state.vehicles = [
    {
      id: 'veh-1',
      plateNumber: '01 A 774 BA',
      model: 'Isuzu NPR Yuk mashinasi',
      fuelProductId: 'pr-dizel',
      normLitersPer100Km: '16.5',
      odometerKm: '48200.00',
      costAccount: '9410',
    },
  ];

  // 1. Opening capital in Bank & Cash
  state = postOpeningBalance(state, {
    date: '2026-01-05',
    document: 'KIRIM-001',
    cashAccountId: 'bank-uzs',
    amount: '250000000.00',
  }).nextState;

  state = postOpeningBalance(state, {
    date: '2026-01-05',
    document: 'KIRIM-002',
    cashAccountId: 'cash-uzs',
    amount: '25000000.00',
  }).nextState;

  // 2. Raw materials + fuel purchase with discount & delivery
  state = postStockReceipt(state, {
    date: '2026-01-10',
    document: 'XARID-001',
    warehouseId: 'wh-raw',
    supplierId: 'sup-paxta',
    vatMode: 'STANDARD',
    vatDeductible: true,
    items: [
      { productId: 'pr-ip', quantity: '1000', unitCost: '38000' },
      { productId: 'pr-boyoq', quantity: '100', unitCost: '80000' },
    ],
    discountAmount: '1000000.00',
    acquisitionCostAmount: '500000.00',
    paidAmount: '45500000.00',
    paymentAccountId: 'bank-uzs',
    dueDate: '2026-02-15',
  }).nextState;

  state = postStockReceipt(state, {
    date: '2026-01-12',
    document: 'XARID-002',
    warehouseId: 'wh-raw',
    supplierId: 'sup-dizel',
    vatMode: 'STANDARD',
    vatDeductible: true,
    items: [{ productId: 'pr-dizel', quantity: '500', unitCost: '11200' }],
    paidAmount: '5600000.00',
    paymentAccountId: 'bank-uzs',
  }).nextState;

  // 3. Payroll for January (2010, 2510, 9420, 9410)
  state = postPayroll(state, {
    date: '2026-01-31',
    document: 'VED-2026-01',
    monthLabel: '2026-01',
    payImmediately: true,
    paymentAccountId: 'bank-uzs',
    entries: [
      { employeeId: 'emp-1', grossSalaryMinor: '6500000.00' },
      { employeeId: 'emp-2', grossSalaryMinor: '5500000.00' },
      { employeeId: 'emp-3', grossSalaryMinor: '9000000.00' },
      { employeeId: 'emp-4', grossSalaryMinor: '6000000.00' },
    ],
  }).nextState;

  // 4. Production batch consuming raw material & workshop 2510 overhead (5500000 + 660000 = 6160000)
  state = postProductionBatch(state, {
    date: '2026-02-05',
    document: 'ISH-2026-01',
    rawWarehouseId: 'wh-raw',
    finishedWarehouseId: 'wh-fin',
    materials: [
      { productId: 'pr-ip', quantity: '400' },
      { productId: 'pr-boyoq', quantity: '30' },
    ],
    electricityCostMinor: '1800000.00',
    overhead2510AllocateMinor: '6160000.00',
    wipRetentionMinor: '1500000.00',
    outputs: [
      { productId: 'pr-koylak', quantity: '200', weightShare: 0.65 },
      { productId: 'pr-futbolka', quantity: '300', weightShare: 0.35 },
    ],
  }).nextState;

  // 5. Sales with partial credit payment
  state = postSale(state, {
    date: '2026-02-12',
    document: 'SOTUV-001',
    warehouseId: 'wh-fin',
    customerId: 'cust-savdo',
    vatMode: 'STANDARD',
    items: [
      { productId: 'pr-koylak', quantity: '120', lineTotalGross: '22200000.00' },
      { productId: 'pr-futbolka', quantity: '150', lineTotalGross: '12600000.00' },
    ],
    paidAmount: '25000000.00',
    paymentAccountId: 'bank-uzs',
    dueDate: '2026-03-01',
  }).nextState;

  // 6. Delivery waybill
  state = postWaybill(state, {
    date: '2026-02-13',
    document: 'YOL-001',
    vehicleId: 'veh-1',
    warehouseId: 'wh-raw',
    distanceKm: '180',
    actualFuelLiters: '29.7',
    routeNote: 'Toshkent — Chorsu yetkazib berish',
  }).nextState;

  // 7. Sales Order
  state = createSalesOrder(state, {
    number: 'BUY-2026-04',
    date: '2026-02-18',
    dueDate: '2026-02-25',
    customerId: 'cust-buxoro',
    warehouseId: 'wh-fin',
    items: [
      { productId: 'pr-koylak', quantity: '50', unitPriceMinor: '185000.00' },
      { productId: 'pr-futbolka', quantity: '100', unitPriceMinor: '84000.00' },
    ],
  });

  return state;
}
