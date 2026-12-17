import {
  ActivityEvent,
  Branch,
  CashAccount,
  CompanyProfile,
  Counterparty,
  DebtRecord,
  Employee,
  EmployeeDepartment,
  FixedAsset,
  JournalEntry,
  JournalLine,
  LedgerState,
  OperationType,
  PricingCalculation,
  Product,
  SalesOrder,
  StockBalance,
  TaxPolicy,
  TaxType,
  VatMode,
  Vehicle,
  Warehouse,
} from './types';
import {
  allocateMinor,
  apportionMinor,
  computePurchaseAmounts,
  decimalText,
  fail,
  fastHash,
  minor,
  nasDate,
  qty6,
  roundRatio,
  scaled,
  splitVat,
} from './math';
import { getAccountAt, isCashCode, isForeignCashCode } from './uzCatalog';
import { calculateTaxAmount, DEFAULT_TAX_POLICIES, policyAt } from './tax';

function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function cloneState(state: LedgerState): LedgerState {
  return {
    ...state,
    company: { ...state.company },
    policies: state.policies.map((p) => ({ ...p })),
    branches: state.branches.map((b) => ({ ...b })),
    warehouses: state.warehouses.map((w) => ({ ...w })),
    cashAccounts: state.cashAccounts.map((c) => ({ ...c })),
    parties: state.parties.map((p) => ({ ...p })),
    products: state.products.map((p) => ({ ...p })),
    stocks: state.stocks.map((s) => ({ ...s })),
    employees: state.employees.map((e) => ({ ...e })),
    fixedAssets: state.fixedAssets.map((a) => ({ ...a })),
    vehicles: state.vehicles.map((v) => ({ ...v })),
    orders: state.orders.map((o) => ({ ...o })),
    debts: state.debts.map((d) => ({ ...d })),
    operationTypes: state.operationTypes.map((o) => ({ ...o })),
    entries: [...state.entries],
    periods: [...state.periods],
    activity: [...state.activity],
    lastFxRates: { ...state.lastFxRates },
  };
}

export function departmentExpenseAccount(dept: EmployeeDepartment): '2010' | '2510' | '9420' | '9410' {
  switch (dept) {
    case 'PRODUCTION':
      return '2010';
    case 'WORKSHOP':
      return '2510';
    case 'ADMIN':
      return '9420';
    case 'SALES':
      return '9410';
  }
}

export function defaultOperationTypes(): OperationType[] {
  return [
    {
      id: 'op-purchase',
      name: 'Tovar / xomashyo xaridi',
      baseKind: 'STOCK_RECEIPT',
      description: 'Xarid, chegirma, QQS va transport xarajatini tannarxga kiritish',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-sale',
      name: 'Mahsulot / tovar sotish',
      baseKind: 'SALE',
      description: 'AVECO tannarx hisobdan chiqarish, tushum, QQS va nasiya/to‘lov',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-sale-return',
      name: 'Sotuvdan qaytish',
      baseKind: 'SALE_RETURN',
      description: 'Mijozdan qaytgan tovarni omborga qaytarish, tushum va QQSni storno qilish',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-production',
      name: 'Ishlab chiqarish va tannarx',
      baseKind: 'PRODUCTION',
      description: '1010 sarfi, 2510 taqsimoti va 2810 tayyor mahsulot chiqimi',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-payroll',
      name: 'Ish haqi va ijtimoiy soliq',
      baseKind: 'PAYROLL',
      description: 'Bo‘limlar bo‘yicha 2010/2510/9410/9420, JShODS 12%, Ijtimoiy 12%',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-expense',
      name: 'Davr xarajatlari (9410/9420/9430)',
      baseKind: 'EXPENSE',
      description: 'Savdo, ma’muriy yoki operatsion xarajatlarni QQS bilan qayd etish',
      isActive: true,
      isSystem: true,
      version: 1,
    },
    {
      id: 'op-manual-compound',
      name: 'Murakkab erkin provodka',
      baseKind: 'MANUAL',
      description: 'Ko‘p debet va ko‘p kredit satrli ixtiyoriy buxgalteriya operatsiyasi',
      isActive: true,
      isSystem: true,
      version: 1,
    },
  ];
}

export function createEmptyState(company?: Partial<CompanyProfile>): LedgerState {
  return {
    version: 3,
    company: {
      name: company?.name ?? 'Yangi Korxona MCHJ',
      inn: company?.inn ?? '309123456',
      oked: company?.oked ?? '14130',
      address: company?.address ?? 'Toshkent sh., Chilonzor tumani',
      director: company?.director ?? 'Karimov A.A.',
      chiefAccountant: company?.chiefAccountant ?? 'Rustamova M.B.',
      booksStart: company?.booksStart ?? '2026-01-01',
      currency: 'UZS',
    },
    policies: DEFAULT_TAX_POLICIES.map((p) => ({ ...p })),
    branches: [{ id: 'br-main', name: 'Bosh ofis va sex', code: '01' }],
    warehouses: [
      { id: 'wh-raw', name: 'Xomashyo ombori', branchId: 'br-main' },
      { id: 'wh-fin', name: 'Tayyor mahsulot ombori', branchId: 'br-main' },
    ],
    cashAccounts: [
      { id: 'cash-uzs', name: 'Asosiy kassa (UZS)', type: 'CASH', glAccount: '5010', currency: 'UZS', balanceMinor: '0.00' },
      { id: 'bank-uzs', name: 'Hisob-raqam (Ipoteka Bank)', type: 'BANK', glAccount: '5110', currency: 'UZS', balanceMinor: '0.00' },
      { id: 'bank-usd', name: 'Valyuta hisob-raqami (USD)', type: 'FX_BANK', glAccount: '5210', currency: 'USD', balanceMinor: '0.00', foreignMinor: '0.00' },
    ],
    parties: [],
    products: [],
    stocks: [],
    employees: [],
    fixedAssets: [],
    vehicles: [],
    orders: [],
    debts: [],
    operationTypes: defaultOperationTypes(),
    entries: [],
    periods: [],
    lockedThrough: null,
    activity: [],
    lastFxRates: { USD: '12850.00', EUR: '13900.00', RUB: '135.00' },
    ifrsAdjustments: [],
    ifrsOverrides: {},
  };
}

function addActivity(
  state: LedgerState,
  ev: Omit<ActivityEvent, 'id' | 'timestamp'>,
): void {
  state.activity.unshift({
    id: uid('act'),
    timestamp: new Date().toISOString(),
    ...ev,
  });
  if (state.activity.length > 2000) {
    state.activity.length = 2000;
  }
}

export function activeEntries(state: LedgerState): JournalEntry[] {
  return state.entries;
}

export function signedLine(line: JournalLine): bigint {
  return minor(line.debit) - minor(line.credit);
}

export function accountBalances(
  entries: JournalEntry[],
  predicate: (e: JournalEntry) => boolean = () => true,
): Map<string, bigint> {
  const map = new Map<string, bigint>();
  for (const e of entries) {
    if (!predicate(e)) continue;
    for (const l of e.lines) {
      map.set(l.account, (map.get(l.account) ?? 0n) + signedLine(l));
    }
  }
  return map;
}

function verifyCashHistory(state: LedgerState): void {
  const ordered = [...state.entries].sort((a, b) =>
    a.date !== b.date ? a.date.localeCompare(b.date) : a.seq - b.seq,
  );
  const runningUzs = new Map<string, bigint>();
  const runningFx = new Map<string, bigint>();
  for (const e of ordered) {
    for (const l of e.lines) {
      if (!isCashCode(l.account) || !l.cashAccountId) continue;
      const curUzs = (runningUzs.get(l.cashAccountId) ?? 0n) + signedLine(l);
      runningUzs.set(l.cashAccountId, curUzs);
      if (isForeignCashCode(l.account)) {
        const fxSigned = minor(l.foreignAmount ?? '0', true) * (minor(l.debit) > 0n ? 1n : -1n);
        const curFx = (runningFx.get(l.cashAccountId) ?? 0n) + fxSigned;
        runningFx.set(l.cashAccountId, curFx);
        if (curFx < 0n) {
          fail('NAS_FX_NEGATIVE', `${e.date} sanasida valyuta qoldig‘i manfiyga tushib ketdi`);
        }
        if (curFx === 0n && curUzs !== 0n && e.originKind !== 'FX_REVALUATION') {
          fail('NAS_FX_RESIDUAL', `${e.date} sanasida valyuta miqdori 0 bo‘lganda so‘m qoldig‘i (${decimalText(curUzs)}) kurs farqi bilan yopilishi kerak`);
        }
      } else if (curUzs < 0n) {
        fail('NAS_INSUFFICIENT_CASH', `${e.date} sanasida pul hisobi qoldig‘i yetarli emas`);
      }
    }
  }
}

function refreshCashAndDebtProjections(state: LedgerState): void {
  for (const ca of state.cashAccounts) {
    let uzs = 0n;
    let fx = 0n;
    for (const e of state.entries) {
      for (const l of e.lines) {
        if (l.cashAccountId === ca.id) {
          uzs += signedLine(l);
          if (isForeignCashCode(l.account)) {
            fx += minor(l.foreignAmount ?? '0') * (minor(l.debit) > 0n ? 1n : -1n);
          }
        }
      }
    }
    ca.balanceMinor = decimalText(uzs);
    if (ca.currency !== 'UZS') ca.foreignMinor = decimalText(fx);
  }
  for (const debt of state.debts) {
    let signed = 0n;
    const accCode = debt.type === 'RECEIVABLE' ? '4010' : '6010';
    for (const e of state.entries) {
      for (const l of e.lines) {
        if (l.account === accCode && l.settlementId === debt.settlementId) signed += signedLine(l);
      }
    }
    const rem = debt.type === 'RECEIVABLE' ? signed : -signed;
    if (rem < 0n) fail('NAS_OVERPAYMENT', `${debt.document} bo‘yicha to‘lov qarzdorlikdan oshib ketdi`);
    debt.remainingMinor = decimalText(rem);
    const orig = minor(debt.originalMinor);
    debt.status = rem === 0n ? 'PAID' : rem < orig ? 'PARTIAL' : 'OPEN';
  }
}

