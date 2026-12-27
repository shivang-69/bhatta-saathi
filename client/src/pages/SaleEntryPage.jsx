import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { computePerThousandPaise, formatIndianNumber, formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import NumericKeypad from '../components/NumericKeypad';
import ConfirmActionModal from '../components/ConfirmActionModal';
import EmptyMasterHint from '../components/EmptyMasterHint';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function SaleEntryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [parties, setParties] = useState([]);
  const [items, setItems] = useState([]);
  const [chakkas, setChakkas] = useState([]);

  const [step, setStep] = useState(1);
  const [partyId, setPartyId] = useState(searchParams.get('partyId') || '');
  const [entryDate, setEntryDate] = useState(getTodayIST);

  // Current line builder
  const [productItemId, setProductItemId] = useState('');
  const [chakkaId, setChakkaId] = useState('');
  const [activeField, setActiveField] = useState('qty');
  const [qtyStr, setQtyStr] = useState('');
  const [rateRupeesStr, setRateRupeesStr] = useState('');
  const [lines, setLines] = useState([]);

  // Step 3 fields
  const [vehicleNo, setVehicleNo] = useState('');
  const [discountRupees, setDiscountRupees] = useState('');
  const [receivedRupees, setReceivedRupees] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedWarnings, setSavedWarnings] = useState([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const reqRef = useRef(null);

  useEffect(() => {
    Promise.all([
      apiRequest('/parties?isActive=true'),
      apiRequest('/product-items?isActive=true'),
      apiRequest('/chakkas?isActive=true'),
    ])
      .then(([pRes, iRes, cRes]) => {
        const pList = pRes.parties || [];
        const iList = iRes.items || [];
        setParties(pList);
        setItems(iList);
        setChakkas(cRes.chakkas || []);
        if (!partyId && pList.length > 0) {
          const cash = pList.find((p) => p.isCashCustomer) || pList[0];
          setPartyId(cash.id);
        }
        if (iList.length > 0) setProductItemId(iList[0].id);
      })
      .catch(() => {});
  }, [partyId]);

  const qtyNum = Number.parseInt(qtyStr, 10) || 0;
  let ratePaise = 0;
  try {
    ratePaise = rateRupeesStr ? rupeesToPaise(rateRupeesStr) : 0;
  } catch {
    ratePaise = 0;
  }

  const handleAddLine = () => {
    if (!productItemId || qtyNum <= 0 || ratePaise <= 0) return;
    const item = items.find((i) => i.id === productItemId);
    const chakka = chakkas.find((c) => c.id === chakkaId);
    const lineAmountPaise = computePerThousandPaise(qtyNum, ratePaise);
    setLines((prev) => [
      ...prev,
      {
        productItemId,
        itemNameHi: item?.nameHi || '',
        itemNameEn: item?.nameEn || '',
        chakkaId: chakkaId || null,
        chakkaName: chakka?.name || '',
        quantity: qtyNum,
        ratePerThousandPaise: ratePaise,
        lineAmountPaise,
      },
    ]);
    setQtyStr('');
    setRateRupeesStr('');
    setActiveField('qty');
  };

  let discountPaise = 0;
  let receivedNowPaise = 0;
  try {
    discountPaise = discountRupees ? rupeesToPaise(discountRupees) : 0;
  } catch {
    discountPaise = 0;
  }
  try {
    receivedNowPaise = receivedRupees ? rupeesToPaise(receivedRupees) : 0;
  } catch {
    receivedNowPaise = 0;
  }

  const grossTotalPaise = lines.reduce((s, l) => s + l.lineAmountPaise, 0);
  const totalPaise = Math.max(0, grossTotalPaise - discountPaise);
  const remainingPaise = Math.max(0, totalPaise - receivedNowPaise);
  const selectedParty = parties.find((p) => p.id === partyId);

  const handleConfirmSave = async () => {
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        entryDate,
        partyId,
        vehicleNo: vehicleNo.trim(),
        lines: lines.map((l) => ({
          productItemId: l.productItemId,
          chakkaId: l.chakkaId,
          quantity: l.quantity,
          ratePerThousandPaise: l.ratePerThousandPaise,
        })),
        discountPaise,
        receivedNowPaise,
      };
      const sig = JSON.stringify(payload);
      if (!reqRef.current || reqRef.current.sig !== sig) {
        reqRef.current = { sig, id: makeUuid() };
      }

      const data = await apiRequest('/sales', {
        method: 'POST',
        body: JSON.stringify({ ...payload, clientRequestId: reqRef.current.id }),
      });

      const allWarnings = [...(data.warnings || []), ...(data.stockWarnings || [])];
      setSavedWarnings(allWarnings);
      setConfirmOpen(false);
      setSaved(true);
      if (allWarnings.length === 0) {
        setTimeout(() => navigate('/sales'), 1000);
      }
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (saved) {
    return (
      <section className="space-y-4">
        <div className="rounded-2xl border-2 border-green-700 bg-green-50 p-6 text-center">
          <BiText k="sales.savedSuccess" hiClassName="text-xl font-extrabold text-green-900" enClassName="text-sm font-bold text-green-800" />
        </div>
        {savedWarnings.length > 0 && (
          <div className="space-y-2 rounded-2xl border-2 border-amber-500 bg-amber-50 p-4">
            {savedWarnings.map((w, i) => (
              <p key={i} className="text-base font-bold text-amber-950">
                {w.code}
              </p>
            ))}
            <button
              type="button"
              onClick={() => navigate('/sales')}
              className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-green-800 px-4 py-2 text-base font-bold text-white"
            >
              {t('sales.listTitle')}
            </button>
          </div>
        )}
      </section>
    );
  }

  const summaryHi = `${selectedParty?.name || ''} · ${lines.length} आइटम · कुल ${formatRupees(totalPaise)} · मिला ${formatRupees(receivedNowPaise)} · बाकी ${formatRupees(remainingPaise)}`;
  const summaryEn = `${selectedParty?.name || ''} · ${lines.length} items · Total ${formatRupees(totalPaise)} · Received ${formatRupees(receivedNowPaise)} · Due ${formatRupees(remainingPaise)}`;

  return (
    <section className="space-y-4" data-unsaved={lines.length > 0 ? 'true' : 'false'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales')}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <BiText k="sales.newTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-600" />
        </div>
        <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-sm font-bold text-slate-800">
          {step} / 3
        </span>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
          <BiText k="sales.selectParty" hiClassName="text-base font-extrabold text-slate-900" enClassName="text-[13px] text-slate-600" />
          {parties.length === 0 ? (
            <EmptyMasterHint titleKey="parties.title" descriptionKey="emptyState.masterSetupDesc" addTo="/parties" />
          ) : (
            <div className="space-y-2">
              {parties.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPartyId(p.id)}
                  className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border-2 px-3 py-2 text-left ${
                    partyId === p.id ? 'border-green-800 bg-green-50 text-green-950' : 'border-slate-200 text-slate-900'
                  }`}
                >
                  <span className="text-base font-bold">{p.name}</span>
                  {p.mobile && <span className="text-[13px] font-semibold text-slate-600">{p.mobile}</span>}
                </button>
              ))}
            </div>
          )}
          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />
          <button
            type="button"
            disabled={!partyId}
            onClick={() => setStep(2)}
            className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-green-800 px-4 py-2 text-white shadow disabled:opacity-50"
          >
            <BiText k="sales.next" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px] text-green-50" />
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveField('qty')}
                className={`min-h-[54px] rounded-xl border-2 px-3 py-2 text-left ${
                  activeField === 'qty' ? 'border-green-800 bg-green-50' : 'border-slate-200'
                }`}
              >
                <BiText k="stock.quantity" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                <p className="text-xl font-black text-slate-900">{qtyStr || '0'}</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveField('rate')}
                className={`min-h-[54px] rounded-xl border-2 px-3 py-2 text-left ${
                  activeField === 'rate' ? 'border-green-800 bg-green-50' : 'border-slate-200'
                }`}
              >
                <BiText k="sales.ratePerThousand" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                <p className="text-xl font-black text-slate-900">₹ {rateRupeesStr || '0'}</p>
              </button>
            </div>

            <NumericKeypad
              value={activeField === 'qty' ? qtyStr : rateRupeesStr}
              onChange={(val) => (activeField === 'qty' ? setQtyStr(val) : setRateRupeesStr(val))}
              allowDecimal={activeField === 'rate'}
            />

            <button
              type="button"
              disabled={!productItemId || qtyNum <= 0 || ratePaise <= 0}
              onClick={handleAddLine}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-green-800 bg-green-50 px-4 py-2 text-green-950 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <BiText k="sales.addItem" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px]" />
            </button>
          </div>

          {lines.length > 0 && (
            <div className="space-y-2 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
              {lines.map((l, idx) => (
                <div key={idx} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {l.itemNameHi} ({formatIndianNumber(l.quantity)})
                    </p>
                    <p className="text-[13px] font-semibold text-slate-600">
                      {formatRupees(l.lineAmountPaise)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex min-h-[48px] min-w-[48px] items-center justify-center text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between pt-1 text-lg font-black text-green-900">
                <BiText k="sales.totalAmount" layout="inline" />
                <span>{formatRupees(grossTotalPaise)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[52px] rounded-xl border-2 border-slate-300 bg-white px-4 py-2"
            >
              <BiText k="sales.back" layout="inline" hiClassName="text-base font-bold" />
            </button>
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => setStep(3)}
              className="min-h-[52px] rounded-xl bg-green-800 px-4 py-2 text-white shadow disabled:opacity-50"
            >
              <BiText k="sales.next" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px] text-green-50" />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
          <input
            type="text"
            value={vehicleNo}
            onChange={(e) => setVehicleNo(e.target.value)}
            placeholder={t('sales.vehicleNo')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <input
            type="text"
            inputMode="decimal"
            value={discountRupees}
            onChange={(e) => setDiscountRupees(e.target.value)}
            placeholder={t('sales.discount')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />
          <input
            type="text"
            inputMode="decimal"
            value={receivedRupees}
            onChange={(e) => setReceivedRupees(e.target.value)}
            placeholder={t('sales.receivedNow')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />

          <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-base font-bold text-slate-900">
            <div className="flex justify-between">
              <BiText k="sales.totalAmount" layout="inline" />
              <span>{formatRupees(totalPaise)}</span>
            </div>
            <div className="flex justify-between text-red-700">
              <BiText k="sales.remainingDue" layout="inline" />
              <span>{formatRupees(remainingPaise)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[52px] rounded-xl border-2 border-slate-300 bg-white px-4 py-2"
            >
              <BiText k="sales.back" layout="inline" hiClassName="text-base font-bold" />
            </button>
            <button
              type="button"
              disabled={discountPaise > grossTotalPaise || receivedNowPaise > totalPaise || submitting}
              onClick={() => setConfirmOpen(true)}
              className="min-h-[52px] rounded-xl bg-green-800 px-4 py-2 text-white shadow disabled:opacity-50"
            >
              <BiText k="common.save" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px] text-green-50" />
            </button>
          </div>
        </div>
      )}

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
