import { JournalEntry, LedgerState, ReportRowDef } from './types';
import { accountBalances, signedLine } from './engine';
import { decimalText, minor, nasDate } from './math';
import { ANALYTIC_DIMENSIONS, listAccountsAt, REPORT_SCHEMAS, selectsAccount } from './uzCatalog';

export interface ReportLineResult {
  code: string;
  name: string;
  openingMinor: string;
  closingMinor: string;
  amountMinor: string; // period value for P&L / Cash Flow
}

export interface OsvRow {
  code: string;
  name: string;
  openingDebit: string;
  openingCredit: string;
  turnoverDebit: string;
  turnoverCredit: string;
  closingDebit: string;
  closingCredit: string;
}

export interface AccountCardMovement {
  entryId: string;
  date: string;
  document: string;
  memo: string;
  explanation: string;
  debit: string;
  credit: string;
  balanceDebit: string;
  balanceCredit: string;
  analytics: Record<string, string>;
}

export interface AccountCardReport {
  account: string;
  name: string;
  from: string;
  to: string;
  openingDebit: string;
  openingCredit: string;
  turnoverDebit: string;
  turnoverCredit: string;
  closingDebit: string;
  closingCredit: string;
  movements: AccountCardMovement[];
}

function evalSchemaRows(
  rows: ReportRowDef[],
  openingMap: Map<string, bigint>,
  closingMap: Map<string, bigint>,
  periodMap: Map<string, bigint>,
): ReportLineResult[] {
  const byCode = new Map(rows.map((r) => [r.code, r]));

  const sumAccounts = (map: Map<string, bigint>, defs?: [string, number][]): bigint => {
    if (!defs || defs.length === 0) return 0n;
    let total = 0n;
    for (const [selector, sign] of defs) {
      for (const [acc, bal] of map.entries()) {
        if (selectsAccount(selector, acc)) {
          total += bal * BigInt(sign);
        }
      }
    }
    return total;
  };

  const resolve = (map: Map<string, bigint>) => {
    const cache = new Map<string, bigint>();
    const visiting = new Set<string>();
    const compute = (code: string): bigint => {
      if (cache.has(code)) return cache.get(code)!;
      if (visiting.has(code)) return 0n;
      const r = byCode.get(code);
      if (!r) return 0n;
      visiting.add(code);
      let val = 0n;
      if (r.accounts) {
        val = sumAccounts(map, r.accounts);
      } else if (r.formula) {
        val = r.formula.reduce((acc, [refCode, sign]) => acc + compute(refCode) * BigInt(sign), 0n);
      }
      visiting.delete(code);
      cache.set(code, val);
      return val;
    };
    for (const r of rows) compute(r.code);
    return cache;
  };

  const openVals = resolve(openingMap);
  const closeVals = resolve(closingMap);
  const periodVals = resolve(periodMap);

  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    openingMinor: decimalText(openVals.get(r.code) ?? 0n),
    closingMinor: decimalText(closeVals.get(r.code) ?? 0n),
    amountMinor: decimalText(periodVals.get(r.code) ?? 0n),
  }));
}

export function generateTrialBalance(
  state: LedgerState,
  from: string,
  to: string,
): { rows: OsvRow[]; totals: Omit<OsvRow, 'code' | 'name'>; balanced: boolean } {
  nasDate(from);
  nasDate(to);
  const accounts = listAccountsAt(to, true);
  const openMap = new Map<string, bigint>();
  const turnDr = new Map<string, bigint>();
  const turnCr = new Map<string, bigint>();

  for (const e of state.entries) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      if (e.date < from) {
        openMap.set(l.account, (openMap.get(l.account) ?? 0n) + signedLine(l));
      } else {
        turnDr.set(l.account, (turnDr.get(l.account) ?? 0n) + minor(l.debit));
        turnCr.set(l.account, (turnCr.get(l.account) ?? 0n) + minor(l.credit));
      }
    }
  }

  let sumOD = 0n,
    sumOC = 0n,
    sumTD = 0n,
    sumTC = 0n,
    sumCD = 0n,
    sumCC = 0n;

  const rows: OsvRow[] = [];
  for (const acc of accounts) {
    const o = openMap.get(acc.code) ?? 0n;
    const td = turnDr.get(acc.code) ?? 0n;
    const tc = turnCr.get(acc.code) ?? 0n;
    const c = o + td - tc;
    if (o === 0n && td === 0n && tc === 0n && c === 0n) continue;

    const od = o > 0n ? o : 0n;
    const oc = o < 0n ? -o : 0n;
    const cd = c > 0n ? c : 0n;
    const cc = c < 0n ? -c : 0n;

    sumOD += od;
    sumOC += oc;
    sumTD += td;
    sumTC += tc;
    sumCD += cd;
    sumCC += cc;

    rows.push({
      code: acc.code,
      name: acc.name,
      openingDebit: decimalText(od),
      openingCredit: decimalText(oc),
      turnoverDebit: decimalText(td),
      turnoverCredit: decimalText(tc),
      closingDebit: decimalText(cd),
      closingCredit: decimalText(cc),
    });
  }

  return {
    rows,
    totals: {
      openingDebit: decimalText(sumOD),
      openingCredit: decimalText(sumOC),
      turnoverDebit: decimalText(sumTD),
      turnoverCredit: decimalText(sumTC),
      closingDebit: decimalText(sumCD),
      closingCredit: decimalText(sumCC),
    },
    balanced: sumOD === sumOC && sumTD === sumTC && sumCD === sumCC,
  };
}