function applyIncrementalCashAndDebts(state: LedgerState, entry: JournalEntry, isBackdated: boolean): void {
  if (isBackdated) {
    verifyCashHistory(state);
    refreshCashAndDebtProjections(state);
    return;
  }

  const handledSettlements = new Set<string>();
  for (const l of entry.lines) {
    if (isCashCode(l.account) && l.cashAccountId) {
      const ca = state.cashAccounts.find((c) => c.id === l.cashAccountId);
      if (!ca) fail('NAS_CASH_ACCOUNT', 'Pul hisobi topilmadi');
      const curUzs = minor(ca.balanceMinor, true) + signedLine(l);
      if (isForeignCashCode(l.account)) {
        const fxSigned = minor(l.foreignAmount ?? '0', true) * (minor(l.debit) > 0n ? 1n : -1n);
        const curFx = minor(ca.foreignMinor ?? '0', true) + fxSigned;
        if (curFx < 0n) fail('NAS_FX_NEGATIVE', `${entry.date} sanasida valyuta qoldig‘i manfiyga tushib ketdi`);
        if (curFx === 0n && curUzs !== 0n && entry.originKind !== 'FX_REVALUATION') {
          fail('NAS_FX_RESIDUAL', `${entry.date} sanasida valyuta miqdori 0 bo‘lganda so‘m qoldig‘i kurs farqi bilan yopilishi kerak`);
        }
        ca.foreignMinor = decimalText(curFx);
      } else if (curUzs < 0n) {
        fail('NAS_INSUFFICIENT_CASH', `${entry.date} sanasida pul hisobi qoldig‘i yetarli emas`);
      }
      ca.balanceMinor = decimalText(curUzs);
    }

    if ((l.account === '4010' || l.account === '6010') && l.settlementId && !handledSettlements.has(l.settlementId)) {
      handledSettlements.add(l.settlementId);
      const debt = state.debts.find((d) => d.settlementId === l.settlementId);
      if (debt) {
        let signed = 0n;
        const accCode = debt.type === 'RECEIVABLE' ? '4010' : '6010';
        for (const el of entry.lines) {
          if (el.account === accCode && el.settlementId === debt.settlementId) signed += signedLine(el);
        }
        const delta = debt.type === 'RECEIVABLE' ? signed : -signed;
        const isJustCreated =
          entry.kind !== 'REVERSAL' &&
          entry.originKind !== 'DEBT_PAYMENT' &&
          entry.lines.some(
            (x) =>
              x.settlementId === debt.settlementId &&
              ((debt.type === 'RECEIVABLE' && minor(x.debit) === minor(debt.originalMinor)) ||
                (debt.type === 'PAYABLE' && minor(x.credit) === minor(debt.originalMinor))),
          );
        const rem = isJustCreated ? delta : minor(debt.remainingMinor) + delta;
        if (rem < 0n) fail('NAS_OVERPAYMENT', `${debt.document} bo‘yicha to‘lov qarzdorlikdan oshib ketdi`);
        debt.remainingMinor = decimalText(rem);
        const orig = minor(debt.originalMinor);
        debt.status = rem === 0n ? 'PAID' : rem < orig ? 'PARTIAL' : 'OPEN';
      }
    }
  }
}

