import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Truck, Tractor, Scale, MoreHorizontal, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';

const MATERIALS = ['mitti', 'sand', 'other'];
const UNITS = [
  { value: 'trolley', icon: Tractor },
  { value: 'truck', icon: Truck },
  { value: 'tonne', icon: Scale },
  { value: 'other', icon: MoreHorizontal },
];

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function MittiEntryPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const canSetCost = activeRole === 'owner' || activeRole === 'accountant';
  const navigate = useNavigate();

  const [sources, setSources] = useState([]);
  const [mittiSourceId, setMittiSourceId] = useState('');
  const [materialType, setMaterialType] = useState('mitti');
  const [unit, setUnit] = useState('trolley');
  const [quantity, setQuantity] = useState('');
  const [costRupees, setCostRupees] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [note, setNote] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const reqIdRef = useRef(null);

  useEffect(() => {
    apiRequest('/mitti-sources?isActive=true')
      .then((d) => {
        const list = d.sources || [];
        setSources(list);
        if (list[0]) setMittiSourceId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const getRequestId = () => {
    const sig = `${entryDate}|${mittiSourceId}|${materialType}|${quantity}|${unit}|${costRupees}`;
    if (!reqIdRef.current || reqIdRef.current.sig !== sig) {
      reqIdRef.current = { id: makeUuid(), sig };
    }
    return reqIdRef.current.id;
  };

  const selectedSource = sources.find((s) => s.id === mittiSourceId);
  const summaryHi = `${selectedSource?.name || ''} — ${quantity || '0'} ${t(`mitti.units.${unit}`, { lng: 'hi' })} ${t(`mitti.materials.${materialType}`, { lng: 'hi' })}`;
  const summaryEn = `${selectedSource?.name || ''} — ${quantity || '0'} ${t(`mitti.units.${unit}`, { lng: 'en' })} ${t(`mitti.materials.${materialType}`, { lng: 'en' })}`;

  const handleConfirmSave = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        mittiSourceId,
        materialType,
        quantity,
        unit,
        note,
        clientRequestId: getRequestId(),
      };
      if (canSetCost && costRupees.trim()) {
        payload.costPaise = rupeesToPaise(costRupees);
      }

      await apiRequest('/mitti-entries', {
        method: 'POST',
        body: JSON.stringify(payload),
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
        <BiText k="mitti.savedSuccess" className="items-center text-green-950" hiClassName="text-xl font-black" />
        <button
          type="button"
          onClick={() => {
            reqIdRef.current = null;
            setQuantity('');
            setCostRupees('');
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
        <BiText k="mitti.title" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block">
            <BiText k="mitti.source" layout="inline" />
          </label>
          {sources.length === 0 ? (
            <EmptyMasterHint titleKey="mitti.noSources" addTo="/kachi/masters" />
          ) : (
            <select
              value={mittiSourceId}
              onChange={(e) => setMittiSourceId(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <BiText k="mitti.material" layout="inline" />
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {MATERIALS.map((mat) => (
              <button
                key={mat}
                type="button"
                onClick={() => setMaterialType(mat)}
                className={`min-h-[48px] rounded-xl border-2 p-2 ${
                  materialType === mat ? 'border-green-700 bg-green-50 text-green-950' : 'border-slate-200'
                }`}
              >
                <BiText k={`mitti.materials.${mat}`} hiClassName="text-xs font-extrabold" enClassName="text-[10px]" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <BiText k="mitti.unit" layout="inline" />
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {UNITS.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setUnit(value)}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 ${
                  unit === value ? 'border-green-700 bg-green-50 text-green-950' : 'border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="h-5 w-5" />
                <BiText k={`mitti.units.${value}`} layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[9px]" />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border-2 border-green-700 bg-green-50 px-4 py-3">
          <BiText k="mitti.quantity" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-green-950">{quantity || '0'}</span>
        </div>
        <NumericKeypad value={quantity} onChange={setQuantity} />
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <input
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
        />
        {canSetCost && (
          <input
            type="text"
            inputMode="decimal"
            value={costRupees}
            onChange={(e) => setCostRupees(e.target.value)}
            placeholder={t('mitti.costRupees')}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />
        )}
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
        disabled={!mittiSourceId || !quantity || Number(quantity) <= 0 || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white shadow disabled:opacity-50"
      >
        <BiText k="common.save" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-xs text-green-100" />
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
