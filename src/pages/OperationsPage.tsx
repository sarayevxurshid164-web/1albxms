import React from 'react';
import { JournalEntry, JournalLine, LedgerState, VatMode } from '../accounting/types';
import {
  createOperationType,
  defaultOpenDate,
  postExpense,
  postExternalTransportCost,
  postSaleReturn,
  postStockReceipt,
  validateAndPostEntry,
} from '../accounting/engine';
import { listAccountsAt } from '../accounting/uzCatalog';
import { decimalText, formatMoney, minor } from '../accounting/math';
import { EmptyState, Money } from '../components/Formatters';

type OpTab = 'purchase' | 'freight' | 'return' | 'expense' | 'manual' | 'optypes' | 'journal';

export function OperationsPage({
  state,
  onCommit,
  onInspectEntry,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onInspectEntry: (entry: JournalEntry) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  const [tab, setTab] = React.useState<OpTab>('purchase');
  const today = defaultOpenDate(state.lockedThrough);
  const accounts = React.useMemo(() => listAccountsAt(today, true), [today]);

  // 1. Purchase form state
  const [pDate, setPDate] = React.useState(today);
  const [pDoc, setPDoc] = React.useState(`XARID-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [pWh, setPWh] = React.useState(state.warehouses[0]?.id ?? 'wh-raw');
  const [pSup, setPSup] = React.useState(
    state.parties.find((p) => p.role === 'SUPPLIER' || p.role === 'BOTH')?.id ?? state.parties[0]?.id ?? '',
  );
  const [pProd, setPProd] = React.useState(state.products[0]?.id ?? '');
  const [pQty, setPQty] = React.useState('100');
  const [pPrice, setPPrice] = React.useState('38000');
  const [pDisc, setPDisc] = React.useState('0');
  const [pAcq, setPAcq] = React.useState('0');
  const [pVat, setPVat] = React.useState<VatMode>('STANDARD');
  const [pDeduct, setPDeduct] = React.useState(true);
  const [pPaid, setPPaid] = React.useState('0');
  const [pPayAcc, setPPayAcc] = React.useState(state.cashAccounts[1]?.id ?? state.cashAccounts[0]?.id ?? '');

  const handlePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postStockReceipt(state, {
        date: pDate,
        document: pDoc,
        warehouseId: pWh,
        supplierId: pSup,
        vatMode: pVat,
        vatDeductible: pDeduct,
        items: [{ productId: pProd, quantity: pQty, unitCost: pPrice }],
        discountAmount: pDisc || '0',
        acquisitionCostAmount: pAcq || '0',
        paidAmount: pPaid || '0',
        paymentAccountId: minor(pPaid || '0') > 0n ? pPayAcc : undefined,
      });
      setPDoc(`XARID-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${pDoc} xarid hujjati muvaffaqiyatli o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xarid xatosi');
    }
  };

  // 2. External Freight form state
  const [fDate, setFDate] = React.useState(today);
  const [fDoc, setFDoc] = React.useState(`TRANS-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [fCarrier, setFCarrier] = React.useState(
    state.parties.find((p) => p.role === 'CARRIER')?.id ?? state.parties[0]?.id ?? '',
  );
  const [fWh, setFWh] = React.useState(state.warehouses[0]?.id ?? 'wh-raw');
  const [fProd, setFProd] = React.useState(state.products[0]?.id ?? '');
  const [fAmount, setFAmount] = React.useState('600000');
  const [fPaid, setFPaid] = React.useState('600000');
  const [fPayAcc, setFPayAcc] = React.useState(state.cashAccounts[1]?.id ?? '');

  const handleFreight = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postExternalTransportCost(state, {
        date: fDate,
        document: fDoc,
        carrierId: fCarrier,
        warehouseId: fWh,
        productIds: [fProd],
        freightGrossAmount: fAmount,
        vatMode: 'STANDARD',
        vatDeductible: true,
        paidAmount: fPaid,
        paymentAccountId: fPayAcc,
      });
      setFDoc(`TRANS-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${fDoc} transport xarajati ombor tannarxiga qo‘shildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Transport xatosi');
    }
  };

  // 3. Sale Return form state
  const [rDate, setRDate] = React.useState(today);
  const [rDoc, setRDoc] = React.useState(`QAYT-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [rWh, setRWh] = React.useState(state.warehouses[1]?.id ?? state.warehouses[0]?.id ?? 'wh-fin');
  const [rProd, setRProd] = React.useState(
    state.products.find((p) => p.inventoryAccount === '2810')?.id ?? state.products[0]?.id ?? '',
  );
  const [rQty, setRQty] = React.useState('5');
  const [rGross, setRGross] = React.useState('925000');
  const [rCost, setRCost] = React.useState('450000');
  const [rDebtId, setRDebtId] = React.useState('');
  const [rRefundAcc, setRRefundAcc] = React.useState(state.cashAccounts[1]?.id ?? '');

  const openReceivables = state.debts.filter((d) => d.type === 'RECEIVABLE' && d.status !== 'PAID');

  const handleReturn = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postSaleReturn(state, {
        date: rDate,
        document: rDoc,
        warehouseId: rWh,
        productId: rProd,
        quantity: rQty,
        returnGrossAmount: rGross,
        restoreCostMinor: rCost,
        vatMode: 'STANDARD',
        debtId: rDebtId || undefined,
        refundAccountId: rDebtId ? undefined : rRefundAcc,
      });
      setRDoc(`QAYT-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${rDoc} sotuvdan qaytish hujjati o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Qaytish xatosi');
    }
  };

  // 4. Period Expense form state
  const [eDate, setEDate] = React.useState(today);
  const [eDoc, setEDoc] = React.useState(`XAR-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [eAcc, setEAcc] = React.useState<'9410' | '9420' | '9430'>('9420');
  const [eAmount, setEAmount] = React.useState('1500000');
  const [ePayAcc, setEPayAcc] = React.useState(state.cashAccounts[1]?.id ?? '');
  const [eMemo, setEMemo] = React.useState('Ofis ijarasi va aloqa xizmati');

  const handleExpense = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postExpense(state, {
        date: eDate,
        document: eDoc,
        expenseAccount: eAcc,
        amount: eAmount,
        vatMode: 'STANDARD',
        vatDeductible: true,
        paymentAccountId: ePayAcc,
        memo: eMemo,
      });
      setEDoc(`XAR-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${eDoc} davr xarajati qayd etildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xarajat xatosi');
    }
  };

  // 5. Compound Manual Entry builder
  const [mDate, setMDate] = React.useState(today);
  const [mDoc, setMDoc] = React.useState(`PROV-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [mMemo, setMMemo] = React.useState('Murakkab buxgalteriya operatsiyasi');
  const [mOpTypeId, setMOpTypeId] = React.useState(state.operationTypes[6]?.id ?? '');
  const [mLines, setMLines] = React.useState<
    { account: string; side: 'D' | 'C'; amount: string; explanation: string; cashAccountId?: string }[]
  >([
    { account: '9420', side: 'D', amount: '500000.00', explanation: 'Ma’muriy xarajat' },
    { account: '5010', side: 'C', amount: '500000.00', explanation: 'Kassadan chiqim', cashAccountId: 'cash-uzs' },
  ]);

  const applyOpTypeTemplate = (opId: string) => {
    setMOpTypeId(opId);
    const op = state.operationTypes.find((o) => o.id === opId);
    if (op?.defaultLines && op.defaultLines.length >= 2) {
      setMMemo(op.name);
      setMLines(
        op.defaultLines.map((dl) => ({
          account: dl.account,
          side: dl.side,
          amount: '0.00',
          explanation: dl.label,
          cashAccountId: ['5010', '5110', '5210'].includes(dl.account)
            ? state.cashAccounts.find((c) => c.glAccount === dl.account)?.id
            : undefined,
        })),
      );
    }
  };

  const sumDr = mLines.reduce((acc, l) => (l.side === 'D' ? acc + minor(l.amount || '0') : acc), 0n);
  const sumCr = mLines.reduce((acc, l) => (l.side === 'C' ? acc + minor(l.amount || '0') : acc), 0n);

  const handleManualPost = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const lines: JournalLine[] = mLines.map((l) => ({
        account: l.account,
        debit: l.side === 'D' ? l.amount : '0.00',
        credit: l.side === 'C' ? l.amount : '0.00',
        explanation: l.explanation,
        cashAccountId: l.cashAccountId,
      }));
      const op = state.operationTypes.find((o) => o.id === mOpTypeId);
      const res = validateAndPostEntry(state, {
        date: mDate,
        document: mDoc,
        memo: mMemo,
        kind: 'NORMAL',
        originKind: 'MANUAL',
        operationTypeId: op?.id,
        operationTypeName: op?.name,
        lines,
      });
      setMDoc(`PROV-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${mDoc} murakkab provodka saqlandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Provodka xatosi');
    }
  };

  // 6. Custom Operation Types
  const [otName, setOtName] = React.useState('');
  const [otDesc, setOtDesc] = React.useState('');
  const [otDebitAcc, setOtDebitAcc] = React.useState('9420');
  const [otCreditAcc, setOtCreditAcc] = React.useState('6990');

  const handleCreateOpType = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = createOperationType(state, {
        name: otName,
        baseKind: 'MANUAL',
        description: otDesc || `${otDebitAcc} -> ${otCreditAcc} maxsus andoza`,
        isActive: true,
        defaultLines: [
          { account: otDebitAcc, side: 'D', label: otName },
          { account: otCreditAcc, side: 'C', label: `${otName} majburiyati` },
        ],
      });
      setOtName('');
      setOtDesc('');
      onCommit(next, `Yangi operatsiya turi yaratildi: ${otName}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Operatsiya turi xatosi');
    }
  };

  // 7. Journal Search & Pagination
  const [search, setSearch] = React.useState('');
  const [journalLimit, setJournalLimit] = React.useState(100);
  const filteredEntries = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...state.entries].reverse();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.document.toLowerCase().includes(q) ||
        e.memo.toLowerCase().includes(q) ||
        e.lines.some((l) => l.account.includes(q)),
    );
  }, [state.entries, search]);
  const visibleEntries = React.useMemo(
    () => filteredEntries.slice(0, journalLimit),
    [filteredEntries, journalLimit],
  );

  const tabs: { id: OpTab; label: string }[] = [
    { id: 'purchase', label: 'Xarid (QQS/Tannarx)' },
    { id: 'freight', label: 'Tashuvchi transporti' },
    { id: 'return', label: 'Sotuvdan qaytish' },
    { id: 'expense', label: 'Davr xarajati' },
    { id: 'manual', label: 'Murakkab provodka' },
    { id: 'optypes', label: 'Operatsiya turlari' },
    { id: 'journal', label: `Jurnal (${state.entries.length})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'purchase' && (
        <form onSubmit={handlePurchase} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tovar va xomashyo xaridi</h2>
            <p className="text-xs text-slate-500">
              Chegirma, transport xarajati va hisobga olinadigan QQS (4410) avtomatik tannarxga taqsimlanadi.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="p-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="p-date" type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" required />
            </div>
            <div>
              <label htmlFor="p-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat raqami</label>
              <input id="p-doc" type="text" value={pDoc} onChange={(e) => setPDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="p-wh" className="block text-xs font-medium text-slate-700 mb-1">Ombor</label>
              <select id="p-wh" value={pWh} onChange={(e) => setPWh(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="p-sup" className="block text-xs font-medium text-slate-700 mb-1">Yetkazib beruvchi</label>
              <select id="p-sup" value={pSup} onChange={(e) => setPSup(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="p-prod" className="block text-xs font-medium text-slate-700 mb-1">Mahsulot / Material</label>
              <select id="p-prod" value={pProd} onChange={(e) => setPProd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.inventoryAccount})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="p-qty" className="block text-xs font-medium text-slate-700 mb-1">Miqdor</label>
              <input id="p-qty" type="text" value={pQty} onChange={(e) => setPQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="p-price" className="block text-xs font-medium text-slate-700 mb-1">Birlik narxi (so‘m)</label>
              <input id="p-price" type="text" value={pPrice} onChange={(e) => setPPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="p-disc" className="block text-xs font-medium text-slate-700 mb-1">Xarid chegirmasi (so‘m)</label>
              <input id="p-disc" type="text" value={pDisc} onChange={(e) => setPDisc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="p-acq" className="block text-xs font-medium text-slate-700 mb-1">Transport qo‘shimchasi (so‘m)</label>
              <input id="p-acq" type="text" value={pAcq} onChange={(e) => setPAcq(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="p-vat" className="block text-xs font-medium text-slate-700 mb-1">QQS tartibi</label>
              <select id="p-vat" value={pVat} onChange={(e) => setPVat(e.target.value as VatMode)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="STANDARD">QQS bilan (12%)</option>
                <option value="NONE">QQSsiz</option>
                <option value="EXEMPT">Imtiyozli (Ozod)</option>
              </select>
            </div>
            <div>
              <label htmlFor="p-paid" className="block text-xs font-medium text-slate-700 mb-1">Darhol to‘langan summa (so‘m)</label>
              <input id="p-paid" type="text" value={pPaid} onChange={(e) => setPPaid(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="p-payacc" className="block text-xs font-medium text-slate-700 mb-1">To‘lov hisobi</label>
              <select id="p-payacc" value={pPayAcc} onChange={(e) => setPPayAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={pDeduct} onChange={(e) => setPDeduct(e.target.checked)} disabled={pVat !== 'STANDARD'} />
              <span>QQSni hisobga olish (4410 zachyotga o‘tkazish)</span>
            </label>
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0">
              Xarid hujjatini o‘tkazish
            </button>
          </div>
        </form>
      )}

      {tab === 'freight' && (
        <form onSubmit={handleFreight} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Alohida tashuvchi transport xarajatini tannarxga qo‘shish</h2>
            <p className="text-xs text-slate-500">4-son BHMS 22-band: tashuvchi dalolatnomasi mavjud ombor qoldig‘iga proporsional qo‘shiladi.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="f-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="f-date" type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="f-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat</label>
              <input id="f-doc" type="text" value={fDoc} onChange={(e) => setFDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="f-car" className="block text-xs font-medium text-slate-700 mb-1">Tashuvchi</label>
              <select id="f-car" value={fCarrier} onChange={(e) => setFCarrier(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="f-wh" className="block text-xs font-medium text-slate-700 mb-1">Ombor</label>
              <select id="f-wh" value={fWh} onChange={(e) => setFWh(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="f-prod" className="block text-xs font-medium text-slate-700 mb-1">Qoldig‘iga qo‘shiladigan tovar</label>
              <select id="f-prod" value={fProd} onChange={(e) => setFProd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="f-amt" className="block text-xs font-medium text-slate-700 mb-1">Transport summasi (QQS bilan)</label>
              <input id="f-amt" type="text" value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="f-paid" className="block text-xs font-medium text-slate-700 mb-1">To‘langan summa</label>
              <input id="f-paid" type="text" value={fPaid} onChange={(e) => setFPaid(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="f-acc" className="block text-xs font-medium text-slate-700 mb-1">To‘lov hisobi</label>
              <select id="f-acc" value={fPayAcc} onChange={(e) => setFPayAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Tannarxga qo‘shish
            </button>
          </div>
        </form>
      )}

      {tab === 'return' && (
        <form onSubmit={handleReturn} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Xaridordan sotuvdan qaytish (Vozvrat)</h2>
            <p className="text-xs text-slate-500">Tovar omborga tannarxida tiklanadi, tushum (9010/9020) va QQS (6410) kamaytiriladi.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="r-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="r-date" type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="r-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat</label>
              <input id="r-doc" type="text" value={rDoc} onChange={(e) => setRDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="r-wh" className="block text-xs font-medium text-slate-700 mb-1">Qabul qiluvchi ombor</label>
              <select id="r-wh" value={rWh} onChange={(e) => setRWh(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="r-prod" className="block text-xs font-medium text-slate-700 mb-1">Qaytgan mahsulot</label>
              <select id="r-prod" value={rProd} onChange={(e) => setRProd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="r-qty" className="block text-xs font-medium text-slate-700 mb-1">Qaytish miqdori</label>
              <input id="r-qty" type="text" value={rQty} onChange={(e) => setRQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="r-gross" className="block text-xs font-medium text-slate-700 mb-1">Qaytariladigan sotuv summasi (QQS bilan)</label>
              <input id="r-gross" type="text" value={rGross} onChange={(e) => setRGross(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="r-cost" className="block text-xs font-medium text-slate-700 mb-1">Tiklanadigan ombor tannarxi</label>
              <input id="r-cost" type="text" value={rCost} onChange={(e) => setRCost(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="r-debt" className="block text-xs font-medium text-slate-700 mb-1">4010 qarzidan chegirish (ixtiyoriy)</label>
              <select id="r-debt" value={rDebtId} onChange={(e) => setRDebtId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="">Pul bilan qaytarish (Kassa/Bank)</option>
                {openReceivables.map((d) => (
                  <option key={d.id} value={d.id}>{d.document} · Qoldiq: {d.remainingMinor}</option>
                ))}
              </select>
            </div>
            {!rDebtId && (
              <div>
                <label htmlFor="r-acc" className="block text-xs font-medium text-slate-700 mb-1">Pul qaytarish hisobi</label>
                <select id="r-acc" value={rRefundAcc} onChange={(e) => setRRefundAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Qaytishni rasmiylashtirish
            </button>
          </div>
        </form>
      )}

      {tab === 'expense' && (
        <form onSubmit={handleExpense} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Davr xarajatlari (9410 / 9420 / 9430)</h2>
            <p className="text-xs text-slate-500">Sotish, ma’muriy yoki boshqa operatsion xarajatlar QQS bilan qayd etiladi.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="e-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="e-date" type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="e-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat</label>
              <input id="e-doc" type="text" value={eDoc} onChange={(e) => setEDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="e-acc" className="block text-xs font-medium text-slate-700 mb-1">Xarajat hisobvarag‘i</label>
              <select id="e-acc" value={eAcc} onChange={(e) => setEAcc(e.target.value as '9410' | '9420' | '9430')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="9410">9410 — Sotish xarajatlari</option>
                <option value="9420">9420 — Ma’muriy xarajatlar</option>
                <option value="9430">9430 — Boshqa operatsion xarajatlar</option>
              </select>
            </div>
            <div>
              <label htmlFor="e-amt" className="block text-xs font-medium text-slate-700 mb-1">Summa (so‘m)</label>
              <input id="e-amt" type="text" value={eAmount} onChange={(e) => setEAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="e-pay" className="block text-xs font-medium text-slate-700 mb-1">To‘lov hisobi</label>
              <select id="e-pay" value={ePayAcc} onChange={(e) => setEPayAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="e-memo" className="block text-xs font-medium text-slate-700 mb-1">Mazmun</label>
              <input id="e-memo" type="text" value={eMemo} onChange={(e) => setEMemo(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" required />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Xarajatni saqlash
            </button>
          </div>
        </form>
      )}

      {tab === 'manual' && (
        <form onSubmit={handleManualPost} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Murakkab qo‘lda provodka (Ko‘p D / Ko‘p K)</h2>
              <p className="text-xs text-slate-500">Bir operatsiyada istalgancha debet va kredit hisobvaraqlarini muvozanatli kiriting.</p>
            </div>
            <div className={`text-xs font-mono font-semibold ${sumDr === sumCr && sumDr > 0n ? 'text-emerald-700' : 'text-red-700'}`}>
              D: {decimalText(sumDr)} = K: {decimalText(sumCr)}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="m-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="m-date" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="m-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat</label>
              <input id="m-doc" type="text" value={mDoc} onChange={(e) => setMDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="m-optype" className="block text-xs font-medium text-slate-700 mb-1">Operatsiya turi andozasi</label>
              <select id="m-optype" value={mOpTypeId} onChange={(e) => applyOpTypeTemplate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.operationTypes.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="m-memo" className="block text-xs font-medium text-slate-700 mb-1">Operatsiya mazmuni</label>
              <input id="m-memo" type="text" value={mMemo} onChange={(e) => setMMemo(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" required />
            </div>
          </div>

          <div className="space-y-2">
            {mLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12 items-center">
                <select
                  aria-label={`Satr ${idx + 1} hisobvaraq`}
                  value={line.account}
                  onChange={(e) => {
                    const copy = [...mLines];
                    copy[idx].account = e.target.value;
                    if (['5010', '5110', '5210'].includes(e.target.value)) {
                      copy[idx].cashAccountId = state.cashAccounts.find((c) => c.glAccount === e.target.value)?.id;
                    } else {
                      copy[idx].cashAccountId = undefined;
                    }
                    setMLines(copy);
                  }}
                  className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                >
                  {accounts.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name.slice(0, 28)}</option>
                  ))}
                </select>
                <select
                  aria-label={`Satr ${idx + 1} tomon`}
                  value={line.side}
                  onChange={(e) => {
                    const copy = [...mLines];
                    copy[idx].side = e.target.value as 'D' | 'C';
                    setMLines(copy);
                  }}
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="D">Debet (D)</option>
                  <option value="C">Kredit (K)</option>
                </select>
                <input
                  aria-label={`Satr ${idx + 1} summa`}
                  type="text"
                  value={line.amount}
                  onChange={(e) => {
                    const copy = [...mLines];
                    copy[idx].amount = e.target.value;
                    setMLines(copy);
                  }}
                  placeholder="Summa"
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-right"
                />
                <input
                  aria-label={`Satr ${idx + 1} izoh`}
                  type="text"
                  value={line.explanation}
                  onChange={(e) => {
                    const copy = [...mLines];
                    copy[idx].explanation = e.target.value;
                    setMLines(copy);
                  }}
                  placeholder="Provodka izohi"
                  className="sm:col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => mLines.length > 2 && setMLines(mLines.filter((_, i) => i !== idx))}
                  disabled={mLines.length <= 2}
                  className="sm:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  O‘chir
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMLines([...mLines, { account: '9420', side: 'D', amount: '0.00', explanation: '' }])}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              + Satr qo‘shish
            </button>
            <button
              type="submit"
              disabled={sumDr !== sumCr || sumDr === 0n}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              Provodkani o‘tkazish
            </button>
          </div>
        </form>
      )}

      {tab === 'optypes' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleCreateOpType} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Yangi operatsiya turini yaratish</h2>
            <div>
              <label htmlFor="ot-name" className="block text-xs font-medium text-slate-700 mb-1">Operatsiya nomi</label>
              <input id="ot-name" type="text" value={otName} onChange={(e) => setOtName(e.target.value)} placeholder="Masalan: Kadrlar malaka oshirish xarajati" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ot-d" className="block text-xs font-medium text-slate-700 mb-1">Standart Debet</label>
                <select id="ot-d" value={otDebitAcc} onChange={(e) => setOtDebitAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono">
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name.slice(0, 24)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ot-c" className="block text-xs font-medium text-slate-700 mb-1">Standart Kredit</label>
                <select id="ot-c" value={otCreditAcc} onChange={(e) => setOtCreditAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono">
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name.slice(0, 24)}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="ot-desc" className="block text-xs font-medium text-slate-700 mb-1">Operatsiya mazmuni va qoida izohi</label>
              <input id="ot-desc" type="text" value={otDesc} onChange={(e) => setOtDesc(e.target.value)} placeholder="Qisqa izoh" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Operatsiya turini saqlash
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Mavjud operatsiya turlari ({state.operationTypes.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {state.operationTypes.map((o) => (
                <div key={o.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">{o.name}</div>
                    <div className="text-slate-500">{o.description}</div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {o.isSystem ? 'Tizim' : 'Maxsus'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'journal' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Buxgalteriya provodkalari jurnali</h2>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Hujjat, mazmun yoki hisobvaraq bo‘yicha qidirish..."
              className="w-full sm:w-72 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <EmptyState title="Provodkalar topilmadi" description="Qidiruv shartiga mos hujjat mavjud emas." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Sana</th>
                    <th className="py-2 pr-3 font-medium">Hujjat</th>
                    <th className="py-2 pr-3 font-medium">Tur</th>
                    <th className="py-2 pr-3 font-medium">Mazmun</th>
                    <th className="py-2 text-right font-medium">Summa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleEntries.map((e) => {
                    const total = e.lines.reduce((s, l) => s + minor(l.debit), 0n);
                    return (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3 font-mono text-slate-400">{e.seq}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-600 whitespace-nowrap">{e.date}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectEntry(e)}
                            className="font-mono font-semibold text-teal-700 hover:underline"
                          >
                            {e.document}
                          </button>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">{e.originKind}</td>
                        <td className="py-2.5 pr-3 text-slate-800">{e.memo}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatMoney(total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredEntries.length > visibleEntries.length && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>
                    Ko‘rsatilmoqda: {visibleEntries.length} / {filteredEntries.length} ta yozuv
                  </span>
                  <button
                    type="button"
                    onClick={() => setJournalLimit((n) => n + 100)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Yana 100 ta yuklash
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