export function defaultOpenDate(lockedThrough: string | null, preferred = '2026-02-20'): string {
  if (!lockedThrough) return preferred;
  if (preferred > lockedThrough) return preferred;
  const d = new Date(`${nasDate(lockedThrough)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function postEntryMut(
  next: LedgerState,
  draft: Omit<JournalEntry, 'id' | 'seq' | 'hash' | 'prevHash' | 'createdAt' | 'policyFrom'> & {
    id?: string;
    skipLockCheck?: boolean;
  },
  actor = 'Bosh hisobchi',
): { nextState: LedgerState; entry: JournalEntry } {
  nasDate(draft.date);
  if (!draft.skipLockCheck && next.lockedThrough && draft.date <= next.lockedThrough) {
    fail('NAS_LOCKED', `${next.lockedThrough} gacha bo‘lgan davr yopilgan`);
  }
  if (!draft.document.trim() || !draft.memo.trim()) {
    fail('NAS_DOCUMENT', 'Hujjat raqami va operatsiya mazmuni majburiy');
  }
  if (draft.lines.length < 2) {
    fail('NAS_LINES', 'Provodkada kamida 2 ta satr (Debet va Kredit) bo‘lishi shart');
  }

  const pol = policyAt(next.policies, draft.date);
  let totalDebit = 0n;
  let totalCredit = 0n;

  for (const line of draft.lines) {
    const acc = getAccountAt(draft.date, line.account);
    if (!acc.postable) {
      fail('NAS_ACCOUNT', `${line.account} guruh hisobvarag‘iga to‘g‘ridan-to‘g‘ri yozib bo‘lmaydi`);
    }
    const dr = minor(line.debit);
    const cr = minor(line.credit);
    if (dr < 0n || cr < 0n || (dr > 0n && cr > 0n) || (dr === 0n && cr === 0n)) {
      fail('NAS_BALANCE', 'Har bir satrda faqat Debet yoki faqat Kredit musbat bo‘lishi kerak');
    }
    if (isCashCode(line.account) && !line.cashAccountId) {
      fail('NAS_CASH_ANALYTIC', `${line.account} pul hisobvarag‘ida kassa/bank tanlanishi shart`);
    }
    if ((line.account === '4010' || line.account === '6010') && (!line.partyId || !line.settlementId)) {
      fail('NAS_PARTY_ANALYTIC', `${line.account} hisobvarag‘ida kontragent va hujjat analitikasi majburiy`);
    }
    totalDebit += dr;
    totalCredit += cr;
  }

  if (totalDebit !== totalCredit || totalDebit === 0n) {
    fail(
      'NAS_UNBALANCED',
      `Debet (${decimalText(totalDebit)}) va Kredit (${decimalText(totalCredit)}) teng emas!`,
    );
  }

  // Apply stock movements atomically if any
  if (draft.stockMovements) {
    for (const m of draft.stockMovements) {
      const qDelta = qty6(m.quantityDelta, true);
      const vDelta = BigInt(m.valueDeltaMinor);
      const cDelta = BigInt(m.costDeltaMinor);
      let sb = next.stocks.find(
        (s) => s.warehouseId === m.warehouseId && s.productId === m.productId,
      );
      if (!sb) {
        sb = {
          id: `${m.warehouseId}:${m.productId}`,
          warehouseId: m.warehouseId,
          productId: m.productId,
          inventoryAccount: m.inventoryAccount as StockBalance['inventoryAccount'],
          quantity: '0.000000',
          valueMinor: '0.00',
          costMinor: '0.00',
          version: 0,
        };
        next.stocks.push(sb);
      }
      const newQ = qty6(sb.quantity) + qDelta;
      const newV = minor(sb.valueMinor) + vDelta;
      const newC = minor(sb.costMinor) + cDelta;
      if (newQ < 0n || newV < 0n) {
        fail('NAS_INSUFFICIENT_STOCK', `Omborda yetarli qoldiq yo‘q (${m.productId})`);
      }
      if (newQ === 0n && newV !== 0n) {
        fail('NAS_STOCK_RESIDUAL', 'Miqdor 0 bo‘lganda ombor qiymati ham 0 bo‘lishi shart');
      }
      sb.quantity = decimalText(newQ, 6);
      sb.valueMinor = decimalText(newV);
      sb.costMinor = decimalText(newC < 0n ? 0n : newC);
      sb.version += 1;
    }
  }

  const prevHash = next.entries.length ? next.entries[next.entries.length - 1].hash : 'GENESIS';
  const seq = next.entries.length + 1;
  const entryCore: Omit<JournalEntry, 'hash'> = {
    id: draft.id ?? uid('je'),
    seq,
    date: draft.date,
    document: draft.document.trim(),
    memo: draft.memo.trim(),
    kind: draft.kind,
    originKind: draft.originKind,
    operationTypeId: draft.operationTypeId,
    operationTypeName: draft.operationTypeName,
    reversalOf: draft.reversalOf,
    replacedBy: draft.replacedBy,
    correctionOf: draft.correctionOf,
    correctionReason: draft.correctionReason,
    policyFrom: pol.effectiveFrom,
    equityRow: draft.equityRow,
    lines: draft.lines,
    stockMovements: draft.stockMovements,
    taxMeta: draft.taxMeta,
    costMeta: draft.costMeta,
    prevHash,
    createdAt: new Date().toISOString(),
  };

  const entry: JournalEntry = {
    ...entryCore,
    hash: fastHash(entryCore),
  };

  const isBackdated = next.entries.some((e) => e.date > entry.date);
  next.entries.push(entry);
  applyIncrementalCashAndDebts(next, entry, isBackdated);

  addActivity(next, {
    actor,
    action: draft.kind === 'REVERSAL' ? 'REVERSE' : 'CREATE',
    entityType: 'entry',
    entityId: entry.id,
    documentRef: entry.document,
    summary: `${entry.document}: ${entry.memo} (${decimalText(totalDebit)} so‘m)`,
    after: { entryId: entry.id, document: entry.document, total: decimalText(totalDebit) },
  });

  return { nextState: next, entry };
}

export function validateAndPostEntry(
  state: LedgerState,
  draft: Omit<JournalEntry, 'id' | 'seq' | 'hash' | 'prevHash' | 'createdAt' | 'policyFrom'> & {
    id?: string;
    skipLockCheck?: boolean;
  },
  actor = 'Bosh hisobchi',
): { nextState: LedgerState; entry: JournalEntry } {
  return postEntryMut(cloneState(state), draft, actor);
}

export function postOpeningBalance(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    cashAccountId: string;
    amount: string;
    equityAccount?: string; // default 8330 Ustav kapitali
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const ca = state.cashAccounts.find((c) => c.id === input.cashAccountId);
  if (!ca) fail('NAS_CASH_ACCOUNT', 'Kassa yoki bank hisobi topilmadi');
  const amt = minor(input.amount);
  if (amt <= 0n) fail('NAS_NUMBER', 'Boshlang‘ich qoldiq musbat bo‘lishi kerak');
  const eq = input.equityAccount ?? '8330';
  return validateAndPostEntry(state, {
    date: input.date,
    document: input.document,
    memo: `Boshlang‘ich qoldiq / Ustav kapitali (${ca.name})`,
    kind: 'OPENING',
    originKind: 'CASH_OPENING',
    equityRow: '010',
    lines: [
      {
        account: ca.glAccount,
        debit: decimalText(amt),
        credit: '0.00',
        cashAccountId: ca.id,
        explanation: `${ca.name} hisobiga boshlang‘ich mablag‘ kirimi`,
      },
      {
        account: eq,
        debit: '0.00',
        credit: decimalText(amt),
        explanation: 'Korxona ustav kapitali / boshlang‘ich kapitali shakllanishi',
      },
    ],
  });
}

export interface PurchaseInput {
  date: string;
  document: string;
  warehouseId: string;
  supplierId: string;
  vatMode: VatMode;
  vatDeductible: boolean;
  items: { productId: string; quantity: string; unitCost: string }[];
  discountAmount?: string;
  acquisitionCostAmount?: string; // Transport/delivery included on same supplier invoice
  paidAmount?: string;
  paymentAccountId?: string;
  dueDate?: string;
  memo?: string;
}

export function postStockReceipt(
  state: LedgerState,
  input: PurchaseInput,
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const wh = next.warehouses.find((w) => w.id === input.warehouseId);
  if (!wh) fail('NAS_WAREHOUSE', 'Ombor topilmadi');
  const sup = next.parties.find((p) => p.id === input.supplierId);
  if (!sup) fail('NAS_PARTY', 'Yetkazib beruvchi topilmadi');

  const pol = policyAt(next.policies, input.date);
  const discountMinor = minor(input.discountAmount ?? '0');
  const acqMinor = minor(input.acquisitionCostAmount ?? '0');
  const alloc = computePurchaseAmounts(input.items, discountMinor, acqMinor);

  const split = splitVat(alloc.gross, input.vatMode, pol.vatRate, pol.vatRegistered, {
    purchase: true,
    deductible: input.vatDeductible,
    priceIncludesVat: true,
  });

  const vatByLine = allocateMinor(split.deductibleMinor, alloc.invoiceLines);
  const settlementId = uid('stl');
  const lines: JournalLine[] = [];
  const stockMovements: NonNullable<JournalEntry['stockMovements']> = [];

  const seenProducts = new Set<string>();
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    if (seenProducts.has(item.productId)) {
      fail('NAS_DUPLICATE_ITEM', 'Xarid hujjatida bitta mahsulot takrorlanmasligi kerak');
    }
    seenProducts.add(item.productId);
    const prod = next.products.find((p) => p.id === item.productId);
    if (!prod) fail('NAS_PRODUCT', `Mahsulot topilmadi: ${item.productId}`);
    const netCost = alloc.invoiceLines[i] - vatByLine[i];
    const q = qty6(item.quantity);
    lines.push({
      account: prod.inventoryAccount,
      debit: decimalText(netCost),
      credit: '0.00',
      productId: prod.id,
      warehouseId: wh.id,
      explanation: `${prod.name} (${item.quantity} ${prod.unit}) ombor tannarxiga kirim (chegirma va transport taqsimoti bilan)`,
    });
    stockMovements.push({
      warehouseId: wh.id,
      productId: prod.id,
      inventoryAccount: prod.inventoryAccount,
      quantityDelta: decimalText(q, 6),
      valueDeltaMinor: netCost.toString(),
      costDeltaMinor: netCost.toString(),
    });
  }

  if (split.deductibleMinor > 0n) {
    lines.push({
      account: '4410',
      debit: decimalText(split.deductibleMinor),
      credit: '0.00',
      taxType: 'VAT',
      explanation: `Xarid bo‘yicha hisobga olinadigan QQS (${pol.vatRate}%)`,
    });
  }

  lines.push({
    account: '6010',
    debit: '0.00',
    credit: decimalText(alloc.gross),
    partyId: sup.id,
    settlementId,
    settlementFlow: '020',
    dueDate: input.dueDate,
    explanation: `${sup.name} yetkazib beruvchi oldidagi jami schyot-faktura majburiyati`,
  });

  const paidMinor = minor(input.paidAmount ?? '0');
  if (paidMinor > alloc.gross) {
    fail('NAS_OVERPAYMENT', 'To‘lov summasi xarid hujjati qiymatidan katta bo‘lishi mumkin emas');
  }

  const debtRemaining = alloc.gross - paidMinor;
  next.debts.push({
    id: uid('dbt'),
    type: 'PAYABLE',
    partyId: sup.id,
    settlementId,
    settlementFlow: '020',
    document: input.document,
    date: input.date,
    dueDate: input.dueDate,
    originalMinor: decimalText(alloc.gross),
    remainingMinor: decimalText(debtRemaining),
    status: debtRemaining === 0n ? 'PAID' : paidMinor > 0n ? 'PARTIAL' : 'OPEN',
  });

  if (paidMinor > 0n) {
    const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'To‘lov uchun kassa/bank hisobi tanlanishi shart');
    lines.push({
      account: '6010',
      debit: decimalText(paidMinor),
      credit: '0.00',
      partyId: sup.id,
      settlementId,
      settlementFlow: '020',
      explanation: `${sup.name} ga xarid bo‘yicha to‘lov`,
    });
    lines.push({
      account: ca.glAccount,
      debit: '0.00',
      credit: decimalText(paidMinor),
      cashAccountId: ca.id,
      cashFlow: '020',
      explanation: `${ca.name} hisobidan pul chiqimi`,
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: input.memo?.trim() || `Tovar xaridi (${sup.name})`,
    kind: 'NORMAL',
    originKind: 'STOCK_RECEIPT',
    lines,
    stockMovements,
    taxMeta: {
      type: 'VAT',
      direction: 'INPUT',
      mode: input.vatMode,
      rate: split.rate,
      grossMinor: alloc.gross.toString(),
      deductibleMinor: split.deductibleMinor.toString(),
    },
    costMeta: {
      goodsGrossMinor: alloc.goodsGross.toString(),
      discountMinor: discountMinor.toString(),
      acquisitionMinor: acqMinor.toString(),
      netInventoryCostMinor: (alloc.gross - split.deductibleMinor).toString(),
    },
  });
}

/**
 * Separate transport/carrier invoice allocated onto existing warehouse stock (4-son BHMS 22-band).
 */
export function postExternalTransportCost(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    carrierId: string;
    warehouseId: string;
    productIds: string[];
    freightGrossAmount: string;
    vatMode: VatMode;
    vatDeductible: boolean;
    paidAmount?: string;
    paymentAccountId?: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const carrier = next.parties.find((p) => p.id === input.carrierId);
  if (!carrier) fail('NAS_PARTY', 'Transport tashuvchi topilmadi');
  const pol = policyAt(next.policies, input.date);
  const gross = minor(input.freightGrossAmount);
  if (gross <= 0n) fail('NAS_NUMBER', 'Transport summasi musbat bo‘lishi kerak');

  const split = splitVat(gross, input.vatMode, pol.vatRate, pol.vatRegistered, {
    purchase: true,
    deductible: input.vatDeductible,
    priceIncludesVat: true,
  });
  const capitalizable = gross - split.deductibleMinor;

  const targets = input.productIds.map((pid) => {
    const sb = next.stocks.find((s) => s.warehouseId === input.warehouseId && s.productId === pid);
    if (!sb || qty6(sb.quantity) <= 0n) {
      fail('NAS_INSUFFICIENT_STOCK', 'Transport xarajatini taqsimlash uchun omborda qoldiq bo‘lishi kerak');
    }
    return sb;
  });

  const weights = targets.map((s) => minor(s.valueMinor));
  const shares = apportionMinor(capitalizable, weights);
  const settlementId = uid('stl');
  const lines: JournalLine[] = [];
  const stockMovements: NonNullable<JournalEntry['stockMovements']> = [];

  targets.forEach((sb, idx) => {
    const prod = next.products.find((p) => p.id === sb.productId)!;
    lines.push({
      account: sb.inventoryAccount,
      debit: decimalText(shares[idx]),
      credit: '0.00',
      productId: sb.productId,
      warehouseId: sb.warehouseId,
      explanation: `${prod.name} tannarxiga transport xarajati (${carrier.name}) qo‘shilishi`,
    });
    stockMovements.push({
      warehouseId: sb.warehouseId,
      productId: sb.productId,
      inventoryAccount: sb.inventoryAccount,
      quantityDelta: '0.000000',
      valueDeltaMinor: shares[idx].toString(),
      costDeltaMinor: shares[idx].toString(),
    });
  });

  if (split.deductibleMinor > 0n) {
    lines.push({
      account: '4410',
      debit: decimalText(split.deductibleMinor),
      credit: '0.00',
      taxType: 'VAT',
      explanation: 'Transport xizmati bo‘yicha hisobga olinadigan QQS',
    });
  }

  lines.push({
    account: '6010',
    debit: '0.00',
    credit: decimalText(gross),
    partyId: carrier.id,
    settlementId,
    settlementFlow: '020',
    explanation: `Transport tashuvchi (${carrier.name}) oldidagi qarz`,
  });

  const paid = minor(input.paidAmount ?? '0');
  next.debts.push({
    id: uid('dbt'),
    type: 'PAYABLE',
    partyId: carrier.id,
    settlementId,
    settlementFlow: '020',
    document: input.document,
    date: input.date,
    originalMinor: decimalText(gross),
    remainingMinor: decimalText(gross - paid),
    status: gross === paid ? 'PAID' : paid > 0n ? 'PARTIAL' : 'OPEN',
  });

  if (paid > 0n) {
    const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'To‘lov hisobi tanlanishi shart');
    lines.push({
      account: '6010',
      debit: decimalText(paid),
      credit: '0.00',
      partyId: carrier.id,
      settlementId,
      settlementFlow: '020',
      explanation: 'Tashuvchiga to‘lov',
    });
    lines.push({
      account: ca.glAccount,
      debit: '0.00',
      credit: decimalText(paid),
      cashAccountId: ca.id,
      cashFlow: '020',
      explanation: `${ca.name} dan transport to‘lovi`,
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Transport xarajatini tannarxga qo‘shish (${carrier.name})`,
    kind: 'NORMAL',
    originKind: 'STOCK_FREIGHT',
    lines,
    stockMovements,
  });
}

/**
 * Full Production & Costing (1010 -> 2010, 2510 overhead allocation, NZP retention, 2010 -> 2810).
 */
export interface ProductionBatchInput {
  date: string;
  document: string;
  rawWarehouseId: string;
  finishedWarehouseId: string;
  materials: { productId: string; quantity: string }[];
  directLaborMinor?: string; // if entered directly or already accrued via payroll (use from2010Balance if already posted)
  electricityCostMinor?: string; // direct utility payable to energy supplier or accrued
  overhead2510AllocateMinor?: string; // pull accumulated 2510 balance into 2010
  wipRetentionMinor?: string; // Tugallanmagan ishlab chiqarish (NZP) qoldig'i in 2010
  outputs: { productId: string; quantity: string; weightShare?: number }[];
}

