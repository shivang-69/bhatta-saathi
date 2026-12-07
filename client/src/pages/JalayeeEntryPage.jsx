import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Flame, Play, CheckCircle2, Fuel } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { rupeesToPaise } from '../utils/money';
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
  const navigate = useNavigate();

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
      <section className="space-y-4 rounded-2xl border-2 border-green-600 bg-green-50 p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-14 w-14 text-green-700" />
        <BiText k="jalayee.savedSuccess" className="items-center text-green-950" hiClassName="text-xl font-black" />
        {savedWarnings.length > 0 && (
          <div className="space-y-1.5 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 text-left text-amber-950">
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
          className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white font-bold"
        >
          <BiText k="pather.addMore" layout="inline" enClassName="text-[13px] text-green-100" />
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
        <BiText k="jalayee.title" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-700" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block">
            <BiText k="kachi.gher" layout="inline" />
          </label>
          {ghers.length === 0 ? (
            <EmptyMasterHint titleKey="kachi.noGhers" addTo="/kachi/masters" />
          ) : (
            <select
              value={gherId}
              onChange={(e) => setGherId(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
            >
              {ghers.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <BiText k="jalayee.fuelType" layout="inline" />
          {fuelTypes.length === 0 ? (
            <div className="mt-1.5">
              <EmptyMasterHint titleKey="jalayee.fuelType" addTo="/jalayee/masters" />
            </div>
          ) : (
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {fuelTypes.map((ft) => (
                <button
                  key={ft.id}
                  type="button"
                  onClick={() => {
                    setFuelTypeId(ft.id);
                    setFuelUnit(ft.defaultUnit || 'kg');
                  }}
                  className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border-2 p-2 ${
                    fuelTypeId === ft.id ? 'border-green-700 bg-green-50 text-green-950' : 'border-slate-200'
                  }`}
                >
                  <Fuel className="h-4 w-4" />
                  <span className="text-base font-extrabold leading-tight">{ft.nameHi}</span>
                  <span className="text-[13px] font-semibold leading-tight text-slate-700">{ft.nameEn}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <BiText k="jalayee.fuelUnit" layout="inline" />
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setFuelUnit(u)}
                className={`min-h-[48px] rounded-xl border-2 px-1 py-1.5 ${
                  fuelUnit === u ? 'border-green-700 bg-green-50 text-green-950' : 'border-slate-200 text-slate-800'
                }`}
              >
                <BiText k={`jalayee.units.${u}`} hiClassName="text-sm font-extrabold" enClassName="text-[11px]" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <BiText k="jalayee.stage" layout="inline" />
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {STAGES.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setStage(value)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 ${
                  stage === value ? 'border-amber-600 bg-amber-50 text-amber-950' : 'border-slate-200 text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <BiText k={`jalayee.stages.${value}`} layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border-2 border-green-700 bg-green-50 px-4 py-3">
          <BiText k="jalayee.fuelQuantity" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-green-950">{fuelQuantity || '0'}</span>
        </div>
        <NumericKeypad value={fuelQuantity} onChange={setFuelQuantity} />
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <input
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
        />

        {labours.length > 0 && (
          <div>
            <label className="mb-1 block">
              <BiText k="jalayee.optionalLabour" layout="inline" />
            </label>
            <select
              value={labourId}
              onChange={(e) => setLabourId(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-semibold"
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

        {canSetCost && (
          <input
            type="text"
            inputMode="decimal"
            value={costRupees}
            onChange={(e) => setCostRupees(e.target.value)}
            placeholder={t('jalayee.fuelCostRupees')}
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
        disabled={!gherId || !fuelTypeId || !fuelQuantity || Number(fuelQuantity) <= 0 || submitting}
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
