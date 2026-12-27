import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Boxes,
  Calculator,
  CalendarDays,
  CheckCircle2,
  CloudRain,
  Flame,
  Hammer,
  Layers,
  MessageSquare,
  MoreHorizontal,
  Save,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';
import kharabaBg from '../assets/kiln-kharaba-bg.jpg';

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
      <header
        data-testid="kharaba-hero-banner"
        className="relative flex min-h-[150px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-[#17633D] bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${kharabaBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/75 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF6EC] text-[#A7472D] shadow-sm">
            <Boxes className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="kharaba.heroTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-[#BD4545] bg-[#FFF1F1] p-3 text-sm font-bold text-[#BD4545]">
          {error}
        </div>
      )}

      <div className="space-y-5 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        <div>
          <div className="mb-2.5 flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#17633D]" />
            <BiText
              k="kharaba.stageLabel"
              layout="inline"
              hiClassName="text-sm font-bold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
            {STAGES.map(({ value, icon: Icon }) => {
              const active = stage === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStage(value)}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 transition ${
                    active
                      ? 'border-[#BD4545] bg-[#FFF1F1] text-[#BD4545] shadow-sm'
                      : 'border-[#E5EAE6] bg-white text-[#243129] hover:border-slate-300 hover:bg-[#F5F7F5]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <BiText
                    k={`kharaba.stages.${value}`}
                    layout="inline"
                    hiClassName="text-xs font-bold sm:text-sm"
                    enClassName="text-[11px] font-medium opacity-80"
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2.5 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#BD4545]" />
            <BiText
              k="kharaba.reason"
              layout="inline"
              hiClassName="text-sm font-bold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
            {REASONS.map(({ value, icon: Icon }) => {
              const active = reason === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setReason(value)}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 transition ${
                    active
                      ? 'border-[#BD4545] bg-[#FFF1F1] text-[#BD4545] shadow-sm'
                      : 'border-[#E5EAE6] bg-white text-[#243129] hover:border-slate-300 hover:bg-[#F5F7F5]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <BiText
                    k={`kharaba.reasons.${value}`}
                    layout="inline"
                    hiClassName="text-xs font-bold sm:text-sm"
                    enClassName="text-[11px] font-medium opacity-80"
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-2 flex items-center gap-2">
            <Boxes className="h-4 w-4 text-[#17633D]" />
            <BiText
              k="pather.productItem"
              layout="inline"
              hiClassName="text-sm font-bold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </label>
          {items.length === 0 ? (
            <EmptyMasterHint titleKey="pather.noItemsHint" descriptionKey="emptyState.masterSetupDesc" addTo="/pather/masters" />
          ) : (
            <select
              value={productItemId}
              onChange={(e) => setProductItemId(e.target.value)}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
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

      <div className="space-y-4 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border border-[#BD4545] bg-[#FFF1F1] px-4 py-3">
          <div className="flex items-center gap-2 text-[#BD4545]">
            <Calculator className="h-4 w-4 shrink-0" />
            <BiText
              k="pather.quantity"
              layout="inline"
              hiClassName="text-sm font-bold text-[#BD4545]"
              enClassName="text-xs font-medium text-[#BD4545]/80"
            />
          </div>
          <span className="text-2xl font-extrabold tabular-nums text-[#BD4545] sm:text-3xl">
            {formatIndianNumber(qtyNum)}
          </span>
        </div>
        <NumericKeypad
          value={quantityStr}
          onChange={(val) => setQuantityStr(val.replace(/\./g, ''))}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm sm:grid-cols-2">
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#243129]">
            <CalendarDays className="h-4 w-4 text-[#17633D]" />
            <BiText k="common.date" layout="inline" />
          </label>
          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
          />
        </div>
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#243129]">
            <MessageSquare className="h-4 w-4 text-[#68736C]" />
            <BiText k="labour.note" layout="inline" />
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('labour.note')}
            className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
          />
        </div>
      </div>

      <button
        type="button"
        disabled={!productItemId || qtyNum <= 0 || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#BD4545] px-4 py-3 text-white shadow-sm transition hover:bg-[#a63939] disabled:opacity-50"
      >
        <Save className="h-5 w-5" />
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
