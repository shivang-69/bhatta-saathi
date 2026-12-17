import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BarChart3, Plus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';

const PAGE_SIZE = 50;

export default function PurchaseListPage() {
  const { t } = useTranslation();
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierId, setSupplierId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/parties?isActive=true')
      .then((d) => {
        const list = (d.parties || []).filter(
          (p) => p.partyType === 'supplier' || p.partyType === 'both'
        );
        setSuppliers(list);
      })
      .catch(() => {});
  }, []);

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (supplierId) params.set('supplierId', supplierId);
      if (status) params.set('status', status);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      const data = await apiRequest(`/purchases?${params.toString()}`);
      setPurchases(data.purchases || []);
      setPagination(data.pagination || { page, totalPages: 1, total: (data.purchases || []).length });
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [supplierId, status, page, t]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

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
            k="purchases.listTitle"
            hiClassName="text-xl font-extrabold text-slate-900"
            enClassName="text-[13px] font-semibold text-slate-600"
          />
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/purchases/reports"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800"
          >
            <BarChart3 className="h-4 w-4" />
            <BiText k="purchases.reportsTitle" layout="inline" hiClassName="text-xs font-bold" />
          </Link>
          <Link
            to="/purchases/new"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3.5 py-2 text-white shadow"
          >
            <Plus className="h-4 w-4" />
            <BiText k="purchases.newPurchase" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] text-green-100" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
        <select
          value={supplierId}
          onChange={(e) => {
            setSupplierId(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{t('purchases.selectSupplier')}</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All</option>
          <option value="posted">{t('purchases.statusPosted')}</option>
          <option value="reversed">{t('purchases.statusReversed')}</option>
        </select>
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
      ) : purchases.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="purchases.noPurchases" hiClassName="text-base font-semibold text-slate-600" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {purchases.map((p) => (
            <Link
              key={p.id}
              to={`/purchases/${p.id}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-green-700"
            >
              <div>
                <p className="text-base font-extrabold text-slate-900">
                  {p.supplierId?.name || '—'}
                  {p.billNumber ? ` • #${p.billNumber}` : ''}
                </p>
                <p className="text-xs text-slate-500">
                  {p.entryDate} • {(p.lines || []).length} {t('purchases.lines')}
                  {p.status === 'reversed' && (
                    <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-800">
                      {t('purchases.statusReversed')}
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-black tabular-nums text-slate-900">
                  {formatRupees(p.totalPaise)}
                </p>
                {p.status === 'posted' && typeof p.outstandingPaise === 'number' && p.outstandingPaise > 0 && (
                  <p className="text-xs font-bold text-red-700">
                    {t('purchases.outstanding')}: {formatRupees(p.outstandingPaise)}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 disabled:opacity-40"
          >
            {t('common.previous')}
          </button>
          <span className="text-sm font-bold text-slate-700">
            {t('common.pageOf', {
              page: pagination.page || page,
              totalPages: pagination.totalPages,
            })}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 disabled:opacity-40"
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </section>
  );
}
