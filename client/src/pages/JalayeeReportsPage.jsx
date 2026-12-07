import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatMilli(milli) {
  const whole = Math.floor((milli || 0) / 1000);
  const rem = (milli || 0) % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
}

export default function JalayeeReportsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('daily');
  const [date, setDate] = useState(getTodayIST);
  const [fromDate, setFromDate] = useState(getTodayIST);
  const [toDate, setToDate] = useState(getTodayIST);

  const [dailyData, setDailyData] = useState(null);
  const [fuelSummaryRows, setFuelSummaryRows] = useState([]);
  const [perThousandRows, setPerThousandRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'daily') {
        setDailyData(await apiRequest(`/reports/jalayee/daily?date=${date}`));
      } else if (tab === 'fuelSummary') {
        const d = await apiRequest(`/reports/jalayee/fuel-summary?from=${fromDate}&to=${toDate}`);
        setFuelSummaryRows(d.rows || []);
      } else {
        const d = await apiRequest(`/reports/jalayee/fuel-per-thousand?from=${fromDate}&to=${toDate}`);
        setPerThousandRows(d.rows || []);
      }
    } catch (err) {
      setDailyData(null);
      setFuelSummaryRows([]);
      setPerThousandRows([]);
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [tab, date, fromDate, toDate, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/jalayee"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="jalayee.reportsTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { key: 'daily', label: 'jalayee.dailyReport' },
          { key: 'fuelSummary', label: 'jalayee.fuelSummary' },
          { key: 'fuelPerThousand', label: 'jalayee.fuelPerThousand' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
              tab === item.key ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 bg-white text-slate-900'
            }`}
          >
            <BiText
              k={item.label}
              hiClassName="text-base font-bold leading-tight"
              enClassName={`text-[13px] font-semibold leading-tight ${tab === item.key ? 'text-green-100' : 'text-slate-600'}`}
            />
          </button>
        ))}
      </div>

      {tab === 'daily' ? (
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
        />
      ) : (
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
      )}

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : tab === 'daily' ? (
        <div className="space-y-4">
          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText
              k="pather.location"
              layout="inline"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-600"
            />
            {(dailyData?.byGher || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {(dailyData?.byGher || []).map((r, i) => (
                  <div key={`${r.gherId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between py-2.5">
                    <span className="text-base font-bold text-slate-900">{r.gherName}</span>
                    <div className="text-right">
                      <p className="text-base font-black text-green-800">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                      </p>
                      <p className="text-[13px] font-bold text-slate-600">{formatRupees(r.totalCostPaise)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText
              k="jalayee.fuelType"
              layout="inline"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-600"
            />
            {(dailyData?.byFuel || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {(dailyData?.byFuel || []).map((r, i) => (
                  <div key={`${r.fuelTypeId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="text-base font-bold text-slate-900">{r.nameHi}</p>
                      <p className="text-[13px] font-semibold text-slate-600">{r.nameEn}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-black text-green-800">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                      </p>
                      <p className="text-[13px] font-bold text-slate-600">{formatRupees(r.totalCostPaise)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'fuelSummary' ? (
        <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
          {fuelSummaryRows.length === 0 ? (
            <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
          ) : (
            <div className="divide-y divide-slate-200">
              {fuelSummaryRows.map((r, i) => (
                <div key={`${r.fuelTypeId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-base font-bold text-slate-900">{r.nameHi}</p>
                    <p className="text-[13px] font-semibold text-slate-600">{r.nameEn}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-black text-green-800">
                      {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                    </p>
                    <p className="text-[13px] font-bold text-slate-600">{formatRupees(r.totalCostPaise)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5">
            <BiText
              k="jalayee.wholeCycleNote"
              hiClassName="text-base font-bold text-amber-950"
              enClassName="text-[13px] font-semibold text-amber-900"
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            {perThousandRows.length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {perThousandRows.map((r, i) => (
                  <div key={`${r.gherId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-base font-bold text-slate-900">{r.gherName}</p>
                      <p className="text-[13px] font-semibold text-slate-600">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)} · {formatIndianNumber(r.bricksLoaded)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-black text-green-800">
                        {r.fuelQuantityMilliPerThousandBricks === null || r.fuelQuantityMilliPerThousandBricks === undefined
                          ? '—'
                          : `${formatMilli(r.fuelQuantityMilliPerThousandBricks)} ${t(`jalayee.units.${r.fuelUnit}`)}`}
                      </p>
                      <BiText
                        k="jalayee.perThousand"
                        hiClassName="text-xs font-bold text-slate-700"
                        enClassName="text-[11px] font-semibold text-slate-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
