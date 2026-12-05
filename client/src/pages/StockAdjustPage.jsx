import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const REASON_KEYS = ['opening', 'countDiff', 'damage', 'other'];

export default function StockAdjustPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [chakkas, setChakkas] = useState([]);

  const [mode, setMode] = useState('adjustment');
  const [stockType, setStockType] = useState('kacha');
  const [productItemId, setProductItemId] = useState('');
  const [chakkaId, setChakkaId] = useState('');
  const [direction, setDirection] = useState('add');
  const [qtyStr, setQtyStr] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [reasonKey, setReasonKey] = useState('countDiff');
  const [customReason, setCustomReason] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const reqRef = useRef(null);

  useEffect(() => {
    Promise.all([apiRequest('/product-items?isActive=true'), apiRequest('/chakkas?isActive=true')])
      .then(([itRes, chRes]) => {
        const list = itRes.items || [];
        setItems(list);
        setChakkas(chRes.chakkas || []);
        if (list.length > 0) setProductItemId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const qtyNum = Number.parseInt(qtyStr, 10) || 0;
  const signedQty = direction === 'reduce' ? -qtyNum : qtyNum;
  const resolvedReason =
    reasonKey === 'other' ? customReason.trim() : t(`stock.reasons.${reasonKey}`);

  const selectedItem = items.find((it) => it.id === productItemId);

  const handleConfirmSave = async () => {
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        stockType,
        productItemId,
        ...(stockType === 'pakka' ? { chakkaId: chakkaId || null } : {}),
        quantity: signedQty,
        reason: resolvedReason,
      };
      const sig = JSON.stringify({ mode, ...payload });
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      const path = mode === 'opening' ? '/stock/opening' : '/stock/adjustments';
      await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });

      setConfirmOpen(false);
      setSaved(true);
      setTimeout(() => navigate('/stock'), 1000);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (saved) {
    return (
      <section className="rounded-2xl border-2 border-green-700 bg-green-50 p-6 text-center">
        <BiText k="stock.savedSuccess" hiClassName="text-xl font-extrabold text-green-900" enClassName="text-sm font-bold text-green-800" />
      </section>
    );
  }

  const summaryHi = `${selectedItem?.nameHi || ''} · ${signedQty > 0 ? `+${signedQty}` : signedQty} (${resolvedReason})`;
  const summaryEn = `${selectedItem?.nameEn || ''} · ${signedQty > 0 ? `+${signedQty}` : signedQty} (${resolvedReason})`;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/stock')}
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <BiText
          k="stock.adjustTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2">
          {['adjustment', 'opening'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
                mode === m ? 'border-green-800 bg-green-800 text-white' : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <BiText
                k={`stock.${m}`}
                layout="inline"
                hiClassName="text-base font-bold"
                enClassName={`text-[13px] ${mode === m ? 'text-green-100' : 'text-slate-600'}`}
              />
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {['kacha', 'pakka'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStockType(st);
                if (st === 'kacha') setChakkaId('');
              }}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
                stockType === st
                  ? 'border-amber-600 bg-amber-50 text-amber-950'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <BiText k={`stock.${st}`} layout="inline" hiClassName="text-base font-bold" enClassName="text-[13px]" />
            </button>
          ))}
        </div>

        <select
          value={productItemId}
          onChange={(e) => setProductItemId(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
        >
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.nameHi} / {it.nameEn}
            </option>
          ))}
        </select>

        {stockType === 'pakka' && (
          <select
            value={chakkaId}
            onChange={(e) => setChakkaId(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
          >
            <option value="">{t('stock.noChakka')}</option>
            {chakkas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDirection('add')}
            className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
              direction === 'add' ? 'border-green-800 bg-green-50 text-green-950' : 'border-slate-300 text-slate-800'
            }`}
          >
            <BiText k="stock.addStock" layout="inline" hiClassName="text-base font-bold" enClassName="text-[13px]" />
          </button>
          <button
            type="button"
            onClick={() => setDirection('reduce')}
            className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
              direction === 'reduce' ? 'border-red-700 bg-red-50 text-red-950' : 'border-slate-300 text-slate-800'
            }`}
          >
            <BiText k="stock.reduceStock" layout="inline" hiClassName="text-base font-bold" enClassName="text-[13px]" />
          </button>
        </div>

        <input
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
        />

        <div className="grid grid-cols-2 gap-2">
          {REASON_KEYS.map((rk) => (
            <button
              key={rk}
              type="button"
              onClick={() => setReasonKey(rk)}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-1.5 text-left ${
                reasonKey === rk ? 'border-green-700 bg-green-50 text-green-950' : 'border-slate-200 text-slate-800'
              }`}
            >
              <BiText k={`stock.reasons.${rk}`} layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
            </button>
          ))}
        </div>

        {reasonKey === 'other' && (
          <input
            type="text"
            value={customReason}
            onChange={(e) => setCustomReason(e.target.value)}
            placeholder={t('stock.reasonRequired')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
        )}
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border-2 border-green-700 bg-green-50 px-4 py-3">
          <BiText k="stock.quantity" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-green-950">
            {direction === 'reduce' ? '-' : '+'}
            {qtyStr || '0'}
          </span>
        </div>
        <NumericKeypad value={qtyStr} onChange={setQtyStr} allowDecimal={false} />
      </div>

      <button
        type="button"
        disabled={!productItemId || qtyNum <= 0 || resolvedReason.length < 2 || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-green-800 px-4 py-3 text-white shadow disabled:opacity-50"
      >
        <BiText k="common.save" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-[13px] text-green-50" />
      </button>

      <ConfirmActionModal
        open={confirmOpen}
        summaryHi={summaryHi}
        summaryEn={summaryEn}
        submitting={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSave}
      />
    </section>
  );
}
