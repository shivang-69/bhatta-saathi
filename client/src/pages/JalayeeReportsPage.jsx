import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarDays,
  FileText,
  Flame,
  Layers,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import jalayeeReportsBg from '../assets/kiln-jalai-bg.jpg';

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
      <header
        data-testid="jalayee-reports-hero-banner"
        className="relative flex min-h-[150px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-[#17633D] bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${jalayeeReportsBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/75 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF6EC] text-[#A7472D] shadow-sm">
            <Flame className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="jalayee.reportsTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      {/* Three Horizontal Tabs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {[
          { key: 'daily', label: 'jalayee.dailyReport', icon: Flame },
          { key: 'fuelSummary', label: 'jalayee.fuelSummary', icon: Layers },
          { key: 'fuelPerThousand', label: 'jalayee.fuelPerThousand', icon: BarChart3 },
        ].map(({ key, label, icon: TabIcon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 transition ${
              tab === key
                ? 'border-[#17633D] bg-[#17633D] text-white shadow-sm'
                : 'border-[#E5EAE6] bg-white text-[#243129] hover:bg-[#F5F7F5]'
            }`}
          >
            <TabIcon className="h-4 w-4 shrink-0" />
            <BiText
              k={label}
              layout="inline"
              hiClassName="text-xs font-bold sm:text-sm"
              enClassName={`text-[11px] font-semibold ${tab === key ? 'text-green-100' : 'text-[#68736C]'}`}
            />
          </button>
        ))}
      </div>

      {/* Date Filter */}
      {tab === 'daily' ? (
        <div className="rounded-2xl border border-[#E5EAE6] bg-white p-4 shadow-sm">
          <label className="mb-2 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#17633D]" />
            <BiText
              k="labour.date"
              layout="inline"
              hiClassName="text-sm font-bold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E5EAE6] bg-white p-4 shadow-sm sm:grid-cols-2">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-[#17633D]" />
              <BiText k="pather.fromDate" layout="inline" hiClassName="text-xs font-bold text-[#243129]" />
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3 py-2 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
            />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-[#17633D]" />
              <BiText k="pather.toDate" layout="inline" hiClassName="text-xs font-bold text-[#243129]" />
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3 py-2 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
            />
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <BiText k="common.retry" layout="inline" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-32 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
            <div className="h-32 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
          </div>
          <BiText k="common.loading" className="items-center text-center text-[#68736C]" />
        </div>
      ) : tab === 'daily' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex flex-col rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#17633D]" />
              <BiText
                k="pather.location"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
            </div>
            {(dailyData?.byGher || []).length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                  <MapPin className="h-5 w-5" />
                </div>
                <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAE6]">
                {(dailyData?.byGher || []).map((r, i) => (
                  <div key={`${r.gherId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-sm font-bold text-[#243129]">{r.gherName}</span>
                    <div className="text-right">
                      <p className="text-sm font-extrabold tabular-nums text-[#17633D]">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                      </p>
                      <p className="text-xs font-semibold tabular-nums text-[#68736C]">
                        {formatRupees(r.totalCostPaise)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Boxes className="h-4 w-4 text-[#17633D]" />
              <BiText
                k="jalayee.fuelType"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
            </div>
            {(dailyData?.byFuel || []).length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                  <Boxes className="h-5 w-5" />
                </div>
                <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAE6]">
                {(dailyData?.byFuel || []).map((r, i) => (
                  <div key={`${r.fuelTypeId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-bold text-[#243129]">{r.nameHi}</p>
                      <p className="text-xs font-medium text-[#68736C]">{r.nameEn}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold tabular-nums text-[#17633D]">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                      </p>
                      <p className="text-xs font-semibold tabular-nums text-[#68736C]">
                        {formatRupees(r.totalCostPaise)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'fuelSummary' ? (
        <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#17633D]" />
            <BiText
              k="jalayee.fuelSummary"
              layout="inline"
              hiClassName="text-sm font-bold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </div>
          {fuelSummaryRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                <FileText className="h-5 w-5" />
              </div>
              <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAE6]">
              {fuelSummaryRows.map((r, i) => (
                <div key={`${r.fuelTypeId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-bold text-[#243129]">{r.nameHi}</p>
                    <p className="text-xs font-medium text-[#68736C]">{r.nameEn}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold tabular-nums text-[#17633D]">
                      {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)}
                    </p>
                    <p className="text-xs font-semibold tabular-nums text-[#68736C]">
                      {formatRupees(r.totalCostPaise)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#D99832]/50 bg-amber-50 p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D99832]" />
            <BiText
              k="jalayee.wholeCycleNote"
              hiClassName="text-sm font-bold text-amber-950"
              enClassName="text-xs font-semibold text-amber-900"
            />
          </div>

          <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#17633D]" />
              <BiText
                k="jalayee.fuelPerThousand"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
            </div>
            {perThousandRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                  <FileText className="h-5 w-5" />
                </div>
                <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAE6]">
                {perThousandRows.map((r, i) => (
                  <div key={`${r.gherId}-${r.fuelUnit}-${i}`} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-bold text-[#243129]">{r.gherName}</p>
                      <p className="text-xs font-medium text-[#68736C]">
                        {formatMilli(r.totalFuelMilli)} {t(`jalayee.units.${r.fuelUnit}`)} · {formatIndianNumber(r.bricksLoaded)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold tabular-nums text-[#17633D]">
                        {r.fuelQuantityMilliPerThousandBricks === null || r.fuelQuantityMilliPerThousandBricks === undefined
                          ? '—'
                          : `${formatMilli(r.fuelQuantityMilliPerThousandBricks)} ${t(`jalayee.units.${r.fuelUnit}`)}`}
                      </p>
                      <BiText
                        k="jalayee.perThousand"
                        hiClassName="text-xs font-semibold text-[#68736C]"
                        enClassName="text-[11px] text-[#68736C]/80"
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