export function generateAccountCard(
  state: LedgerState,
  accountCode: string,
  from: string,
  to: string,
): AccountCardReport {
  nasDate(from);
  nasDate(to);
  const acc = listAccountsAt(to, true).find((a) => a.code === accountCode);
  const ordered = [...state.entries].sort((a, b) =>
    a.date !== b.date ? a.date.localeCompare(b.date) : a.seq - b.seq,
  );

  let opening = 0n;
  let td = 0n;
  let tc = 0n;
  const movements: AccountCardMovement[] = [];

  for (const e of ordered) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      if (l.account !== accountCode) continue;
      if (e.date < from) {
        opening += signedLine(l);
      } else {
        const dr = minor(l.debit);
        const cr = minor(l.credit);
        td += dr;
        tc += cr;
        const analytics: Record<string, string> = {};
        for (const key of Object.keys(ANALYTIC_DIMENSIONS)) {
          const v = (l as unknown as Record<string, unknown>)[key];
          if (typeof v === 'string' && v) analytics[key] = v;
        }
        movements.push({
          entryId: e.id,
          date: e.date,
          document: e.document,
          memo: e.memo,
          explanation: l.explanation ?? e.memo,
          debit: decimalText(dr),
          credit: decimalText(cr),
          balanceDebit: '0.00',
          balanceCredit: '0.00',
          analytics,
        });
      }
    }
  }

  let running = opening;
  for (const m of movements) {
    running += minor(m.debit) - minor(m.credit);
    m.balanceDebit = running > 0n ? decimalText(running) : '0.00';
    m.balanceCredit = running < 0n ? decimalText(-running) : '0.00';
  }

  return {
    account: accountCode,
    name: acc?.name ?? accountCode,
    from,
    to,
    openingDebit: opening > 0n ? decimalText(opening) : '0.00',
    openingCredit: opening < 0n ? decimalText(-opening) : '0.00',
    turnoverDebit: decimalText(td),
    turnoverCredit: decimalText(tc),
    closingDebit: running > 0n ? decimalText(running) : '0.00',
    closingCredit: running < 0n ? decimalText(-running) : '0.00',
    movements,
  };
}

const TAX_TYPES = ['VAT', 'PROFIT', 'TURNOVER', 'PIT', 'SOCIAL', 'PROPERTY', 'LAND', 'OTHER'] as const;

export function computeTaxLiabilities(
  state: LedgerState,
  to: string,
): Record<string, { accrued: string; paidOrOffset: string; balance: string }> {
  nasDate(to);
  const liabMap = new Map<string, bigint>();
  const advMap = new Map<string, bigint>();
  for (const e of state.entries) {
    if (e.date > to) continue;
    for (const l of e.lines) {
      if (!l.taxType) continue;
      if (l.account === '6410' || l.account === '6520') {
        liabMap.set(l.taxType, (liabMap.get(l.taxType) ?? 0n) - signedLine(l));
      } else if (l.account === '4410') {
        advMap.set(l.taxType, (advMap.get(l.taxType) ?? 0n) + signedLine(l));
      }
    }
  }
  const taxLiabilities: Record<string, { accrued: string; paidOrOffset: string; balance: string }> = {};
  for (const taxType of TAX_TYPES) {
    const liab = liabMap.get(taxType) ?? 0n;
    const adv = advMap.get(taxType) ?? 0n;
    taxLiabilities[taxType] = {
      accrued: decimalText(liab > 0n ? liab : 0n),
      paidOrOffset: decimalText(adv),
      balance: decimalText(liab - adv),
    };
  }
  return taxLiabilities;
}

