import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, AlertTriangle, BookOpen, Flame, SlidersHorizontal } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import BiText from '../components/BiText';

function formatMilli(milli) {
  const n = Number(milli) || 0;
  const neg = n < 0;
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 1000);
  const frac = abs % 1000;
  if (frac === 0) return `${neg ? '-' : ''}${whole.toLocaleString('en-IN')}`;
  const trimmed = String(frac).padStart(3, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole.toLocaleString('en-IN')}.${trimmed}`;
}

export default function RawStockSummaryPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  const [items, setItems] = useState([]);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = lowStockOnly ? '?lowStockOnly=true' : '';
      const data = await apiRequest(`/raw-stock/summary${qs}`);
      setItems(data.items || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [lowStockOnly, t]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            to="/work"
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <BiText
            k="rawStock.summaryTitle"
            hiClassName="text-xl font-extrabold text-slate-900"
            enClassName="text-[13px] font-semibold text-slate-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/raw-stock/consume"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3.5 py-2 text-white shadow"
          >
            <Flame className="h-4 w-4" />
            <BiText k="rawStock.consumeBtn" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] text-green-100" />
          </Link>
          {canManage && (
            <>
              <Link
                to="/raw-stock/adjust"
                className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <BiText k="rawStock.adjustBtn" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] text-slate-600" />
              </Link>
              <Link
                to="/raw-stock/ledger"
                className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800"
              >
                <BookOpen className="h-4 w-4" />
                <BiText k="rawStock.ledgerBtn" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] text-slate-600" />
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-bold ${
            lowStockOnly
              ? 'border-amber-600 bg-amber-50 text-amber-900'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <BiText k="rawStock.lowStockOnly" layout="inline" />
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.noEntries" hiClassName="text-base font-semibold text-slate-600" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.rawMaterialId}
              className={`rounded-2xl border p-4 shadow-sm ${
                item.isLowStock ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-extrabold text-slate-900">
                    {item.nameHi} / {item.nameEn}
                  </p>
                  <p className="text-xs font-medium text-slate-500">
                    {t(`rawMaterials.categories.${item.category}`)}
                  </p>
                </div>
                {item.isLowStock && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t('rawStock.lowStockBadge')}
                  </span>
                )}
              </div>
              <p className="mt-3 text-2xl font-black tabular-nums text-green-900">
                {formatMilli(item.balanceMilli)}{' '}
                <span className="text-sm font-bold text-slate-600">{item.baseUnit}</span>
              </p>
              {item.reorderLevelMilli !== null && item.reorderLevelMilli !== undefined && (
                <p className="mt-1 text-xs text-slate-500">
                  {t('rawMaterials.reorderLevel')}: {formatMilli(item.reorderLevelMilli)} {item.baseUnit}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
