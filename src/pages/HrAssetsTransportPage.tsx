import React from 'react';
import { EmployeeDepartment, LedgerState } from '../accounting/types';
import {
  defaultOpenDate,
  departmentExpenseAccount,
  postMonthlyDepreciation,
  postPayroll,
  postWaybill,
} from '../accounting/engine';
import { formatMoney, minor, qty6, roundRatio } from '../accounting/math';

const DEPT_LABEL: Record<EmployeeDepartment, string> = {
  PRODUCTION: 'Ishlab chiqarish (2010)',
  WORKSHOP: 'Umumishlab chiqarish (2510)',
  ADMIN: 'Ma’muriyat (9420)',
  SALES: 'Savdo bo‘limi (9410)',
};

export function HrAssetsTransportPage({
  state,
  onCommit,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  const openEnd = defaultOpenDate(state.lockedThrough, '2026-02-28');
  const openMid = defaultOpenDate(state.lockedThrough, '2026-02-20');
  const openMonth = openEnd.slice(0, 7);

  // 1. Payroll
  const [payDate, setPayDate] = React.useState(openEnd);
  const [payDoc, setPayDoc] = React.useState(`VED-${openMonth}`);
  const [payMonth, setPayMonth] = React.useState(openMonth);
  const [payNow, setPayNow] = React.useState(false);
  const [payAcc, setPayAcc] = React.useState(state.cashAccounts[1]?.id ?? '');

  const handleRunPayroll = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const activeEmps = state.employees.filter((emp) => emp.isActive);
      const res = postPayroll(state, {
        date: payDate,
        document: payDoc,
        monthLabel: payMonth,
        payImmediately: payNow,
        paymentAccountId: payNow ? payAcc : undefined,
        entries: activeEmps.map((emp) => ({
          employeeId: emp.id,
          grossSalaryMinor: emp.baseSalaryMinor,
        })),
      });
      onCommit(res.nextState, `${payDoc} ish haqi va ijtimoiy soliq vedomosti o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ish haqi xatosi');
    }
  };

  // 2. Fixed Assets Depreciation
  const [depDate, setDepDate] = React.useState(openEnd);
  const [depDoc, setDepDoc] = React.useState(`AMORT-${openMonth}`);
  const [depMonth, setDepMonth] = React.useState(openMonth);

  const handleDepreciation = () => {
    try {
      const res = postMonthlyDepreciation(state, {
        date: depDate,
        document: depDoc,
        monthLabel: depMonth,
      });
      onCommit(res.nextState, `${depDoc} oylik amortizatsiya hisoblandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Amortizatsiya xatosi');
    }
  };

  // 3. Transport Waybill
  const [wDate, setWDate] = React.useState(openMid);
  const [wDoc, setWDoc] = React.useState(`YOL-${String(state.entries.length + 1).padStart(3, '0')}`);
  const [wVehId, setWVehId] = React.useState(state.vehicles[0]?.id ?? '');
  const [wDist, setWDist] = React.useState('120');
  const [wLiters, setWLiters] = React.useState('19.8');
  const [wRoute, setWRoute] = React.useState('Toshkent — Sergeli yetkazib berish');

  const handleWaybill = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postWaybill(state, {
        date: wDate,
        document: wDoc,
        vehicleId: wVehId,
        warehouseId: state.warehouses[0]?.id ?? 'wh-raw',
        distanceKm: wDist,
        actualFuelLiters: wLiters,
        routeNote: wRoute,
      });
      setWDoc(`YOL-${String(res.nextState.entries.length + 1).padStart(3, '0')}`);
      onCommit(res.nextState, `${wDoc} yo‘l varaqasi va 1030 yoqilg‘i sarfi o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Yo‘l varaqasi xatosi');
    }
  };

  return (
    <div className="space-y-6">
      {/* HR & Payroll */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Xodimlar va bo‘limlar bo‘yicha ish haqi</h2>
            <p className="text-xs text-slate-500">
              Bo‘limga qarab 2010, 2510, 9410 yoki 9420 hisobvaraqlariga avtomatik taqsimot (JShODS 12%, Ijtimoiy soliq 12%).
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Xodim</th>
                <th className="py-2 pr-3 font-medium">Lavozim</th>
                <th className="py-2 pr-3 font-medium">Bo‘lim / Hisob</th>
                <th className="py-2 pr-3 text-right font-medium">Okladi (Yalpi)</th>
                <th className="py-2 pr-3 text-right font-medium">JShODS 12%</th>
                <th className="py-2 pr-3 text-right font-medium">Ijtimoiy 12%</th>
                <th className="py-2 text-right font-medium">Qo‘lga (Sof)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.employees.map((emp) => {
                const gross = minor(emp.baseSalaryMinor);
                const pit = roundRatio(gross * 12n, 100n);
                const soc = roundRatio(gross * 12n, 100n);
                const net = gross - pit;
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{emp.fullName}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{emp.position}</td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {DEPT_LABEL[emp.department]} · <span className="font-mono">{departmentExpenseAccount(emp.department)}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(gross)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600">{formatMoney(pit)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600">{formatMoney(soc)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">{formatMoney(net)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleRunPayroll} className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
          <div>
            <label htmlFor="pay-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
            <input id="pay-date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          </div>
          <div>
            <label htmlFor="pay-doc" className="block text-xs font-medium text-slate-700 mb-1">Vedomost</label>
            <input id="pay-doc" type="text" value={payDoc} onChange={(e) => setPayDoc(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label htmlFor="pay-month" className="block text-xs font-medium text-slate-700 mb-1">Oy</label>
            <input id="pay-month" type="text" value={payMonth} onChange={(e) => setPayMonth(e.target.value)} className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
          </div>
          <label className="inline-flex items-center gap-2 py-2 text-xs text-slate-700">
            <input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} />
            <span>Darhol to‘lash</span>
          </label>
          {payNow && (
            <select value={payAcc} onChange={(e) => setPayAcc(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          <button type="submit" className="ml-auto rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
            Ish haqini hisoblash
          </button>
        </form>
      </section>

      {/* Fixed Assets & Transport */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Fixed Assets */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Asosiy vositalar (0100 / 0200)</h2>
              <p className="text-xs text-slate-500">Oylik eskirish tegishli xarajat hisobvarag‘iga yoziladi.</p>
            </div>
            <button
              type="button"
              onClick={handleDepreciation}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Oylik amortizatsiya hisoblash
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input type="date" aria-label="Amortizatsiya sanasi" value={depDate} onChange={(e) => setDepDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
            <input type="text" aria-label="Amortizatsiya hujjati" value={depDoc} onChange={(e) => setDepDoc(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono" />
            <input type="text" aria-label="Amortizatsiya oyi" value={depMonth} onChange={(e) => setDepMonth(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono" />
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {state.fixedAssets.map((fa) => {
              const residual = minor(fa.initialCostMinor) - minor(fa.accumulatedDepMinor);
              return (
                <div key={fa.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">
                      {fa.name} <span className="font-mono text-slate-400">({fa.inventoryNumber})</span>
                    </div>
                    <div className="text-slate-500">
                      {fa.assetAccount} / {fa.depreciationAccount} → {fa.expenseTarget} · {fa.usefulLifeMonths} oy
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-slate-900">{formatMoney(residual)}</div>
                    <div className="text-[11px] text-slate-500">Jami: {formatMoney(fa.initialCostMinor)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Transport & Fuel */}
        <form onSubmit={handleWaybill} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transport va yoqilg‘i nazorati (1030)</h2>
            <p className="text-xs text-slate-500">Yo‘l varaqasi bo‘yicha spidometr va yoqilg‘i me’yoriy sarfi nazorati.</p>
          </div>
          {state.vehicles.map((v) => (
            <div key={v.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <div className="font-medium text-slate-900">{v.model} ({v.plateNumber})</div>
                <div className="text-slate-500">Me’yor: {v.normLitersPer100Km} l / 100 km · Hisob: {v.costAccount}</div>
              </div>
              <div className="font-mono font-semibold text-slate-900">{Number(v.odometerKm).toLocaleString('ru-RU')} km</div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="w-date" className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
              <input id="w-date" type="date" value={wDate} onChange={(e) => setWDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label htmlFor="w-doc" className="block text-xs font-medium text-slate-700 mb-1">Yo‘l varaqasi</label>
              <input id="w-doc" type="text" value={wDoc} onChange={(e) => setWDoc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="w-veh" className="block text-xs font-medium text-slate-700 mb-1">Transport</label>
              <select id="w-veh" value={wVehId} onChange={(e) => setWVehId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber} — {v.model}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="w-dist" className="block text-xs font-medium text-slate-700 mb-1">Masofa (km)</label>
              <input id="w-dist" type="text" value={wDist} onChange={(e) => setWDist(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="w-lit" className="block text-xs font-medium text-slate-700 mb-1">Sarflangan yoqilg‘i (litr)</label>
              <input id="w-lit" type="text" value={wLiters} onChange={(e) => setWLiters(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label htmlFor="w-route" className="block text-xs font-medium text-slate-700 mb-1">Yo‘nalish</label>
              <input id="w-route" type="text" value={wRoute} onChange={(e) => setWRoute(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
          </div>
          {(() => {
            const veh = state.vehicles.find((v) => v.id === wVehId);
            if (!veh) return null;
            const normL = roundRatio(qty6(wDist || '0') * qty6(veh.normLitersPer100Km), 100n * 1_000_000n);
            return (
              <div className="text-[11px] text-slate-500">
                Me’yoriy sarf taxminan: <span className="font-mono font-semibold">{(Number(normL) / 1_000_000).toFixed(2)} litr</span>
              </div>
            );
          })()}
          <button type="submit" className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
            Yo‘l varaqasini o‘tkazish
          </button>
        </form>
      </div>
    </div>
  );
}
