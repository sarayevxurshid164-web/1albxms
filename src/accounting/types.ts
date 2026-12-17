export type AccountKind = 'A' | 'P' | 'KA' | 'KP' | 'T' | 'BT';
export type NormalSide = 'D' | 'C' | 'N';

export interface AccountDef {
  code: string;
  name: string;
  kind: AccountKind;
  normal: NormalSide;
  parent: string;
  postable: boolean;
}

export interface ReportRowDef {
  code: string;
  name: string;
  presentation?: 'INCOME' | 'EXPENSE' | 'NET';
  accounts?: [string, number][];
  formula?: [string, number][];
}

export type TaxRegime = 'VAT_PROFIT' | 'TURNOVER';
export type VatMode = 'NONE' | 'STANDARD' | 'ZERO' | 'EXEMPT';
export type TaxType =
  | 'VAT'
  | 'PROFIT'
  | 'TURNOVER'
  | 'PIT' // JShODS
  | 'SOCIAL' // Ijtimoiy soliq (6520)
  | 'PROPERTY' // Mol-mulk solig'i
  | 'LAND' // Yer solig'i
  | 'OTHER';

export interface TaxPolicy {
  id: string;
  effectiveFrom: string; // YYYY-MM-DD
  regime: TaxRegime;
  vatRegistered: boolean;
  vatRate: string; // e.g. '12', '15', '20'
  profitRate: string; // e.g. '15', '20'
  turnoverRate: string; // e.g. '4', '2', '1'
  pitRate: string; // e.g. '12'
  socialRate: string; // e.g. '12' or '25'
  propertyRate: string; // e.g. '1.5'
  inpsRate: string; // e.g. '0.1' (inside PIT)
  privilegeNote?: string;
}

export interface CompanyProfile {
  name: string;
  inn: string;
  oked: string;
  address: string;
  director: string;
  chiefAccountant: string;
  booksStart: string;
  currency: 'UZS';
}

export interface Branch {
  id: string;
  name: string;
  code: string;
}

export interface Warehouse {
  id: string;
  name: string;
  branchId: string;
}

export interface CashAccount {
  id: string;
  name: string;
  type: 'CASH' | 'BANK' | 'FX_CASH' | 'FX_BANK';
  glAccount: '5010' | '5110' | '5020' | '5210';
  currency: 'UZS' | 'USD' | 'EUR' | 'RUB';
  balanceMinor: string; // UZS minor (tiyin)
  foreignMinor?: string; // FX minor (cents)
}

export interface Counterparty {
  id: string;
  name: string;
  role: 'CUSTOMER' | 'SUPPLIER' | 'BOTH' | 'CARRIER';
  inn: string;
  phone: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  unit: string;
  inventoryAccount: '1010' | '2810' | '2910' | '1030';
  defaultVatMode: VatMode;
  salePriceMinor: string;
  minStock: string;
}

export interface StockBalance {
  id: string; // warehouseId:productId
  warehouseId: string;
  productId: string;
  inventoryAccount: '1010' | '2810' | '2910' | '1030';
  quantity: string; // 6 decimals
  valueMinor: string; // tiyin
  costMinor: string; // original purchase cost tiyin
  version: number;
}

export type EmployeeDepartment = 'PRODUCTION' | 'WORKSHOP' | 'ADMIN' | 'SALES';

export interface Employee {
  id: string;
  fullName: string;
  position: string;
  department: EmployeeDepartment;
  baseSalaryMinor: string;
  pinfl: string;
  isActive: boolean;
}

export interface FixedAsset {
  id: string;
  name: string;
  inventoryNumber: string;
  assetAccount: string; // 0120, 0130, 0140, 0150
  depreciationAccount: string; // 0220, 0230, 0240, 0250
  expenseTarget: '2010' | '2510' | '9410' | '9420';
  initialCostMinor: string;
  accumulatedDepMinor: string;
  usefulLifeMonths: number;
  residualValueMinor: string;
  commissionedDate: string;
  isActive: boolean;
}

export interface Vehicle {
  id: string;
  plateNumber: string;
  model: string;
  fuelProductId: string;
  normLitersPer100Km: string;
  odometerKm: string;
  costAccount: '2010' | '2510' | '9410' | '9420';
}

export interface SalesOrder {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  customerId: string;
  warehouseId: string;
  status: 'NEW' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  items: { productId: string; quantity: string; unitPriceMinor: string }[];
  totalMinor: string;
  linkedSaleEntryId?: string;
}

export interface DebtRecord {
  id: string;
  type: 'RECEIVABLE' | 'PAYABLE';
  partyId: string;
  settlementId: string;
  settlementFlow: string;
  document: string;
  date: string;
  dueDate?: string;
  originalMinor: string;
  remainingMinor: string;
  status: 'OPEN' | 'PARTIAL' | 'PAID';
}

export interface OperationType {
  id: string;
  name: string;
  baseKind: string;
  description: string;
  defaultLines?: {
    account: string;
    side: 'D' | 'C';
    label: string;
    flow?: string;
  }[];
  isActive: boolean;
  isSystem: boolean;
  version: number;
}

