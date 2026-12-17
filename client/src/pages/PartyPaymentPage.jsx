import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees, rupeesToPaise } from '../utils/money';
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

export default function PartyPaymentPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const requestedType = searchParams.get('type');
  const purchaseId = searchParams.get('purchaseId') || null;
  const isSupplierRequested =
    Boolean(purchaseId) ||
    requestedType === 'supplier_payment' ||
    requestedType === 'supplier_refund';

  const initialType = isSupplierRequested
    ? requestedType === 'supplier_refund'
      ? 'supplier_refund'
      : 'supplier_payment'
    : requestedType === 'refund'
      ? 'refund'
      : 'receipt';

  const [type, setType] = useState(initialType);
  const [party, setParty] = useState(null);
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState('cash');
  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [note, setNote] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const reqRef = useRef(null);

  useEffect(() => {
    apiRequest(`/parties/${id}`)
      .then((d) => {
        const loadedParty = d.party;
        setParty(loadedParty);
        if (!purchaseId && loadedParty?.partyType === 'supplier') {
          setType((prev) =>
            prev === 'supplier_payment' || prev === 'supplier_refund' ? prev : 'supplier_payment'
          );
        } else if (!purchaseId && loadedParty?.partyType === 'customer') {
          setType((prev) => (prev === 'receipt' || prev === 'refund' ? prev : 'receipt'));
        }
      })
      .catch(() => {});
  }, [id, purchaseId]);

  const isSupplierMode =
    Boolean(purchaseId) ||
    party?.partyType === 'supplier' ||
    (party?.partyType !== 'customer' && isSupplierRequested);

  const paymentOptions = isSupplierMode
    ? [
        { value: 'supplier_payment', key: 'supplierAccounting.supplierPayment' },
        { value: 'supplier_refund', key: 'supplierAccounting.supplierRefund' },
      ]
    : [
        { value: 'receipt', key: 'parties.receiveMoney' },
        { value: 'refund', key: 'parties.refundMoney' },
      ];

  const handleSelectType = (nextType) => {
    if (purchaseId && nextType !== 'supplier_payment' && nextType !== 'supplier_refund') {
      return;
    }
    setType(nextType);
  };

  let amountPaise = 0;
  try {
    amountPaise = amountRupees ? rupeesToPaise(amountRupees) : 0;
  } catch {
    amountPaise = 0;
  }

  const handleConfirm = async () => {
    if (purchaseId && type !== 'supplier_payment' && type !== 'supplier_refund') {
      setError(t('common.errorGeneric'));
      setConfirmOpen(false);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        partyId: id,
        type,
        amountPaise,
        mode,
        ...(purchaseId ? { purchaseId } : {}),
        note: note.trim(),
      };
      const sig = JSON.stringify(payload);
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      await apiRequest('/party-payments', {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });

      setConfirmOpen(false);
      setSaved(true);
      setTimeout(() => navigate(`/parties/${id}`), 1000);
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
        <BiText k="parties.paymentSaved" hiClassName="text-xl font-extrabold text-green-900" enClassName="text-sm font-bold text-green-800" />
      </section>
    );
  }

  const TITLE_KEYS = {
    receipt: 'parties.receiveMoney',
    refund: 'parties.refundMoney',
    supplier_payment: 'supplierAccounting.supplierPayment',
    supplier_refund: 'supplierAccounting.supplierRefund',
  };
  const titleKey = TITLE_KEYS[type] || 'parties.receiveMoney';
  const typeLabelHi = t(titleKey, { lng: 'hi' });
  const typeLabelEn = t(titleKey, { lng: 'en' });
  const summaryHi = `${typeLabelHi} · ${party?.name || ''} · ${formatRupees(amountPaise)} (${mode})`;
  const summaryEn = `${typeLabelEn} · ${party?.name || ''} · ${formatRupees(amountPaise)} (${mode})`;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(`/parties/${id}`)}
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <BiText k={titleKey} hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-600" />
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2">
          {paymentOptions.map(({ value, key }) => (
            <button
              key={value}
              type="button"
              onClick={() => handleSelectType(value)}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
                type === value ? 'border-green-800 bg-green-800 text-white' : 'border-slate-300 text-slate-900'
              }`}
            >
              <BiText
                k={key}
                layout="inline"
                hiClassName="text-base font-bold"
                enClassName={`text-[13px] ${type === value ? 'text-green-100' : 'text-slate-600'}`}
              />
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {['cash', 'upi', 'bank', 'other'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-1.5 uppercase ${
                mode === m ? 'border-amber-600 bg-amber-50 font-extrabold text-amber-950' : 'border-slate-200 font-semibold text-slate-800'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <input
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
        />

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('labour.note')}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
        />
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between rounded-xl border-2 border-green-700 bg-green-50 px-4 py-3">
          <BiText k="labour.amount" layout="inline" />
          <span className="text-3xl font-black tabular-nums text-green-950">
            ₹ {amountRupees || '0'}
          </span>
        </div>
        <NumericKeypad value={amountRupees} onChange={setAmountRupees} allowDecimal />
      </div>

      <button
        type="button"
        disabled={amountPaise <= 0 || submitting}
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
        onConfirm={handleConfirm}
      />
    </section>
  );
}
