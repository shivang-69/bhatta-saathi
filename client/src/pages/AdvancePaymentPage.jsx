import { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Banknote, Smartphone, Landmark, MoreHorizontal } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';

const MODES = [
  { value: 'cash', icon: Banknote },
  { value: 'upi', icon: Smartphone },
  { value: 'bank', icon: Landmark },
  { value: 'other', icon: MoreHorizontal },
];

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function AdvancePaymentPage({ kind }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const paymentType = searchParams.get('type') === 'advance_return' ? 'advance_return' : 'wage_payment';
  const isAdvance = kind === 'advance';

  const { t } = useTranslation();
  const navigate = useNavigate();

  const [labour, setLabour] = useState(null);
  const [advanceLimitPaise, setAdvanceLimitPaise] = useState(null);
  const [rupees, setRupees] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [mode, setMode] = useState('cash');
  const [note, setNote] = useState('');
  const [clientRequestId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  );

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/labour/${id}`)
      .then((d) => setLabour(d.labour))
      .catch((err) => setError(err.message));

    apiRequest('/kiln')
      .then((d) => setAdvanceLimitPaise(d.kiln?.settings?.advanceLimitPaise ?? null))
      .catch(() => {});
  }, [id]);

  let amountPaise = 0;
  try {
    amountPaise = rupees ? rupeesToPaise(rupees) : 0;
  } catch {
    amountPaise = 0;
  }

  const exceedsLimit =
    isAdvance &&
    advanceLimitPaise !== null &&
    labour &&
    (labour.balancePaise || 0) + amountPaise > advanceLimitPaise;

  const titleKey = isAdvance
    ? 'labour.giveAdvance'
    : paymentType === 'advance_return'
    ? 'labour.advanceReturn'
    : 'labour.wagePayment';

  const summaryHi = isAdvance
    ? `${labour?.name || ''} को ${formatRupees(amountPaise)} पेशगी`
    : paymentType === 'advance_return'
    ? `${labour?.name || ''} से ${formatRupees(amountPaise)} अग्रिम वापसी`
    : `${labour?.name || ''} को ${formatRupees(amountPaise)} मज़दूरी भुगतान`;

  const summaryEn = isAdvance
    ? `Advance ${formatRupees(amountPaise)} to ${labour?.name || ''}`
    : paymentType === 'advance_return'
    ? `Advance return ${formatRupees(amountPaise)} from ${labour?.name || ''}`
    : `Wage payment ${formatRupees(amountPaise)} to ${labour?.name || ''}`;

  const handleConfirmSave = async () => {
    setError('');
    setSubmitting(true);
    try {
      if (isAdvance) {
        await apiRequest('/advances', {
          method: 'POST',
          body: JSON.stringify({
            labourId: id,
            amountPaise,
            entryDate,
            mode,
            note,
            clientRequestId,
          }),
        });
      } else {
        await apiRequest('/labour-payments', {
          method: 'POST',
          body: JSON.stringify({
            labourId: id,
            type: paymentType,
            amountPaise,
            entryDate,
            mode,
            note,
            clientRequestId,
          }),
        });
      }
      navigate(`/labour/${id}`, { replace: true });
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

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
        <div>
          <BiText k={titleKey} hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
          {labour?.name && <p className="text-sm font-bold text-green-800">{labour.name}</p>}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Amount display + Keypad */}
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between rounded-xl border-2 border-green-700 bg-green-50 px-4 py-3">
          <BiText k="labour.amountRupees" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-green-950">
            ₹ {rupees || '0'}
          </span>
        </div>
        <NumericKeypad value={rupees} onChange={setRupees} />
      </div>

      {/* Mode Icon Buttons */}
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
        <BiText k="labour.mode" layout="inline" />
        <div className="grid grid-cols-4 gap-2">
          {MODES.map(({ value, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 ${
                mode === value
                  ? 'border-green-700 bg-green-50 text-green-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Icon className="h-5 w-5" />
              <BiText k={`labour.modes.${value}`} layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[9px]" />
            </button>
          ))}
        </div>
      </div>

      {/* Date & Note */}
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div>
          <label className="mb-1 block">
            <BiText k="labour.date" layout="inline" />
          </label>
          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base font-bold"
          />
        </div>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('labour.note')}
          className="w-full rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base"
        />
      </div>

      <button
        type="button"
        disabled={amountPaise <= 0}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white shadow disabled:opacity-50"
      >
        <BiText k="common.next" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-xs text-green-100" />
      </button>

      <ConfirmActionModal
        open={confirmOpen}
        summaryHi={summaryHi}
        summaryEn={summaryEn}
        warning={exceedsLimit}
        submitting={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSave}
      />
    </section>
  );
}
