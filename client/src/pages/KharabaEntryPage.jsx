import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CloudRain, Flame, Hammer, Layers, MoreHorizontal, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';

const STAGES = [
  { value: 'pather', icon: Hammer },
  { value: 'kachi_bharayee', icon: Layers },
  { value: 'jalayee', icon: Flame },
  { value: 'nikashi', icon: MoreHorizontal },
  { value: 'other', icon: MoreHorizontal },
];

const REASONS = [
  { value: 'rain', icon: CloudRain },
  { value: 'broken', icon: Hammer },
  { value: 'overburnt', icon: Flame },
  { value: 'underburnt', icon: Flame },
  { value: 'other', icon: MoreHorizontal },
];

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function KharabaEntryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [productItemId, setProductItemId] = useState('');
  const [stage, setStage] = useState('nikashi');
  const [reason, setReason] = useState('broken');
  const [quantityStr, setQuantityStr] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [note, setNote] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const reqIdRef = useRef(null);

  useEffect(() => {
    apiRequest('/product-items?isActive=true')
      .then((d) => {
        const list = d.items || [];
        setItems(list);
        if (list[0]) setProductItemId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const qtyNum = parseInt(quantityStr || '0', 10) || 0;

  const getRequestId = () => {
    const sig = `${entryDate}|${stage}|${reason}|${productItemId}|${qtyNum}`;
    if (!reqIdRef.current || reqIdRef.current.sig !== sig) {
      reqIdRef.current = { id: makeUuid(), sig };
    }
    return reqIdRef.current.id;
  };

  const selectedItem = items.find((i) => i.id === productItemId);
  const summaryHi = `${formatIndianNumber(qtyNum)} ${selectedItem?.nameHi || ''} खराबा (${t(`kharaba.stages.${stage}`, { lng: 'hi' })} — ${t(`kharaba.reasons.${reason}`, { lng: 'hi' })})`;
  const summaryEn = `${formatIndianNumber(qtyNum)} ${selectedItem?.nameEn || ''} wastage (${t(`kharaba.stages.${stage}`, { lng: 'en' })} — ${t(`kharaba.reasons.${reason}`, { lng: 'en' })})`;

  const handleConfirmSave = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/kharaba', {
        method: 'POST',
        body: JSON.stringify({
          entryDate,
          stage,
          reason,
          productItemId,
          quantity: qtyNum,
          note,
          clientRequestId: getRequestId(),
        }),
      });
      setConfirmOpen(false);
      setSaved(true);
    } catch (err) {
      setConfirmOpen(false);
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  if (saved) {
    return (
      <section className="space-y-4 rounded-2xl border-2 border-green-600 bg-green-50 p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-14 w-14 text-green-700" />
        <BiText k="kharaba.savedSuccess" className="items-center text-green-950" hiClassName="text-xl font-black" />
        <button
          type="button"
          onClick={() => {
            reqIdRef.current = null;
            setQuantityStr('');
            setNote('');
            setSaved(false);
          }}
          className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white font-bold"
        >
          <BiText k="pather.addMore" layout="inline" enClassName="text-xs text-green-100" />
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <BiText k="kharaba.title" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <BiText k="kharaba.stage" layout="inline" />
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {STAGES.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setStage(value)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 ${
                  stage === value ? 'border-red-600 bg-red-50 text-red-950' : 'border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="h-4 w-4" />
                <BiText k={`kharaba.stages.${value}`} layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[9px]" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <BiText k="kharaba.reason" layout="inline" />
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {REASONS.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setReason(value)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 ${
                  reason === value ? 'border-red-600 bg-red-50 text-red-950' : 'border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="h-4 w-4" />
                <BiText k={`kharaba.reasons.${value}`} layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[9px]" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block">
            <BiText k="pather.productItem" layout="inline" />
          </label>
          {items.length === 0 ? (
            <EmptyMasterHint titleKey="pather.noItemsHint" addTo="/pather/masters" />
          ) : (
            <select
              value={productItemId}
              onChange={(e) => setProductItemId(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
            >
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.nameHi} / {it.nameEn}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border-2 border-red-600 bg-red-50 px-4 py-3">
          <BiText k="pather.quantity" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-red-950">
            {formatIndianNumber(qtyNum)}
          </span>
        </div>
        <NumericKeypad
          value={quantityStr}
          onChange={(val) => setQuantityStr(val.replace(/\./g, ''))}
        />
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <input
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('labour.note')}
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
        />
      </div>

      <button
        type="button"
        disabled={!productItemId || qtyNum <= 0 || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-red-700 px-4 py-3 text-white shadow disabled:opacity-50"
      >
        <BiText k="common.save" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-xs text-red-100" />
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
