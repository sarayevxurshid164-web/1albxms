import React from 'react';
import { LedgerState } from '../accounting/types';
import { accountBalances, defaultOpenDate, postProductionBatch, validateAndPostEntry } from '../accounting/engine';
import { decimalText, formatMoney, minor, qty6, roundRatio } from '../accounting/math';

export function WarehouseProductionPage({
  state,
  onCommit,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  const [whFilter, setWhFilter] = React.useState('ALL');
  const balances = React.useMemo(() => accountBalances(state.entries), [state.entries]);
  const balance2510 = balances.get('2510') ?? 0n;
  const balance2010 = balances.get('2010') ?? 0n;

  // Production batch state
  const rawProducts = state.products.filter((p) => p.inventoryAccount === '1010');
  const finProducts = state.products.filter((p) => p.inventoryAccount === '2810');

  const openDate = defaultOpenDate(state.lockedThrough);
  const [bDate, setBDate] = React.useState(openDate);
  const [bDoc, setBDoc] = React.useState(`ISH-2026-${String(state.entries.length + 1).padStart(2, '0')}`);
  const [matId, setMatId] = React.useState(rawProducts[0]?.id ?? state.products[0]?.id ?? '');
  const [matQty, setMatQty] = React.useState('50');
  const [elec, setElec] = React.useState('350000.00');
  const [labor, setLabor] = React.useState('0.00');
  const [alloc2510, setAlloc2510] = React.useState(decimalText(balance2510 > 0n ? balance2510 : 0n));
  const [wipKeep, setWipKeep] = React.useState('0.00');
  const [outProd1, setOutProd1] = React.useState(finProducts[0]?.id ?? '');
  const [outQty1, setOutQty1] = React.useState('40');

  React.useEffect(() => {
    setAlloc2510(decimalText(balance2510 > 0n ? balance2510 : 0n));
  }, [balance2510]);

  const handleProduction = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postProductionBatch(state, {
        date: bDate,
        document: bDoc,
        rawWarehouseId: state.warehouses[0]?.id ?? 'wh-raw',
        finishedWarehouseId: state.warehouses[1]?.id ?? state.warehouses[0]?.id ?? 'wh-fin',
        materials: [{ productId: matId, quantity: matQty }],
        electricityCostMinor: elec || '0',
        directLaborMinor: labor || '0',
        overhead2510AllocateMinor: alloc2510 || '0',
        wipRetentionMinor: wipKeep || '0',
        outputs: [{ productId: outProd1, quantity: outQty1, weightShare: 1 }],
      });
      setBDoc(`ISH-2026-${String(res.nextState.entries.length + 1).padStart(2, '0')}`);
      onCommit(res.nextState, `${bDoc} ishlab chiqarish va tannarx kalkulyatsiyasi o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ishlab chiqarish xatosi');
    }
  };

  // Inventory adjustment (Kamomad / Ortiqcha)
  const [invStockId, setInvStockId] = React.useState(state.stocks[0]?.id ?? '');
  const [invActualQty, setInvActualQty] = React.useState('');
  const handleInventoryCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const sb = state.stocks.find((s) => s.id === invStockId);
    if (!sb) return;
    const prod = state.products.find((p) => p.id === sb.productId);
    if (!prod) return;
    try {
      const bookQ = qty6(sb.quantity);
      const actQ = qty6(invActualQty);
      if (bookQ === actQ) {
        onNotify('success', 'Inventarizatsiya farqsiz — ombor qoldig‘i tasdiqlandi.');
        return;
      }
      const bookV = minor(sb.valueMinor);
      const unitV = bookQ > 0n ? roundRatio(bookV, bookQ) : 0n;
      const diffQ = actQ - bookQ;
      const absQ = diffQ > 0n ? diffQ : -diffQ;
      const diffV = bookQ > 0n ? roundRatio(bookV * absQ, bookQ) : minor('1000.00');
      const isSurplus = diffQ > 0n;

      const res = validateAndPostEntry(state, {
        date: defaultOpenDate(state.lockedThrough),
        document: `INV-${String(state.entries.length + 1).padStart(3, '0')}`,
        memo: `Inventarizatsiya (${prod.name}: ${isSurplus ? 'ortiqcha' : 'kamomad'})`,
        kind: 'NORMAL',
        originKind: 'INVENTORY',
        lines: [
          {
            account: isSurplus ? prod.inventoryAccount : '9430',
            debit: decimalText(diffV),
            credit: '0.00',
            productId: prod.id,
            warehouseId: sb.warehouseId,
            explanation: isSurplus ? 'Inventarizatsiyada aniqlangan ortiqcha tovar' : 'Inventarizatsiya kamomadini xarajatga chiqarish',
          },
          {
            account: isSurplus ? '9390' : prod.inventoryAccount,
            debit: '0.00',
            credit: decimalText(diffV),
            productId: prod.id,
            warehouseId: sb.warehouseId,
            explanation: isSurplus ? 'Boshqa operatsion daromad (ortiqcha)' : 'Ombordan kamomad hisobdan chiqarildi',
          },
        ],
        stockMovements: [
          {
            warehouseId: sb.warehouseId,
            productId: prod.id,
            inventoryAccount: prod.inventoryAccount,
            quantityDelta: isSurplus ? decimalText(absQ, 6) : `-${decimalText(absQ, 6)}`,
            valueDeltaMinor: isSurplus ? diffV.toString() : (-diffV).toString(),
            costDeltaMinor: isSurplus ? diffV.toString() : (-diffV).toString(),
          },
        ],
      });
      setInvActualQty('');
      onCommit(res.nextState, `Inventarizatsiya natijasi (${isSurplus ? 'ortiqcha' : 'kamomad'}) buxgalteriyada aks ettirildi (birlik ~${decimalText(unitV)}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Inventarizatsiya xatosi');
    }
  };

  const visibleStocks = state.stocks.filter((s) => whFilter === 'ALL' || s.warehouseId === whFilter);

  return (
    <div className="space-y-6">
      {/* Production & Costing */}
      <form onSubmit={handleProduction} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ishlab chiqarish va mahsulot tannarxi (2010 / 2510 → 2810)</h2>
            <p className="text-xs text-slate-500">
              Xomashyo sarfi, elektr energiyasi, ish haqi, 2510 umumishlab chiqarish taqsimoti va NZP qoldig‘i.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600">
            Joriy 2510: {formatMoney(balance2510)} · 2010 NZP: {formatMoney(balance2010)}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="b-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
            <input id="b-date" type="date" value={bDate} onChange={(e) => setBDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          </div>
          <div>
            <label htmlFor="b-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat raqami</label>
            <input id="b-doc" type="text" value={bDoc} onChange={(e) => setBDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
          </div>
          <div>
            <label htmlFor="b-mat" className="block text-xs font-medium text-slate-700 mb-1">Xomashyo (1010)</label>
            <select id="b-mat" value={matId} onChange={(e) => setMatId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {state.products.filter((p) => p.inventoryAccount === '1010').map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-matqty" className="block text-xs font-medium text-slate-700 mb-1">Xomashyo sarfi miqdori</label>
            <input id="b-matqty" type="text" value={matQty} onChange={(e) => setMatQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
          </div>
          <div>
            <label htmlFor="b-elec" className="block text-xs font-medium text-slate-700 mb-1">Elektr / kommunal (so‘m)</label>
            <input id="b-elec" type="text" value={elec} onChange={(e) => setElec(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="b-labor" className="block text-xs font-medium text-slate-700 mb-1">Qo‘shimcha ish haqi (so‘m)</label>
            <input id="b-labor" type="text" value={labor} onChange={(e) => setLabor(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="b-2510" className="block text-xs font-medium text-slate-700 mb-1">2510 taqsimot summasi</label>
            <input id="b-2510" type="text" value={alloc2510} onChange={(e) => setAlloc2510(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="b-wip" className="block text-xs font-medium text-slate-700 mb-1">Qoldiriladigan NZP (2010)</label>
            <input id="b-wip" type="text" value={wipKeep} onChange={(e) => setWipKeep(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="b-out" className="block text-xs font-medium text-slate-700 mb-1">Tayyor mahsulot (2810)</label>
            <select id="b-out" value={outProd1} onChange={(e) => setOutProd1(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {finProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="b-outqty" className="block text-xs font-medium text-slate-700 mb-1">Chiqim miqdori</label>
            <input id="b-outqty" type="text" value={outQty1} onChange={(e) => setOutQty1(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
            Tayyor mahsulotni kirim qilish
          </button>
        </div>
      </form>

      {/* Warehouse AVECO Balances + Inventory */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Ombor qoldiqlari (AVECO o‘rtacha tannarx)</h2>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
              <button type="button" onClick={() => setWhFilter('ALL')} className={`rounded px-2.5 py-1 text-xs font-medium ${whFilter === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
                Barchasi
              </button>
              {state.warehouses.map((w) => (
                <button key={w.id} type="button" onClick={() => setWhFilter(w.id)} className={`rounded px-2.5 py-1 text-xs font-medium ${whFilter === w.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
                  {w.name}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Hisob</th>
                  <th className="py-2 pr-3 font-medium">Mahsulot / Material</th>
                  <th className="py-2 pr-3 text-right font-medium">Miqdor</th>
                  <th className="py-2 pr-3 text-right font-medium">O‘rtacha tannarx</th>
                  <th className="py-2 text-right font-medium">Jami qiymat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStocks.map((s) => {
                  const prod = state.products.find((p) => p.id === s.productId);
                  const q = qty6(s.quantity);
                  const v = minor(s.valueMinor);
                  const unitCost = q > 0n ? roundRatio(v * 1_000_000n, q) : 0n;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{s.inventoryAccount}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{prod?.name ?? s.productId}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {Number(s.quantity).toLocaleString('ru-RU')} {prod?.unit}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(unitCost)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(v)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <form onSubmit={handleInventoryCheck} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Inventarizatsiya dalolatnomasi</h2>
          <p className="text-xs text-slate-500">Haqiqiy sanoq qoldiqdan farq qilsa, 9430/9390 hisoblariga avtomatik tuzatish kiritiladi.</p>
          <div>
            <label htmlFor="inv-stock" className="block text-xs font-medium text-slate-700 mb-1">Ombor pozitsiyasi</label>
            <select id="inv-stock" value={invStockId} onChange={(e) => setInvStockId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {state.stocks.map((s) => {
                const prod = state.products.find((p) => p.id === s.productId);
                return <option key={s.id} value={s.id}>{prod?.name} ({Number(s.quantity)} {prod?.unit})</option>;
              })}
            </select>
          </div>
          <div>
            <label htmlFor="inv-act" className="block text-xs font-medium text-slate-700 mb-1">Haqiqiy sanoq miqdori</label>
            <input id="inv-act" type="text" value={invActualQty} onChange={(e) => setInvActualQty(e.target.value)} placeholder="Masalan: 595" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
            Inventarizatsiyani tasdiqlash
          </button>
        </form>
      </div>
    </div>
  );
}
