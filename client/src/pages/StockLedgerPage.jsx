import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function StockLedgerPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();

  const [stockType, setStockType] = useState(searchParams.get('stockType') || 'kacha');
  const [items, setItems] = useState([]);
  const [chakkas, setChakkas] = useState([]);
  const [productItemId, setProductItemId] = useState(searchParams.get('productItemId') || '');
  const [chakkaId, setChakkaId] = useState(searchParams.get('chakkaId') || '');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(getTodayIST);

  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([apiRequest('/product-items'), apiRequest('/chakkas')])
      .then(([itRes, chRes]) => {
        const list = itRes.items || [];
        setItems(list);
        setChakkas(chRes.chakkas || []);
        if (!productItemId && list.length > 0) {
          setProductItemId(list[0].id);
        }
      })
      .catch(() => {});
  }, [productItemId]);

  const loadLedger = useCallback(async () => {
    if (!productItemId) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ stockType, productItemId });
      if (stockType === 'pakka' && chakkaId) qs.set('chakkaId', chakkaId);
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const data = await apiRequest(`/stock/ledger?${qs.toString()}`);
      setLedger(data);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [stockType, productItemId, chakkaId, fromDate, toDate, t]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/stock"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="stock.ledgerTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2">
          {['kacha', 'pakka'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStockType(st);
                if (st === 'kacha') setChakkaId('');
              }}
              className={`min-h-[48px] rounded-xl border-2 px-3 py-2 ${
                stockType === st
                  ? 'border-green-800 bg-green-800 text-white'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <BiText
                k={`stock.${st}`}
                layout="inline"
                hiClassName="text-base font-bold"
                enClassName={`text-[13px] ${stockType === st ? 'text-green-100' : 'text-slate-600'}`}
              />
            </button>
          ))}
        </div>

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

        {stockType === 'pakka' && (
          <select
            value={chakkaId}
            onChange={(e) => setChakkaId(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
          >
            <option value="">{t('common.all')}</option>
            <option value="null">{t('stock.noChakka')}</option>
            {chakkas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : ledger ? (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-base font-bold text-slate-800">
            <BiText k="stock.openingBalance" layout="inline" />
            <span>{formatIndianNumber(ledger.openingBalance)}</span>
          </div>

          {(ledger.movements || []).length === 0 ? (
            <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
          ) : (
            <div className="divide-y divide-slate-200">
              {ledger.movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {m.entryDate} · {t(`stock.${m.movementType}`)}
                    </p>
                    {m.reason && <p className="text-[13px] font-semibold text-slate-600">{m.reason}</p>}
                  </div>
                  <div className="text-right">
                    <p className={`text-base font-black ${m.quantity >= 0 ? 'text-green-800' : 'text-red-700'}`}>
                      {m.quantity > 0 ? `+${formatIndianNumber(m.quantity)}` : formatIndianNumber(m.quantity)}
                    </p>
                    <p
                      className={`text-[13px] font-bold ${
                        m.runningBalance < 0 ? 'text-red-700' : 'text-slate-600'
                      }`}
                    >
                      {formatIndianNumber(m.runningBalance)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
            <BiText k="stock.closingBalance" layout="inline" />
            <span className={ledger.closingBalance < 0 ? 'text-red-700' : 'text-green-800'}>
              {formatIndianNumber(ledger.closingBalance)}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
