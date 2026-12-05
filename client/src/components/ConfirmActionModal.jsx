import { AlertTriangle, Check, X } from 'lucide-react';
import { useDisplayMode } from '../context/DisplayModeContext';
import BiText from './BiText';

export default function ConfirmActionModal({
  open,
  summaryHi,
  summaryEn,
  warning,
  submitting,
  onCancel,
  onConfirm,
}) {
  const { mode } = useDisplayMode();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-2xl">
        <BiText
          k="labour.confirmTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-500"
        />

        <div className="rounded-xl border-2 border-green-700 bg-green-50 p-4 text-center">
          {mode !== 'en' && (
            <p className="text-xl font-black text-green-950">{summaryHi}</p>
          )}
          {mode !== 'hi' && (
            <p className={mode === 'en' ? 'text-xl font-black text-green-950' : 'mt-1 text-sm font-bold text-green-800'}>
              {summaryEn}
            </p>
          )}
        </div>

        {warning && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <BiText
              k="labour.advanceLimitWarning"
              hiClassName="text-sm font-extrabold"
              enClassName="text-xs font-semibold"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-slate-800"
          >
            <X className="h-5 w-5" />
            <BiText k="common.cancel" layout="inline" hiClassName="text-base font-bold" />
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3 text-white shadow disabled:opacity-60"
          >
            <Check className="h-5 w-5" />
            <BiText
              k="common.confirmSave"
              layout="inline"
              hiClassName="text-base font-extrabold"
              enClassName="text-xs text-green-100"
            />
          </button>
        </div>
      </div>
    </div>
  );
}
