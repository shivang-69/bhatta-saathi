import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { apiRequest } from '../api/client';
import { paiseToRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';

const LABOUR_TYPES = ['pathera', 'jamadar', 'kachi_bharayee', 'jalayee', 'nikashi', 'other'];
const WAGE_TYPES = ['per_thousand', 'daily', 'monthly'];

export default function LabourFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [jamadars, setJamadars] = useState([]);
  const [form, setForm] = useState({
    name: '',
    labourType: 'pathera',
    wageType: 'per_thousand',
    rateRupees: '',
    openingRupees: '',
    mobile: '',
    village: '',
    agentId: '',
  });
  const [activeAmountField, setActiveAmountField] = useState('rateRupees');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest('/labour?labourType=jamadar&limit=100')
      .then((d) => setJamadars((d.labours || []).filter((j) => j.id !== id)))
      .catch(() => {});

    if (isEdit) {
      apiRequest(`/labour/${id}`)
        .then((d) => {
          const l = d.labour;
          setForm({
            name: l.name || '',
            labourType: l.labourType || 'pathera',
            wageType: l.wageType || 'per_thousand',
            rateRupees: l.defaultRatePaise ? paiseToRupees(l.defaultRatePaise) : '',
            openingRupees: l.openingBalancePaise ? paiseToRupees(l.openingBalancePaise) : '',
            mobile: l.mobile || '',
            village: l.village || '',
            agentId: l.agentId || '',
          });
        })
        .catch((err) => setError(err.message));
    }
  }, [id, isEdit]);

  const handleSave = async () => {
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        labourType: form.labourType,
        wageType: form.wageType,
        defaultRatePaise: form.rateRupees ? rupeesToPaise(form.rateRupees) : 0,
        mobile: form.mobile.trim() || undefined,
        village: form.village.trim(),
        agentId: form.agentId || null,
      };
      if (!isEdit) {
        payload.openingBalancePaise = form.openingRupees ? rupeesToPaise(form.openingRupees) : 0;
        const data = await apiRequest('/labour', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        navigate(`/labour/${data.labour.id}`, { replace: true });
      } else {
        await apiRequest(`/labour/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        navigate(`/labour/${id}`, { replace: true });
      }
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <BiText
          k={isEdit ? 'labour.edit' : 'labour.add'}
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-500"
        />
        <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-800">
          {step} / 4
        </span>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Step 1: Name */}
      {step === 1 && (
        <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
          <BiText k="labour.stepName" hiClassName="text-lg font-extrabold" />
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={t('labour.name')}
            className="w-full rounded-xl border-2 border-slate-300 px-4 py-3.5 text-xl font-bold focus:border-green-700 focus:outline-none"
          />
          <button
            type="button"
            disabled={!form.name.trim()}
            onClick={() => setStep(2)}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3 text-white disabled:opacity-50"
          >
            <BiText k="common.next" layout="inline" enClassName="text-xs text-green-100" />
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Step 2: Type */}
      {step === 2 && (
        <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
          <BiText k="labour.stepType" hiClassName="text-lg font-extrabold" />
          <div className="grid grid-cols-2 gap-2.5">
            {LABOUR_TYPES.map((lt) => (
              <button
                key={lt}
                type="button"
                onClick={() => setForm({ ...form, labourType: lt })}
                className={`min-h-[56px] rounded-xl border-2 p-3 text-left ${
                  form.labourType === lt
                    ? 'border-green-700 bg-green-50 text-green-900'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <BiText k={`labour.types.${lt}`} hiClassName="text-sm font-extrabold" enClassName="text-[11px]" />
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300"
            >
              <ArrowLeft className="h-5 w-5" />
              <BiText k="common.back" layout="inline" />
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl bg-green-700 text-white"
            >
              <BiText k="common.next" layout="inline" enClassName="text-xs text-green-100" />
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Wage Type + Rate + Opening Balance */}
      {step === 3 && (
        <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
          <BiText k="labour.stepWage" hiClassName="text-lg font-extrabold" />
          <div className="grid grid-cols-3 gap-2">
            {WAGE_TYPES.map((wt) => (
              <button
                key={wt}
                type="button"
                onClick={() => setForm({ ...form, wageType: wt })}
                className={`min-h-[52px] rounded-xl border-2 p-2 text-center ${
                  form.wageType === wt
                    ? 'border-green-700 bg-green-50 text-green-900'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <BiText k={`labour.wageTypes.${wt}`} hiClassName="text-xs font-extrabold" enClassName="text-[10px]" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setActiveAmountField('rateRupees')}
            className={`flex w-full items-center justify-between rounded-xl border-2 p-3 ${
              activeAmountField === 'rateRupees' ? 'border-green-700 bg-green-50' : 'border-slate-300'
            }`}
          >
            <BiText k="labour.rateRupees" layout="inline" />
            <span className="text-2xl font-black">₹ {form.rateRupees || '0'}</span>
          </button>

          {!isEdit && (
            <button
              type="button"
              onClick={() => setActiveAmountField('openingRupees')}
              className={`flex w-full items-center justify-between rounded-xl border-2 p-3 ${
                activeAmountField === 'openingRupees' ? 'border-green-700 bg-green-50' : 'border-slate-300'
              }`}
            >
              <BiText k="labour.openingBalanceRupees" layout="inline" />
              <span className="text-2xl font-black">₹ {form.openingRupees || '0'}</span>
            </button>
          )}

          <NumericKeypad
            value={form[activeAmountField]}
            onChange={(val) => setForm({ ...form, [activeAmountField]: val })}
          />

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300"
            >
              <ArrowLeft className="h-5 w-5" />
              <BiText k="common.back" layout="inline" />
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl bg-green-700 text-white"
            >
              <BiText k="common.next" layout="inline" enClassName="text-xs text-green-100" />
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Optional Mobile, Village, Agent */}
      {step === 4 && (
        <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
          <BiText k="labour.stepDetails" hiClassName="text-lg font-extrabold" />
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={form.mobile}
            onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, '') })}
            placeholder={t('auth.mobilePlaceholder')}
            className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-lg font-bold"
          />
          <input
            type="text"
            value={form.village}
            onChange={(e) => setForm({ ...form, village: e.target.value })}
            placeholder={t('labour.village')}
            className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base"
          />

          {form.labourType !== 'jamadar' && (
            <div>
              <label className="mb-1 block">
                <BiText k="labour.agent" layout="inline" />
              </label>
              <select
                value={form.agentId}
                onChange={(e) => setForm({ ...form, agentId: e.target.value })}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-semibold"
              >
                <option value="">{t('labour.noAgent')}</option>
                {jamadars.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300"
            >
              <ArrowLeft className="h-5 w-5" />
              <BiText k="common.back" layout="inline" />
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSave}
              className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl bg-green-700 text-white disabled:opacity-50"
            >
              <Check className="h-5 w-5" />
              <BiText k="common.save" layout="inline" enClassName="text-xs text-green-100" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
