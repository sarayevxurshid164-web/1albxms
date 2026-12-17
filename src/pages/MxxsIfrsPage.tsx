import React from 'react';
import { Download, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  IfrsAdjustmentLine,
  IfrsLineCategory,
  IfrsStandardCode,
  LedgerState,
} from '../accounting/types';
import { defaultOpenDate } from '../accounting/engine';
import {
  calculateIfrs16LeaseSchedule,
  computeIfrsStatements,
  deleteIfrsAdjustment,
  IFRS_CATEGORIES,
  IFRS_META_MAP,
  IFRS_STANDARDS,
  IfrsSuggestion,
  suggestIfrsAdjustmentsFromLedger,
  toggleIfrsAdjustment,
  updateIfrsAccountOverride,
  validateAndCreateIfrsAdjustment,
} from '../accounting/ifrs';
import { decimalText, formatMoney, minor } from '../accounting/math';
import {
  buildDocxBytes,
  buildPdfBytes,
  buildXlsxBytes,
  ExportTable,
  triggerDownload,
} from '../accounting/exports';
import { EmptyState, Money } from '../components/Formatters';

type IfrsTab = 'reports' | 'adjustments' | 'mapping' | 'standards';
type IfrsStatementView = 'bs' | 'pnl' | 'bridge';

const STANDARD_OPTIONS: IfrsStandardCode[] = [
  'IFRS 9',
  'IFRS 16',
  'IFRS 15',
  'IAS 2',
  'IAS 12',
  'IAS 16',
  'IAS 21',
  'IAS 36',
  'IAS 38',
  'IAS 1',
  'IAS 19',
];

