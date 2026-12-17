import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const ALL_UNITS = ['kg', 'quintal', 'tonne', 'trolley', 'truck', 'tractor', 'bag', 'other'];
const PAYMENT_MODES = ['cash', 'upi', 'bank', 'other'];

function parseDecimalMilliSafe(val) {
  const raw = String(val ?? '').trim();
  if (!/^\d+(\.\d{1,3})?$/.test(raw)) return 0;
  const [w, f = ''] = raw.split('.');
  return parseInt(w, 10) * 1000 + parseInt((f + '000').slice(0, 3), 10);
}

export default function PurchaseEntryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [supplierId, setSupplierId] = useState(searchParams.get('supplierId') || '');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [billNumber, setBillNumber] = useState('');
  const [lines, setLines] = useState([{ rawMaterialId: '', quantity: '', unit: 'kg', rateRupees: '' }]);
  const [otherChargesRupees, setOtherChargesRupees] = useState('');
  const [paidNowRupees, setPaidNowRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState('cash');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const reqRef = useRef(null);

  useEffect(() => {
    Promise.all([
      apiRequest('/parties?isActive=true'),
      apiRequest('/raw-materials?isActive=true'),
    ])
      .then(([pRes, mRes]) => {
        const sups = (pRes.parties || []).filter(
          (p) => p.partyType === 'supplier' || p.partyType === 'both'
        );
        setSuppliers(sups);
        const mats = mRes.materials || [];
        setMaterials(mats);
        if (mats[0]) {
          setLines([{ rawMaterialId: mats[0].id, quantity: '', unit: mats[0].baseUnit, rateRupees: '' }]);
        }
      })
      .catch(() => {});
  }, []);

  const lineTotalsPaise = lines.map((l) => {
    const qtyMilli = parseDecimalMilliSafe(l.quantity);
    let ratePaise = 0;
    try {
      ratePaise = l.rateRupees ? rupeesToPaise(l.rateRupees) : 0;
    } catch {
      ratePaise = 0;
    }
    if (qtyMilli <= 0 || ratePaise <= 0) return 0;
    return Number((BigInt(qtyMilli) * BigInt(ratePaise) + 500n) / 1000n);
  });

  let otherChargesPaise = 0;
  let paidNowPaise = 0;
  try {
    otherChargesPaise = otherChargesRupees ? rupeesToPaise(otherChargesRupees) : 0;
  } catch {
    otherChargesPaise = 0;
  }
  try {
    paidNowPaise = paidNowRupees ? rupeesToPaise(paidNowRupees) : 0;
  } catch {
    paidNowPaise = 0;
  }

  const totalPaise = lineTotalsPaise.reduce((s, v) => s + v, 0) + otherChargesPaise;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supplierId || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        supplierId,
        billNumber: billNumber.trim(),
        lines: lines.map((l) => ({
          rawMaterialId: l.rawMaterialId,
          quantity: l.quantity,
          unit: l.unit,
          ratePerUnitPaise: rupeesToPaise(l.rateRupees),
        })),
        otherChargesPaise,
        paidNowPaise,
        paymentMode,
        notes: notes.trim(),
      };
      const sig = JSON.stringify(payload);
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      const res = await apiRequest('/purchases', {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });
      navigate(`/purchases/${res.purchase.id}`);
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
          to="/purchases"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="purchases.newPurchase"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div>
            <label htmlFor="pur-sup" className="mb-1 block">
              <BiText k="purchases.supplier" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <select
              id="pur-sup"
              required
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              <option value="">{t('purchases.selectSupplier')}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pur-date" className="mb-1 block">
              <BiText k="purchases.purchaseDate" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="pur-date"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="pur-bill" className="mb-1 block">
              <BiText k="purchases.billNumber" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="pur-bill"
              value={billNumber}
              onChange={(e) => setBillNumber(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <BiText k="purchases.lines" layout="inline" hiClassName="text-base font-extrabold text-slate-900" />
            <button
              type="button"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    rawMaterialId: materials[0]?.id || '',
                    quantity: '',
                    unit: materials[0]?.baseUnit || 'kg',
                    rateRupees: '',
                  },
                ])
              }
              className="flex min-h-[44px] items-center gap-1 rounded-xl border border-green-800 px-3 text-xs font-bold text-green-900"
            >
              <Plus className="h-4 w-4" />
              {t('purchases.addLine')}
            </button>
          </div>

          {lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5">
              <select
                aria-label={t('purchases.material')}
                value={line.rawMaterialId}
                onChange={(e) => {
                  const next = [...lines];
                  const mat = materials.find((m) => m.id === e.target.value);
                  next[idx] = {
                    ...next[idx],
                    rawMaterialId: e.target.value,
                    unit: mat ? mat.baseUnit : next[idx].unit,
                  };
                  setLines(next);
                }}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-2 text-sm"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>{m.nameHi} / {m.nameEn}</option>
                ))}
              </select>

              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                placeholder={t('rawStock.quantity')}
                value={line.quantity}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], quantity: e.target.value };
                  setLines(next);
                }}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              />

              <select
                aria-label={t('rawStock.unit')}
                value={line.unit}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], unit: e.target.value };
                  setLines(next);
                }}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-2 text-sm"
              >
                {ALL_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>

              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder={t('purchases.ratePerUnit')}
                value={line.rateRupees}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], rateRupees: e.target.value };
                  setLines(next);
                }}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold tabular-nums text-slate-900">
                  {formatRupees(lineTotalsPaise[idx])}
                </span>
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-white text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div>
            <label htmlFor="pur-other" className="mb-1 block">
              <BiText k="purchases.otherCharges" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="pur-other"
              type="number"
              step="0.01"
              min="0"
              value={otherChargesRupees}
              onChange={(e) => setOtherChargesRupees(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="pur-paid" className="mb-1 block">
              <BiText k="purchases.paidNow" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <input
              id="pur-paid"
              type="number"
              step="0.01"
              min="0"
              value={paidNowRupees}
              onChange={(e) => setPaidNowRupees(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="pur-mode" className="mb-1 block">
              <BiText k="purchases.paymentMode" layout="inline" hiClassName="text-sm font-bold text-slate-800" />
            </label>
            <select
              id="pur-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>{m.toUpperCase()}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border-2 border-green-800 bg-green-50 p-4">
          <BiText k="purchases.total" hiClassName="text-base font-extrabold text-green-950" />
          <p className="text-2xl font-black tabular-nums text-green-900">{formatRupees(totalPaise)}</p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[52px] w-full rounded-xl bg-green-800 px-4 py-2 font-bold text-white shadow disabled:opacity-50"
        >
          <BiText k={submitting ? 'common.saving' : 'purchases.savePurchase'} layout="inline" hiClassName="text-base font-bold" enClassName="text-xs text-green-100" />
        </button>
      </form>
    </section>
  );
}
