import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, RotateCcw, Wallet } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';

export default function PurchaseDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showReverse, setShowReverse] = useState(false);
  const [reason, setReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/purchases/${id}`);
      setData(res);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleReverse = async (e) => {
    e.preventDefault();
    if (!reason.trim() || reversing) return;
    setReversing(true);
    setError('');
    try {
      await apiRequest(`/purchases/${id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setShowReverse(false);
      setReason('');
      await loadDetail();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setReversing(false);
    }
  };

  const p = data?.purchase;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            to="/purchases"
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <BiText
            k="purchases.detailTitle"
            hiClassName="text-xl font-extrabold text-slate-900"
            enClassName="text-[13px] font-semibold text-slate-600"
          />
        </div>

        {p && p.status === 'posted' && (
          <div className="flex items-center gap-2">
            <Link
              to={`/parties/${p.supplierId?._id || p.supplierId}/payment?type=supplier_payment&purchaseId=${p.id}`}
              className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3 py-2 text-xs font-bold text-white"
            >
              <Wallet className="h-4 w-4" />
              {t('purchases.paySupplier')}
            </Link>
            <button
              type="button"
              onClick={() => setShowReverse((v) => !v)}
              className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800"
            >
              <RotateCcw className="h-4 w-4" />
              {t('purchases.reversePurchase')}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      {showReverse && (
        <form onSubmit={handleReverse} className="space-y-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4">
          <label htmlFor="rev-reason" className="block text-sm font-bold text-red-900">
            {t('purchases.reversalReason')}
          </label>
          <input
            id="rev-reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-red-300 bg-white px-3 text-base"
          />
          <button
            type="submit"
            disabled={reversing}
            className="min-h-[48px] rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {t('purchases.confirmReverse')}
          </button>
        </form>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : p ? (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-lg font-extrabold text-slate-900">{p.supplierId?.name || '—'}</p>
                <p className="text-xs text-slate-500">
                  {p.entryDate} {p.billNumber ? `• Bill #${p.billNumber}` : ''}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  p.status === 'reversed' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-900'
                }`}
              >
                {p.status === 'reversed' ? t('purchases.statusReversed') : t('purchases.statusPosted')}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">{t('purchases.total')}</p>
                <p className="font-extrabold tabular-nums">{formatRupees(p.totalPaise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('purchases.paidNow')}</p>
                <p className="font-extrabold tabular-nums">{formatRupees(p.paidNowPaise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('purchases.otherCharges')}</p>
                <p className="font-extrabold tabular-nums">{formatRupees(p.otherChargesPaise)}</p>
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <BiText k="purchases.lines" hiClassName="text-base font-extrabold text-slate-900" />
            {(p.lines || []).map((l) => (
              <div key={l.id} className="flex items-center justify-between border-t border-slate-100 pt-2 text-sm">
                <div>
                  <p className="font-bold text-slate-900">
                    {l.rawMaterialId?.nameHi || ''} / {l.rawMaterialId?.nameEn || ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    {l.originalQuantityMilli / 1000} {l.originalUnit} ({l.baseQuantityMilli / 1000} {l.baseUnit}) @ {formatRupees(l.ratePerUnitPaise)}
                  </p>
                </div>
                <p className="font-extrabold tabular-nums">{formatRupees(l.lineTotalPaise)}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
