import React from 'react';
import { LedgerState, TaxType } from '../accounting/types';
import {
  defaultOpenDate,
  postDebtPayment,
  postFxOperation,
  postFxRevaluation,
  postOpeningBalance,
  postTaxAssessment,
  postTaxPayment,
  postVatOffset,
} from '../accounting/engine';
import { calculateTaxAmount, TAX_LAW_METADATA } from '../accounting/tax';
import { computeTaxLiabilities } from '../accounting/reports';
import { formatMoney } from '../accounting/math';
import { Money } from '../components/Formatters';

export function FinanceTaxPage({
  state,
  onCommit,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  const [subTab, setSubTab] = React.useState<'cash_fx' | 'debts' | 'tax'>('tax');
  const today = defaultOpenDate(state.lockedThrough);
  const taxLiabilities = React.useMemo(
    () => computeTaxLiabilities(state, '2026-12-31'),
    [state],
  );

  // 1. FX Operation & Revaluation
  const fxAcc = state.cashAccounts.find((c) => c.currency !== 'UZS');
  const [fxDir, setFxDir] = React.useState<'IN' | 'OUT'>('IN');
  const [fxAmount, setFxAmount] = React.useState('2000');
  const [fxRate, setFxRate] = React.useState(state.lastFxRates.USD ?? '12850.00');
  const [fxCounter, setFxCounter] = React.useState('8330');
  const [revalRate, setRevalRate] = React.useState('12950.00');

  const handleFxOp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fxAcc) return;
    try {
      const res = postFxOperation(state, {
        date: today,
        document: `VAL-${String(state.entries.length + 1).padStart(3, '0')}`,
        cashAccountId: fxAcc.id,
        direction: fxDir,
        foreignAmount: fxAmount,
        exchangeRate: fxRate,
        counterAccount: fxCounter,
      });
      onCommit(res.nextState, `Valyuta operatsiyasi (${fxAmount} ${fxAcc.currency}) o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Valyuta xatosi');
    }
  };

  const handleFxReval = () => {
    if (!fxAcc) return;
    try {
      const res = postFxRevaluation(state, {
        date: '2026-02-28',
        document: `KURS-${String(state.entries.length + 1).padStart(3, '0')}`,
        cashAccountId: fxAcc.id,
        newRate: revalRate,
      });
      onCommit(res.nextState, `Valyuta qoldig‘i (${revalRate}) bo‘yicha qayta baholandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Kurs qayta baholash xatosi');
    }
  };

  // Opening Cash
  const [openAccId, setOpenAccId] = React.useState(state.cashAccounts[1]?.id ?? 'bank-uzs');
  const [openAmt, setOpenAmt] = React.useState('50000000');
  const handleOpening = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postOpeningBalance(state, {
        date: today,
        document: `KIRIM-${String(state.entries.length + 1).padStart(3, '0')}`,
        cashAccountId: openAccId,
        amount: openAmt,
      });
      onCommit(res.nextState, `Kassa/bank hisobiga ustav kapitali kirimi o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Kirim xatosi');
    }
  };

  // 2. Debt payment
  const [payDebtAmount, setPayDebtAmount] = React.useState<Record<string, string>>({});
  const [debtCashAcc, setDebtCashAcc] = React.useState(state.cashAccounts[1]?.id ?? 'bank-uzs');

  const handlePayDebt = (debtId: string, defaultRem: string) => {
    const amt = payDebtAmount[debtId] || defaultRem;
    try {
      const res = postDebtPayment(state, {
        date: today,
        document: `TOL-${String(state.entries.length + 1).padStart(3, '0')}`,
        debtId,
        amount: amt,
        accountId: debtCashAcc,
      });
      onCommit(res.nextState, `Qarz to‘lovi (${amt} so‘m) o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'To‘lov xatosi');
    }
  };

  // 3. Tax Center
  const [taxType, setTaxType] = React.useState<TaxType>('PROFIT');
  const [taxDate, setTaxDate] = React.useState(today);
  const [taxBase, setTaxBase] = React.useState('12000000');
  const [taxPriv, setTaxPriv] = React.useState('0');
  const [taxCustomRate, setTaxCustomRate] = React.useState('');
  const [taxMonthly, setTaxMonthly] = React.useState(false);

  const previewTax = React.useMemo(() => {
    try {
      return calculateTaxAmount(state.policies, {
        taxType,
        date: taxDate,
        baseMinor: taxBase || '0',
        privilegeDeductionMinor: taxPriv || '0',
        customRatePct: taxCustomRate || undefined,
        monthlyInstallment: taxMonthly,
      });
    } catch {
      return null;
    }
  }, [state.policies, taxType, taxDate, taxBase, taxPriv, taxCustomRate, taxMonthly]);

  const handleAssessTax = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postTaxAssessment(state, {
        date: taxDate,
        document: `SOL-${taxType}-${String(state.entries.length + 1).padStart(3, '0')}`,
        taxType,
        baseAmount: taxBase,
        privilegeAmount: taxPriv || '0',
        customRatePct: taxCustomRate || undefined,
        monthlyInstallment: taxMonthly,
      });
      onCommit(res.nextState, `${TAX_LAW_METADATA[taxType].codeName} budjetga hisoblandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Soliq hisoblash xatosi');
    }
  };

  const [vatOffAmt, setVatOffAmt] = React.useState('1000000');
  const handleVatOffset = () => {
    try {
      const res = postVatOffset(state, {
        date: today,
        document: `QQS-ZACH-${String(state.entries.length + 1).padStart(3, '0')}`,
        amount: vatOffAmt,
      });
      onCommit(res.nextState, `4410 kiruvchi QQS 6410 majburiyatiga zachyot qilindi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'QQS zachyot xatosi');
    }
  };

  const [taxPayAmt, setTaxPayAmt] = React.useState('500000');
  const [taxPayType, setTaxPayType] = React.useState<TaxType>('PIT');
  const [taxAdvance, setTaxAdvance] = React.useState(false);

  const handlePayTax = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = postTaxPayment(state, {
        date: today,
        document: `BUDJ-${String(state.entries.length + 1).padStart(3, '0')}`,
        taxType: taxPayType,
        amount: taxPayAmt,
        accountId: state.cashAccounts[1]?.id ?? 'bank-uzs',
        advance: taxAdvance,
      });
      onCommit(res.nextState, `${taxPayType} soliq to‘lovi budjetga o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Soliq to‘lovi xatosi');
    }
  };

  const rule = TAX_LAW_METADATA[taxType];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {[
          { id: 'tax', label: 'Soliqlar markazi (8 ta soliq)' },
          { id: 'debts', label: 'Debitorlik va Kreditorlik' },
          { id: 'cash_fx', label: 'Kassa, Bank va Valyuta' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as 'tax' | 'debts' | 'cash_fx')}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
              subTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'tax' && (
        <div className="space-y-6">
          {/* Date-versioned policies */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Sanaga bog‘langan soliq stavkalari tarixi (Soliq kodeksi)</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Amal sanasi</th>
                    <th className="py-2 pr-3 font-medium">QQS</th>
                    <th className="py-2 pr-3 font-medium">Foyda</th>
                    <th className="py-2 pr-3 font-medium">AOS</th>
                    <th className="py-2 pr-3 font-medium">JShODS</th>
                    <th className="py-2 pr-3 font-medium">Ijtimoiy</th>
                    <th className="py-2 pr-3 font-medium">Mol-mulk</th>
                    <th className="py-2 font-medium">Izoh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.policies.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{p.effectiveFrom}</td>
                      <td className="py-2 pr-3 font-mono">{p.vatRate}%</td>
                      <td className="py-2 pr-3 font-mono">{p.profitRate}%</td>
                      <td className="py-2 pr-3 font-mono">{p.turnoverRate}%</td>
                      <td className="py-2 pr-3 font-mono">{p.pitRate}%</td>
                      <td className="py-2 pr-3 font-mono">{p.socialRate}%</td>
                      <td className="py-2 pr-3 font-mono">{p.propertyRate}%</td>
                      <td className="py-2 text-slate-600">{p.privilegeNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 8-element Tax Calculator + Posting */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form onSubmit={handleAssessTax} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Soliq hisoblash va budjetga yozish</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-type" className="block text-xs font-medium text-slate-700 mb-1">Soliq turi</label>
                  <select id="tx-type" value={taxType} onChange={(e) => setTaxType(e.target.value as TaxType)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                    {Object.values(TAX_LAW_METADATA).map((m) => (
                      <option key={m.taxType} value={m.taxType}>{m.codeName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 mb-1">Sana (stavka sanaga bog‘lanadi)</label>
                  <input id="tx-date" type="date" value={taxDate} onChange={(e) => setTaxDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="tx-base" className="block text-xs font-medium text-slate-700 mb-1">Soliq bazasi (so‘m)</label>
                  <input id="tx-base" type="text" value={taxBase} onChange={(e) => setTaxBase(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                </div>
                <div>
                  <label htmlFor="tx-priv" className="block text-xs font-medium text-slate-700 mb-1">Soliq imtiyozi (chegirma so‘m)</label>
                  <input id="tx-priv" type="text" value={taxPriv} onChange={(e) => setTaxPriv(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                </div>
                <div>
                  <label htmlFor="tx-rate" className="block text-xs font-medium text-slate-700 mb-1">Maxsus stavka % (ixtiyoriy)</label>
                  <input id="tx-rate" type="text" value={taxCustomRate} onChange={(e) => setTaxCustomRate(e.target.value)} placeholder="Standart" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                </div>
                <label className="flex items-center gap-2 pt-5 text-xs text-slate-700">
                  <input type="checkbox" checked={taxMonthly} onChange={(e) => setTaxMonthly(e.target.checked)} />
                  <span>Oylik 1/12 ulush (Mol-mulk)</span>
                </label>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                <div><span className="font-semibold text-slate-800">1. Obyekt:</span> {rule.objectDesc}</div>
                <div><span className="font-semibold text-slate-800">2. Baza:</span> {rule.baseDesc}</div>
                <div><span className="font-semibold text-slate-800">3. Stavka:</span> {rule.rateLabel}</div>
                <div><span className="font-semibold text-slate-800">4. Imtiyoz:</span> {rule.privilegeSummary}</div>
                {previewTax && (
                  <>
                    <div><span className="font-semibold text-slate-800">5. Formula:</span> <span className="font-mono">{previewTax.formulaText}</span></div>
                    <div><span className="font-semibold text-slate-800">6. Provodka:</span> <span className="font-mono">D {previewTax.debitAccount} → K {previewTax.creditAccount}</span></div>
                    <div className="pt-1 text-sm font-bold text-teal-700">
                      Hisoblangan soliq: <Money value={BigInt(previewTax.taxAmountMinor)} />
                    </div>
                  </>
                )}
              </div>

              <button type="submit" className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
                Soliq majburiyatini provodka qilish
              </button>
            </form>

            {/* Tax Liabilities Summary + Payment + VAT Offset */}
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">Soliq qarzdorliklari (4410 / 6410 / 6520)</h2>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-2 font-medium">Soliq</th>
                      <th className="py-2 pr-2 text-right font-medium">Hisoblangan</th>
                      <th className="py-2 pr-2 text-right font-medium">4410 Zachyot/Avans</th>
                      <th className="py-2 text-right font-medium">Qoldiq qarz</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(taxLiabilities).map(([k, v]) => (
                      <tr key={k}>
                        <td className="py-2 pr-2 font-medium text-slate-800">{k}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums">{formatMoney(v.accrued, '')}</td>
                        <td className="py-2 pr-2 text-right font-mono tabular-nums text-teal-700">{formatMoney(v.paidOrOffset, '')}</td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold">{formatMoney(v.balance, '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <input type="text" aria-label="QQS zachyot summasi" value={vatOffAmt} onChange={(e) => setVatOffAmt(e.target.value)} className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono" />
                  <button type="button" onClick={handleVatOffset} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                    4410 → 6410 QQS zachyot
                  </button>
                </div>
              </section>

              <form onSubmit={handlePayTax} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">Soliqni budjetga to‘lash</h2>
                <div className="grid grid-cols-2 gap-3">
                  <select aria-label="To'lanadigan soliq turi" value={taxPayType} onChange={(e) => setTaxPayType(e.target.value as TaxType)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                    {Object.keys(TAX_LAW_METADATA).map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                  <input type="text" aria-label="Soliq to'lov summasi" value={taxPayAmt} onChange={(e) => setTaxPayAmt(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input type="checkbox" checked={taxAdvance} onChange={(e) => setTaxAdvance(e.target.checked)} />
                    <span>Bo‘nak to‘lovi (4410)</span>
                  </label>
                  <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
                    Budjetga to‘lash
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {subTab === 'debts' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Debitorlik (4010) va Kreditorlik (6010) hisob-kitoblari</h2>
              <p className="text-xs text-slate-500">To‘liq va qisman to‘lovlarni hujjat bo‘yicha yopish.</p>
            </div>
            <select aria-label="Qarz to'lov hisobi" value={debtCashAcc} onChange={(e) => setDebtCashAcc(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Tur</th>
                  <th className="py-2 pr-3 font-medium">Kontragent</th>
                  <th className="py-2 pr-3 font-medium">Hujjat</th>
                  <th className="py-2 pr-3 text-right font-medium">Asl summa</th>
                  <th className="py-2 pr-3 text-right font-medium">Qoldiq</th>
                  <th className="py-2 pr-3 font-medium">Holat</th>
                  <th className="py-2 text-right font-medium">To‘lov / Yopish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.debts.map((d) => {
                  const party = state.parties.find((p) => p.id === d.partyId)?.name ?? d.partyId;
                  return (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-3 font-medium">{d.type === 'RECEIVABLE' ? 'Debitor (4010)' : 'Kreditor (6010)'}</td>
                      <td className="py-2.5 pr-3 text-slate-800">{party}</td>
                      <td className="py-2.5 pr-3 font-mono">{d.document}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(d.originalMinor, '')}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">{formatMoney(d.remainingMinor, '')}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{d.status}</td>
                      <td className="py-2.5 text-right">
                        {d.status !== 'PAID' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="text"
                              aria-label={`${d.document} to'lov summasi`}
                              value={payDebtAmount[d.id] ?? d.remainingMinor}
                              onChange={(e) => setPayDebtAmount({ ...payDebtAmount, [d.id]: e.target.value })}
                              className="w-28 rounded border border-slate-300 px-2 py-1 text-xs font-mono text-right"
                            />
                            <button
                              type="button"
                              onClick={() => handlePayDebt(d.id, d.remainingMinor)}
                              className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                            >
                              {d.type === 'RECEIVABLE' ? 'Kirim' : 'To‘lash'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-emerald-700">Yopilgan</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'cash_fx' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleOpening} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Kassa / Bank hisobiga kapital kirimi (8330)</h2>
            <div>
              <label htmlFor="op-acc" className="block text-xs font-medium text-slate-700 mb-1">Pul hisobi</label>
              <select id="op-acc" value={openAccId} onChange={(e) => setOpenAccId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {state.cashAccounts.filter((c) => c.currency === 'UZS').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="op-amt" className="block text-xs font-medium text-slate-700 mb-1">Summa (so‘m)</label>
              <input id="op-amt" type="text" value={openAmt} onChange={(e) => setOpenAmt(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              Kirim qilish
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Valyuta operatsiyalari va qayta baholash (5210 / 9540 / 9620)</h2>
            <form onSubmit={handleFxOp} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select aria-label="Valyuta yo'nalishi" value={fxDir} onChange={(e) => setFxDir(e.target.value as 'IN' | 'OUT')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  <option value="IN">Valyuta kirimi (Debet 5210)</option>
                  <option value="OUT">Valyuta chiqimi (Kredit 5210)</option>
                </select>
                <input type="text" aria-label="Valyuta miqdori" value={fxAmount} onChange={(e) => setFxAmount(e.target.value)} placeholder="USD miqdori" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                <input type="text" aria-label="MB kursi" value={fxRate} onChange={(e) => setFxRate(e.target.value)} placeholder="Kurs" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                <input type="text" aria-label="Korrespondent hisob" value={fxCounter} onChange={(e) => setFxCounter(e.target.value)} placeholder="Hisobvaraq (masalan 8330)" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
              </div>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
                Valyuta operatsiyasini o‘tkazish
              </button>
            </form>

            <div className="border-t border-slate-100 pt-3 flex items-center gap-2">
              <input type="text" aria-label="Yangi valyuta kursi" value={revalRate} onChange={(e) => setRevalRate(e.target.value)} className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
              <button type="button" onClick={handleFxReval} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                Davr oxiri kurs qayta baholash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
