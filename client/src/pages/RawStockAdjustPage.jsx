import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const ALL_UNITS = ['kg', 'quintal', 'tonne', 'trolley', 'truck', 'tractor', 'bag', 'other'];

export default function RawStockAdjustPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState('opening');
  const [materials, setMaterials] = useState([]);
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reconcileResult, setReconcileResult] = useState(null);
  const reqRef = useRef(null);

  useEffect(() => {
    apiRequest('/raw-materials?isActive=true')
      .then((d) => {
        const list = d.materials || [];
        setMaterials(list);
        if (list[0]) {
          setRawMaterialId(list[0].id);
          setUnit(list[0].baseUnit);
        }
      })
      .catch(() => {});
  }, []);

  const handleMaterialChange = (id) => {
    setRawMaterialId(id);
    const mat = materials.find((m) => m.id === id);
    if (mat) setUnit(mat.baseUnit);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rawMaterialId || !reason.trim()) return;
    setSubmitting(true);
    setError('');
    setReconcileResult(null);
    try {
      const endpoint =
        tab === 'opening'
          ? '/raw-stock/opening'
          : tab === 'adjust'
            ? '/raw-stock/adjustments'
            : '/raw-stock/reconcile';

      const payload =
        tab === 'reconcile'
          ? { rawMaterialId, entryDate: getTodayIST(), actualQuantity: quantity, reason: reason.trim() }
          : { rawMaterialId, entryDate, quantity, unit, reason: reason.trim() };

      const sig = JSON.stringify({ endpoint, payload });
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      const res = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });

      if (tab === 'reconcile') {
        setReconcileResult(res);
      } else {
        navigate('/raw-stock');
      }
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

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
          k="rawStock.adjustTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'opening', k: 'rawStock.openingTab' },
          { id: 'adjust', k: 'rawStock.adjustTab' },
          { id: 'reconcile', k: 'rawStock.reconcileTab' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setError('');
              setReconcileResult(null);
            }}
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

      {reconcileResult && (
        <div className="rounded-2xl border-2 border-green-700 bg-green-50 p-4 text-sm font-bold text-green-900">
          <BiText k="rawStock.reconcileSaved" />
          <p className="mt-1">
            {t('rawStock.systemBalance')}: {reconcileResult.systemBalanceMilli / 1000} •{' '}
            {t('rawStock.variance')}: {reconcileResult.varianceMilli / 1000}
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label htmlFor="adj-mat" className="mb-1 block">
            <BiText k="purchases.material" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
          </label>
          <select
            id="adj-mat"
            value={rawMaterialId}
            onChange={(e) => handleMaterialChange(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
          >
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.nameHi} / {m.nameEn} ({m.baseUnit})</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="adj-qty" className="mb-1 block">
              <BiText
                k={tab === 'reconcile' ? 'rawStock.actualQuantity' : 'rawStock.quantity'}
                layout="inline"
                hiClassName="text-sm font-bold text-slate-800"
              />
            </label>
            <input
              id="adj-qty"
              type="number"
              step="0.001"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>

          {tab !== 'reconcile' && (
            <div>
              <label htmlFor="adj-unit" className="mb-1 block">
                <BiText k="rawStock.unit" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
              </label>
              <select
                id="adj-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              >
                {ALL_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {tab !== 'reconcile' && (
          <div>
            <label htmlFor="adj-date" className="mb-1 block">
              <BiText k="common.date" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="adj-date"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
        )}

        <div>
          <label htmlFor="adj-reason" className="mb-1 block">
            <BiText k="rawStock.reason" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
          </label>
          <input
            id="adj-reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('rawStock.reasonPlaceholder')}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[52px] w-full rounded-xl bg-green-800 px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          <BiText k={submitting ? 'common.saving' : 'rawStock.saveMovement'} layout="inline" hiClassName="text-base font-bold" enClassName="text-xs text-green-100" />
        </button>
      </form>
    </section>
  );
}