export function MxxsIfrsPage({
  state,
  onCommit,
  onNotify,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}) {
  const openDate = defaultOpenDate(state.lockedThrough, '2026-02-20');
  const [tab, setTab] = React.useState<IfrsTab>('reports');
  const [stmtView, setStmtView] = React.useState<IfrsStatementView>('bs');
  const [from, setFrom] = React.useState(state.company.booksStart || '2026-01-01');
  const [to, setTo] = React.useState('2026-12-31');

  // IFRS 16 lease calculator state
  const [leaseDoc, setLeaseDoc] = React.useState('IFRS16-01');
  const [leaseTitle, setLeaseTitle] = React.useState('Ishlab chiqarish va ofis binosi ijarasi');
  const [leaseMonthly, setLeaseMonthly] = React.useState('12000000.00');
  const [leaseRate, setLeaseRate] = React.useState('18');
  const [leaseTerm, setLeaseTerm] = React.useState('24');

  // Custom adjustment form state
  const [adjDoc, setAdjDoc] = React.useState(
    `MXXS-${String((state.ifrsAdjustments?.length ?? 0) + 1).padStart(3, '0')}`,
  );
  const [adjDate, setAdjDate] = React.useState(openDate);
  const [adjStd, setAdjStd] = React.useState<IfrsStandardCode>('IFRS 9');
  const [adjTitle, setAdjTitle] = React.useState('');
  const [adjRationale, setAdjRationale] = React.useState('');
  const [adjLines, setAdjLines] = React.useState<
    { category: IfrsLineCategory; side: 'D' | 'C'; amount: string; note: string }[]
  >([
    { category: 'PL_ECL_IMPAIR', side: 'D', amount: '500000.00', note: 'ECL zaxira xarajati' },
    { category: 'CA_RECEIVABLES', side: 'C', amount: '500000.00', note: 'Debitorlikni kamaytirish' },
  ]);

  // Account mapping search & filter
  const [mapQuery, setMapQuery] = React.useState('');
  const [mapOnlyNonZero, setMapOnlyNonZero] = React.useState(true);

  const report = React.useMemo(() => computeIfrsStatements(state, from, to), [state, from, to]);
  const suggestions = React.useMemo(
    () => (tab === 'adjustments' ? suggestIfrsAdjustmentsFromLedger(state, openDate) : []),
    [state, openDate, tab],
  );

  const leasePreview = React.useMemo(() => {
    try {
      return calculateIfrs16LeaseSchedule({
        monthlyPayment: leaseMonthly,
        annualDiscountPct: leaseRate,
        termMonths: Number(leaseTerm),
      });
    } catch {
      return null;
    }
  }, [leaseMonthly, leaseRate, leaseTerm]);

  const { sumDr, sumCr } = React.useMemo(() => {
    let dr = 0n;
    let cr = 0n;
    for (const l of adjLines) {
      try {
        const amt = minor(l.amount || '0');
        if (l.side === 'D') dr += amt;
        else cr += amt;
      } catch {
        // user typing partial number
      }
    }
    return { sumDr: dr, sumCr: cr };
  }, [adjLines]);

  const exportTable = React.useMemo((): ExportTable => {
    const sub = `MXXS (IFRS) · Davr: ${from} — ${to}`;
    if (stmtView === 'bs') {
      return {
        title: 'Moliyaviy holat to‘g‘risida hisobot (IAS 1 — MXXS Balans)',
        subtitle: sub,
        headers: ['Bo‘lim / Standart', 'Modda nomi', 'BHMS (so‘m)', 'MXXS tuzatish', 'MXXS (IFRS, so‘m)'],
        rows: [
          ...report.assetsRows.map((r) => [`Aktiv · ${r.ifrsRef}`, r.label, r.bhmsMinor, r.adjustmentMinor, r.ifrsMinor]),
          ['JAMI AKTIVLAR', 'Jami uzoq muddatli va joriy aktivlar', report.bhmsAssetsTotal, '—', report.ifrsAssetsTotal],
          ...report.equityLiabRows.map((r) => [
            `${r.section === 'EQ' ? 'Kapital' : 'Majburiyat'} · ${r.ifrsRef}`,
            r.label,
            r.bhmsMinor,
            r.adjustmentMinor,
            r.ifrsMinor,
          ]),
          [
            'JAMI KAPITAL VA MAJBURIYATLAR',
            'Kapital + Majburiyatlar',
            decimalText(minor(report.bhmsEquityTotal, true) + minor(report.bhmsLiabilitiesTotal, true)),
            '—',
            decimalText(minor(report.ifrsEquityTotal, true) + minor(report.ifrsLiabilitiesTotal, true)),
          ],
        ],
        numericColumns: [2, 3, 4],
      };
    }
    if (stmtView === 'pnl') {
      return {
        title: 'Foyda, zararlar va umumlashgan daromad to‘g‘risida hisobot (IAS 1)',
        subtitle: sub,
        headers: ['Standart', 'Ko‘rsatkich nomi', 'BHMS (so‘m)', 'MXXS tuzatish', 'MXXS (IFRS, so‘m)'],
        rows: [
          ...report.pnlRows.map((r) => [r.ifrsRef, r.label, r.bhmsMinor, r.adjustmentMinor, r.ifrsMinor]),
          ['IAS 1', 'Sof foyda (zarar)', report.bhmsNetProfit, '—', report.ifrsNetProfit],
          ['IAS 1 / OCI', 'Jami umumlashgan daromad', report.bhmsNetProfit, '—', report.ifrsTotalComprehensiveIncome],
        ],
        numericColumns: [2, 3, 4],
      };
    }
    return {
      title: 'BHMS ↔ MXXS Transformatsiya ko‘prigi (Reconciliation)',
      subtitle: sub,
      headers: ['Hujjat', 'Standart', 'Tuzatish mazmuni', 'Foyda ta’siri', 'Kapital ta’siri'],
      rows: report.bridge.map((b) => [b.document, b.standard, b.title, b.profitDeltaMinor, b.equityDeltaMinor]),
      numericColumns: [3, 4],
    };
  }, [report, stmtView, from, to]);

  const handleExport = async (fmt: 'pdf' | 'docx' | 'xlsx') => {
    try {
      const slug = `mxxs-${stmtView}-${to}`;
      if (fmt === 'pdf') {
        const bytes = buildPdfBytes(exportTable, state.company.name, state.company.inn);
        triggerDownload(bytes, `${slug}.pdf`, 'application/pdf');
      } else if (fmt === 'docx') {
        const bytes = await buildDocxBytes(exportTable, state.company.name, state.company.inn);
        triggerDownload(
          bytes,
          `${slug}.docx`,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
      } else {
        const bytes = await buildXlsxBytes(exportTable, state.company.name, state.company.inn);
        triggerDownload(
          bytes,
          `${slug}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
      }
      onNotify('success', `MXXS hisoboti ${fmt.toUpperCase()} formatida eksport qilindi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Eksport xatosi');
    }
  };

  const handleApplySuggestion = (sug: IfrsSuggestion) => {
    try {
      const res = validateAndCreateIfrsAdjustment(state, {
        date: openDate,
        document: sug.document,
        standard: sug.standard,
        title: sug.title,
        rationale: sug.rationale,
        source: 'AUTO_SUGGEST',
        lines: sug.lines,
      });
      onCommit(res.nextState, `${sug.document} (${sug.standard}) MXXS tuzatishi qo‘llanildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'MXXS tuzatish xatosi');
    }
  };

  const handleApplyLease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leasePreview) {
      onNotify('error', 'Ijara parametrlari noto‘g‘ri kiritilgan.');
      return;
    }
    try {
      const res = validateAndCreateIfrsAdjustment(state, {
        date: openDate,
        document: leaseDoc,
        standard: 'IFRS 16',
        title: leaseTitle,
        rationale: `${leaseTerm} oy, yillik ${leaseRate}%, oylik ${formatMoney(minor(leaseMonthly))} ijara diskontlangan qiymati`,
        source: 'IFRS16_CALC',
        lines: [
          { category: 'NCA_ROU', debit: leasePreview.presentValueMinor, credit: '0.00', note: 'ROU aktivi tan olinishi' },
          { category: 'CL_SHORT_DEBT', debit: '0.00', credit: leasePreview.shortTermLeaseMinor, note: '12 oylik joriy ijara qismi' },
          ...(minor(leasePreview.longTermLeaseMinor) > 0n
            ? [{ category: 'NCL_LEASE' as const, debit: '0.00', credit: leasePreview.longTermLeaseMinor, note: 'Uzoq muddatli ijara qismi' }]
            : []),
        ],
      });
      setLeaseDoc(`IFRS16-${String((res.nextState.ifrsAdjustments?.length ?? 0) + 1).padStart(2, '0')}`);
      onCommit(res.nextState, `${leaseDoc} (IFRS 16) foydalanish huquqi aktivi va ijara majburiyati balansga olindi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'IFRS 16 xatosi');
    }
  };

  const handleCustomPost = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const lines: IfrsAdjustmentLine[] = adjLines.map((l) => ({
        category: l.category,
        debit: l.side === 'D' ? l.amount : '0.00',
        credit: l.side === 'C' ? l.amount : '0.00',
        note: l.note,
      }));
      const res = validateAndCreateIfrsAdjustment(state, {
        date: adjDate,
        document: adjDoc,
        standard: adjStd,
        title: adjTitle,
        rationale: adjRationale,
        source: 'MANUAL',
        lines,
      });
      setAdjDoc(`MXXS-${String((res.nextState.ifrsAdjustments?.length ?? 0) + 1).padStart(3, '0')}`);
      setAdjTitle('');
      setAdjRationale('');
      onCommit(res.nextState, `${adjDoc} MXXS tuzatishi parallel hisobga o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'MXXS provodka xatosi');
    }
  };

  const filteredMappings = React.useMemo(() => {
    const q = mapQuery.trim().toLowerCase();
    return report.mappings.filter((m) => {
      if (mapOnlyNonZero && m.bhmsBalanceMinor === '0.00' && !m.isOverridden) return false;
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [report.mappings, mapQuery, mapOnlyNonZero]);

  const adjustments = state.ifrsAdjustments ?? [];

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section aria-label="MXXS asosiy ko‘rsatkichlari" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">MXXS Xususiy kapital (IAS 1)</div>
          <div className="mt-2 text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            <Money value={report.ifrsEquityTotal} />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            BHMS kapital: <Money value={report.bhmsEquityTotal} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">MXXS Sof foyda (zarar)</div>
          <div className={`mt-2 text-xl font-bold tracking-tight whitespace-nowrap ${minor(report.ifrsNetProfit, true) >= 0n ? 'text-emerald-700' : 'text-red-700'}`}>
            <Money value={report.ifrsNetProfit} />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Umumlashgan daromad: <Money value={report.ifrsTotalComprehensiveIncome} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Faol MXXS tuzatishlar</div>
          <div className="mt-2 text-xl font-bold tracking-tight text-slate-900 font-mono tabular-nums whitespace-nowrap">
            {report.activeAdjustmentsCount} ta
          </div>
          <div className="mt-2 text-xs text-slate-500">
            BHMS jurnaliga ta’sirsiz parallel registr ({adjustments.length} jami)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">MXXS Balans nazorati</div>
          <div className="mt-2 text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            <Money value={report.ifrsAssetsTotal} />
          </div>
          <div className={`mt-2 text-xs font-medium ${report.balanceMatched ? 'text-emerald-700' : 'text-red-700'}`}>
            {report.balanceMatched ? 'Aktiv = Kapital + Majburiyatlar (Teng)' : 'Balans tafovuti aniqlandi'}
          </div>
        </div>
      </section>

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5">
        {(
          [
            { id: 'reports', label: 'Transformatsiya va Hisobotlar' },
            { id: 'adjustments', label: `Tuzatishlar va IFRS 16 (${adjustments.length})` },
            { id: 'mapping', label: 'BHMS ↔ MXXS Mapping' },
            { id: 'standards', label: 'Standartlar (PQ-4611)' },
          ] as { id: IfrsTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: REPORTS */}
      {tab === 'reports' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="ifrs-stmt" className="block text-xs font-medium text-slate-700 mb-1">
                  MXXS hisobot shakli
                </label>
                <select
                  id="ifrs-stmt"
                  value={stmtView}
                  onChange={(e) => setStmtView(e.target.value as IfrsStatementView)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
                >
                  <option value="bs">IAS 1: Moliyaviy holat to‘g‘risida hisobot (Balans)</option>
                  <option value="pnl">IAS 1: Foyda, zararlar va OCI hisoboti</option>
                  <option value="bridge">BHMS ↔ MXXS Transformatsiya ko‘prigi</option>
                </select>
              </div>
              <div>
                <label htmlFor="ifrs-from" className="block text-xs font-medium text-slate-700 mb-1">
                  Dan
                </label>
                <input
                  id="ifrs-from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="ifrs-to" className="block text-xs font-medium text-slate-700 mb-1">
                  Gacha
                </label>
                <input
                  id="ifrs-to"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('docx')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Word (DOCX)</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Excel (XLSX)</span>
              </button>
            </div>
          </div>

          {stmtView === 'bs' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Standart</th>
                    <th className="py-2 pr-3 font-medium">Moliyaviy holat moddasi</th>
                    <th className="py-2 pr-3 text-right font-medium">BHMS (so‘m)</th>
                    <th className="py-2 pr-3 text-right font-medium">MXXS tuzatish</th>
                    <th className="py-2 text-right font-medium">MXXS (IFRS)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-slate-50 font-semibold text-slate-800">
                    <td className="py-2 pr-3" colSpan={5}>
                      AKTIVLAR (Uzoq muddatli va joriy aktivlar)
                    </td>
                  </tr>
                  {report.assetsRows.map((r) => (
                    <tr key={r.category} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{r.ifrsRef}</td>
                      <td className="py-2 pr-3 text-slate-800">{r.label}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(r.bhmsMinor, '')}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-mono tabular-nums ${
                          minor(r.adjustmentMinor, true) > 0n
                            ? 'text-emerald-700'
                            : minor(r.adjustmentMinor, true) < 0n
                              ? 'text-red-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(r.adjustmentMinor, '')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(r.ifrsMinor, '')}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <td className="py-2.5 pr-3 font-mono">IAS 1</td>
                    <td className="py-2.5 pr-3">JAMI AKTIVLAR</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(report.bhmsAssetsTotal, '')}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(minor(report.ifrsAssetsTotal, true) - minor(report.bhmsAssetsTotal, true), '')}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(report.ifrsAssetsTotal, '')}
                    </td>
                  </tr>

                  <tr className="bg-slate-50 font-semibold text-slate-800">
                    <td className="py-2 pr-3" colSpan={5}>
                      XUSUSIY KAPITAL VA MAJBURIYATLAR
                    </td>
                  </tr>
                  {report.equityLiabRows.map((r) => (
                    <tr key={r.category} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{r.ifrsRef}</td>
                      <td className="py-2 pr-3 text-slate-800">{r.label}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(r.bhmsMinor, '')}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-mono tabular-nums ${
                          minor(r.adjustmentMinor, true) > 0n
                            ? 'text-emerald-700'
                            : minor(r.adjustmentMinor, true) < 0n
                              ? 'text-red-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(r.adjustmentMinor, '')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(r.ifrsMinor, '')}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <td className="py-2.5 pr-3 font-mono">IAS 1</td>
                    <td className="py-2.5 pr-3">JAMI KAPITAL VA MAJBURIYATLAR</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(
                        minor(report.bhmsEquityTotal, true) + minor(report.bhmsLiabilitiesTotal, true),
                        '',
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(
                        minor(report.ifrsEquityTotal, true) +
                          minor(report.ifrsLiabilitiesTotal, true) -
                          (minor(report.bhmsEquityTotal, true) + minor(report.bhmsLiabilitiesTotal, true)),
                        '',
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(
                        minor(report.ifrsEquityTotal, true) + minor(report.ifrsLiabilitiesTotal, true),
                        '',
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {stmtView === 'pnl' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Standart</th>
                    <th className="py-2 pr-3 font-medium">Foyda / zarar va OCI moddasi</th>
                    <th className="py-2 pr-3 text-right font-medium">BHMS (so‘m)</th>
                    <th className="py-2 pr-3 text-right font-medium">MXXS tuzatish</th>
                    <th className="py-2 text-right font-medium">MXXS (IFRS)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.pnlRows.map((r) => (
                    <tr key={r.category} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{r.ifrsRef}</td>
                      <td className="py-2 pr-3 text-slate-800">{r.label}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(r.bhmsMinor, '')}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(r.adjustmentMinor, '')}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(r.ifrsMinor, '')}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 bg-slate-50 font-semibold text-slate-900">
                    <td className="py-2.5 pr-3 font-mono">IAS 1</td>
                    <td className="py-2.5 pr-3">Davr sof foydasi (zarari)</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(report.bhmsNetProfit, '')}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(minor(report.ifrsNetProfit, true) - minor(report.bhmsNetProfit, true), '')}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(report.ifrsNetProfit, '')}
                    </td>
                  </tr>
                  <tr className="border-t border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <td className="py-2.5 pr-3 font-mono">IAS 1</td>
                    <td className="py-2.5 pr-3">Jami umumlashgan daromad (Sof foyda + OCI)</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(report.bhmsNetProfit, '')}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {formatMoney(
                        minor(report.ifrsTotalComprehensiveIncome, true) - minor(report.bhmsNetProfit, true),
                        '',
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(report.ifrsTotalComprehensiveIncome, '')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {stmtView === 'bridge' && (
            <>
              {report.bridge.length === 0 ? (
                <EmptyState
                  title="Hozircha BHMS ↔ MXXS tuzatish ko‘prigi bo‘sh"
                  description="BHMS ma’lumotlari MXXS (IAS 1) shakliga qayta tasniflangan, ammo parallel tuzatishlar hali kiritilmagan."
                  actionLabel="Tuzatishlar va IFRS 16 bo‘limiga o‘tish"
                  onAction={() => setTab('adjustments')}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Hujjat</th>
                        <th className="py-2 pr-3 font-medium">Standart</th>
                        <th className="py-2 pr-3 font-medium">Tuzatish mazmuni</th>
                        <th className="py-2 pr-3 text-right font-medium">Sof foydaga ta’siri</th>
                        <th className="py-2 text-right font-medium">Kapitalga ta’siri</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-50 font-semibold">
                        <td className="py-2 pr-3" colSpan={3}>
                          BHMS (Milliy standart) boshlang‘ich natijasi
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">
                          {formatMoney(report.bhmsNetProfit, '')}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {formatMoney(report.bhmsEquityTotal, '')}
                        </td>
                      </tr>
                      {report.bridge.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="py-2 pr-3 font-mono font-medium text-slate-900 whitespace-nowrap">{b.document}</td>
                          <td className="py-2 pr-3 font-mono text-slate-600 whitespace-nowrap">{b.standard}</td>
                          <td className="py-2 pr-3 text-slate-800">{b.title}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatMoney(b.profitDeltaMinor, '')}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {formatMoney(b.equityDeltaMinor, '')}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t border-slate-300 bg-slate-100 font-semibold text-slate-900">
                        <td className="py-2.5 pr-3" colSpan={3}>
                          MXXS (IFRS) yakuniy natijasi
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatMoney(report.ifrsNetProfit, '')}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">
                          {formatMoney(report.ifrsEquityTotal, '')}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 2: ADJUSTMENTS & IFRS 16 */}
      {tab === 'adjustments' && (
        <div className="space-y-6">
          {/* Auto-Analyzer from BHMS Ledger */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Avtomatik MXXS diagnostikasi (BHMS asosida)
                </h2>
                <p className="text-xs text-slate-500">
                  Debitorlik qarzlari (IFRS 9 ECL), zaxiralar qiymati (IAS 2 NRV), asosiy vositalar (IAS 16) va kechiktirilgan soliq (IAS 12) tekshiruvi.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Sparkles className="h-4 w-4 text-teal-700" />
                <span>Sana: {openDate}</span>
              </div>
            </div>

            {suggestions.length === 0 ? (
              <div className="text-xs text-slate-500">
                Joriy BHMS ma’lumotlari bo‘yicha qo‘shimcha avtomatik MXXS tuzatish zarurati topilmadi.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {suggestions.map((sug) => (
                  <div key={sug.key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">{sug.standard}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{sug.document}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Ta’sir: <Money value={sug.impactAmountMinor} /></span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900">{sug.title}</div>
                      <div className="mt-0.5 text-xs text-slate-600">{sug.rationale}</div>
                    </div>
                    <button
                      type="button"
                      disabled={sug.alreadyApplied}
                      onClick={() => handleApplySuggestion(sug)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
                        sug.alreadyApplied
                          ? 'border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                          : 'bg-teal-700 text-white hover:bg-teal-800'
                      }`}
                    >
                      {sug.alreadyApplied ? 'Qo‘llanilgan' : 'MXXS ga o‘tkazish'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* IFRS 16 Lease Calculator */}
            <form onSubmit={handleApplyLease} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">IFRS 16: Ijara diskontlash kalkulyatori</h2>
                <p className="text-xs text-slate-500">
                  Operatsion ijarani balansga Foydalanish huquqi aktivi (ROU) va Ijara majburiyati sifatida tan olish.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="l-doc" className="block text-xs font-medium text-slate-700 mb-1">
                    Hujjat raqami
                  </label>
                  <input
                    id="l-doc"
                    type="text"
                    value={leaseDoc}
                    onChange={(e) => setLeaseDoc(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="l-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Ijara obyekti
                  </label>
                  <input
                    id="l-title"
                    type="text"
                    value={leaseTitle}
                    onChange={(e) => setLeaseTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="l-pmt" className="block text-xs font-medium text-slate-700 mb-1">
                    Oylik ijara to‘lovi (so‘m)
                  </label>
                  <input
                    id="l-pmt"
                    type="text"
                    value={leaseMonthly}
                    onChange={(e) => setLeaseMonthly(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="l-rate" className="block text-xs font-medium text-slate-700 mb-1">
                      Diskont (% yil)
                    </label>
                    <input
                      id="l-rate"
                      type="text"
                      value={leaseRate}
                      onChange={(e) => setLeaseRate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="l-term" className="block text-xs font-medium text-slate-700 mb-1">
                      Muddat (oy)
                    </label>
                    <input
                      id="l-term"
                      type="number"
                      min={1}
                      max={360}
                      value={leaseTerm}
                      onChange={(e) => setLeaseTerm(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                </div>
              </div>

              {leasePreview && (
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <span className="text-slate-500">Diskontlangan PV (ROU aktivi):</span>
                    <div className="font-mono font-semibold text-slate-900">
                      <Money value={leasePreview.presentValueMinor} />
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Joriy / Uzoq muddatli qism:</span>
                    <div className="font-mono text-slate-800">
                      {formatMoney(leasePreview.shortTermLeaseMinor, '')} / {formatMoney(leasePreview.longTermLeaseMinor, '')}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">1-oy foiz xarajati:</span>
                    <div className="font-mono text-slate-800">
                      <Money value={leasePreview.monthlyInterestMinor} />
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Oylik ROU amortizatsiyasi:</span>
                    <div className="font-mono text-slate-800">
                      <Money value={leasePreview.monthlyDepreciationMinor} />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                IFRS 16 balansga olish
              </button>
            </form>

            {/* Manual Balanced IFRS Adjustment */}
            <form onSubmit={handleCustomPost} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Yangi MXXS tuzatish yozuvi</h2>
                  <p className="text-xs text-slate-500">BHMS bazasini o‘zgartirmagan holda ikki yoqlama MXXS tuzatish.</p>
                </div>
                <span
                  className={`text-xs font-mono font-semibold ${
                    sumDr === sumCr && sumDr > 0n ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  D: {decimalText(sumDr)} = K: {decimalText(sumCr)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="a-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Sana
                  </label>
                  <input
                    id="a-date"
                    type="date"
                    value={adjDate}
                    onChange={(e) => setAdjDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="a-doc" className="block text-xs font-medium text-slate-700 mb-1">
                    Hujjat
                  </label>
                  <input
                    id="a-doc"
                    type="text"
                    value={adjDoc}
                    onChange={(e) => setAdjDoc(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="a-std" className="block text-xs font-medium text-slate-700 mb-1">
                    Standart
                  </label>
                  <select
                    id="a-std"
                    value={adjStd}
                    onChange={(e) => setAdjStd(e.target.value as IfrsStandardCode)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    {STANDARD_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="a-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Tuzatish sarlavhasi
                  </label>
                  <input
                    id="a-title"
                    type="text"
                    value={adjTitle}
                    onChange={(e) => setAdjTitle(e.target.value)}
                    placeholder="Masalan: Kechiktirilgan soliq aktivi (IAS 12)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="a-rat" className="block text-xs font-medium text-slate-700 mb-1">
                    Asosnoma
                  </label>
                  <input
                    id="a-rat"
                    type="text"
                    value={adjRationale}
                    onChange={(e) => setAdjRationale(e.target.value)}
                    placeholder="Soliq bazasi va MXXS farqi"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {adjLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      aria-label={`MXXS satr ${idx + 1} modda`}
                      value={line.category}
                      onChange={(e) => {
                        const copy = [...adjLines];
                        copy[idx].category = e.target.value as IfrsLineCategory;
                        setAdjLines(copy);
                      }}
                      className="col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    >
                      {IFRS_CATEGORIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.ifrsRef} · {c.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`MXXS satr ${idx + 1} tomon`}
                      value={line.side}
                      onChange={(e) => {
                        const copy = [...adjLines];
                        copy[idx].side = e.target.value as 'D' | 'C';
                        setAdjLines(copy);
                      }}
                      className="col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      <option value="D">Debet</option>
                      <option value="C">Kredit</option>
                    </select>
                    <input
                      aria-label={`MXXS satr ${idx + 1} summa`}
                      type="text"
                      value={line.amount}
                      onChange={(e) => {
                        const copy = [...adjLines];
                        copy[idx].amount = e.target.value;
                        setAdjLines(copy);
                      }}
                      className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-right"
                    />
                    <button
                      type="button"
                      aria-label={`MXXS satr ${idx + 1} o‘chirish`}
                      disabled={adjLines.length <= 2}
                      onClick={() => setAdjLines(adjLines.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setAdjLines([...adjLines, { category: 'NCA_DTA', side: 'D', amount: '0.00', note: '' }])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Satr qo‘shish</span>
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  Tuzatishni saqlash
                </button>
              </div>
            </form>
          </div>

          {/* Registered IFRS Adjustments List */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">MXXS tuzatishlar reestri</h2>
            {adjustments.length === 0 ? (
              <div className="text-xs text-slate-500">
                Hali birorta MXXS tuzatish kiritilmagan. Yuqoridagi avtomatik diagnostika yoki IFRS 16 kalkulyatoridan foydalanishingiz mumkin.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {adjustments.map((adj) => {
                  const totalAmt = adj.lines.reduce((acc, l) => acc + minor(l.debit), 0n);
                  return (
                    <div key={adj.id} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-800">{adj.document}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{adj.date}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{adj.standard}</span>
                            <span aria-hidden="true"> · </span>
                            <span className={adj.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                              {adj.isActive ? 'Faol' : 'Vaqtincha o‘chirilgan'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-slate-900">{adj.title}</div>
                          <div className="text-xs text-slate-500">{adj.rationale}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-xs font-semibold text-slate-900 mr-2">
                            <Money value={totalAmt} />
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onCommit(
                                toggleIfrsAdjustment(state, adj.id),
                                `${adj.document} holati o‘zgartirildi.`,
                              )
                            }
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {adj.isActive ? 'O‘chirib turish' : 'Faollashtirish'}
                          </button>
                          <button
                            type="button"
                            aria-label={`${adj.document} o‘chirish`}
                            onClick={() =>
                              onCommit(
                                deleteIfrsAdjustment(state, adj.id),
                                `${adj.document} MXXS tuzatishi o‘chirildi.`,
                              )
                            }
                            className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50"
                          >
                            O‘chirish
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600 sm:grid-cols-2">
                        {adj.lines.map((l, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 font-mono">
                            <span className="truncate font-sans">
                              {IFRS_META_MAP.get(l.category)?.label ?? l.category}
                            </span>
                            <span className="whitespace-nowrap text-slate-800">
                              {l.debit !== '0.00' ? `D ${formatMoney(l.debit, '')}` : `K ${formatMoney(l.credit, '')}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: BHMS <-> IFRS MAPPING */}
      {tab === 'mapping' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">BHMS (21-son) ↔ MXXS (IAS 1) hisoblar bog‘lanishi</h2>
              <p className="text-xs text-slate-500">
                Har bir milliy hisobvaraqning MXXS hisobot moddasiga avtomatik yoki qo‘lda biriktirilishi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={mapOnlyNonZero}
                  onChange={(e) => setMapOnlyNonZero(e.target.checked)}
                />
                <span>Faqat qoldig‘i bor hisoblar</span>
              </label>
              <input
                type="search"
                aria-label="Hisobvaraq qidirish"
                value={mapQuery}
                onChange={(e) => setMapQuery(e.target.value)}
                placeholder="Kod yoki nom (masalan 4010)..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Hisob</th>
                  <th className="py-2 pr-3 font-medium">BHMS nomi</th>
                  <th className="py-2 pr-3 text-right font-medium">Qoldiq (D − K)</th>
                  <th className="py-2 pr-3 font-medium">MXXS (IFRS) moddasi</th>
                  <th className="py-2 text-right font-medium">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMappings.slice(0, 120).map((m) => (
                  <tr key={m.code} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">{m.code}</td>
                    <td className="py-2 pr-3 text-slate-700">{m.name}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {formatMoney(m.bhmsBalanceMinor, '')}
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        aria-label={`${m.code} MXXS moddasi`}
                        value={m.category}
                        onChange={(e) =>
                          onCommit(
                            updateIfrsAccountOverride(state, m.code, e.target.value as IfrsLineCategory),
                            `${m.code} hisobi MXXS moddasiga qayta biriktirildi.`,
                          )
                        }
                        className="w-full max-w-md rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        {IFRS_CATEGORIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.ifrsRef} · {c.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {m.isOverridden ? (
                        <button
                          type="button"
                          onClick={() =>
                            onCommit(
                              updateIfrsAccountOverride(state, m.code, 'DEFAULT'),
                              `${m.code} standart MXXS mappingiga qaytarildi.`,
                            )
                          }
                          className="text-xs font-medium text-teal-700 hover:underline"
                        >
                          Standartga qaytarish
                        </button>
                      ) : (
                        <span className="text-slate-400">Standart</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: STANDARDS GUIDE */}
      {tab === 'standards' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              O‘zbekistonda MXXS (IFRS) ga o‘tish va BHMS bilan asosiy farqlar
            </h2>
            <p className="text-xs text-slate-500">
              PQ-4611 qarori doirasida moliyaviy hisobotlarni xalqaro standartlarga transformatsiya qilish qoidalari.
            </p>
          </div>
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {IFRS_STANDARDS.map((s) => (
              <div key={s.code} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    <span className="font-mono text-teal-800">{s.code}</span>
                    <span aria-hidden="true"> — </span>
                    <span>{s.title}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-600">{s.uzbekLawNote}</p>
                <p className="text-xs text-slate-800">
                  <span className="font-medium">BHMS dan farqi:</span> {s.bhmsDiff}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
