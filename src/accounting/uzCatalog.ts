import catalogRaw from './uzCatalogData.json';
import { AccountDef, ReportRowDef } from './types';
import { fail, nasDate } from './math';

interface ChartVersion {
  effective_from: string;
  accounts: AccountDef[];
}

interface CatalogJson {
  schema_version: number;
  verified_at: string;
  supported_until: string;
  standard: string;
  report_regulation: string;
  chart_versions: ChartVersion[];
  reports: {
    balance: ReportRowDef[];
    profit: ReportRowDef[];
    equity: ReportRowDef[];
    cash_flow: ReportRowDef[];
    fx_cash: ReportRowDef[];
  };
}

const catalogData = catalogRaw as unknown as CatalogJson;

export const CATALOG_META = {
  standard: catalogData.standard,
  reportRegulation: catalogData.report_regulation,
  verifiedAt: catalogData.verified_at,
  supportedUntil: catalogData.supported_until,
};

export const REPORT_SCHEMAS = catalogData.reports;

const sortedVersions = [...catalogData.chart_versions]
  .sort((a, b) => a.effective_from.localeCompare(b.effective_from))
  .map((v) => ({
    effective_from: v.effective_from,
    map: new Map(v.accounts.map((a) => [a.code, a])),
    listAll: [...v.accounts].sort((a, b) => a.code.localeCompare(b.code)),
    listPostable: v.accounts.filter((a) => a.postable).sort((a, b) => a.code.localeCompare(b.code)),
  }));

function versionAt(date: string) {
  nasDate(date);
  let chosen = sortedVersions[0];
  for (const v of sortedVersions) {
    if (v.effective_from <= date) {
      chosen = v;
    }
  }
  return chosen;
}

export function accountsMapAt(date: string): Map<string, AccountDef> {
  return versionAt(date).map;
}

export function listAccountsAt(date: string, postableOnly = false): AccountDef[] {
  const v = versionAt(date);
  return postableOnly ? v.listPostable : v.listAll;
}

export function getAccountAt(date: string, code: string): AccountDef {
  const acc = accountsMapAt(date).get(code);
  if (!acc) fail('NAS_ACCOUNT', `Hisobvaraq topilmadi: ${code}`);
  return acc;
}

export function isCashCode(code: string): boolean {
  return ['50', '51', '52', '55', '56', '57'].includes(code.slice(0, 2));
}

export function isForeignCashCode(code: string): boolean {
  return ['5020', '5210', '5220'].includes(code);
}

export function selectsAccount(selector: string, code: string): boolean {
  return selector.endsWith('00')
    ? code.length === 4 && code.startsWith(selector.slice(0, 2))
    : selector === code;
}

export const ANALYTIC_DIMENSIONS: Record<string, string> = {
  partyId: 'Kontragent',
  settlementId: 'Hisob-kitob hujjati',
  productId: 'Mahsulot / Material',
  warehouseId: 'Ombor',
  cashAccountId: 'Pul hisobi',
  branchId: 'Bo‘lim / Filial',
  employeeId: 'Xodim',
  assetId: 'Asosiy vosita',
  taxType: 'Soliq turi',
  currency: 'Valyuta',
};