export function postProductionBatch(
  state: LedgerState,
  input: ProductionBatchInput,
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  if (input.outputs.length === 0) fail('NAS_LINES', 'Kamida 1 ta tayyor mahsulot chiqimi bo‘lishi kerak');

  const lines: JournalLine[] = [];
  const stockMovements: NonNullable<JournalEntry['stockMovements']> = [];
  let total2010In = 0n;

  const seenMats = new Set<string>();
  // 1. Raw materials 1010 -> 2010 (AVECO)
  for (const mat of input.materials) {
    if (seenMats.has(mat.productId)) {
      fail('NAS_DUPLICATE_ITEM', 'Ishlab chiqarish sarfida bitta xomashyo takrorlanmasligi kerak');
    }
    seenMats.add(mat.productId);
    const q = qty6(mat.quantity);
    if (q <= 0n) fail('NAS_NUMBER', 'Xomashyo miqdori musbat bo‘lishi kerak');
    const sb = next.stocks.find(
      (s) => s.warehouseId === input.rawWarehouseId && s.productId === mat.productId,
    );
    if (!sb) fail('NAS_INSUFFICIENT_STOCK', `Xomashyo omborda topilmadi: ${mat.productId}`);
    const oldQ = qty6(sb.quantity);
    const oldV = minor(sb.valueMinor);
    if (q > oldQ || oldQ === 0n) {
      fail('NAS_INSUFFICIENT_STOCK', `Xomashyo qoldig‘i yetarli emas (${mat.productId})`);
    }
    const matCost = q === oldQ ? oldV : roundRatio(oldV * q, oldQ);
    const prod = next.products.find((p) => p.id === mat.productId)!;
    total2010In += matCost;

    lines.push({
      account: '2010',
      debit: decimalText(matCost),
      credit: '0.00',
      productId: prod.id,
      explanation: `${prod.name} (${mat.quantity} ${prod.unit}) asosiy ishlab chiqarish tannarxiga`,
    });
    lines.push({
      account: prod.inventoryAccount,
      debit: '0.00',
      credit: decimalText(matCost),
      productId: prod.id,
      warehouseId: input.rawWarehouseId,
      explanation: `${prod.name} ombordan ishlab chiqarishga hisobdan chiqarildi`,
    });
    stockMovements.push({
      warehouseId: input.rawWarehouseId,
      productId: prod.id,
      inventoryAccount: prod.inventoryAccount,
      quantityDelta: `-${decimalText(q, 6)}`,
      valueDeltaMinor: (-matCost).toString(),
      costDeltaMinor: (-matCost).toString(),
    });
  }

  // 2. Direct electricity/energy cost (6010/6990 -> 2010)
  const elecMinor = minor(input.electricityCostMinor ?? '0');
  if (elecMinor > 0n) {
    total2010In += elecMinor;
    lines.push({
      account: '2010',
      debit: decimalText(elecMinor),
      credit: '0.00',
      explanation: 'Ishlab chiqarish elektr energiyasi va kommunal xarajati',
    });
    lines.push({
      account: '6990',
      debit: '0.00',
      credit: decimalText(elecMinor),
      explanation: 'Elektr energiyasi bo‘yicha joriy majburiyat',
    });
  }

  // 3. Direct labor accrued into 2010 if specified inline (optional when payroll ran separately)
  const laborMinor = minor(input.directLaborMinor ?? '0');
  if (laborMinor > 0n) {
    total2010In += laborMinor;
    lines.push({
      account: '2010',
      debit: decimalText(laborMinor),
      credit: '0.00',
      explanation: 'Ishlab chiqarish xodimlari bevosita ish haqi va ijtimoiy soliq ulushi',
    });
    lines.push({
      account: '6710',
      debit: '0.00',
      credit: decimalText(laborMinor),
      explanation: 'Ishlab chiqarish ish haqi bo‘yicha xodimlar oldidagi qarz',
    });
  }

  // 4. Allocate 2510 (Umumishlab chiqarish xarajatlari) -> 2010
  const alloc2510 = minor(input.overhead2510AllocateMinor ?? '0');
  if (alloc2510 > 0n) {
    const curBalances = accountBalances(next.entries, (e) => e.date <= input.date);
    const avail2510 = curBalances.get('2510') ?? 0n;
    if (alloc2510 > avail2510) {
      fail(
        'NAS_UNALLOCATED',
        `2510 hisobvarag‘ida taqsimlash uchun yetarli qoldiq yo‘q (mavjud: ${decimalText(avail2510)})`,
      );
    }
    total2010In += alloc2510;
    lines.push({
      account: '2010',
      debit: decimalText(alloc2510),
      credit: '0.00',
      explanation: 'Umumishlab chiqarish (sex) xarajatlarini (2510) tannarxga taqsimlash',
    });
    lines.push({
      account: '2510',
      debit: '0.00',
      credit: decimalText(alloc2510),
      explanation: '2510 umumishlab chiqarish hisobvarag‘i yopilishi',
    });
  }

  // Also include pre-existing 2010 WIP balance when calculating total finished pool if user leaves less WIP
  const existing2010 = (accountBalances(next.entries, (e) => e.date <= input.date).get('2010') ?? 0n);
  const pool2010 = existing2010 + total2010In;
  const wipKeep = minor(input.wipRetentionMinor ?? '0');
  if (wipKeep >= pool2010) {
    fail('NAS_COST_POOL', 'Tugallanmagan ishlab chiqarish (NZP) jami ishlab chiqarish xarajatidan kichik bo‘lishi kerak');
  }

  const finishedTotalCost = pool2010 - wipKeep;
  const outputWeights = input.outputs.map((o) => {
    const q = qty6(o.quantity);
    if (q <= 0n) fail('NAS_NUMBER', 'Tayyor mahsulot miqdori musbat bo‘lishi kerak');
    return o.weightShare ? BigInt(Math.round(o.weightShare * 1000)) : q;
  });
  const allocatedCosts = apportionMinor(finishedTotalCost, outputWeights);

  for (let i = 0; i < input.outputs.length; i++) {
    const out = input.outputs[i];
    const prod = next.products.find((p) => p.id === out.productId);
    if (!prod) fail('NAS_PRODUCT', `Tayyor mahsulot topilmadi: ${out.productId}`);
    const cost = allocatedCosts[i];
    lines.push({
      account: '2810',
      debit: decimalText(cost),
      credit: '0.00',
      productId: prod.id,
      warehouseId: input.finishedWarehouseId,
      explanation: `${prod.name} (${out.quantity} ${prod.unit}) tayyor mahsulot omboriga tannarxda kirim`,
    });
    lines.push({
      account: '2010',
      debit: '0.00',
      credit: decimalText(cost),
      productId: prod.id,
      explanation: `${prod.name} ishlab chiqarishdan tayyor mahsulotga o‘tkazildi`,
    });
    stockMovements.push({
      warehouseId: input.finishedWarehouseId,
      productId: prod.id,
      inventoryAccount: '2810',
      quantityDelta: decimalText(qty6(out.quantity), 6),
      valueDeltaMinor: cost.toString(),
      costDeltaMinor: cost.toString(),
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Ishlab chiqarish va tannarx kalkulyatsiyasi (${input.outputs.length} xil mahsulot)`,
    kind: 'NORMAL',
    originKind: 'PRODUCTION',
    lines,
    stockMovements,
    costMeta: {
      materialCostMinor: (total2010In - elecMinor - laborMinor - alloc2510).toString(),
      electricityMinor: elecMinor.toString(),
      directLaborMinor: laborMinor.toString(),
      overhead2510Minor: alloc2510.toString(),
      wipRemainingMinor: wipKeep.toString(),
      finishedTotalCostMinor: finishedTotalCost.toString(),
      outputs: input.outputs.map((o, idx) => ({
        productId: o.productId,
        quantity: o.quantity,
        totalCostMinor: allocatedCosts[idx].toString(),
        unitCostMinor: roundRatio(allocatedCosts[idx] * 1_000_000n, qty6(o.quantity)).toString(),
      })),
    },
  });
}

/**
 * Separate Selling Price calculator (strictly distinct from inventory cost).
 */
export function calculateSellingPrice(input: {
  unitCostMinor: string;
  sellingExpensePct: number;
  targetMarginPct: number;
  discountPct: number;
  vatMode: VatMode;
  vatRatePct: number;
}): PricingCalculation {
  const cost = minor(input.unitCostMinor);
  if (cost <= 0n) fail('NAS_NUMBER', 'Birlik tannarxi musbat bo‘lishi kerak');
  const sellExp = roundRatio(cost * BigInt(Math.round(input.sellingExpensePct * 100)), 10000n);
  const fullBase = cost + sellExp;
  const profit = roundRatio(fullBase * BigInt(Math.round(input.targetMarginPct * 100)), 10000n);
  const beforeDisc = fullBase + profit;
  const discount = roundRatio(beforeDisc * BigInt(Math.round(input.discountPct * 100)), 10000n);
  const netPrice = beforeDisc - discount;
  const vatRate = input.vatMode === 'STANDARD' ? input.vatRatePct : 0;
  const vatAmt = roundRatio(netPrice * BigInt(Math.round(vatRate * 100)), 10000n);
  const finalPrice = netPrice + vatAmt;

  return {
    unitCostMinor: decimalText(cost),
    sellingExpensePct: input.sellingExpensePct,
    sellingExpenseMinor: decimalText(sellExp),
    targetMarginPct: input.targetMarginPct,
    plannedProfitMinor: decimalText(profit),
    discountPct: input.discountPct,
    discountMinor: decimalText(discount),
    vatMode: input.vatMode,
    vatRatePct: vatRate,
    netPriceBeforeVatMinor: decimalText(netPrice),
    vatAmountMinor: decimalText(vatAmt),
    finalSalePriceMinor: decimalText(finalPrice),
  };
}

export interface SaleInput {
  date: string;
  document: string;
  warehouseId: string;
  customerId?: string;
  vatMode: VatMode;
  items: { productId: string; quantity: string; lineTotalGross: string }[];
  discountAmount?: string;
  paidAmount: string;
  paymentAccountId?: string;
  dueDate?: string;
  memo?: string;
}

export function postSale(
  state: LedgerState,
  input: SaleInput,
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const wh = next.warehouses.find((w) => w.id === input.warehouseId);
  if (!wh) fail('NAS_WAREHOUSE', 'Ombor topilmadi');
  const pol = policyAt(next.policies, input.date);
  if (input.items.length === 0) fail('NAS_LINES', 'Sotuv satrlari bo‘sh bo‘lmasligi kerak');

  const lines: JournalLine[] = [];
  const stockMovements: NonNullable<JournalEntry['stockMovements']> = [];

  const lineGrosses = input.items.map((i) => minor(i.lineTotalGross));
  const totalBeforeDisc = lineGrosses.reduce((a, b) => a + b, 0n);
  const discount = minor(input.discountAmount ?? '0');
  if (discount >= totalBeforeDisc) fail('NAS_DISCOUNT', 'Chegirma sotuv summasidan katta');
  const netLines = allocateMinor(totalBeforeDisc - discount, lineGrosses);
  const gross = totalBeforeDisc - discount;

  const split = splitVat(gross, input.vatMode, pol.vatRate, pol.vatRegistered, {
    purchase: false,
    priceIncludesVat: true,
  });
  const vatByLine = allocateMinor(split.vatMinor, netLines);

  let totalCogs = 0n;
  const seenSaleProducts = new Set<string>();
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    if (seenSaleProducts.has(item.productId)) {
      fail('NAS_DUPLICATE_ITEM', 'Sotuv hujjatida bitta mahsulot takrorlanmasligi kerak');
    }
    seenSaleProducts.add(item.productId);
    const prod = next.products.find((p) => p.id === item.productId);
    if (!prod) fail('NAS_PRODUCT', `Mahsulot topilmadi: ${item.productId}`);
    const q = qty6(item.quantity);
    if (q <= 0n) fail('NAS_NUMBER', 'Sotuv miqdori musbat bo‘lishi kerak');
    const sb = next.stocks.find((s) => s.warehouseId === wh.id && s.productId === prod.id);
    if (!sb) fail('NAS_INSUFFICIENT_STOCK', `${prod.name} omborda mavjud emas`);
    const oldQ = qty6(sb.quantity);
    const oldV = minor(sb.valueMinor);
    if (q > oldQ || oldQ === 0n) fail('NAS_INSUFFICIENT_STOCK', `${prod.name} qoldig‘i yetarli emas`);

    const cogs = q === oldQ ? oldV : roundRatio(oldV * q, oldQ);
    totalCogs += cogs;
    const rev = netLines[i] - vatByLine[i];
    const revAcc = prod.inventoryAccount === '2810' ? '9010' : '9020';
    const cogsAcc = prod.inventoryAccount === '2810' ? '9110' : '9120';

    lines.push({
      account: revAcc,
      debit: '0.00',
      credit: decimalText(rev),
      productId: prod.id,
      explanation: `${prod.name} sotuvidan QQSsiz sof tushum`,
    });
    lines.push({
      account: cogsAcc,
      debit: decimalText(cogs),
      credit: '0.00',
      productId: prod.id,
      explanation: `${prod.name} sotilgan mahsulot tannarxi (AVECO)`,
    });
    lines.push({
      account: prod.inventoryAccount,
      debit: '0.00',
      credit: decimalText(cogs),
      productId: prod.id,
      warehouseId: wh.id,
      explanation: `${prod.name} (${item.quantity} ${prod.unit}) ombordan chiqimi`,
    });
    stockMovements.push({
      warehouseId: wh.id,
      productId: prod.id,
      inventoryAccount: prod.inventoryAccount,
      quantityDelta: `-${decimalText(q, 6)}`,
      valueDeltaMinor: (-cogs).toString(),
      costDeltaMinor: (-cogs).toString(),
    });
  }

  if (split.vatMinor > 0n) {
    lines.push({
      account: '6410',
      debit: '0.00',
      credit: decimalText(split.vatMinor),
      taxType: 'VAT',
      explanation: `Sotuv bo‘yicha budjetga hisoblangan QQS (${pol.vatRate}%)`,
    });
  }

  const paid = minor(input.paidAmount);
  if (paid > gross) fail('NAS_OVERPAYMENT', 'To‘lov summasi sotuv summasidan katta');
  const debt = gross - paid;

  if (debt > 0n) {
    if (!input.customerId) fail('NAS_PARTY_ANALYTIC', 'Nasiya savdo uchun xaridor tanlanishi shart');
    const cust = next.parties.find((p) => p.id === input.customerId);
    if (!cust) fail('NAS_PARTY', 'Xaridor topilmadi');
    const settlementId = uid('stl');
    lines.push({
      account: '4010',
      debit: decimalText(gross),
      credit: '0.00',
      partyId: cust.id,
      settlementId,
      settlementFlow: '010',
      dueDate: input.dueDate,
      explanation: `${cust.name} xaridordan olinadigan debitorlik qarzi`,
    });
    if (paid > 0n) {
      const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
      if (!ca) fail('NAS_CASH_ACCOUNT', 'Qisman to‘lov hisobi tanlanishi shart');
      lines.push({
        account: ca.glAccount,
        debit: decimalText(paid),
        credit: '0.00',
        cashAccountId: ca.id,
        cashFlow: '010',
        explanation: `${ca.name} hisobiga qisman to‘lov tushumi`,
      });
      lines.push({
        account: '4010',
        debit: '0.00',
        credit: decimalText(paid),
        partyId: cust.id,
        settlementId,
        settlementFlow: '010',
        explanation: `${cust.name} qarzining to‘langan qismi`,
      });
    }
    next.debts.push({
      id: uid('dbt'),
      type: 'RECEIVABLE',
      partyId: cust.id,
      settlementId,
      settlementFlow: '010',
      document: input.document,
      date: input.date,
      dueDate: input.dueDate,
      originalMinor: decimalText(gross),
      remainingMinor: decimalText(debt),
      status: paid > 0n ? 'PARTIAL' : 'OPEN',
    });
  } else {
    const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'To‘lov qabul qiluvchi kassa/bank tanlanishi shart');
    lines.push({
      account: ca.glAccount,
      debit: decimalText(paid),
      credit: '0.00',
      cashAccountId: ca.id,
      cashFlow: '010',
      explanation: `${ca.name} hisobiga to‘liq tushum`,
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: input.memo?.trim() || `Mahsulot/tovar sotish`,
    kind: 'NORMAL',
    originKind: 'SALE',
    lines,
    stockMovements,
    taxMeta: {
      type: 'VAT',
      direction: 'OUTPUT',
      mode: input.vatMode,
      rate: split.rate,
      grossMinor: gross.toString(),
      vatMinor: split.vatMinor.toString(),
      netRevenueMinor: split.baseMinor.toString(),
    },
    costMeta: {
      cogsMinor: totalCogs.toString(),
      grossProfitMinor: (split.baseMinor - totalCogs).toString(),
    },
  });
}

/**
 * Customer Sale Return (9040 / 9010 reversal, 6410 VAT adjustment, 2810/2910 stock return, 4010/5010 refund).
 */
export function postSaleReturn(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    warehouseId: string;
    customerId?: string;
    productId: string;
    quantity: string;
    returnGrossAmount: string;
    restoreCostMinor: string;
    vatMode: VatMode;
    refundAccountId?: string; // if cash refunded; otherwise reduces 4010 receivable
    debtId?: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const prod = next.products.find((p) => p.id === input.productId);
  if (!prod) fail('NAS_PRODUCT', 'Mahsulot topilmadi');
  const pol = policyAt(next.policies, input.date);
  const gross = minor(input.returnGrossAmount);
  const cost = minor(input.restoreCostMinor);
  const q = qty6(input.quantity);
  if (gross <= 0n || cost <= 0n || q <= 0n) fail('NAS_NUMBER', 'Qaytish summasi va miqdori musbat bo‘lishi shart');

  const split = splitVat(gross, input.vatMode, pol.vatRate, pol.vatRegistered, {
    purchase: false,
    priceIncludesVat: true,
  });
  const revAcc = prod.inventoryAccount === '2810' ? '9010' : '9020';
  const cogsAcc = prod.inventoryAccount === '2810' ? '9110' : '9120';

  const lines: JournalLine[] = [
    {
      account: revAcc,
      debit: decimalText(split.baseMinor),
      credit: '0.00',
      productId: prod.id,
      explanation: `${prod.name} sotuvdan qaytishi sababli sof tushumni kamaytirish`,
    },
  ];
  if (split.vatMinor > 0n) {
    lines.push({
      account: '6410',
      debit: decimalText(split.vatMinor),
      credit: '0.00',
      taxType: 'VAT',
      explanation: 'Sotuvdan qaytgan tovar bo‘yicha QQSni kamaytirish',
    });
  }

  if (input.debtId) {
    const debt = next.debts.find((d) => d.id === input.debtId && d.type === 'RECEIVABLE');
    if (!debt) fail('NAS_DEBT', 'Tegishli debitorlik qarzi topilmadi');
    if (gross > minor(debt.remainingMinor)) {
      fail('NAS_OVERPAYMENT', 'Qaytish summasi qolgan debitorlik qarzidan katta');
    }
    lines.push({
      account: '4010',
      debit: '0.00',
      credit: decimalText(gross),
      partyId: debt.partyId,
      settlementId: debt.settlementId,
      settlementFlow: '010',
      explanation: 'Qaytish hisobiga xaridorning debitorlik qarzini kamaytirish',
    });
  } else {
    const ca = next.cashAccounts.find((c) => c.id === input.refundAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'Pulni qaytarish uchun kassa/bank hisobi tanlanishi shart');
    lines.push({
      account: ca.glAccount,
      debit: '0.00',
      credit: decimalText(gross),
      cashAccountId: ca.id,
      cashFlow: '040',
      explanation: `${ca.name} dan xaridorga pul qaytarilishi`,
    });
  }

  lines.push({
    account: prod.inventoryAccount,
    debit: decimalText(cost),
    credit: '0.00',
    productId: prod.id,
    warehouseId: input.warehouseId,
    explanation: `${prod.name} (${input.quantity} ${prod.unit}) omborga tannarxda qaytarildi`,
  });
  lines.push({
    account: cogsAcc,
    debit: '0.00',
    credit: decimalText(cost),
    productId: prod.id,
    explanation: 'Qaytgan mahsulot tannarxini tiklash',
  });

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Sotuvdan qaytish: ${prod.name}`,
    kind: 'NORMAL',
    originKind: 'SALE_RETURN',
    lines,
    stockMovements: [
      {
        warehouseId: input.warehouseId,
        productId: prod.id,
        inventoryAccount: prod.inventoryAccount,
        quantityDelta: decimalText(q, 6),
        valueDeltaMinor: cost.toString(),
        costDeltaMinor: cost.toString(),
      },
    ],
  });
}

/**
 * Automatic HR & Payroll calculation and department cost allocation (2010, 2510, 9410, 9420).
 */
export function postPayroll(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    monthLabel: string;
    payImmediately: boolean;
    paymentAccountId?: string;
    entries: { employeeId: string; grossSalaryMinor: string; advanceDeductMinor?: string }[];
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  if (input.entries.length === 0) fail('NAS_LINES', 'Kamida 1 ta xodim tanlanishi kerak');
  const pol = policyAt(next.policies, input.date);
  const pitRateScaled = scaled(pol.pitRate, 4);
  const socialRateScaled = scaled(pol.socialRate, 4);

  const lines: JournalLine[] = [];
  let totalGross = 0n;
  let totalPit = 0n;
  let totalSocial = 0n;
  let totalAdv = 0n;
  let totalNet = 0n;

  for (const row of input.entries) {
    const emp = next.employees.find((e) => e.id === row.employeeId);
    if (!emp) fail('NAS_EMPLOYEE', `Xodim topilmadi: ${row.employeeId}`);
    const gross = minor(row.grossSalaryMinor);
    const adv = minor(row.advanceDeductMinor ?? '0');
    if (gross <= 0n || adv > gross) fail('NAS_NUMBER', `${emp.fullName} ish haqi yoki avansi noto‘g‘ri`);

    const pit = roundRatio(gross * pitRateScaled, 1_000_000n);
    const social = roundRatio(gross * socialRateScaled, 1_000_000n);
    const net = gross - pit - adv;
    if (net < 0n) fail('NAS_NUMBER', `${emp.fullName} ushlanmalari ish haqidan katta`);

    const expAcc = departmentExpenseAccount(emp.department);
    totalGross += gross;
    totalPit += pit;
    totalSocial += social;
    totalAdv += adv;
    totalNet += net;

    lines.push({
      account: expAcc,
      debit: decimalText(gross),
      credit: '0.00',
      employeeId: emp.id,
      explanation: `${emp.fullName} (${emp.position}) ish haqi (${expAcc})`,
    });
    lines.push({
      account: expAcc,
      debit: decimalText(social),
      credit: '0.00',
      employeeId: emp.id,
      explanation: `${emp.fullName} uchun ijtimoiy soliq ${pol.socialRate}% (${expAcc})`,
    });
  }

  lines.push({
    account: '6710',
    debit: '0.00',
    credit: decimalText(totalGross),
    explanation: `Hisoblangan yalpi ish haqi (${input.monthLabel})`,
  });
  lines.push({
    account: '6520',
    debit: '0.00',
    credit: decimalText(totalSocial),
    taxType: 'SOCIAL',
    explanation: `Ijtimoiy soliq majburiyati (${pol.socialRate}%)`,
  });

  if (totalPit > 0n || totalAdv > 0n) {
    lines.push({
      account: '6710',
      debit: decimalText(totalPit + totalAdv),
      credit: '0.00',
      explanation: 'Ish haqidan JShODS va oldingi avans ushlanmalari',
    });
    if (totalPit > 0n) {
      lines.push({
        account: '6410',
        debit: '0.00',
        credit: decimalText(totalPit),
        taxType: 'PIT',
        explanation: `Ushlab qolingan JShODS (${pol.pitRate}%, shu jumladan 0.1% ShJBPH)`,
      });
    }
    if (totalAdv > 0n) {
      lines.push({
        account: '4210',
        debit: '0.00',
        credit: decimalText(totalAdv),
        explanation: 'Oldin berilgan ish haqi avansini hisobga olish',
      });
    }
  }

  if (input.payImmediately && totalNet > 0n) {
    const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'Ish haqi to‘lovi uchun kassa/bank hisobi tanlanishi shart');
    lines.push({
      account: '6710',
      debit: decimalText(totalNet),
      credit: '0.00',
      explanation: 'Xodimlarga sof ish haqi to‘lanishi',
    });
    lines.push({
      account: ca.glAccount,
      debit: '0.00',
      credit: decimalText(totalNet),
      cashAccountId: ca.id,
      cashFlow: '030',
      explanation: `${ca.name} dan ish haqi to‘lovi`,
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Ish haqi vedomosti (${input.monthLabel})`,
    kind: 'NORMAL',
    originKind: 'PAYROLL',
    lines,
    taxMeta: {
      pitMinor: totalPit.toString(),
      socialMinor: totalSocial.toString(),
      grossPayrollMinor: totalGross.toString(),
      netPaidMinor: input.payImmediately ? totalNet.toString() : '0',
    },
  });
}

/**
 * Monthly Depreciation for Fixed Assets (0100 -> 0200).
 */
export function postMonthlyDepreciation(
  state: LedgerState,
  input: { date: string; document: string; monthLabel: string },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const active = next.fixedAssets.filter((a) => a.isActive && a.commissionedDate <= input.date);
  if (active.length === 0) fail('NAS_ASSET', 'Amortizatsiya hisoblash uchun faol asosiy vositalar yo‘q');

  const lines: JournalLine[] = [];
  for (const fa of active) {
    const depreciable = minor(fa.initialCostMinor) - minor(fa.residualValueMinor);
    const already = minor(fa.accumulatedDepMinor);
    if (already >= depreciable || fa.usefulLifeMonths <= 0) continue;
    let monthly = roundRatio(depreciable, BigInt(fa.usefulLifeMonths));
    if (already + monthly > depreciable) {
      monthly = depreciable - already;
    }
    if (monthly <= 0n) continue;

    lines.push({
      account: fa.expenseTarget,
      debit: decimalText(monthly),
      credit: '0.00',
      assetId: fa.id,
      explanation: `${fa.name} oylik amortizatsiyasi (${fa.expenseTarget})`,
    });
    lines.push({
      account: fa.depreciationAccount,
      debit: '0.00',
      credit: decimalText(monthly),
      assetId: fa.id,
      explanation: `${fa.name} eskirishi jamlanishi (${fa.depreciationAccount})`,
    });
    fa.accumulatedDepMinor = decimalText(already + monthly);
  }

  if (lines.length === 0) {
    fail('NAS_NO_CHANGE', 'Barcha asosiy vositalar to‘liq amortizatsiya qilingan');
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Asosiy vositalar oylik amortizatsiyasi (${input.monthLabel})`,
    kind: 'NORMAL',
    originKind: 'DEPRECIATION',
    lines,
  });
}

/**
 * Foreign Currency Receipt/Payment & Period-End Revaluation (5020/5210, 9540/9620).
 */
export function postFxOperation(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    cashAccountId: string;
    direction: 'IN' | 'OUT';
    foreignAmount: string;
    exchangeRate: string;
    counterAccount: string; // e.g., 4010, 6010, 6810, 8330
    partyId?: string;
    memo?: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const ca = next.cashAccounts.find((c) => c.id === input.cashAccountId);
  if (!ca || !isForeignCashCode(ca.glAccount)) {
    fail('NAS_FX_ACCOUNT', 'Valyuta hisobi (5020/5210) tanlanishi shart');
  }
  const fxMinor = minor(input.foreignAmount);
  const rateMinor = minor(input.exchangeRate);
  if (fxMinor <= 0n || rateMinor <= 0n) fail('NAS_NUMBER', 'Valyuta summasi va kursi musbat bo‘lishi kerak');

  const uzsMinor = roundRatio(fxMinor * rateMinor, 100n);
  next.lastFxRates[ca.currency] = decimalText(rateMinor);
  const settlementId = input.partyId ? uid('stl') : undefined;
  const isIncoming = input.direction === 'IN';

  const lines: JournalLine[] = [
    {
      account: ca.glAccount,
      debit: isIncoming ? decimalText(uzsMinor) : '0.00',
      credit: isIncoming ? '0.00' : decimalText(uzsMinor),
      cashAccountId: ca.id,
      cashFlow: isIncoming ? '010' : '020',
      currency: ca.currency,
      foreignAmount: decimalText(fxMinor),
      exchangeRate: decimalText(rateMinor),
      explanation: `${ca.name}: ${input.foreignAmount} ${ca.currency} × ${input.exchangeRate}`,
    },
    {
      account: input.counterAccount,
      debit: isIncoming ? '0.00' : decimalText(uzsMinor),
      credit: isIncoming ? decimalText(uzsMinor) : '0.00',
      partyId: input.partyId,
      settlementId,
      settlementFlow: isIncoming ? '010' : '020',
      explanation: `Valyuta operatsiyasi korrespondensiyasi (${input.counterAccount})`,
    },
  ];

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: input.memo?.trim() || `Valyuta operatsiyasi (${ca.currency})`,
    kind: 'NORMAL',
    originKind: 'FX_OPERATION',
    lines,
  });
}

