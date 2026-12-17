import React from 'react';
import { LedgerState, VatMode } from '../accounting/types';
import { calculateSellingPrice, createSalesOrder, defaultOpenDate, postSale } from '../accounting/engine';
import { decimalText, formatMoney, minor, qty6, roundRatio } from '../accounting/math';
import { Money } from '../components/Formatters';

export function TradeOrdersPage({
  state,
  onCommit,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  // 1. Pricing Calculator (Strictly separate from inventory cost)
  const [cUnitCost, setCUnitCost] = React.useState('95000.00');
  const [cSellPct, setCSellPct] = React.useState('5');
  const [cMarginPct, setCMarginPct] = React.useState('30');
  const [cDiscPct, setCDiscPct] = React.useState('0');
  const [cVatMode, setCVatMode] = React.useState<VatMode>('STANDARD');
  const [cVatPct, setCVatPct] = React.useState('12');

  const pricing = React.useMemo(() => {
    try {
      return calculateSellingPrice({
        unitCostMinor: cUnitCost || '1',
        sellingExpensePct: Number(cSellPct) || 0,
        targetMarginPct: Number(cMarginPct) || 0,
        discountPct: Number(cDiscPct) || 0,
        vatMode: cVatMode,
        vatRatePct: Number(cVatPct) || 0,
      });
    } catch {
      return null;
    }
  }, [cUnitCost, cSellPct, cMarginPct, cDiscPct, cVatMode, cVatPct]);

  // 2. Direct Sale Form
  const saleProducts = React.useMemo(
    () => state.products.filter((p) => p.inventoryAccount === '2810' || p.inventoryAccount === '2910'),
    [state.products],
  );
  const openDate = defaultOpenDate(state.lockedThrough);
  const [sDate, setSDate] = React.useState(openDate);
  const [sDoc, setSDoc] = React.useState(`SOTUV-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [sWh, setSWh] = React.useState(state.warehouses[1]?.id ?? state.warehouses[0]?.id ?? 'wh-fin');
  const [sCust, setSCust] = React.useState(
    state.parties.find((p) => p.role === 'CUSTOMER' || p.role === 'BOTH')?.id ?? state.parties[0]?.id ?? '',
  );
  const [sProd, setSProd] = React.useState(saleProducts[0]?.id ?? state.products[0]?.id ?? '');
  const [sQty, setSQty] = React.useState('10');
  const [sGross, setSGross] = React.useState('1850000.00');
  const [sPaid, setSPaid] = React.useState('1850000.00');
  const [sPayAcc, setSPayAcc] = React.useState(state.cashAccounts[1]?.id ?? '');
  const [sVat, setSVat] = React.useState<VatMode>('STANDARD');

  const handleSale = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postSale(state, {
        date: sDate,
        document: sDoc,
        warehouseId: sWh,
        customerId: sCust || undefined,
        vatMode: sVat,
        items: [{ productId: sProd, quantity: sQty, lineTotalGross: sGross }],
        paidAmount: sPaid,
        paymentAccountId: minor(sPaid || '0') > 0n ? sPayAcc : undefined,
      });
      setSDoc(`SOTUV-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${sDoc} sotuv hujjati muvaffaqiyatli o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Sotuv xatosi');
    }
  };

  // 3. New Order Form
  const [oNumber, setONumber] = React.useState(`BUY-2026-${String(state.orders.length + 5).padStart(2, '0')}`);
  const [oDate, setODate] = React.useState(openDate);
  const [oDue, setODue] = React.useState('2026-02-28');
  const [oCust, setOCust] = React.useState(sCust);
  const [oProd, setOProd] = React.useState(sProd);
  const [oQty, setOQty] = React.useState('25');
  const [oUnitPrice, setOUnitPrice] = React.useState('185000.00');

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = createSalesOrder(state, {
        number: oNumber,
        date: oDate,
        dueDate: oDue,
        customerId: oCust,
        warehouseId: sWh,
        items: [{ productId: oProd, quantity: oQty, unitPriceMinor: oUnitPrice }],
      });
      setONumber(`BUY-2026-${String(next.orders.length + 5).padStart(2, '0')}`);
      onCommit(next, `${oNumber} buyurtmasi ro‘yxatga olindi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Buyurtma xatosi');
    }
  };

  const handleConvertOrderToSale = (orderId: string) => {
    const ord = state.orders.find((o) => o.id === orderId);
    if (!ord) return;
    try {
      const res = postSale(state, {
        date: defaultOpenDate(state.lockedThrough),
        document: `SOT-${ord.number}`,
        warehouseId: ord.warehouseId,
        customerId: ord.customerId,
        vatMode: 'STANDARD',
        items: ord.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          lineTotalGross: decimalText(roundRatio(qty6(it.quantity) * minor(it.unitPriceMinor), 1_000_000n)),
        })),
        paidAmount: '0.00',
        dueDate: ord.dueDate,
        memo: `${ord.number} buyurtmasi bo‘yicha jo‘natma (realizatsiya)`,
      });
      const updatedOrders = res.nextState.orders.map((o) =>
        o.id === orderId ? { ...o, status: 'DELIVERED' as const, linkedSaleEntryId: res.entry.id } : o,
      );
      onCommit({ ...res.nextState, orders: updatedOrders }, `${ord.number} buyurtmasi sotuvga o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Buyurtmani sotuvga o‘tkazish xatosi');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Selling Price Formation */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Sotuv narxini shakllantirish (Tannarxdan alohida)</h2>
            <p className="text-xs text-slate-500">
              Mahsulot tannarxi, sotish xarajati %, ustama foyda %, chegirma va QQSni alohida hisoblang.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="c-cost" className="block text-xs font-medium text-slate-700 mb-1">Birlik tannarxi</label>
              <input id="c-cost" type="text" value={cUnitCost} onChange={(e) => setCUnitCost(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="c-sell" className="block text-xs font-medium text-slate-700 mb-1">Sotish xarajati %</label>
              <input id="c-sell" type="number" step="0.1" value={cSellPct} onChange={(e) => setCSellPct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="c-margin" className="block text-xs font-medium text-slate-700 mb-1">Reja ustamasi %</label>
              <input id="c-margin" type="number" step="0.1" value={cMarginPct} onChange={(e) => setCMarginPct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="c-disc" className="block text-xs font-medium text-slate-700 mb-1">Chegirma %</label>
              <input id="c-disc" type="number" step="0.1" value={cDiscPct} onChange={(e) => setCDiscPct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="c-vatmode" className="block text-xs font-medium text-slate-700 mb-1">QQS tartibi</label>
              <select id="c-vatmode" value={cVatMode} onChange={(e) => setCVatMode(e.target.value as VatMode)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="STANDARD">QQS bilan</option>
                <option value="NONE">QQSsiz</option>
              </select>
            </div>
            <div>
              <label htmlFor="c-vatpct" className="block text-xs font-medium text-slate-700 mb-1">QQS stavkasi %</label>
              <input id="c-vatpct" type="number" value={cVatPct} onChange={(e) => setCVatPct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
          </div>

          {pricing && (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs">
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Ishlab chiqarish tannarxi</span>
                <Money value={pricing.unitCostMinor} />
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">+ Sotish xarajati ({pricing.sellingExpensePct}%)</span>
                <Money value={pricing.sellingExpenseMinor} />
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">+ Rejalashtirilgan foyda ({pricing.targetMarginPct}%)</span>
                <Money value={pricing.plannedProfitMinor} className="text-emerald-700" />
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">− Chegirma ({pricing.discountPct}%)</span>
                <Money value={pricing.discountMinor} className="text-amber-700" />
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">+ QQS ({pricing.vatRatePct}%)</span>
                <Money value={pricing.vatAmountMinor} />
              </div>
              <div className="flex justify-between py-2 text-sm font-bold text-slate-900">
                <span>Yakuniy sotuv narxi</span>
                <Money value={pricing.finalSalePriceMinor} className="text-teal-700" />
              </div>
            </div>
          )}
        </section>

        {/* Direct Sale Posting */}
        <form onSubmit={handleSale} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Chakana va ulgurji sotuv (AVECO)</h2>
            <p className="text-xs text-slate-500">9010/9020 tushum, 9110/9120 tannarx, 6410 QQS va 4010 nasiya avtomatik yuritiladi.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="s-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="s-date" type="date" value={sDate} onChange={(e) => setSDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="s-doc" className="block text-xs font-medium text-slate-700 mb-1">Hujjat</label>
              <input id="s-doc" type="text" value={sDoc} onChange={(e) => setSDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="s-wh" className="block text-xs font-medium text-slate-700 mb-1">Ombor</label>
              <select id="s-wh" value={sWh} onChange={(e) => setSWh(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="s-cust" className="block text-xs font-medium text-slate-700 mb-1">Xaridor</label>
              <select id="s-cust" value={sCust} onChange={(e) => setSCust(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="s-prod" className="block text-xs font-medium text-slate-700 mb-1">Mahsulot</label>
              <select id="s-prod" value={sProd} onChange={(e) => setSProd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {(saleProducts.length > 0 ? saleProducts : state.products).map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.inventoryAccount})</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="s-qty" className="block text-xs font-medium text-slate-700 mb-1">Miqdor</label>
              <input id="s-qty" type="text" value={sQty} onChange={(e) => setSQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="s-gross" className="block text-xs font-medium text-slate-700 mb-1">Jami sotuv summasi (QQS bilan)</label>
              <input id="s-gross" type="text" value={sGross} onChange={(e) => setSGross(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
            </div>
            <div>
              <label htmlFor="s-paid" className="block text-xs font-medium text-slate-700 mb-1">To‘langan summa</label>
              <input id="s-paid" type="text" value={sPaid} onChange={(e) => setSPaid(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="s-vat" className="block text-xs font-medium text-slate-700 mb-1">QQS</label>
              <select id="s-vat" value={sVat} onChange={(e) => setSVat(e.target.value as VatMode)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="STANDARD">QQS bilan (12%)</option>
                <option value="ZERO">Eksport (0%)</option>
                <option value="NONE">QQSsiz</option>
              </select>
            </div>
            <div>
              <label htmlFor="s-acc" className="block text-xs font-medium text-slate-700 mb-1">Kassa / Bank</label>
              <select id="s-acc" value={sPayAcc} onChange={(e) => setSPayAcc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Sotuvni o‘tkazish
            </button>
          </div>
        </form>
      </div>

      {/* Orders & Delivery */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form onSubmit={handleCreateOrder} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Yangi buyurtma yaratish</h2>
          <div>
            <label htmlFor="o-num" className="block text-xs font-medium text-slate-700 mb-1">Buyurtma raqami</label>
            <input id="o-num" type="text" value={oNumber} onChange={(e) => setONumber(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="o-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="o-date" type="date" value={oDate} onChange={(e) => setODate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="o-due" className="block text-xs font-medium text-slate-700 mb-1">Yetkazish muddati</label>
              <input id="o-due" type="date" value={oDue} onChange={(e) => setODue(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
          </div>
          <div>
            <label htmlFor="o-cust" className="block text-xs font-medium text-slate-700 mb-1">Xaridor</label>
            <select id="o-cust" value={oCust} onChange={(e) => setOCust(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {state.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="o-prod" className="block text-xs font-medium text-slate-700 mb-1">Mahsulot</label>
            <select id="o-prod" value={oProd} onChange={(e) => setOProd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {(saleProducts.length > 0 ? saleProducts : state.products).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="o-qty" className="block text-xs font-medium text-slate-700 mb-1">Miqdor</label>
              <input id="o-qty" type="text" value={oQty} onChange={(e) => setOQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="o-price" className="block text-xs font-medium text-slate-700 mb-1">Birlik narxi</label>
              <input id="o-price" type="text" value={oUnitPrice} onChange={(e) => setOUnitPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
            Buyurtmani saqlash
          </button>
        </form>

        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Buyurtmalar va yetkazib berish ({state.orders.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Raqam</th>
                  <th className="py-2 pr-3 font-medium">Xaridor</th>
                  <th className="py-2 pr-3 font-medium">Muddat</th>
                  <th className="py-2 pr-3 font-medium">Holat</th>
                  <th className="py-2 pr-3 text-right font-medium">Summa</th>
                  <th className="py-2 text-right font-medium">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.orders.map((o) => {
                  const cust = state.parties.find((p) => p.id === o.customerId)?.name ?? o.customerId;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{o.number}</td>
                      <td className="py-2.5 pr-3 text-slate-700">{cust}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{o.dueDate}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-700">
                        {o.status === 'DELIVERED' ? 'Yetkazilgan / Sotilgan' : 'Faol buyurtma'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(o.totalMinor)}</td>
                      <td className="py-2.5 text-right">
                        {o.status !== 'DELIVERED' && o.status !== 'CANCELLED' ? (
                          <button
                            type="button"
                            onClick={() => handleConvertOrderToSale(o.id)}
                            className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 whitespace-nowrap"
                          >
                            Sotuvga o‘tkazish
                          </button>
                        ) : (
                          <span className="text-slate-400">Yakunlangan</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
