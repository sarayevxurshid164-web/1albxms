import React from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  ShoppingBag,
  Factory,
  Users,
  Landmark,
  Globe,
  BarChart3,
  Plus,
  Menu,
  X,
} from 'lucide-react';

export type NavSection =
  | 'dashboard'
  | 'operations'
  | 'trade'
  | 'warehouse'
  | 'hr_assets'
  | 'finance_tax'
  | 'ifrs'
  | 'reports_system';

export const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Bosh panel', icon: LayoutDashboard },
  { id: 'operations', label: 'Operatsiyalar', icon: FileSpreadsheet },
  { id: 'trade', label: 'Savdo va Buyurtmalar', icon: ShoppingBag },
  { id: 'warehouse', label: 'Ombor va Tannarx', icon: Factory },
  { id: 'hr_assets', label: 'Xodimlar va Mulk', icon: Users },
  { id: 'finance_tax', label: 'Moliya va Soliqlar', icon: Landmark },
  { id: 'ifrs', label: 'MXXS (IFRS)', icon: Globe },
  { id: 'reports_system', label: 'Hisobot va Zaxira', icon: BarChart3 },
];

export function Layout({
  activeNav,
  onSelectNav,
  companyName,
  companyInn,
  lockedThrough,
  onQuickAction,
  children,
}: {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  companyName: string;
  companyInn: string;
  lockedThrough: string | null;
  onQuickAction: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Bosh panel';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            AI Buxgalter BHMS
          </span>
        </div>

        <nav aria-label="Asosiy menyu" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
          <div className="font-medium text-slate-800 truncate">{companyName}</div>
          <div className="mt-0.5 font-mono">
            STIR: {companyInn}
            {lockedThrough ? ` · Qulf: ${lockedThrough}` : ''}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-base font-bold text-slate-900">AI Buxgalter BHMS</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Menyuni yopish"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Mobil menyu" className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
              <div className="font-medium text-slate-800">{companyName}</div>
              <div>STIR: {companyInn}</div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 lg:h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menyuni ochish"
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">{companyName}</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{currentTitle}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onQuickAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Yangi operatsiya</span>
          </button>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
