import React from 'react';
import { X, AlertCircle, CheckCircle2, FileText } from 'lucide-react';
import { JournalEntry, LedgerState } from '../accounting/types';
import { formatMoney } from '../accounting/math';

export function Money({
  value,
  currency = "so'm",
  className = '',
}: {
  value: string | bigint;
  currency?: string;
  className?: string;
}) {
  return <span className={`font-mono tabular-nums ${className}`}>{formatMoney(value, currency)}</span>;
}

export function StatusNotice({
  type,
  message,
  onClose,
}: {
  type: 'error' | 'success' | 'info';
  message: string;
  onClose?: () => void;
}) {
  const styles =
    type === 'error'
      ? 'bg-red-50 border-red-200 text-red-900'
      : type === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
        : 'bg-slate-100 border-slate-300 text-slate-800';

  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${styles}`}
    >
      <div className="flex items-start gap-2.5">
        {type === 'error' ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        ) : type === 'success' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
        )}
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Xabarni yopish"
          className="rounded p-1 hover:bg-black/5"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function EntryInspectorModal({
  entry,
  state,
  onClose,
  onReverse,
}: {
  entry: JournalEntry | null;
  state: LedgerState;
  onClose: () => void;
  onReverse?: (entryId: string, reason: string) => void;
}) {
  const [reason, setReason] = React.useState('');
  const [showReverseForm, setShowReverseForm] = React.useState(false);

  React.useEffect(() => {
    setReason('');
    setShowReverseForm(false);
  }, [entry?.id]);

  if (!entry) return null;

  const isAlreadyReversed =
    Boolean(entry.reversalOf) || state.entries.some((e) => e.reversalOf === entry.id);

  const partyName = (id?: string) => state.parties.find((p) => p.id === id)?.name;
  const prodName = (id?: string) => state.products.find((p) => p.id === id)?.name;
  const empName = (id?: string) => state.employees.find((e) => e.id === id)?.fullName;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Hujjat ${entry.document}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="text-xs text-slate-500">
              <span>{entry.date}</span>
              <span aria-hidden="true"> · </span>
              <span>#{entry.seq}</span>
              <span aria-hidden="true"> · </span>
              <span>{entry.originKind}</span>
              <span aria-hidden="true"> · </span>
              <span>Siyosat: {entry.policyFrom}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              {entry.document} — {entry.memo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Hujjat oynasini yopish"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 font-medium">Hisob</th>
                  <th className="px-3 py-2.5 font-medium">Provodka mazmuni va analitika</th>
                  <th className="px-3 py-2.5 text-right font-medium">Debet</th>
                  <th className="px-3 py-2.5 text-right font-medium">Kredit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entry.lines.map((line, i) => {
                  const analytics = [
                    partyName(line.partyId),
                    prodName(line.productId),
                    empName(line.employeeId),
                    line.taxType ? `Soliq: ${line.taxType}` : undefined,
                    line.currency && line.currency !== 'UZS'
                      ? `${line.foreignAmount} ${line.currency} @ ${line.exchangeRate}`
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <tr key={i} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {line.account}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <div>{line.explanation || entry.memo}</div>
                        {analytics && <div className="mt-0.5 text-[11px] text-slate-500">{analytics}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {line.debit !== '0.00' ? formatMoney(line.debit, '') : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {line.credit !== '0.00' ? formatMoney(line.credit, '') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {entry.stockMovements && entry.stockMovements.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold text-slate-700">Ombor harakatlari (AVECO)</h3>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                {entry.stockMovements.map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3 py-2">
                    <span className="text-slate-700">
                      {prodName(m.productId) ?? m.productId} · {m.inventoryAccount}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      Miqdor: {m.quantityDelta} · Qiymat: {formatMoney(BigInt(m.valueDeltaMinor))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {onReverse && !isAlreadyReversed && (
            <div className="border-t border-slate-200 pt-4">
              {!showReverseForm ? (
                <button
                  type="button"
                  onClick={() => setShowReverseForm(true)}
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0"
                >
                  Storno qilish (bekor qilish provodkasi)
                </button>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Storno sababini kiriting (masalan: summa xato kiritilgan)"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (reason.trim()) onReverse(entry.id, reason.trim());
                    }}
                    disabled={!reason.trim()}
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    Stornoni tasdiqlash
                  </button>
                </div>
              )}
            </div>
          )}

          {isAlreadyReversed && (
            <div className="text-xs text-amber-700">
              Ushbu hujjat bo‘yicha storno (bekor qilish) provodkasi rasmiylashtirilgan.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