export interface JournalLine {
  account: string;
  debit: string; // decimal string '0.00'
  credit: string;
  explanation?: string;
  partyId?: string;
  settlementId?: string;
  settlementFlow?: string;
  dueDate?: string;
  productId?: string;
  warehouseId?: string;
  cashAccountId?: string;
  cashFlow?: string;
  branchId?: string;
  employeeId?: string;
  assetId?: string;
  taxType?: TaxType;
  currency?: string;
  foreignAmount?: string;
  exchangeRate?: string;
}

export interface JournalEntry {
  id: string;
  seq: number;
  date: string;
  document: string;
  memo: string;
  kind: 'OPENING' | 'NORMAL' | 'CLOSING' | 'REVERSAL';
  originKind: string;
  operationTypeId?: string;
  operationTypeName?: string;
  reversalOf?: string;
  replacedBy?: string;
  correctionOf?: string;
  correctionReason?: string;
  policyFrom: string;
  equityRow?: string;
  lines: JournalLine[];
  stockMovements?: {
    warehouseId: string;
    productId: string;
    inventoryAccount: string;
    quantityDelta: string;
    valueDeltaMinor: string;
    costDeltaMinor: string;
  }[];
  taxMeta?: Record<string, unknown>;
  costMeta?: Record<string, unknown>;
  hash: string;
  prevHash: string;
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: 'CREATE' | 'UPDATE' | 'REVERSE' | 'CLOSE' | 'BACKUP' | 'RESTORE' | 'PRICE';
  entityType:
    | 'entry'
    | 'product'
    | 'party'
    | 'employee'
    | 'asset'
    | 'vehicle'
    | 'order'
    | 'operation_type'
    | 'period'
    | 'backup'
    | 'ifrs';
  entityId: string;
  documentRef: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}

export interface PeriodCloseRecord {
  closedThrough: string;
  kind: 'MONTH' | 'YEAR';
  document: string;
  reason: string;
  entryId: string | null;
  createdAt: string;
}

export type IfrsStandardCode =
  | 'IAS 1'
  | 'IAS 2'
  | 'IAS 12'
  | 'IAS 16'
  | 'IAS 19'
  | 'IAS 21'
  | 'IAS 36'
  | 'IAS 38'
  | 'IFRS 9'
  | 'IFRS 15'
  | 'IFRS 16';

export type IfrsLineCategory =
  | 'NCA_PPE'
  | 'NCA_ROU'
  | 'NCA_INTANGIBLE'
  | 'NCA_INVEST'
  | 'NCA_DTA'
  | 'CA_INVENTORY'
  | 'CA_RECEIVABLES'
  | 'CA_CASH'
  | 'EQ_CAPITAL'
  | 'EQ_RESERVES'
  | 'EQ_RETAINED'
  | 'NCL_DEBT'
  | 'NCL_LEASE'
  | 'NCL_DTL'
  | 'CL_PAYABLES'
  | 'CL_TAX'
  | 'CL_SHORT_DEBT'
  | 'PL_REVENUE'
  | 'PL_COGS'
  | 'PL_OPEX_SELL'
  | 'PL_OPEX_ADMIN'
  | 'PL_ECL_IMPAIR'
  | 'PL_FIN_INC'
  | 'PL_FIN_COST'
  | 'PL_OTHER'
  | 'PL_TAX_EXP'
  | 'OCI_REVAL';

export interface IfrsAdjustmentLine {
  category: IfrsLineCategory;
  debit: string;
  credit: string;
  note?: string;
}

export interface IfrsAdjustment {
  id: string;
  date: string;
  document: string;
  standard: IfrsStandardCode;
  title: string;
  rationale: string;
  isActive: boolean;
  source: 'MANUAL' | 'IFRS16_CALC' | 'AUTO_SUGGEST';
  lines: IfrsAdjustmentLine[];
  createdAt: string;
}

export interface LedgerState {
  version: number;
  company: CompanyProfile;
  policies: TaxPolicy[];
  branches: Branch[];
  warehouses: Warehouse[];
  cashAccounts: CashAccount[];
  parties: Counterparty[];
  products: Product[];
  stocks: StockBalance[];
  employees: Employee[];
  fixedAssets: FixedAsset[];
  vehicles: Vehicle[];
  orders: SalesOrder[];
  debts: DebtRecord[];
  operationTypes: OperationType[];
  entries: JournalEntry[];
  periods: PeriodCloseRecord[];
  lockedThrough: string | null;
  activity: ActivityEvent[];
  lastFxRates: Record<string, string>; // currency -> UZS rate
  ifrsAdjustments?: IfrsAdjustment[];
  ifrsOverrides?: Record<string, IfrsLineCategory>;
}

export interface PricingCalculation {
  unitCostMinor: string;
  sellingExpensePct: number;
  sellingExpenseMinor: string;
  targetMarginPct: number;
  plannedProfitMinor: string;
  discountPct: number;
  discountMinor: string;
  vatMode: VatMode;
  vatRatePct: number;
  netPriceBeforeVatMinor: string;
  vatAmountMinor: string;
  finalSalePriceMinor: string;
}
