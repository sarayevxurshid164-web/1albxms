import React from 'react';
import { JournalEntry, LedgerState } from './accounting/types';
import { reverseEntry } from './accounting/engine';
import { EntryInspectorModal, StatusNotice } from './components/Formatters';
import { Layout, NavSection } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { OperationsPage } from './pages/OperationsPage';
import { TradeOrdersPage } from './pages/TradeOrdersPage';
import { WarehouseProductionPage } from './pages/WarehouseProductionPage';
import { HrAssetsTransportPage } from './pages/HrAssetsTransportPage';
import { FinanceTaxPage } from './pages/FinanceTaxPage';
import { MxxsIfrsPage } from './pages/MxxsIfrsPage';
import { ReportsSystemPage } from './pages/ReportsSystemPage';

export default function App() {
  const [state, setState] = React.useState<LedgerState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [activeNav, setActiveNav] = React.useState<NavSection>('dashboard');
  const [notice, setNotice] = React.useState<{ type: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [inspectedEntry, setInspectedEntry] = React.useState<JournalEntry | null>(null);

  React.useEffect(() => {
    fetch('/api/state')
      .then((res) => res.json())
      .then((data: LedgerState) => {
        setState(data);
        setLoading(false);
      })
      .catch(() => {
        setNotice({ type: 'error', message: 'Buxgalteriya bazasini yuklashda xatolik yuz berdi.' });
        setLoading(false);
      });
  }, []);

  const saveSeqRef = React.useRef(0);
  const saveChainRef = React.useRef<Promise<void>>(Promise.resolve());

  const persistState = React.useCallback((nextState: LedgerState, message: string) => {
    setState(nextState);
    setNotice({ type: 'success', message });
    const seq = ++saveSeqRef.current;

    saveChainRef.current = saveChainRef.current
      .catch(() => {})
      .then(async () => {
        if (seq !== saveSeqRef.current) return; // superseded by newer commit
        try {
          const res = await fetch('/api/state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextState),
          });
          if (!res.ok && seq === saveSeqRef.current) {
            setNotice({ type: 'error', message: 'Serverga saqlashda xatolik yuz berdi.' });
          }
        } catch {
          if (seq === saveSeqRef.current) {
            setNotice({ type: 'error', message: 'Server bilan aloqa uzildi — saqlash bajarilmadi.' });
          }
        }
      });
  }, []);

  const handleReset = React.useCallback(async (mode: 'starter' | 'empty') => {
    try {
      const res = await fetch('/api/state/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const next = (await res.json()) as LedgerState;
      setState(next);
      setNotice({
        type: 'success',
        message: mode === 'starter' ? 'Namuna korxona ma’lumotlari tiklandi.' : 'Yangi toza korxona ochildi.',
      });
    } catch {
      setNotice({ type: 'error', message: 'Bazani tiklashda xatolik yuz berdi.' });
    }
  }, []);

  const handleReverseEntry = (entryId: string, reason: string) => {
    if (!state) return;
    try {
      const res = reverseEntry(state, entryId, '2026-02-20', reason);
      setInspectedEntry(res.reversal);
      persistState(res.nextState, `${res.reversal.document} storno provodkasi o‘tkazildi.`);
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof Error ? err.message : 'Storno xatosi' });
    }
  };

  const handleSelectNav = React.useCallback((nextNav: NavSection) => {
    setActiveNav(nextNav);
    setNotice(null);
  }, []);

  if (loading || !state) {
    return (
      <div className="min-h-screen bg-slate-50 p-8">
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <Layout
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
      companyName={state.company.name}
      companyInn={state.company.inn}
      lockedThrough={state.lockedThrough}
      onQuickAction={() => handleSelectNav('operations')}
    >
      {notice && (
        <StatusNotice type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {activeNav === 'dashboard' && (
        <DashboardPage state={state} onNavigate={setActiveNav} onInspectEntry={setInspectedEntry} />
      )}

      {activeNav === 'operations' && (
        <OperationsPage
          state={state}
          onCommit={persistState}
          onInspectEntry={setInspectedEntry}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'trade' && (
        <TradeOrdersPage
          state={state}
          onCommit={persistState}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'warehouse' && (
        <WarehouseProductionPage
          state={state}
          onCommit={persistState}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'hr_assets' && (
        <HrAssetsTransportPage
          state={state}
          onCommit={persistState}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'finance_tax' && (
        <FinanceTaxPage
          state={state}
          onCommit={persistState}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'ifrs' && (
        <MxxsIfrsPage
          state={state}
          onCommit={persistState}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
        />
      )}

      {activeNav === 'reports_system' && (
        <ReportsSystemPage
          state={state}
          onCommit={persistState}
          onInspectEntry={setInspectedEntry}
          onNotify={(type, msg) => setNotice({ type, message: msg })}
          onResetState={handleReset}
        />
      )}

      <EntryInspectorModal
        entry={inspectedEntry}
        state={state}
        onClose={() => setInspectedEntry(null)}
        onReverse={handleReverseEntry}
      />
    </Layout>
  );
}
