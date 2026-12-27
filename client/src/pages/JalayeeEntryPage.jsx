import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Flame,
  Play,
  CheckCircle2,
  Fuel,
  MapPin,
  Layers,
  Calendar,
  IndianRupee,
  MessageSquare,
  Save,
  ChevronDown,
  User,
} from 'lucide-react';
import jalaiBg from '../assets/kiln-jalai-bg.jpg';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';

const UNITS = ['kg', 'quintal', 'tonne', 'other'];
const STAGES = [
  { value: 'started', icon: Play },
  { value: 'ongoing', icon: Flame },
  { value: 'completed', icon: CheckCircle2 },
];

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function JalayeeEntryPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const canSetCost = activeRole === 'owner' || activeRole === 'accountant';

  const [ghers, setGhers] = useState([]);
  const [fuelTypes, setFuelTypes] = useState([]);
  const [labours, setLabours] = useState([]);

  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [gherId, setGherId] = useState('');
  const [fuelTypeId, setFuelTypeId] = useState('');
  const [fuelUnit, setFuelUnit] = useState('tonne');
  const [fuelQuantity, setFuelQuantity] = useState('');
  const [stage, setStage] = useState('ongoing');
  const [labourId, setLabourId] = useState('');
  const [costRupees, setCostRupees] = useState('');
  const [note, setNote] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedWarnings, setSavedWarnings] = useState([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const reqIdRef = useRef(null);

  useEffect(() => {
    Promise.all([
      apiRequest('/ghers?isActive=true'),
      apiRequest('/fuel-types?isActive=true'),
      apiRequest('/labour?labourType=jalayee&isActive=true&limit=100'),
    ])
      .then(([gData, fData, lData]) => {
        const gList = gData.ghers || [];
        const fList = fData.fuelTypes || [];
        setGhers(gList);
        setFuelTypes(fList);
        setLabours(lData.labours || []);
        if (gList[0]) setGherId(gList[0].id);
        if (fList[0]) {
          setFuelTypeId(fList[0].id);
          setFuelUnit(fList[0].defaultUnit || 'tonne');
        }
      })
      .catch(() => {});
  }, []);

  const getRequestId = () => {
    const sig = `${entryDate}|${gherId}|${fuelTypeId}|${fuelQuantity}|${fuelUnit}|${stage}|${labourId}|${costRupees}`;
    if (!reqIdRef.current || reqIdRef.current.sig !== sig) {
      reqIdRef.current = { id: makeUuid(), sig };
    }
    return reqIdRef.current.id;
  };

  const selectedGher = ghers.find((g) => g.id === gherId);
  const selectedFuel = fuelTypes.find((f) => f.id === fuelTypeId);
  const selectedLabour = labours.find((l) => l.id === labourId);

  let parsedCostPaise = 0;
  try {
    parsedCostPaise = canSetCost && costRupees.trim() ? rupeesToPaise(costRupees) : 0;
  } catch {
    parsedCostPaise = 0;
  }

  const summaryHi = `${selectedGher?.name || ''} — ${fuelQuantity || '0'} ${t(`jalayee.units.${fuelUnit}`, { lng: 'hi' })} ${selectedFuel?.nameHi || ''} (${t(`jalayee.stages.${stage}`, { lng: 'hi' })})`;
  const summaryEn = `${selectedGher?.name || ''} — ${fuelQuantity || '0'} ${t(`jalayee.units.${fuelUnit}`, { lng: 'en' })} ${selectedFuel?.nameEn || ''} (${t(`jalayee.stages.${stage}`, { lng: 'en' })})`;

  const handleConfirmSave = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        gherId,
        fuelTypeId,
        fuelQuantity,
        fuelUnit,
        stage,
        note,
        clientRequestId: getRequestId(),
      };
      if (labourId) payload.labourId = labourId;
      if (canSetCost && costRupees.trim()) {
        payload.fuelCostPaise = rupeesToPaise(costRupees);
      }

      const data = await apiRequest('/jalayee', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSavedWarnings(data.warnings || []);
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
        <BiText k="jalayee.savedSuccess" className="items-center text-ink" hiClassName="font-devanagari text-xl font-black" />
        {savedWarnings.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-amber-400 bg-amber-50 p-3 text-left text-amber-950">
            {savedWarnings.map((w, i) => (
              <BiText
                key={i}
                k={w.code === 'GHER_ALREADY_COMPLETED_TODAY' ? 'jalayee.completedWarning' : 'pather.duplicateWarning'}
                hiClassName="text-xs font-extrabold"
                enClassName="text-[11px]"
              />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            reqIdRef.current = null;
            setFuelQuantity('');
            setCostRupees('');
            setNote('');
            setSavedWarnings([]);
            setSaved(false);
          }}
          className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-forest px-4 py-3 font-bold text-white shadow-sm hover:bg-[#104A31]"
        >
          <BiText k="pather.addMore" layout="inline" hiClassName="text-base font-bold text-white" enClassName="text-[13px] text-green-100" />
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-5 bg-[#F5F7F5]">
      {/* Hero Banner WITHOUT back arrow */}
      <header
        data-testid="jalayee-hero-banner"
        className="relative flex min-h-[150px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-forest bg-cover bg-center px-5 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${jalaiBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/70 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-brick shadow-sm">
            <Flame className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="jalayee.title"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-white px-4 py-3 text-sm font-bold text-danger shadow-sm">
          {error}
        </div>
      )}

      {/* Main White Form Card */}
      <section className="space-y-5 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        {/* Gher / Chamber */}
        <div>
          <label htmlFor="jalai-gher" className="mb-1.5 flex items-center gap-1.5 text-ink">
            <MapPin className="h-4 w-4 text-forest" />
            <BiText k="kachi.gher" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            <span className="text-danger" aria-hidden="true">*</span>
          </label>
          {ghers.length === 0 ? (
            <EmptyMasterHint titleKey="kachi.noGhers" descriptionKey="emptyState.masterSetupDesc" addTo="/kachi/masters" />
          ) : (
            <div className="relative">
              <select
                id="jalai-gher"
                value={gherId}
                onChange={(e) => setGherId(e.target.value)}
                className="w-full appearance-none rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 pr-10 text-base font-bold text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
              >
                {ghers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Fuel Type */}
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <Flame className="h-4 w-4 text-forest" />
            <BiText k="jalayee.fuelType" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            <span className="text-danger" aria-hidden="true">*</span>
          </div>
          {fuelTypes.length === 0 ? (
            <EmptyMasterHint titleKey="jalayee.fuelType" descriptionKey="emptyState.masterSetupDesc" addTo="/jalayee/masters" />
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {fuelTypes.map((ft) => {
                const selected = fuelTypeId === ft.id;
                return (
                  <button
                    key={ft.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setFuelTypeId(ft.id);
                      setFuelUnit(ft.defaultUnit || 'kg');
                    }}
                    className={`flex min-h-[60px] items-center justify-center gap-2.5 rounded-xl border-2 px-3 py-2.5 transition-all ${
                      selected
                        ? 'border-forest bg-green-50 text-ink shadow-sm'
                        : 'border-[#E5EAE6] bg-white text-ink hover:border-forest/40'
                    }`}
                  >
                    <Fuel className={`h-4 w-4 shrink-0 ${selected ? 'text-forest' : 'text-muted'}`} />
                    <div className="text-left">
                      <span className="block text-sm font-extrabold leading-tight">{ft.nameHi}</span>
                      <span className="block text-xs font-medium leading-tight text-muted">{ft.nameEn}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Unit */}
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-forest" />
            <BiText k="jalayee.fuelUnit" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            <span className="text-danger" aria-hidden="true">*</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {UNITS.map((u) => {
              const selected = fuelUnit === u;
              return (
                <button
                  key={u}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFuelUnit(u)}
                  className={`min-h-[48px] rounded-xl border-2 px-3 py-2 transition-all ${
                    selected
                      ? 'border-forest bg-green-50 text-forest shadow-sm'
                      : 'border-[#E5EAE6] bg-white text-ink hover:border-forest/40'
                  }`}
                >
                  <BiText k={`jalayee.units.${u}`} hiClassName="text-sm font-extrabold" enClassName="text-[11px]" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Firing Stage */}
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-forest" />
            <BiText k="jalayee.stage" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            <span className="text-danger" aria-hidden="true">*</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {STAGES.map(({ value, icon: Icon }) => {
              const selected = stage === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setStage(value)}
                  className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 transition-all ${
                    selected
                      ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-sm'
                      : 'border-[#E5EAE6] bg-white text-ink hover:border-amber-300'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <BiText k={`jalayee.stages.${value}`} layout="inline" hiClassName="text-sm font-bold" enClassName="text-xs" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Fuel Quantity Card */}
      <section className="space-y-4 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-4 py-3">
          <div className="flex items-center gap-2 text-forest">
            <Fuel className="h-4 w-4 shrink-0" />
            <BiText k="jalayee.fuelQuantity" layout="inline" hiClassName="text-sm font-bold text-forest" enClassName="text-xs text-muted" />
          </div>
          <span className="text-3xl font-black tabular-nums text-forest">{fuelQuantity || '0'}</span>
        </div>
        <NumericKeypad value={fuelQuantity} onChange={setFuelQuantity} />
      </section>

      {/* Additional Details Card */}
      <section className="space-y-4 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        <div className={`grid grid-cols-1 gap-4 ${canSetCost ? 'md:grid-cols-2' : ''}`}>
          <div>
            <label htmlFor="jalai-date" className="mb-1.5 flex items-center gap-1.5 text-ink">
              <Calendar className="h-4 w-4 text-forest" />
              <BiText k="labour.date" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            </label>
            <input
              id="jalai-date"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-semibold text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
            />
          </div>

          {canSetCost && (
            <div>
              <label htmlFor="jalai-cost" className="mb-1.5 flex items-center gap-1.5 text-ink">
                <IndianRupee className="h-4 w-4 text-forest" />
                <BiText k="jalayee.fuelCostRupees" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
              </label>
              <input
                id="jalai-cost"
                type="text"
                inputMode="decimal"
                value={costRupees}
                onChange={(e) => setCostRupees(e.target.value)}
                placeholder={t('jalayee.fuelCostRupees')}
                className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-semibold text-ink placeholder:text-placeholder focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
              />
              {parsedCostPaise > 0 && (
                <div
                  data-testid="jalayee-cost-preview"
                  className="mt-2 flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs font-bold text-forest"
                >
                  <BiText k="wagePreview.costPreview" layout="inline" hiClassName="text-xs" enClassName="text-[11px] text-muted" />
                  <span className="text-sm font-black tabular-nums">{formatRupees(parsedCostPaise)}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {canSetCost && selectedLabour && (
          <div
            data-testid="jalayee-labour-rate"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAE6] bg-[#F5F7F5] px-3 py-2 text-xs"
          >
            <span className="font-bold text-ink">
              {selectedLabour.name} ·{' '}
              <BiText k={`labour.wageTypes.${selectedLabour.wageType || 'daily'}`} layout="inline" hiClassName="text-xs" enClassName="text-[11px] text-muted" />
            </span>
            <span className="font-extrabold tabular-nums text-forest">
              {formatRupees(selectedLabour.defaultRatePaise || 0)}
            </span>
          </div>
        )}

        {labours.length > 0 && (
          <div>
            <label htmlFor="jalai-labour" className="mb-1.5 flex items-center gap-1.5 text-ink">
              <User className="h-4 w-4 text-forest" />
              <BiText k="jalayee.optionalLabour" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
            </label>
            <select
              id="jalai-labour"
              value={labourId}
              onChange={(e) => setLabourId(e.target.value)}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-semibold text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
            >
              <option value="">{t('pather.noneOptional')}</option>
              {labours.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="jalai-note" className="mb-1.5 flex items-center gap-1.5 text-ink">
            <MessageSquare className="h-4 w-4 text-forest" />
            <BiText k="labour.note" layout="inline" hiClassName="text-sm font-bold text-ink" enClassName="text-xs text-muted" />
          </label>
          <input
            id="jalai-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('labour.note')}
            className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-placeholder focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
          />
        </div>
      </section>

      <button
        type="button"
        disabled={!gherId || !fuelTypeId || !fuelQuantity || Number(fuelQuantity) <= 0 || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-white shadow-card transition-colors hover:bg-[#104A31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Save className="h-5 w-5 shrink-0" />
        <BiText k="common.save" layout="inline" hiClassName="text-lg font-extrabold text-white" enClassName="text-xs font-semibold text-green-100" />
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
  );
}
