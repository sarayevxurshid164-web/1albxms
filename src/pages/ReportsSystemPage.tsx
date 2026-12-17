import React from 'react';
import { Download, Lock, Upload, ShieldCheck } from 'lucide-react';
import { JournalEntry, LedgerState } from '../accounting/types';
import {
  closeMonth,
  closeYear,
  previewPeriodClose,
} from '../accounting/engine';
import {
  generateAccountCard,
  generateFinancialReports,
} from '../accounting/reports';
import {
  buildDocxBytes,
  buildPdfBytes,
  buildXlsxBytes,
  ExportTable,
  triggerDownload,
} from '../accounting/exports';
import { createEncryptedBackup, restoreEncryptedBackup } from '../accounting/backup';
import { listAccountsAt } from '../accounting/uzCatalog';
import { formatMoney } from '../accounting/math';

type SysTab = 'reports' | 'close' | 'history' | 'backup' | 'refs';
type ReportType = 'balance' | 'profit' | 'cashFlow' | 'osv' | 'card' | 'payroll' | 'stocks';

export function ReportsSystemPage({
  state,
  onCommit,
  onInspectEntry,
  onNotify,
  onResetState,
}: {
  state: LedgerState;
  onCommit: (next: LedgerState, notice: string) => void;
  onInspectEntry: (entry: JournalEntry) => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
  onResetState: (mode: 'starter' | 'empty') => void;
}) {
  const [tab, setTab] = React.useState<SysTab>('reports');
  const [repType, setRepType] = React.useState<ReportType>('balance');
  const [from, setFrom] = React.useState(state.company.booksStart || '2026-01-01');
  const [to, setTo] = React.useState('2026-12-31');
  const [cardAcc, setCardAcc] = React.useState('5110');
  const [tableRowLimit, setTableRowLimit] = React.useState(100);

  const reports = React.useMemo(
    () => (tab === 'reports' ? generateFinancialReports(state, from, to) : null),
    [state, from, to, tab],
  );
  const card = React.useMemo(
    () => (tab === 'reports' && repType === 'card' ? generateAccountCard(state, cardAcc, from, to) : null),
    [state, cardAcc, from, to, tab, repType],
  );
  const allAccounts = React.useMemo(() => listAccountsAt(to, true), [to]);
  const entryById = React.useMemo(
    () => (tab === 'history' ? new Map(state.entries.map((e) => [e.id, e])) : new Map<string, JournalEntry>()),
    [state.entries, tab],
  );

  React.useEffect(() => {
    setTableRowLimit(100);
  }, [repType, from, to, cardAcc]);

  const activeExportTable = React.useMemo((): ExportTable => {
    const sub = `Davr: ${from} — ${to}`;
    if (repType === 'balance' && reports) {
      return {
        title: 'Buxgalteriya balansi (1-shakl)',
        subtitle: sub,
        headers: ['Satr', 'Ko‘rsatkich nomi', 'Davr boshi', 'Davr oxiri'],
        rows: reports.balance.map((r) => [r.code, r.name, r.openingMinor, r.closingMinor]),
        numericColumns: [2, 3],
      };
    }
    if (repType === 'profit' && reports) {
      return {
        title: 'Moliyaviy natijalar to‘g‘risida hisobot (2-shakl)',
        subtitle: sub,
        headers: ['Satr', 'Ko‘rsatkich nomi', 'Hisobot davri (so‘m)'],
        rows: reports.profit.map((r) => [r.code, r.name, r.amountMinor]),
        numericColumns: [2],
      };
    }
    if (repType === 'cashFlow' && reports) {
      return {
        title: 'Pul oqimlari to‘g‘risida hisobot (4-shakl)',
        subtitle: sub,
        headers: ['Satr', 'Pul oqimi moddasi', 'Summa (so‘m)'],
        rows: reports.cashFlow.map((r) => [r.code, r.name, r.amountMinor]),
        numericColumns: [2],
      };
    }
    if (repType === 'osv' && reports) {
      return {
        title: 'Aylanma-saldo qaydnomasi (OSV)',
        subtitle: sub,
        headers: ['Hisob', 'Nomi', 'Bosh D', 'Bosh K', 'Aylanma D', 'Aylanma K', 'Oxir D', 'Oxir K'],
        rows: reports.osv.rows.map((r) => [
          r.code,
          r.name,
          r.openingDebit,
          r.openingCredit,
          r.turnoverDebit,
          r.turnoverCredit,
          r.closingDebit,
          r.closingCredit,
        ]),
        numericColumns: [2, 3, 4, 5, 6, 7],
      };
    }
    if (repType === 'card' && card) {
      return {
        title: `Hisobvaraq kartochkasi (${card.account} — ${card.name})`,
        subtitle: sub,
        headers: ['Sana', 'Hujjat', 'Izoh', 'Debet', 'Kredit', 'Qoldiq D', 'Qoldiq K'],
        rows: card.movements.map((m) => [
          m.date,
          m.document,
          m.explanation,
          m.debit,
          m.credit,
          m.balanceDebit,
          m.balanceCredit,
        ]),
        numericColumns: [3, 4, 5, 6],
      };
    }
    if (repType === 'payroll') {
      return {
        title: 'Xodimlar va ish haqi qaydnomasi',
        subtitle: sub,
        headers: ['F.I.Sh.', 'Lavozim', 'Bo‘lim', 'Okladi (so‘m)', 'PINFL'],
        rows: state.employees.map((e) => [e.fullName, e.position, e.department, e.baseSalaryMinor, e.pinfl]),
        numericColumns: [3],
      };
    }
    return {
      title: 'Ombor qoldiqlari qaydnomasi (AVECO)',
      subtitle: sub,
      headers: ['Hisob', 'Mahsulot', 'Miqdor', 'Qiymat (so‘m)'],
      rows: state.stocks.map((s) => {
        const p = state.products.find((pr) => pr.id === s.productId);
        return [s.inventoryAccount, p?.name ?? s.productId, Number(s.quantity).toFixed(2), s.valueMinor];
      }),
      numericColumns: [2, 3],
    };
  }, [repType, reports, card, state.employees, state.stocks, state.products, from, to]);

  const handleDownload = async (fmt: 'pdf' | 'docx' | 'xlsx') => {
    try {
      const slug = `${repType}-${to}`;
      if (fmt === 'pdf') {
        const bytes = buildPdfBytes(activeExportTable, state.company.name, state.company.inn);
        triggerDownload(bytes, `${slug}.pdf`, 'application/pdf');
      } else if (fmt === 'docx') {
        const bytes = await buildDocxBytes(activeExportTable, state.company.name, state.company.inn);
        triggerDownload(
          bytes,
          `${slug}.docx`,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
      } else {
        const bytes = await buildXlsxBytes(activeExportTable, state.company.name, state.company.inn);
        triggerDownload(
          bytes,
          `${slug}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
      }
      onNotify('success', `${fmt.toUpperCase()} hisobot yuklab olindi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Eksport xatosi');
    }
  };

  // Period close
  const [closeMonthStr, setCloseMonthStr] = React.useState('2026-02');
  const [closeReason, setCloseReason] = React.useState('Oylik yakuniy hisob-kitob');
  const closePreview = React.useMemo(() => {
    if (tab !== 'close') return null;
    try {
      return previewPeriodClose(state, closeMonthStr);
    } catch {
      return null;
    }
  }, [state, closeMonthStr, tab]);

  const handleCloseMonth = () => {
    try {
      const res = closeMonth(state, {
        month: closeMonthStr,
        document: `YOP-${closeMonthStr}`,
        reason: closeReason,
      });
      onCommit(res.nextState, `${closeMonthStr} oyi yopildi va 9000–9800 hisobvaraqlari 9910 ga o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Oy yopish xatosi');
    }
  };

  const handleCloseYear = () => {
    try {
      const yr = Number(closeMonthStr.slice(0, 4)) || 2026;
      const res = closeYear(state, {
        year: yr,
        document: `YIL-${yr}`,
        reason: `${yr}-yil balans reformatsiyasi`,
      });
      onCommit(res.nextState, `${yr}-yil yakunlandi va 9910 → 8710 ga o‘tkazildi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Yil yopish xatosi');
    }
  };

  // Encrypted Backup & Auto-Backup list
  const [backupPwd, setBackupPwd] = React.useState('');
  const [restorePwd, setRestorePwd] = React.useState('');
  const [autoBackups, setAutoBackups] = React.useState<{ name: string; sizeBytes: number; modifiedAt: string }[]>([]);

  React.useEffect(() => {
    if (tab === 'backup') {
      fetch('/api/auto-backups')
        .then((r) => r.json())
        .then((d) => setAutoBackups(d.backups ?? []))
        .catch(() => {});
    }
  }, [tab]);

  const handleDownloadBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const bytes = await createEncryptedBackup(state, backupPwd);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerDownload(bytes, `ai-buxgalter-${stamp}.aibx`, 'application/json');
      setBackupPwd('');
      onNotify('success', 'AES-256-GCM shifrlangan zaxira fayli (.aibx) yuklab olindi.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Zaxira yaratish xatosi');
    }
  };

  const handleRestoreFile = async (file: File) => {
    try {
      try {
        localStorage.setItem('ai_buxgalter_pre_restore_snapshot', JSON.stringify(state));
      } catch {
        // ignore quota errors on large ledgers
      }
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await restoreEncryptedBackup(buf, restorePwd || undefined);
      setRestorePwd('');
      onCommit(res.state, `Zaxira fayli (v${res.version}, checksum ${res.checksum.slice(0, 8)}) muvaffaqiyatli tiklandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Zaxirani tiklash xatosi');
    }
  };

  const handleRestoreAuto = async (name: string) => {
    try {
      try {
        localStorage.setItem('ai_buxgalter_pre_restore_snapshot', JSON.stringify(state));
      } catch {
        // ignore quota errors on large ledgers
      }
      const r = await fetch(`/api/auto-backups/${encodeURIComponent(name)}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      const res = await restoreEncryptedBackup(bytes);
      onCommit(res.state, `Server avto-zaxirasi (${name}) tiklandi.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Avto-zaxira xatosi');
    }
  };

  // Directory Quick Add
  const [newPartyName, setNewPartyName] = React.useState('');
  const [newPartyInn, setNewPartyInn] = React.useState('');
  const [newProdName, setNewProdName] = React.useState('');
  const [newProdAcc, setNewProdAcc] = React.useState<'1010' | '2810' | '2910' | '1030'>('2910');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {[
          { id: 'reports', label: 'Hisobotlar va Eksport' },
          { id: 'close', label: 'Oy / Yil yopish' },
          { id: 'history', label: `Tarix va Audit (${state.activity.length})` },
          { id: 'backup', label: 'Shifrlangan Zaxira' },
          { id: 'refs', label: 'Ma’lumotnomalar' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as SysTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
              tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'reports' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Hisobot shakli" value={repType} onChange={(e) => setRepType(e.target.value as ReportType)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium">
                <option value="balance">1-shakl: Buxgalteriya balansi</option>
                <option value="profit">2-shakl: Moliyaviy natijalar</option>
                <option value="cashFlow">4-shakl: Pul oqimlari</option>
                <option value="osv">Aylanma-saldo qaydnomasi (OSV)</option>
                <option value="card">Hisobvaraq kartochkasi</option>
                <option value="payroll">Ish haqi qaydnomasi</option>
                <option value="stocks">Ombor qaydnomasi</option>
              </select>
              {repType === 'card' && (
                <select aria-label="Hisobvaraq tanlash" value={cardAcc} onChange={(e) => setCardAcc(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono">
                  {allAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name.slice(0, 24)}</option>)}
                </select>
              )}
              <input type="date" aria-label="Boshlanish sanasi" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
              <input type="date" aria-label="Tugash sanasi" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => handleDownload('pdf')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
              <button type="button" onClick={() => handleDownload('docx')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                <span>Word (DOCX)</span>
              </button>
              <button type="button" onClick={() => handleDownload('xlsx')} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                <span>Excel (XLSX)</span>
              </button>
            </div>
          </div>

          {reports && (
            <div className="text-xs text-slate-500">
              {activeExportTable.title} · Aktiv: <span className="font-mono font-semibold text-slate-800">{formatMoney(reports.assetsTotal)}</span> · Passiv: <span className="font-mono font-semibold text-slate-800">{formatMoney(reports.liabilitiesTotal)}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  {activeExportTable.headers.map((h, i) => (
                    <th key={i} className={`px-3 py-2.5 font-medium ${activeExportTable.numericColumns?.includes(i) ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeExportTable.rows.slice(0, tableRowLimit).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => {
                      const isNum = activeExportTable.numericColumns?.includes(cIdx);
                      return (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 ${isNum ? 'text-right font-mono tabular-nums whitespace-nowrap' : 'text-slate-800'}`}
                        >
                          {isNum && /^-?\d+\.\d{2}$/.test(String(cell)) ? formatMoney(String(cell), '') : String(cell)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {activeExportTable.rows.length > tableRowLimit && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Ekranda: {tableRowLimit} / {activeExportTable.rows.length} qator (eksport to‘liq barchasini oladi)</span>
              <button
                type="button"
                onClick={() => setTableRowLimit((n) => n + 100)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Yana 100 qator ko‘rsatish
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'close' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Davrni yopish (Oy / Yil yakuni 9000–9800 → 9910 → 8710)</h2>
            <p className="text-xs text-slate-500">Yopishdan oldin 2510, 2610, 9210 hisobvaraqlari nolga tengligi avtomatik tekshiriladi.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="cl-month" className="block text-xs font-medium text-slate-700 mb-1">Yopiladigan oy (YYYY-MM)</label>
              <input id="cl-month" type="text" value={closeMonthStr} onChange={(e) => setCloseMonthStr(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cl-reason" className="block text-xs font-medium text-slate-700 mb-1">Asos / Izoh</label>
              <input id="cl-reason" type="text" value={closeReason} onChange={(e) => setCloseReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
          </div>

          {closePreview && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex justify-between font-semibold">
                <span>Davr yakuni sof foydasi ({closePreview.toDate}):</span>
                <span className="font-mono">{formatMoney(closePreview.netProfitMinor)}</span>
              </div>
              {closePreview.blockers.length > 0 ? (
                <div className="text-red-700 space-y-1">
                  {closePreview.blockers.map((b, i) => <div key={i}>• To‘siq: {b}</div>)}
                </div>
              ) : (
                <div className="text-emerald-700">• Barcha shartlar bajarildi — {closePreview.closingLines.length} ta yopish provodkasi tayyor.</div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleCloseMonth} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              <Lock className="h-3.5 w-3.5" />
              <span>Oyni yopish</span>
            </button>
            <button type="button" onClick={handleCloseYear} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
              Yilni yopish (9910 → 8710)
            </button>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Harakatlar tarixi va audit jurnali</h2>
            <p className="text-xs text-slate-500">Istalgan hujjat yozuvini bosib asl buxgalteriya provodkasini ochishingiz mumkin.</p>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {state.activity.slice(0, 60).map((ev) => {
              const linkedEntry = ev.entityType === 'entry' ? entryById.get(ev.entityId) : undefined;
              return (
                <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{ev.summary}</div>
                    <div className="mt-0.5 text-slate-500">
                      {ev.timestamp.slice(0, 19).replace('T', ' ')} · {ev.actor} · {ev.action}
                    </div>
                  </div>
                  {linkedEntry && (
                    <button
                      type="button"
                      onClick={() => onInspectEntry(linkedEntry)}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 whitespace-nowrap shrink-0"
                    >
                      Hujjatni ochish ({linkedEntry.document})
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleDownloadBackup} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">Shifrlangan zaxira olish (AES-256-GCM)</h2>
            </div>
            <p className="text-xs text-slate-500">
              PBKDF2 (600,000 iteratsiya) va SHA-256 yaxlitlik nazorati bilan shifrlangan fayl tashqi xotiraga saqlanadi.
            </p>
            <div>
              <label htmlFor="bk-pwd" className="block text-xs font-medium text-slate-700 mb-1">Zaxira paroli (kamida 8 ta belgi)</label>
              <input id="bk-pwd" type="password" value={backupPwd} onChange={(e) => setBackupPwd(e.target.value)} minLength={8} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap">
              <Download className="h-3.5 w-3.5" />
              <span>Shifrlangan zaxirani yuklab olish (.aibx)</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Zaxiradan tiklash (v1 / v2 / v3 / shifrlangan)</h2>
            <p className="text-xs text-slate-500">Tiklashdan oldin joriy baza avtomatik xavfsizlik nusxasiga olinadi.</p>
            <div>
              <label htmlFor="rs-pwd" className="block text-xs font-medium text-slate-700 mb-1">Fayl paroli (agar shifrlangan bo‘lsa)</label>
              <input id="rs-pwd" type="password" value={restorePwd} onChange={(e) => setRestorePwd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              <span>Zaxira faylini tanlash (.aibx / .json)</span>
              <input
                type="file"
                accept=".aibx,.json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleRestoreFile(file);
                }}
              />
            </label>

            {autoBackups.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-semibold text-slate-700">Avtomatik server zaxiralari</div>
                {autoBackups.slice(0, 4).map((b) => (
                  <div key={b.name} className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-600">{b.name}</span>
                    <button type="button" onClick={() => handleRestoreAuto(b.name)} className="text-teal-700 font-medium hover:underline">
                      Tiklash
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'refs' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Tezkor ma’lumotnoma qo‘shish</h2>
            <div className="space-y-3 border-b border-slate-100 pb-4">
              <div className="text-xs font-medium text-slate-700">Yangi kontragent (Xaridor / Yetkazib beruvchi)</div>
              <div className="flex gap-2">
                <input type="text" value={newPartyName} onChange={(e) => setNewPartyName(e.target.value)} placeholder="Korxona nomi" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <input type="text" value={newPartyInn} onChange={(e) => setNewPartyInn(e.target.value)} placeholder="STIR" className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono" />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPartyName.trim()) return;
                    onCommit(
                      {
                        ...state,
                        parties: [
                          ...state.parties,
                          {
                            id: `party-${Date.now().toString(36)}`,
                            name: newPartyName.trim(),
                            role: 'BOTH',
                            inn: newPartyInn || '300000000',
                            phone: '+998',
                          },
                        ],
                      },
                      `Kontragent qo‘shildi: ${newPartyName}`,
                    );
                    setNewPartyName('');
                    setNewPartyInn('');
                  }}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white whitespace-nowrap"
                >
                  Qo‘shish
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-medium text-slate-700">Yangi tovar / xomashyo</div>
              <div className="flex gap-2">
                <input type="text" value={newProdName} onChange={(e) => setNewProdName(e.target.value)} placeholder="Tovar nomi" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <select value={newProdAcc} onChange={(e) => setNewProdAcc(e.target.value as '1010' | '2810' | '2910' | '1030')} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono">
                  <option value="1010">1010 Xomashyo</option>
                  <option value="2810">2810 Tayyor</option>
                  <option value="2910">2910 Tovar</option>
                  <option value="1030">1030 Yoqilg‘i</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newProdName.trim()) return;
                    onCommit(
                      {
                        ...state,
                        products: [
                          ...state.products,
                          {
                            id: `pr-${Date.now().toString(36)}`,
                            name: newProdName.trim(),
                            sku: `SKU-${state.products.length + 1}`,
                            unit: 'dona',
                            inventoryAccount: newProdAcc,
                            defaultVatMode: 'STANDARD',
                            salePriceMinor: '0.00',
                            minStock: '10',
                          },
                        ],
                      },
                      `Mahsulot qo‘shildi: ${newProdName}`,
                    );
                    setNewProdName('');
                  }}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white whitespace-nowrap"
                >
                  Qo‘shish
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Korxona sozlamalari va baza boshqaruvi</h2>
            <div className="space-y-1 text-xs text-slate-600">
              <div>Korxona: <strong className="text-slate-900">{state.company.name}</strong></div>
              <div>STIR: <span className="font-mono">{state.company.inn}</span> · OKED: <span className="font-mono">{state.company.oked}</span></div>
              <div>Rahbar: {state.company.director} · Bosh hisobchi: {state.company.chiefAccountant}</div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => onResetState('starter')} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                Namuna korxonani tiklash
              </button>
              <button type="button" onClick={() => onResetState('empty')} className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap">
                Toza korxona (0 dan boshlash)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
