import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';

export default function PurchaseReportsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('summary');
  const [summary, setSummary] = useState(null);
  const [outstanding, setOutstanding] = useState(null);
  const [lowStock, setLowStock] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, outRes, stockRes] = await Promise.all([
        apiRequest('/purchases/reports/summary'),
        apiRequest('/purchases/reports/suppliers-outstanding'),
        apiRequest('/raw-stock/summary?lowStockOnly=true'),
      ]);
      setSummary(sumRes);
      setOutstanding(outRes);
      setLowStock(stockRes.items || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/work"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="purchases.reportsTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'summary', k: 'purchases.summaryTab' },
          { id: 'suppliers', k: 'purchases.suppliersTab' },
          { id: 'lowStock', k: 'purchases.lowStockTab' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[48px] rounded-xl border px-2 py-2 text-sm font-bold ${
              tab === item.id
                ? 'border-green-800 bg-green-800 text-white'
                : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            <BiText k={item.k} layout="inline" />
          </button>
        ))}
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
      ) : tab === 'summary' && summary ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <BiText k="purchases.totalPurchases" hiClassName="text-xs font-bold text-slate-500" />
              <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">
                {formatRupees(summary.totals?.totalPurchasesPaise || 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <BiText k="purchases.totalPaidNow" hiClassName="text-xs font-bold text-slate-500" />
              <p className="mt-1 text-2xl font-black tabular-nums text-green-900">
                {formatRupees(summary.totals?.totalPaidNowPaise || 0)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <BiText k="purchases.bySupplier" hiClassName="text-base font-extrabold text-slate-900" />
            <div className="mt-2 space-y-2">
              {(summary.bySupplier || []).map((s) => (
                <div key={s.supplierId} className="flex justify-between border-t border-slate-100 pt-2 text-sm">
                  <span className="font-bold text-slate-800">{s.supplierName}</span>
                  <span className="font-extrabold tabular-nums">{formatRupees(s.totalPaise)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'suppliers' && outstanding ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
              <BiText k="purchases.totalPayable" hiClassName="text-xs font-bold text-red-800" />
              <p className="mt-1 text-2xl font-black tabular-nums text-red-900">
                {formatRupees(outstanding.totalPayablePaise || 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
              <BiText k="purchases.totalAdvancePaid" hiClassName="text-xs font-bold text-green-800" />
              <p className="mt-1 text-2xl font-black tabular-nums text-green-900">
                {formatRupees(outstanding.totalAdvancePaidPaise || 0)}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {(outstanding.suppliers || []).map((s) => (
              <Link
                key={s.supplierId}
                to={`/parties/${s.supplierId}`}
                className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <p className="font-bold text-slate-900">{s.name}</p>
                  {s.mobile && <p className="text-xs text-slate-500">{s.mobile}</p>}
                </div>
                <p className={`text-lg font-black tabular-nums ${s.payablePaise > 0 ? 'text-red-700' : 'text-green-800'}`}>
                  {s.payablePaise > 0 ? formatRupees(s.payablePaise) : formatRupees(s.advancePaidPaise)}
                </p>
              </Link>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {lowStock.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
              <BiText k="common.noEntries" hiClassName="text-base font-semibold text-slate-600" />
            </div>
          ) : (
            lowStock.map((m) => (
              <div key={m.rawMaterialId} className="flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <p className="font-bold text-slate-900">{m.nameHi} / {m.nameEn}</p>
                <p className="font-extrabold text-amber-900">
                  {m.balanceMilli / 1000} {m.baseUnit}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
