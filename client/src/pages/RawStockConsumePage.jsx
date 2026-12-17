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

export default function RawStockConsumePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [materials, setMaterials] = useState([]);
  const [ghers, setGhers] = useState([]);
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [movementType, setMovementType] = useState('production_consumption');
  const [gherId, setGherId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const reqRef = useRef(null);

  useEffect(() => {
    Promise.all([
      apiRequest('/raw-materials'),
      apiRequest('/ghers?isActive=true').catch(() => ({ ghers: [] })),
    ])
      .then(([mRes, gRes]) => {
        const list = mRes.materials || [];
        setMaterials(list);
        if (list[0]) {
          setRawMaterialId(list[0].id);
          setUnit(list[0].baseUnit);
        }
        setGhers(gRes.ghers || []);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!rawMaterialId || !quantity) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        rawMaterialId,
        entryDate,
        quantity,
        unit,
        movementType,
        gherId: gherId || null,
        reason: reason.trim(),
      };
      const sig = JSON.stringify(payload);
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      await apiRequest('/raw-stock/consume', {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });
      navigate('/raw-stock');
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
          k="rawStock.consumeTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label htmlFor="cons-mat" className="mb-1 block">
            <BiText k="purchases.material" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
          </label>
          <select
            id="cons-mat"
            value={rawMaterialId}
            onChange={(e) => {
              setRawMaterialId(e.target.value);
              const mat = materials.find((m) => m.id === e.target.value);
              if (mat) setUnit(mat.baseUnit);
            }}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
          >
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.nameHi} / {m.nameEn} ({m.baseUnit})</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cons-type" className="mb-1 block">
              <BiText k="rawStock.movementType" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <select
              id="cons-type"
              value={movementType}
              onChange={(e) => setMovementType(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              <option value="production_consumption">{t('rawStock.types.production_consumption')}</option>
              <option value="fuel_consumption">{t('rawStock.types.fuel_consumption')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="cons-gher" className="mb-1 block">
              <BiText k="rawStock.gherOptional" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <select
              id="cons-gher"
              value={gherId}
              onChange={(e) => setGherId(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              <option value="">—</option>
              {ghers.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cons-qty" className="mb-1 block">
              <BiText k="rawStock.quantity" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="cons-qty"
              type="number"
              step="0.001"
              min="0.001"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="cons-unit" className="mb-1 block">
              <BiText k="rawStock.unit" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <select
              id="cons-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              {ALL_UNITS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="cons-date" className="mb-1 block">
            <BiText k="common.date" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
          </label>
          <input
            id="cons-date"
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
          />
        </div>

        <div>
          <label htmlFor="cons-reason" className="mb-1 block">
            <BiText k="rawStock.reason" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
          </label>
          <input
            id="cons-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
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
