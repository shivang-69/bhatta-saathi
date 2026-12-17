import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

function formatMilli(milli) {
  const n = Number(milli) || 0;
  const neg = n < 0;
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 1000);
  const frac = abs % 1000;
  if (frac === 0) return `${neg ? '-' : ''}${whole}`;
  return `${neg ? '-' : ''}${whole}.${String(frac).padStart(3, '0').replace(/0+$/, '')}`;
}

const PAGE_SIZE = 50;

export default function RawStockLedgerPage() {
  const { t } = useTranslation();
  const [materials, setMaterials] = useState([]);
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [movementType, setMovementType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/raw-materials')
      .then((d) => setMaterials(d.materials || []))
      .catch(() => {});
  }, []);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (rawMaterialId) params.set('rawMaterialId', rawMaterialId);
      if (movementType) params.set('movementType', movementType);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      const data = await apiRequest(`/raw-stock/ledger?${params.toString()}`);
      setLedger(data);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [rawMaterialId, movementType, from, to, page, t]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/raw-stock"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="rawStock.ledgerTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-4">
        <select
          value={rawMaterialId}
          onChange={(e) => {
            setRawMaterialId(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{t('rawMaterials.title')}</option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>{m.nameHi} / {m.nameEn}</option>
          ))}
        </select>
        <select
          value={movementType}
          onChange={(e) => {
            setMovementType(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{t('rawStock.movementType')}</option>
          {['opening', 'purchase', 'production_consumption', 'fuel_consumption', 'adjustment', 'reversal'].map((mt) => (
            <option key={mt} value={mt}>{t(`rawStock.types.${mt}`)}</option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 px-3 text-sm"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className="min-h-[48px] rounded-xl border border-slate-300 px-3 text-sm"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      {rawMaterialId && ledger && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <BiText k="rawStock.startingBalance" hiClassName="text-xs font-bold text-slate-500" />
            <p className="text-lg font-extrabold text-slate-900">{formatMilli(ledger.startingBalanceMilli)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <BiText k="rawStock.closingBalance" hiClassName="text-xs font-bold text-slate-500" />
            <p className="text-lg font-extrabold text-green-900">{formatMilli(ledger.closingBalanceMilli)}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : !ledger?.movements?.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.noEntries" hiClassName="text-base font-semibold text-slate-600" />
        </div>
      ) : (
        <div className="space-y-2">
          {ledger.movements.map((mv) => (
            <div key={mv.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {mv.rawMaterialId?.nameHi || ''} / {mv.rawMaterialId?.nameEn || ''}
                </p>
                <p className="text-xs text-slate-500">
                  {mv.entryDate} • {t(`rawStock.types.${mv.movementType}`)}
                  {mv.reason ? ` • ${mv.reason}` : ''}
                </p>
              </div>
              <div className="text-right">
                <p className={`text-base font-extrabold tabular-nums ${mv.quantityMilli >= 0 ? 'text-green-800' : 'text-red-700'}`}>
                  {mv.quantityMilli >= 0 ? '+' : ''}
                  {formatMilli(mv.quantityMilli)} {mv.rawMaterialId?.baseUnit || ''}
                </p>
                {mv.runningBalanceMilli !== null && (
                  <p className="text-xs font-semibold text-slate-500">
                    = {formatMilli(mv.runningBalanceMilli)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && ledger?.pagination && ledger.pagination.totalPages > 1 && (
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
              page: ledger.pagination.page || page,
              totalPages: ledger.pagination.totalPages,
            })}
          </span>
          <button
            type="button"
            disabled={page >= ledger.pagination.totalPages}
            onClick={() => setPage((p) => Math.min(ledger.pagination.totalPages, p + 1))}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 disabled:opacity-40"
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </section>
  );
}
