import React from 'react';
import { Sparkles, ArrowRight, AlertTriangle } from 'lucide-react';
import { JournalEntry, LedgerState } from '../accounting/types';
import { accountBalances } from '../accounting/engine';
import { generateFinancialReports } from '../accounting/reports';
import { decimalText, formatMoney, minor, qty6 } from '../accounting/math';
import { Money } from '../components/Formatters';
import { NavSection } from '../components/Layout';

export function DashboardPage({
  state,
  onNavigate,
  onInspectEntry,
}: {
  state: LedgerState;
  onNavigate: (nav: NavSection) => void;
  onInspectEntry: (entry: JournalEntry) => void;
}) {
  const from = state.company.booksStart || '2026-01-01';
  const to = '2026-12-31';
  const reports = React.useMemo(() => generateFinancialReports(state, from, to), [state, from, to]);
  const bals = React.useMemo(() => accountBalances(state.entries), [state.entries]);

  const cashTotal = React.useMemo(
    () => state.cashAccounts.reduce((acc, ca) => acc + minor(ca.balanceMinor, true), 0n),
    [state.cashAccounts],
  );
  const recTotal = React.useMemo(
    () =>
      state.debts
        .filter((d) => d.type === 'RECEIVABLE' && d.status !== 'PAID')
        .reduce((acc, d) => acc + minor(d.remainingMinor), 0n),
    [state.debts],
  );
  const payTotal = React.useMemo(
    () =>
      state.debts
        .filter((d) => d.type === 'PAYABLE' && d.status !== 'PAID')
        .reduce((acc, d) => acc + minor(d.remainingMinor), 0n),
    [state.debts],
  );
  const unalloc2510 = bals.get('2510') ?? 0n;

  const lowStockProducts = React.useMemo(() => {
    const out: { id: string; name: string; quantity: string; minStock: string; unit: string }[] = [];
    for (const p of state.products) {
      const qTotal = state.stocks
        .filter((s) => s.productId === p.id)
        .reduce((acc, s) => acc + qty6(s.quantity), 0n);
      if (qTotal <= qty6(p.minStock)) {
        out.push({
          id: p.id,
          name: p.name,
          quantity: decimalText(qTotal, 2),
          minStock: p.minStock,
          unit: p.unit,
        });
      }
    }
    return out;
  }, [state.products, state.stocks]);

  const [question, setQuestion] = React.useState('');
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiResult, setAiResult] = React.useState<{ source: string; analysis: string } | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);

  const runAiAnalysis = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const taxBalances: Record<string, string> = {};
      for (const [k, v] of Object.entries(reports.taxLiabilities)) {
        if (v.balance !== '0.00') taxBalances[k] = v.balance;
      }
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          summary: {
            companyName: state.company.name,
            entriesCount: state.entries.length,
            cashTotal: decimalText(cashTotal),
            revenue: reports.revenue,
            cogs: reports.cogs,
            grossProfit: reports.grossProfit,
            netProfit: reports.netProfit,
            receivablesTotal: decimalText(recTotal),
            payablesTotal: decimalText(payTotal),
            unallocated2510: decimalText(unalloc2510),
            lowStockProducts,
            taxBalances,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Tahlil bajarilmadi');
        if (data.fallbackAnalysis) {
          setAiResult({ source: 'local-bhms', analysis: data.fallbackAnalysis });
        }
      } else {
        setAiResult({ source: data.source, analysis: data.analysis });
      }
    } catch {
      setAiError('Server bilan aloqa o‘rnatilmadi');
    } finally {
      setAiLoading(false);
    }
  };

  const recentEntries = React.useMemo(() => [...state.entries].slice(-6).reverse(), [state.entries]);

  return (
    <div className="space-y-6">
      {/* 4 Key Executive KPIs */}
      <section aria-label="Asosiy moliyaviy ko‘rsatkichlar" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Pul mablag‘lari (5010 / 5110 / 5210)</div>
          <div className="mt-2 text-lg xl:text-xl font-bold text-slate-900 whitespace-nowrap">
            <Money value={cashTotal} />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {state.cashAccounts.length} ta kassa va bank hisobi
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Davr tushumi (9010 / 9020)</div>
          <div className="mt-2 text-lg xl:text-xl font-bold text-slate-900 whitespace-nowrap">
            <Money value={reports.revenue} />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Yalpi foyda: <Money value={reports.grossProfit} className="text-slate-700" />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Sof moliyaviy natija (270-satr)</div>
          <div
            className={`mt-2 text-lg xl:text-xl font-bold whitespace-nowrap ${
              minor(reports.netProfit, true) >= 0n ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            <Money value={reports.netProfit} />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Balans nazorati:{' '}
            <span className={reports.balanceMatched ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {reports.balanceMatched ? 'Aktiv = Passiv' : '2510 taqsimoti kutilmoqda'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Debitor / Kreditor qarzlar</div>
          <div className="mt-2 text-lg xl:text-xl font-bold text-slate-900 whitespace-nowrap">
            +<Money value={recTotal} className="text-teal-700" />
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Kreditorlik (6010): <Money value={payTotal} className="text-slate-700" />
          </div>
        </div>
      </section>

      {/* Alerts + AI Rahbar Tahlili */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Rahbar uchun AI tahlil va prognoz</h2>
              <p className="text-xs text-slate-500">
                Real BHMS balans, ombor, soliq va debitor/kreditor qoldiqlari asosida tahlil
              </p>
            </div>
            <button
              type="button"
              onClick={runAiAnalysis}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiLoading ? 'Tahlil qilinmoqda...' : 'Tahlil yaratish'}</span>
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="ai-question" className="sr-only">
              Rahbar savoli
            </label>
            <input
              id="ai-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Savol kiriting (ixtiyoriy): masalan, keyingi oy soliq yuklamasi va rentabellik qanday?"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
            />
          </div>

          {aiError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {aiError}
            </div>
          )}

          {aiResult ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="text-[11px] font-medium text-slate-500">
                Manba: {aiResult.source === 'gemini-4-hydrogen' ? 'Gemini moliyaviy tahlil modeli' : 'BHMS deterministik moliyaviy tahlil'}
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                {aiResult.analysis}
              </pre>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
              Moliyaviy ko‘rsatkichlar bo‘yicha xulosa, xavflar va keyingi oy prognozini ko‘rish uchun «Tahlil yaratish» tugmasini bosing.
            </div>
          )}
        </section>

        {/* Operational Signals */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Tezkor nazorat</h2>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600">2510 taqsimlanmagan xarajat</span>
              <span className={`font-mono font-semibold ${unalloc2510 !== 0n ? 'text-amber-700' : 'text-emerald-700'}`}>
                {formatMoney(unalloc2510)}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600">Jami jurnal provodkalari</span>
              <span className="font-mono font-semibold text-slate-900">{state.entries.length} ta</span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600">Faol buyurtmalar</span>
              <span className="font-mono font-semibold text-slate-900">
                {state.orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'DELIVERED').length} ta
              </span>
            </div>
          </div>

          {lowStockProducts.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                <span>Minimal zaxira ogohlantirishi</span>
              </div>
              {lowStockProducts.slice(0, 3).map((p) => (
                <div key={p.id} className="flex justify-between text-[11px]">
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono tabular-nums">
                    {p.quantity} {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Xarid / Provodka
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports_system')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Balans va Eksport
            </button>
          </div>
        </section>
      </div>

      {/* Cash Accounts & Recent Journal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Kassa va bank hisoblari</h2>
            <button
              type="button"
              onClick={() => onNavigate('finance_tax')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              Barchasi
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {state.cashAccounts.map((ca) => (
              <div key={ca.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">{ca.name}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {ca.glAccount} · {ca.currency}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono tabular-nums font-semibold text-slate-900">
                    <Money value={ca.balanceMinor} />
                  </div>
                  {ca.currency !== 'UZS' && ca.foreignMinor && (
                    <div className="font-mono text-[11px] text-slate-500">
                      {ca.foreignMinor} {ca.currency}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Oxirgi buxgalteriya hujjatlari</h2>
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              <span>Jurnalga o‘tish</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Sana</th>
                  <th className="py-2 pr-3 font-medium">Hujjat</th>
                  <th className="py-2 pr-3 font-medium">Mazmun</th>
                  <th className="py-2 text-right font-medium">Summa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentEntries.map((e) => {
                  const total = e.lines.reduce((s, l) => s + minor(l.debit), 0n);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-slate-600 whitespace-nowrap">{e.date}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectEntry(e)}
                          className="font-mono font-medium text-teal-700 hover:underline"
                        >
                          {e.document}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 max-w-xs truncate">{e.memo}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        <Money value={total} />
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