export function postFxRevaluation(
  state: LedgerState,
  input: { date: string; document: string; cashAccountId: string; newRate: string },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const ca = next.cashAccounts.find((c) => c.id === input.cashAccountId);
  if (!ca || !isForeignCashCode(ca.glAccount)) fail('NAS_FX_ACCOUNT', 'Valyuta hisobi topilmadi');
  const fxBal = minor(ca.foreignMinor ?? '0');
  const oldUzs = minor(ca.balanceMinor, true);
  const rate = minor(input.newRate);
  if (rate <= 0n) fail('NAS_NUMBER', 'Kurs musbat bo‘lishi kerak');
  const targetUzs = roundRatio(fxBal * rate, 100n);
  const diff = targetUzs - oldUzs;
  if (diff === 0n) fail('NAS_NO_CHANGE', 'Kurs farqi nolga teng');

  next.lastFxRates[ca.currency] = decimalText(rate);
  const gain = diff > 0n;
  const absDiff = gain ? diff : -diff;

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Valyuta qoldig‘ini qayta baholash (${ca.currency} @ ${input.newRate})`,
    kind: 'NORMAL',
    originKind: 'FX_REVALUATION',
    lines: [
      {
        account: ca.glAccount,
        debit: gain ? decimalText(absDiff) : '0.00',
        credit: gain ? '0.00' : decimalText(absDiff),
        cashAccountId: ca.id,
        currency: ca.currency,
        foreignAmount: '0.00',
        exchangeRate: decimalText(rate),
        explanation: `${ca.name} qayta baholash kurs farqi`,
      },
      {
        account: gain ? '9540' : '9620',
        debit: gain ? '0.00' : decimalText(absDiff),
        credit: gain ? decimalText(absDiff) : '0.00',
        explanation: gain ? 'Valyuta kursi farqidan daromad (9540)' : 'Valyuta kursi farqidan zarar (9620)',
      },
    ],
  });
}

/**
 * Transport Waybill & Fuel Write-off (Yo'l varaqasi va 1030 yoqilg'i nazorati).
 */
export function postWaybill(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    vehicleId: string;
    warehouseId: string;
    distanceKm: string;
    actualFuelLiters: string;
    routeNote: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const veh = next.vehicles.find((v) => v.id === input.vehicleId);
  if (!veh) fail('NAS_VEHICLE', 'Transport vositasi topilmadi');
  const prod = next.products.find((p) => p.id === veh.fuelProductId);
  if (!prod) fail('NAS_PRODUCT', 'Yoqilg‘i mahsuloti topilmadi');

  const dist = qty6(input.distanceKm);
  const liters = qty6(input.actualFuelLiters);
  if (dist <= 0n || liters <= 0n) fail('NAS_NUMBER', 'Masofa va yoqilg‘i miqdori musbat bo‘lishi kerak');

  const sb = next.stocks.find((s) => s.warehouseId === input.warehouseId && s.productId === prod.id);
  if (!sb) fail('NAS_INSUFFICIENT_STOCK', 'Omborda yoqilg‘i qoldig‘i mavjud emas');
  const oldQ = qty6(sb.quantity);
  const oldV = minor(sb.valueMinor);
  if (liters > oldQ || oldQ === 0n) fail('NAS_INSUFFICIENT_STOCK', 'Yoqilg‘i qoldig‘i yetarli emas');

  const fuelCost = liters === oldQ ? oldV : roundRatio(oldV * liters, oldQ);
  const newOdo = qty6(veh.odometerKm) + dist;
  veh.odometerKm = decimalText(roundRatio(newOdo, 10_000n), 2);

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `Yo‘l varaqasi (${veh.plateNumber} · ${input.distanceKm} km · ${input.routeNote})`,
    kind: 'NORMAL',
    originKind: 'TRANSPORT',
    lines: [
      {
        account: veh.costAccount,
        debit: decimalText(fuelCost),
        credit: '0.00',
        productId: prod.id,
        explanation: `${veh.model} (${veh.plateNumber}) yoqilg‘i sarfi (${veh.costAccount})`,
      },
      {
        account: prod.inventoryAccount,
        debit: '0.00',
        credit: decimalText(fuelCost),
        productId: prod.id,
        warehouseId: input.warehouseId,
        explanation: `${prod.name} (${input.actualFuelLiters} ${prod.unit}) yo‘l varaqasi bo‘yicha chiqim`,
      },
    ],
    stockMovements: [
      {
        warehouseId: input.warehouseId,
        productId: prod.id,
        inventoryAccount: prod.inventoryAccount,
        quantityDelta: `-${decimalText(liters, 6)}`,
        valueDeltaMinor: (-fuelCost).toString(),
        costDeltaMinor: (-fuelCost).toString(),
      },
    ],
  });
}

/**
 * Expense, Debt Payment, Cash Transfer, Tax Assessment & Payment.
 */
export function postExpense(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    expenseAccount: '9410' | '9420' | '9430';
    amount: string;
    vatMode: VatMode;
    vatDeductible: boolean;
    paymentAccountId?: string;
    supplierId?: string;
    paidAmount?: string;
    memo: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const pol = policyAt(next.policies, input.date);
  const gross = minor(input.amount);
  if (gross <= 0n) fail('NAS_NUMBER', 'Xarajat summasi musbat bo‘lishi kerak');
  const split = splitVat(gross, input.vatMode, pol.vatRate, pol.vatRegistered, {
    purchase: true,
    deductible: input.vatDeductible,
    priceIncludesVat: true,
  });

  const lines: JournalLine[] = [
    {
      account: input.expenseAccount,
      debit: decimalText(gross - split.deductibleMinor),
      credit: '0.00',
      explanation: input.memo,
    },
  ];
  if (split.deductibleMinor > 0n) {
    lines.push({
      account: '4410',
      debit: decimalText(split.deductibleMinor),
      credit: '0.00',
      taxType: 'VAT',
      explanation: 'Xarajat bo‘yicha hisobga olinadigan QQS',
    });
  }

  if (input.supplierId) {
    const sup = next.parties.find((p) => p.id === input.supplierId);
    if (!sup) fail('NAS_PARTY', 'Yetkazib beruvchi topilmadi');
    const paid = minor(input.paidAmount ?? '0');
    if (paid > gross) fail('NAS_OVERPAYMENT', 'To‘lov summasi xarajatdan katta');
    const settlementId = uid('stl');
    lines.push({
      account: '6010',
      debit: '0.00',
      credit: decimalText(gross),
      partyId: sup.id,
      settlementId,
      settlementFlow: '040',
      explanation: `${sup.name} xizmat qarzi`,
    });
    next.debts.push({
      id: uid('dbt'),
      type: 'PAYABLE',
      partyId: sup.id,
      settlementId,
      settlementFlow: '040',
      document: input.document,
      date: input.date,
      originalMinor: decimalText(gross),
      remainingMinor: decimalText(gross - paid),
      status: gross === paid ? 'PAID' : paid > 0n ? 'PARTIAL' : 'OPEN',
    });
    if (paid > 0n) {
      const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
      if (!ca) fail('NAS_CASH_ACCOUNT', 'To‘lov hisobi tanlanishi shart');
      lines.push({
        account: '6010',
        debit: decimalText(paid),
        credit: '0.00',
        partyId: sup.id,
        settlementId,
        settlementFlow: '040',
        explanation: `${sup.name} ga to‘lov`,
      });
      lines.push({
        account: ca.glAccount,
        debit: '0.00',
        credit: decimalText(paid),
        cashAccountId: ca.id,
        cashFlow: '040',
        explanation: `${ca.name} dan pul chiqimi`,
      });
    }
  } else {
    const ca = next.cashAccounts.find((c) => c.id === input.paymentAccountId);
    if (!ca) fail('NAS_CASH_ACCOUNT', 'Kassa yoki bank tanlanishi shart');
    lines.push({
      account: ca.glAccount,
      debit: '0.00',
      credit: decimalText(gross),
      cashAccountId: ca.id,
      cashFlow: '040',
      explanation: `${ca.name} dan to‘lov`,
    });
  }

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: input.memo,
    kind: 'NORMAL',
    originKind: 'EXPENSE',
    lines,
  });
}

export function postDebtPayment(
  state: LedgerState,
  input: { date: string; document: string; debtId: string; amount: string; accountId: string },
): { nextState: LedgerState; entry: JournalEntry } {
  const next = cloneState(state);
  const debt = next.debts.find((d) => d.id === input.debtId);
  if (!debt) fail('NAS_DEBT', 'Qarz yozuvi topilmadi');
  const amt = minor(input.amount);
  if (amt <= 0n || amt > minor(debt.remainingMinor)) {
    fail('NAS_OVERPAYMENT', 'To‘lov miqdori qolgan qarzdan oshib ketdi');
  }
  const ca = next.cashAccounts.find((c) => c.id === input.accountId);
  if (!ca) fail('NAS_CASH_ACCOUNT', 'Kassa/bank hisobi topilmadi');
  const rec = debt.type === 'RECEIVABLE';
  const party = next.parties.find((p) => p.id === debt.partyId);

  return postEntryMut(next, {
    date: input.date,
    document: input.document,
    memo: `${party?.name ?? 'Kontragent'} bilan qarz hisob-kitobi (${debt.document})`,
    kind: 'NORMAL',
    originKind: 'DEBT_PAYMENT',
    lines: [
      {
        account: ca.glAccount,
        debit: rec ? decimalText(amt) : '0.00',
        credit: rec ? '0.00' : decimalText(amt),
        cashAccountId: ca.id,
        cashFlow: debt.settlementFlow,
        explanation: `${ca.name} ${rec ? 'tushumi' : 'chiqimi'}`,
      },
      {
        account: rec ? '4010' : '6010',
        debit: rec ? '0.00' : decimalText(amt),
        credit: rec ? decimalText(amt) : '0.00',
        partyId: debt.partyId,
        settlementId: debt.settlementId,
        settlementFlow: debt.settlementFlow,
        explanation: `${party?.name ?? ''} qarzini yopish`,
      },
    ],
  });
}

export function postTaxAssessment(
  state: LedgerState,
  input: {
    date: string;
    document: string;
    taxType: TaxType;
    baseAmount: string;
    privilegeAmount?: string;
    customRatePct?: string;
    monthlyInstallment?: boolean;
    memo?: string;
  },
): { nextState: LedgerState; entry: JournalEntry } {
  const calc = calculateTaxAmount(state.policies, {
    taxType: input.taxType,
    date: input.date,
    baseMinor: input.baseAmount,
    privilegeDeductionMinor: input.privilegeAmount,
    customRatePct: input.customRatePct,
    monthlyInstallment: input.monthlyInstallment,
  });
  const taxAmt = BigInt(calc.taxAmountMinor);
  if (taxAmt <= 0n) fail('NAS_NO_CHANGE', 'Hisoblangan soliq summasi 0 ga teng');

  return validateAndPostEntry(state, {
    date: input.date,
    document: input.document,
    memo: input.memo?.trim() || `${input.taxType} solig‘ini hisoblash (${calc.ratePct}%)`,
    kind: 'NORMAL',
    originKind: 'TAX_ASSESSMENT',
    lines: [
      {
        account: calc.debitAccount,
        debit: decimalText(taxAmt),
        credit: '0.00',
        taxType: input.taxType,
        explanation: `${input.taxType} solig‘i xarajati (${calc.formulaText})`,
      },
      {
        account: calc.creditAccount,
        debit: '0.00',
        credit: decimalText(taxAmt),
        taxType: input.taxType,
        explanation: `Budjet oldidagi ${input.taxType} majburiyati`,
      },
    ],
    taxMeta: { ...calc },
  });
}

export function postTaxPayment(
  state: LedgerState,
  input: { date: string; document: string; taxType: TaxType; amount: string; accountId: string; advance?: boolean },
): { nextState: LedgerState; entry: JournalEntry } {
  const amt = minor(input.amount);
  if (amt <= 0n) fail('NAS_NUMBER', 'To‘lov summasi musbat bo‘lishi kerak');
  const ca = state.cashAccounts.find((c) => c.id === input.accountId);
  if (!ca) fail('NAS_CASH_ACCOUNT', 'Bank/kassa hisobi tanlanishi shart');
  const liabAcc = input.taxType === 'SOCIAL' ? '6520' : '6410';

  if (!input.advance) {
    let liab = 0n;
    for (const e of state.entries) {
      if (e.date > input.date) continue;
      for (const l of e.lines) {
        if (l.account === liabAcc && l.taxType === input.taxType) {
          liab -= signedLine(l);
        }
      }
    }
    if (amt > liab) {
      fail('NAS_OVERPAYMENT', `Joriy soliq qarzi (${decimalText(liab)}) dan ortiq to‘lab bo‘lmaydi; bo‘nak (avans) belgisini yoqing`);
    }
  }

  return validateAndPostEntry(state, {
    date: input.date,
    document: input.document,
    memo: `${input.taxType} solig‘ini budjetga to‘lash`,
    kind: 'NORMAL',
    originKind: 'TAX_PAYMENT',
    lines: [
      {
        account: input.advance ? '4410' : liabAcc,
        debit: decimalText(amt),
        credit: '0.00',
        taxType: input.taxType,
        explanation: input.advance ? 'Soliq bo‘yicha bo‘nak to‘lovi (4410)' : `${input.taxType} soliq qarzini to‘lash`,
      },
      {
        account: ca.glAccount,
        debit: '0.00',
        credit: decimalText(amt),
        cashAccountId: ca.id,
        cashFlow: input.taxType === 'PROFIT' ? '190' : '200',
        explanation: `${ca.name} dan budjetga o‘tkazma`,
      },
    ],
  });
}

export function postVatOffset(
  state: LedgerState,
  input: { date: string; document: string; amount: string },
): { nextState: LedgerState; entry: JournalEntry } {
  const amt = minor(input.amount);
  if (amt <= 0n) fail('NAS_NUMBER', 'Hisobga olinadigan QQS summasi musbat bo‘lishi kerak');
  let inputVat = 0n;
  let outputVat = 0n;
  for (const e of state.entries) {
    if (e.date > input.date) continue;
    for (const l of e.lines) {
      if (l.taxType !== 'VAT') continue;
      if (l.account === '4410') inputVat += signedLine(l);
      if (l.account === '6410') outputVat -= signedLine(l);
    }
  }
  if (amt > inputVat || amt > outputVat) {
    fail(
      'NAS_VAT_DEDUCTION',
      `Hisobga olish summasi mavjud 4410 (${decimalText(inputVat)}) yoki 6410 (${decimalText(outputVat)}) dan katta`,
    );
  }
  return validateAndPostEntry(state, {
    date: input.date,
    document: input.document,
    memo: 'Kiruvchi QQSni (4410) chiquvchi QQS (6410) hisobiga o‘tkazish (zachyot)',
    kind: 'NORMAL',
    originKind: 'VAT_OFFSET',
    lines: [
      {
        account: '6410',
        debit: decimalText(amt),
        credit: '0.00',
        taxType: 'VAT',
        explanation: 'QQS majburiyatini kiruvchi QQS hisobidan kamaytirish',
      },
      {
        account: '4410',
        debit: '0.00',
        credit: decimalText(amt),
        taxType: 'VAT',
        explanation: 'Hisobga olingan QQS (4410) yopilishi',
      },
    ],
  });
}

/**
 * Atomic Reversal (Storno) — never overwrites approved history in place.
 */
export function reverseEntry(
  state: LedgerState,
  entryId: string,
  date: string,
  reason: string,
): { nextState: LedgerState; reversal: JournalEntry } {
  const original = state.entries.find((e) => e.id === entryId);
  if (!original) fail('NAS_NOT_FOUND', 'Storno qilinadigan hujjat topilmadi');
  if (original.reversalOf || state.entries.some((e) => e.reversalOf === entryId)) {
    fail('NAS_ALREADY_REVERSED', 'Ushbu yozuv allaqachon storno qilingan');
  }
  if (!reason.trim()) fail('NAS_DOCUMENT', 'Storno sababi ko‘rsatilishi shart');

  const reversedLines: JournalLine[] = original.lines.map((l) => ({
    ...l,
    debit: l.credit,
    credit: l.debit,
    explanation: `STORNO (${original.document}): ${l.explanation ?? ''}`.trim(),
  }));
  const reversedMoves = original.stockMovements?.map((m) => ({
    ...m,
    quantityDelta: m.quantityDelta.startsWith('-') ? m.quantityDelta.slice(1) : `-${m.quantityDelta}`,
    valueDeltaMinor: (-BigInt(m.valueDeltaMinor)).toString(),
    costDeltaMinor: (-BigInt(m.costDeltaMinor)).toString(),
  }));

  const { nextState, entry } = validateAndPostEntry(state, {
    date,
    document: `${original.document}-REV`,
    memo: `Storno (${original.document}): ${reason}`,
    kind: 'REVERSAL',
    originKind: original.originKind,
    reversalOf: original.id,
    lines: reversedLines,
    stockMovements: reversedMoves,
  });
  return { nextState, reversal: entry };
}

/**
 * Period Close Preview & Execution (Month / Year closing of 9000..9800 -> 9910 -> 8710).
 */
export function previewPeriodClose(state: LedgerState, month: string): {
  month: string;
  toDate: string;
  blockers: string[];
  netProfitMinor: string;
  closingLines: JournalLine[];
} {
  if (!/^\d{4}-\d{2}$/.test(month)) fail('NAS_DATE', 'Oy formati YYYY-MM bo‘lishi kerak');
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const toDate = `${month}-${String(lastDay).padStart(2, '0')}`;

  const blockers: string[] = [];
  if (state.lockedThrough && toDate <= state.lockedThrough) {
    blockers.push(`${month} davri allaqachon yopilgan (${state.lockedThrough} gacha)`);
  }

  const bals = accountBalances(state.entries, (e) => e.date <= toDate);
  for (const unallocCode of ['2510', '2610', '9210', '9220']) {
    const val = bals.get(unallocCode) ?? 0n;
    if (val !== 0n) {
      blockers.push(`${unallocCode} hisobvarag‘ida taqsimlanmagan qoldiq mavjud: ${decimalText(val)} so‘m`);
    }
  }

  const closingLines: JournalLine[] = [];
  let totalCredit9910 = 0n;
  let totalDebit9910 = 0n;

  for (const [code, bal] of Array.from(bals.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (bal === 0n) continue;
    const prefix = code.slice(0, 2);
    if (!['90', '91', '93', '94', '95', '96', '97', '98'].includes(prefix)) continue;

    if (bal < 0n) {
      // Credit balance (e.g. 9010, 9300, 9540 income) -> Debit income, Credit 9910
      const amt = -bal;
      totalCredit9910 += amt;
      closingLines.push({
        account: code,
        debit: decimalText(amt),
        credit: '0.00',
        explanation: `${code} daromad hisobvarag‘ining yopilishi`,
      });
    } else {
      // Debit balance (e.g. 9110, 9410, 9420, 9810, 9820) -> Credit expense, Debit 9910
      totalDebit9910 += bal;
      closingLines.push({
        account: code,
        debit: '0.00',
        credit: decimalText(bal),
        explanation: `${code} xarajat/soliq hisobvarag‘ining yopilishi`,
      });
    }
  }

  const net = totalCredit9910 - totalDebit9910;
  if (net > 0n) {
    closingLines.push({
      account: '9910',
      debit: '0.00',
      credit: decimalText(net),
      explanation: 'Davr yakuniy moliyaviy natijasi (foyda)',
    });
  } else if (net < 0n) {
    closingLines.push({
      account: '9910',
      debit: decimalText(-net),
      credit: '0.00',
      explanation: 'Davr yakuniy moliyaviy natijasi (zarar)',
    });
  }

  return {
    month,
    toDate,
    blockers,
    netProfitMinor: decimalText(net),
    closingLines,
  };
}

export function closeMonth(
  state: LedgerState,
  input: { month: string; document: string; reason: string },
): { nextState: LedgerState; entry: JournalEntry | null } {
  const preview = previewPeriodClose(state, input.month);
  if (preview.blockers.length > 0) {
    fail('NAS_PERIOD_BLOCKED', preview.blockers[0]);
  }
  let next = cloneState(state);
  let entry: JournalEntry | null = null;

  if (preview.closingLines.length >= 2) {
    const res = postEntryMut(next, {
      date: preview.toDate,
      document: input.document,
      memo: `Oyni yopish (${input.month}): ${input.reason}`,
      kind: 'CLOSING',
      originKind: 'MONTH_CLOSE',
      lines: preview.closingLines,
    });
    next = res.nextState;
    entry = res.entry;
  }

  next.lockedThrough = preview.toDate;
  next.periods.push({
    closedThrough: preview.toDate,
    kind: 'MONTH',
    document: input.document,
    reason: input.reason,
    entryId: entry?.id ?? null,
    createdAt: new Date().toISOString(),
  });
  addActivity(next, {
    actor: 'Bosh hisobchi',
    action: 'CLOSE',
    entityType: 'period',
    entityId: preview.toDate,
    documentRef: input.document,
    summary: `${input.month} oyi yopildi (${preview.toDate} gacha qulflandi)`,
  });

  return { nextState: next, entry };
}

export function closeYear(
  state: LedgerState,
  input: { year: number; document: string; reason: string },
): { nextState: LedgerState; entry: JournalEntry | null } {
  const toDate = `${input.year}-12-31`;
  const preview = previewPeriodClose(state, `${input.year}-12`);
  if (preview.blockers.length > 0) {
    fail('NAS_PERIOD_BLOCKED', preview.blockers[0]);
  }
  let next = cloneState(state);
  const bals = accountBalances(next.entries, (e) => e.date <= toDate);
  const lines = [...preview.closingLines];

  // Reform 9910 -> 8710 (Taqsimlanmagan foyda)
  const existing9910 = bals.get('9910') ?? 0n;
  const preview9910Signed = lines
    .filter((l) => l.account === '9910')
    .reduce((acc, l) => acc + signedLine(l), 0n);
  const total9910 = existing9910 + preview9910Signed;

  if (total9910 !== 0n) {
    const profit = total9910 < 0n;
    const amt = profit ? -total9910 : total9910;
    lines.push({
      account: '9910',
      debit: profit ? decimalText(amt) : '0.00',
      credit: profit ? '0.00' : decimalText(amt),
      explanation: 'Yil yakuni: 9910 hisobvarag‘ini 8710 ga yopish (reformatsiya)',
    });
    lines.push({
      account: '8710',
      debit: profit ? '0.00' : decimalText(amt),
      credit: profit ? decimalText(amt) : '0.00',
      explanation: profit ? 'Hisobot yili taqsimlanmagan foydasi' : 'Hisobot yili qoplanmagan zarari',
    });
  }

  let entry: JournalEntry | null = null;
  if (lines.length >= 2) {
    const res = validateAndPostEntry(next, {
      date: toDate,
      document: input.document,
      memo: `Yilni yopish va balans reformatsiyasi (${input.year})`,
      kind: 'CLOSING',
      originKind: 'YEAR_CLOSE',
      equityRow: '060',
      lines,
    });
    next = res.nextState;
    entry = res.entry;
  }

  next.lockedThrough = toDate;
  next.periods.push({
    closedThrough: toDate,
    kind: 'YEAR',
    document: input.document,
    reason: input.reason,
    entryId: entry?.id ?? null,
    createdAt: new Date().toISOString(),
  });
  return { nextState: next, entry };
}

/**
 * Custom Operation Type creation & posting.
 */
export function createOperationType(
  state: LedgerState,
  input: Omit<OperationType, 'id' | 'isSystem' | 'version'>,
): LedgerState {
  const next = cloneState(state);
  if (!input.name.trim()) fail('NAS_DOCUMENT', 'Operatsiya turi nomi majburiy');
  const op: OperationType = {
    ...input,
    id: uid('op'),
    isSystem: false,
    version: 1,
  };
  next.operationTypes.push(op);
  addActivity(next, {
    actor: 'Bosh hisobchi',
    action: 'CREATE',
    entityType: 'operation_type',
    entityId: op.id,
    documentRef: op.name,
    summary: `Yangi operatsiya turi yaratildi: ${op.name}`,
    after: op,
  });
  return next;
}

/**
 * Sales Order creation & conversion to posted Sale.
 */
export function createSalesOrder(
  state: LedgerState,
  input: Omit<SalesOrder, 'id' | 'status' | 'totalMinor'>,
): LedgerState {
  const next = cloneState(state);
  const total = input.items.reduce(
    (sum, i) => sum + roundRatio(qty6(i.quantity) * minor(i.unitPriceMinor), 1_000_000n),
    0n,
  );
  const order: SalesOrder = {
    ...input,
    id: uid('ord'),
    status: 'NEW',
    totalMinor: decimalText(total),
  };
  next.orders.unshift(order);
  addActivity(next, {
    actor: 'Savdo menejeri',
    action: 'CREATE',
    entityType: 'order',
    entityId: order.id,
    documentRef: order.number,
    summary: `Yangi buyurtma: ${order.number} (${decimalText(total)} so‘m)`,
    after: order,
  });
  return next;
}