export function generateFinancialReports(state: LedgerState, from: string, to: string) {
  nasDate(from);
  nasDate(to);

  const openBal = new Map<string, bigint>();
  const closeBal = new Map<string, bigint>();
  const pnlPeriod = new Map<string, bigint>();
  const turnDr = new Map<string, bigint>();
  const turnCr = new Map<string, bigint>();
  const cfIn = new Map<string, bigint>();
  const cfOut = new Map<string, bigint>();
  const taxLiabMap = new Map<string, bigint>();
  const taxAdvMap = new Map<string, bigint>();
  let openCash = 0n;
  let closeCash = 0n;

  for (const e of state.entries) {
    const isBeforeFrom = e.date < from;
    const isUpToTo = e.date <= to;
    const isInPeriod = !isBeforeFrom && isUpToTo;
    const includePnl = isInPeriod && e.kind !== 'CLOSING';

    for (const l of e.lines) {
      const dr = minor(l.debit);
      const cr = minor(l.credit);
      const s = dr - cr;

      if (isBeforeFrom) {
        openBal.set(l.account, (openBal.get(l.account) ?? 0n) + s);
      }
      if (isUpToTo) {
        closeBal.set(l.account, (closeBal.get(l.account) ?? 0n) + s);
        if (l.taxType) {
          if (l.account === '6410' || l.account === '6520') {
            taxLiabMap.set(l.taxType, (taxLiabMap.get(l.taxType) ?? 0n) - s);
          } else if (l.account === '4410') {
            taxAdvMap.set(l.taxType, (taxAdvMap.get(l.taxType) ?? 0n) + s);
          }
        }
      }
      if (isInPeriod) {
        turnDr.set(l.account, (turnDr.get(l.account) ?? 0n) + dr);
        turnCr.set(l.account, (turnCr.get(l.account) ?? 0n) + cr);
        if (includePnl) {
          pnlPeriod.set(l.account, (pnlPeriod.get(l.account) ?? 0n) + s);
        }
      }

      if (['50', '51', '52', '55', '56', '57'].includes(l.account.slice(0, 2))) {
        if (isBeforeFrom) openCash += s;
        if (isUpToTo) closeCash += s;
        if (isInPeriod && l.cashFlow && l.cashFlow !== 'INTERNAL') {
          if (s > 0n) cfIn.set(l.cashFlow, (cfIn.get(l.cashFlow) ?? 0n) + s);
          if (s < 0n) cfOut.set(l.cashFlow, (cfOut.get(l.cashFlow) ?? 0n) + -s);
        }
      }
    }
  }

  // Include current unclosed P&L in Balance Sheet row 450 (unallocated profit) when period not yet closed
  const closeWithPnl = new Map(closeBal);
  let unclosedPnl = 0n;
  for (const [code, bal] of closeBal.entries()) {
    const p = code.slice(0, 2);
    if (['90', '91', '93', '94', '95', '96', '97', '98', '99'].includes(p)) {
      unclosedPnl += bal; // credit is negative, profit makes 8710 more negative (Passiv)
    }
  }
  if (unclosedPnl !== 0n) {
    closeWithPnl.set('8710', (closeWithPnl.get('8710') ?? 0n) + unclosedPnl);
  }

  const balance = evalSchemaRows(REPORT_SCHEMAS.balance, openBal, closeWithPnl, closeWithPnl);
  const profit = evalSchemaRows(REPORT_SCHEMAS.profit, openBal, pnlPeriod, pnlPeriod);

  const cfVal = (row: string) => (cfIn.get(row) ?? 0n) - (cfOut.get(row) ?? 0n);
  const opNet = cfVal('010') + cfVal('020') + cfVal('030') + cfVal('040');
  const invNet = cfVal('060') + cfVal('070') + cfVal('080') + cfVal('090');
  const finNet = cfVal('110') + cfVal('120') + cfVal('130') + cfVal('140') + cfVal('150') + cfVal('160') + cfVal('170');
  const taxPaid = (cfOut.get('190') ?? 0n) + (cfOut.get('200') ?? 0n);

  const cashFlowMap = new Map<string, bigint>([
    ['010', cfIn.get('010') ?? 0n],
    ['020', cfOut.get('020') ?? 0n],
    ['030', cfOut.get('030') ?? 0n],
    ['040', cfVal('040')],
    ['050', opNet],
    ['060', cfVal('060')],
    ['070', cfVal('070')],
    ['080', cfVal('080')],
    ['090', cfVal('090')],
    ['100', invNet],
    ['110', cfVal('110')],
    ['120', cfVal('120')],
    ['130', cfVal('130')],
    ['140', cfVal('140')],
    ['150', cfVal('150')],
    ['160', cfVal('160')],
    ['170', cfVal('170')],
    ['180', finNet],
    ['190', cfOut.get('190') ?? 0n],
    ['200', cfOut.get('200') ?? 0n],
    ['210', taxPaid],
    ['220', opNet + invNet + finNet - taxPaid],
    ['230', openCash],
    ['240', closeCash],
  ]);

  const cashFlow: ReportLineResult[] = REPORT_SCHEMAS.cash_flow.map((r) => ({
    code: r.code,
    name: r.name,
    openingMinor: '0.00',
    closingMinor: decimalText(cashFlowMap.get(r.code) ?? 0n),
    amountMinor: decimalText(cashFlowMap.get(r.code) ?? 0n),
  }));

  const row400 = balance.find((r) => r.code === '400');
  const row780 = balance.find((r) => r.code === '780');
  const balanceMatched = row400?.closingMinor === row780?.closingMinor;

  // Build OSV from already-computed maps (zero second scan)
  const accounts = listAccountsAt(to, true);
  let sumOD = 0n,
    sumOC = 0n,
    sumTD = 0n,
    sumTC = 0n,
    sumCD = 0n,
    sumCC = 0n;
  const osvRows: OsvRow[] = [];
  for (const acc of accounts) {
    const o = openBal.get(acc.code) ?? 0n;
    const td = turnDr.get(acc.code) ?? 0n;
    const tc = turnCr.get(acc.code) ?? 0n;
    const c = o + td - tc;
    if (o === 0n && td === 0n && tc === 0n && c === 0n) continue;
    const od = o > 0n ? o : 0n;
    const oc = o < 0n ? -o : 0n;
    const cd = c > 0n ? c : 0n;
    const cc = c < 0n ? -c : 0n;
    sumOD += od;
    sumOC += oc;
    sumTD += td;
    sumTC += tc;
    sumCD += cd;
    sumCC += cc;
    osvRows.push({
      code: acc.code,
      name: acc.name,
      openingDebit: decimalText(od),
      openingCredit: decimalText(oc),
      turnoverDebit: decimalText(td),
      turnoverCredit: decimalText(tc),
      closingDebit: decimalText(cd),
      closingCredit: decimalText(cc),
    });
  }
  const osv = {
    rows: osvRows,
    totals: {
      openingDebit: decimalText(sumOD),
      openingCredit: decimalText(sumOC),
      turnoverDebit: decimalText(sumTD),
      turnoverCredit: decimalText(sumTC),
      closingDebit: decimalText(sumCD),
      closingCredit: decimalText(sumCC),
    },
    balanced: sumOD === sumOC && sumTD === sumTC && sumCD === sumCC,
  };

  const taxLiabilities: Record<string, { accrued: string; paidOrOffset: string; balance: string }> = {};
  for (const taxType of TAX_TYPES) {
    const liab = taxLiabMap.get(taxType) ?? 0n;
    const adv = taxAdvMap.get(taxType) ?? 0n;
    taxLiabilities[taxType] = {
      accrued: decimalText(liab > 0n ? liab : 0n),
      paidOrOffset: decimalText(adv),
      balance: decimalText(liab - adv),
    };
  }

  return {
    from,
    to,
    balance,
    profit,
    cashFlow,
    osv,
    balanceMatched,
    assetsTotal: row400?.closingMinor ?? '0.00',
    liabilitiesTotal: row780?.closingMinor ?? '0.00',
    netProfit: profit.find((r) => r.code === '270')?.amountMinor ?? '0.00',
    revenue: profit.find((r) => r.code === '010')?.amountMinor ?? '0.00',
    cogs: profit.find((r) => r.code === '020')?.amountMinor ?? '0.00',
    grossProfit: profit.find((r) => r.code === '030')?.amountMinor ?? '0.00',
    taxLiabilities,
  };
}
