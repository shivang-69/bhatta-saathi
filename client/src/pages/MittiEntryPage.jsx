import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Truck,
  Tractor,
  Scale,
  MoreHorizontal,
  CheckCircle2,
  Layers,
  MapPin,
  Mountain,
  Calculator,
  Calendar,
  IndianRupee,
  MessageSquare,
  Save,
  ChevronDown,
} from 'lucide-react';
import kilnBg from '../assets/kiln-mitti-bg.jpg';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';

const MATERIALS = [
  { value: 'mitti', icon: Mountain },
  { value: 'sand', icon: Layers },
  { value: 'other', icon: MoreHorizontal },
];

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
  let parsedCostPaise = 0;
  try {
    parsedCostPaise = canSetCost && costRupees.trim() ? rupeesToPaise(costRupees) : 0;
  } catch {
    parsedCostPaise = 0;
  }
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
      <section className="mx-auto max-w-lg space-y-4 rounded-2xl border border-green-300 bg-white p-6 text-center shadow-card">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-forest">
          <CheckCircle2 className="h-10 w-10" />
        </div>
        <BiText k="mitti.savedSuccess" className="items-center text-ink" hiClassName="font-devanagari text-xl font-black" />
        <button
          type="button"
          onClick={() => {
            reqIdRef.current = null;
            setQuantity('');
            setCostRupees('');
            setNote('');
            setSaved(false);
          }}
          className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-forest px-4 py-3 font-bold text-white shadow-sm hover:bg-[#104A31]"
        >
          <BiText k="pather.addMore" layout="inline" hiClassName="text-base font-bold text-white" enClassName="text-xs text-green-100" />
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-5 bg-[#F5F7F5]">
      {/* Hero Banner ONLY — brick kiln photograph ends at the bottom of this banner */}
      <header
        data-testid="mitti-hero-banner"
        className="relative flex min-h-[120px] items-center overflow-hidden rounded-[16px] border border-[#E5EAE6] bg-forest bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${kilnBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/90 via-[#17633D]/50 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label={t('common.back')}
            className="flex h-10 w-10 min-h-0 shrink-0 items-center justify-center rounded-xl bg-white/95 text-ink shadow-sm hover:bg-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-100 text-forest shadow-sm">
            <Tractor className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="mitti.title"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      <div className="space-y-5">

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-white px-4 py-3 text-sm font-bold text-danger shadow-sm"
          >
            {error}
          </div>
        )}

        {/* Two-Column Desktop Layout: Material Details (Left) + Quantity Keypad (Right) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT COLUMN — MATERIAL DETAILS */}
          <section className="space-y-5 rounded-2xl border border-[#D7DFD8] bg-white p-5 shadow-[0_12px_32px_rgba(23,99,61,0.10),0_2px_6px_rgba(31,27,22,0.08)] lg:col-span-7">
            <div className="flex items-center gap-2.5 border-b border-[#E5EAE6] pb-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest/10 text-forest">
                <Layers className="h-4 w-4" />
              </span>
              <BiText
                k="mitti.materialDetails"
                layout="inline"
                hiClassName="font-devanagari text-base font-extrabold text-ink"
                enClassName="text-xs font-semibold text-muted"
              />
            </div>

            {/* A. Mitti / Sand Source */}
            <div>
              <label htmlFor="mitti-source" className="mb-1.5 flex items-center gap-1.5 text-ink">
                <MapPin className="h-4 w-4 text-forest" />
                <BiText
                  k="mitti.source"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-bold text-ink"
                  enClassName="text-xs font-medium text-muted"
                />
                <span className="text-danger" aria-hidden="true">*</span>
              </label>

              {sources.length === 0 ? (
                <EmptyMasterHint titleKey="mitti.noSources" descriptionKey="emptyState.masterSetupDesc" addTo="/kachi/masters" />
              ) : (
                <div className="relative">
                  <select
                    id="mitti-source"
                    value={mittiSourceId}
                    onChange={(e) => setMittiSourceId(e.target.value)}
                    className="w-full appearance-none rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 pr-10 text-base font-bold text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
                  >
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                </div>
              )}
            </div>

            {/* B. Material Selection */}
            <div>
              <div className="mb-2 flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-forest" />
                <BiText
                  k="mitti.material"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-bold text-ink"
                  enClassName="text-xs font-medium text-muted"
                />
                <span className="text-danger" aria-hidden="true">*</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {MATERIALS.map(({ value, icon: Icon }) => {
                  const selected = materialType === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setMaterialType(value)}
                      aria-pressed={selected}
                      className={`flex min-h-[60px] items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all ${
                        selected
                          ? 'border-forest bg-green-50 text-ink shadow-sm'
                          : 'border-[#E5EAE6] bg-white text-ink hover:border-forest/40'
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          selected ? 'bg-forest text-white' : 'bg-[#F5F7F5] text-forest'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <BiText
                        k={`mitti.materials.${value}`}
                        className="block min-w-0"
                        hiClassName="font-devanagari text-sm font-bold leading-tight text-ink"
                        enClassName="text-[11px] font-medium text-muted"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* C. Unit Selection */}
            <div>
              <div className="mb-2 flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-forest" />
                <BiText
                  k="mitti.unit"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-bold text-ink"
                  enClassName="text-xs font-medium text-muted"
                />
                <span className="text-danger" aria-hidden="true">*</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {UNITS.map(({ value, icon: Icon }) => {
                  const selected = unit === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setUnit(value)}
                      aria-pressed={selected}
                      className={`flex min-h-[64px] items-center gap-2 rounded-xl border-2 px-3 py-2 text-left transition-all ${
                        selected
                          ? 'border-forest bg-green-50 text-ink shadow-sm'
                          : 'border-[#E5EAE6] bg-white text-ink hover:border-forest/40'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          selected ? 'bg-forest text-white' : 'bg-[#F5F7F5] text-forest'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <BiText
                        k={`mitti.units.${value}`}
                        className="block min-w-0"
                        hiClassName="font-devanagari text-xs font-bold leading-tight text-ink"
                        enClassName="text-[11px] font-medium text-muted"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN — QUANTITY */}
          <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-[#D7DFD8] bg-white p-5 shadow-[0_12px_32px_rgba(23,99,61,0.10),0_2px_6px_rgba(31,27,22,0.08)] lg:col-span-5">
            <div className="flex items-center gap-2.5 border-b border-[#E5EAE6] pb-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest/10 text-forest">
                <Calculator className="h-4 w-4" />
              </span>
              <BiText
                k="mitti.quantity"
                layout="inline"
                hiClassName="font-devanagari text-base font-extrabold text-ink"
                enClassName="text-xs font-semibold text-muted"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border-2 border-forest/30 bg-green-50/80 px-4 py-3">
              <BiText
                k="mitti.quantity"
                layout="inline"
                hiClassName="text-sm font-bold text-forest"
                enClassName="text-xs text-muted"
              />
              <span className="text-3xl font-black tabular-nums text-forest">
                {quantity || '0'}
              </span>
            </div>

            <NumericKeypad value={quantity} onChange={setQuantity} />
          </section>
        </div>

        {/* ADDITIONAL DETAILS — Full Width */}
        <section className="space-y-4 rounded-2xl border border-[#D7DFD8] bg-white p-5 shadow-[0_12px_32px_rgba(23,99,61,0.10),0_2px_6px_rgba(31,27,22,0.08)]">
          <div className="flex items-center gap-2.5 border-b border-[#E5EAE6] pb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest/10 text-forest">
              <Calendar className="h-4 w-4" />
            </span>
            <BiText
              k="mitti.additionalDetails"
              layout="inline"
              hiClassName="font-devanagari text-base font-extrabold text-ink"
              enClassName="text-xs font-semibold text-muted"
            />
          </div>

          <div className={`grid grid-cols-1 gap-4 ${canSetCost ? 'md:grid-cols-2' : ''}`}>
            <div>
              <label htmlFor="mitti-date" className="mb-1.5 flex items-center gap-1.5 text-ink">
                <Calendar className="h-4 w-4 text-forest" />
                <BiText
                  k="mitti.dateLabel"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-bold text-ink"
                  enClassName="text-xs font-medium text-muted"
                />
                <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="mitti-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-semibold text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
              />
            </div>

            {canSetCost && (
              <div>
                <label htmlFor="mitti-cost" className="mb-1.5 flex items-center gap-1.5 text-ink">
                  <IndianRupee className="h-4 w-4 text-forest" />
                  <BiText
                    k="mitti.costRupees"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-bold text-ink"
                    enClassName="text-xs font-medium text-muted"
                  />
                </label>
                <input
                  id="mitti-cost"
                  type="text"
                  inputMode="decimal"
                  value={costRupees}
                  onChange={(e) => setCostRupees(e.target.value)}
                  placeholder={t('mitti.costRupees')}
                  className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-semibold text-ink placeholder:text-placeholder focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
                />
                {parsedCostPaise > 0 && (
                  <div
                    data-testid="mitti-cost-preview"
                    className="mt-2 flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs font-bold text-forest"
                  >
                    <BiText k="wagePreview.costPreview" layout="inline" hiClassName="text-xs" enClassName="text-[11px] text-muted" />
                    <span className="text-sm font-black tabular-nums">{formatRupees(parsedCostPaise)}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="mitti-note" className="mb-1.5 flex items-center gap-1.5 text-ink">
              <MessageSquare className="h-4 w-4 text-forest" />
              <BiText
                k="mitti.remarksLabel"
                layout="inline"
                hiClassName="font-devanagari text-sm font-bold text-ink"
                enClassName="text-xs font-medium text-muted"
              />
            </label>
            <input
              id="mitti-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('labour.note')}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-placeholder focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
            />
          </div>
        </section>

        {/* SAVE ACTION */}
        <button
          type="button"
          disabled={!mittiSourceId || !quantity || Number(quantity) <= 0 || submitting}
          onClick={() => setConfirmOpen(true)}
          className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-xl bg-forest px-5 py-3.5 text-white shadow-[0_8px_20px_rgba(23,99,61,0.28)] ring-1 ring-white/20 transition-all hover:bg-[#104A31] hover:shadow-[0_10px_24px_rgba(23,99,61,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-5 w-5 shrink-0" />
          <BiText
            k="common.save"
            layout="inline"
            hiClassName="font-devanagari text-lg font-extrabold text-white"
            enClassName="text-xs font-semibold text-green-100"
          />
        </button>

        <ConfirmActionModal
          open={confirmOpen}
          summaryHi={summaryHi}
          summaryEn={summaryEn}
          submitting={submitting}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleConfirmSave}
        />
      </div>
    </div>
  );
}
