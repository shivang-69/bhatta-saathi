import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarDays,
  Disc,
  FileText,
  Layers,
  MapPin,
  Percent,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import nikashiKharabaBg from '../assets/kiln-kharaba-bg.jpg';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatBasisPoints(bp) {
  const whole = Math.floor((bp || 0) / 100);
  const rem = (bp || 0) % 100;
  return `${whole}.${String(rem).padStart(2, '0')}%`;
}

export default function NikashiKharabaReportsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('daily');
  const [date, setDate] = useState(getTodayIST);
  const [fromDate, setFromDate] = useState(getTodayIST);
  const [toDate, setToDate] = useState(getTodayIST);

  const [dailyData, setDailyData] = useState(null);
  const [gradeData, setGradeData] = useState(null);
  const [kharabaRows, setKharabaRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'daily') {
        setDailyData(await apiRequest(`/reports/nikashi/daily?date=${date}`));
      } else if (tab === 'grades') {
        setGradeData(await apiRequest(`/reports/nikashi/grade-percentage?from=${fromDate}&to=${toDate}`));
      } else {
        const d = await apiRequest(`/reports/kharaba/summary?from=${fromDate}&to=${toDate}`);
        setKharabaRows(d.rows || []);
      }
    } catch (err) {
      setDailyData(null);
      setGradeData(null);
      setKharabaRows([]);
      setError(err?.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [tab, date, fromDate, toDate, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const renderPanel = (titleKey, rows, labelFn, IconComponent) => (
    <div className="flex flex-col rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <IconComponent className="h-4 w-4 text-[#17633D]" />
        <BiText
          k={titleKey}
          layout="inline"
          hiClassName="text-sm font-bold text-[#243129]"
          enClassName="text-xs font-semibold text-[#68736C]"
        />
      </div>
      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
            <FileText className="h-5 w-5" />
          </div>
          <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
        </div>
      ) : (
        <div className="divide-y divide-[#E5EAE6]">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm font-bold text-[#243129]">{labelFn(r)}</span>
              <div className="text-right">
                <p className="text-sm font-extrabold tabular-nums text-[#17633D]">
                  {formatIndianNumber(r.totalBricks)}
                </p>
                <p className="text-xs font-semibold tabular-nums text-[#68736C]">
                  {formatRupees(r.totalWagePaise)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const totalKharabaBricks = kharabaRows.reduce((sum, r) => sum + (r.totalBricks || 0), 0);

  return (
    <section className="space-y-4">
      <header
        data-testid="nikashi-kharaba-reports-hero-banner"
        className="relative flex min-h-[150px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-[#17633D] bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${nikashiKharabaBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/75 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF6EC] text-[#A7472D] shadow-sm">
            <Boxes className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="nikashi.reportsTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      {/* Three Tabs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {[
          { key: 'daily', label: 'pather.dailyReport', icon: BarChart3 },
          { key: 'grades', label: 'nikashi.gradePercentage', icon: Percent },
          { key: 'kharaba', label: 'kharaba.summaryTitle', icon: AlertTriangle },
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
              enClassName="text-[11px] opacity-85"
            />
          </button>
        ))}
      </div>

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

      {tab === 'daily' ? (
        <div className="space-y-4">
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

          {loading ? (
            <div className="space-y-4" aria-busy="true">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="h-24 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
                <div className="h-24 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
              </div>
              <BiText k="common.loading" className="items-center text-center text-[#68736C]" />
            </div>
          ) : (
            <>
              {/* KPI Summary Cards */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex items-center justify-between rounded-2xl border border-green-200 bg-green-50/70 p-5 shadow-sm">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#17633D] text-white shadow-sm">
                      <Boxes className="h-5 w-5" />
                    </div>
                    <BiText
                      k="pather.runningTotal"
                      layout="inline"
                      hiClassName="text-sm font-bold text-[#104A31]"
                      enClassName="text-xs font-semibold text-[#17633D]/80"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-extrabold tabular-nums text-[#104A31]">
                      {formatIndianNumber(dailyData?.summary?.totalBricks || 0)}
                    </div>
                    <BiText
                      k="pather.bricksUnit"
                      layout="inline"
                      hiClassName="text-[11px] font-semibold text-[#17633D]"
                      enClassName="text-[11px] text-[#17633D]/80"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-amber-200/80 bg-[#FFF9ED] p-5 shadow-sm">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#A7472D] text-white shadow-sm">
                      <Wallet className="h-5 w-5" />
                    </div>
                    <BiText
                      k="pather.wage"
                      layout="inline"
                      hiClassName="text-sm font-bold text-[#243129]"
                      enClassName="text-xs font-semibold text-[#68736C]"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-extrabold tabular-nums text-[#243129]">
                      {formatRupees(dailyData?.summary?.totalWagePaise || 0)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Breakdown Panels */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {renderPanel('nikashi.byGrade', dailyData?.byGrade || [], (r) => `${r.nameHi || ''} / ${r.nameEn || ''}`, Layers)}
                {renderPanel('kachi.byGher', dailyData?.byGher || [], (r) => r.name || '—', MapPin)}
                {renderPanel('nikashi.byChakka', dailyData?.byChakka || [], (r) => r.name || '—', Disc)}
                {renderPanel('pather.byLabour', dailyData?.byLabour || [], (r) => r.name || '—', Users)}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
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

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-32 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
              <BiText k="common.loading" className="items-center text-center text-[#68736C]" />
            </div>
          ) : tab === 'grades' ? (
            <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Percent className="h-4 w-4 text-[#17633D]" />
                <BiText
                  k="nikashi.gradePercentage"
                  layout="inline"
                  hiClassName="text-sm font-bold text-[#243129]"
                  enClassName="text-xs font-semibold text-[#68736C]"
                />
              </div>
              {!gradeData?.grades?.length ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                    <FileText className="h-5 w-5" />
                  </div>
                  <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
                </div>
              ) : (
                <div className="space-y-3">
                  {gradeData.grades.map((g) => (
                    <div key={g.productItemId} className="rounded-xl border border-[#E5EAE6] bg-[#F5F7F5]/50 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#243129]">{g.nameHi}</p>
                          <p className="text-xs text-[#68736C]">{g.nameEn}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-base font-extrabold tabular-nums text-[#17633D]">
                            {formatBasisPoints(g.basisPoints)}
                          </p>
                          <p className="text-xs font-semibold tabular-nums text-[#68736C]">
                            {formatIndianNumber(g.totalBricks)}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5EAE6]">
                        <div
                          className="h-full rounded-full bg-[#17633D]"
                          style={{ width: `${Math.min(100, (g.basisPoints || 0) / 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-[#BD4545]/30 bg-[#FFF1F1] p-5 shadow-sm">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#BD4545] text-white shadow-sm">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <BiText
                    k="kharaba.summaryTitle"
                    layout="inline"
                    hiClassName="text-sm font-bold text-[#BD4545]"
                    enClassName="text-xs font-semibold text-[#BD4545]/80"
                  />
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold tabular-nums text-[#BD4545]">
                    {formatIndianNumber(totalKharabaBricks)}
                  </div>
                  <BiText
                    k="pather.bricksUnit"
                    layout="inline"
                    hiClassName="text-[11px] font-semibold text-[#BD4545]"
                    enClassName="text-[11px] text-[#BD4545]/80"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
                {!kharabaRows.length ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                      <FileText className="h-5 w-5" />
                    </div>
                    <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5EAE6]">
                    {kharabaRows.map((r, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 py-3">
                        <div>
                          <p className="text-sm font-bold text-[#243129]">
                            {r.nameHi} / {r.nameEn}
                          </p>
                          <p className="text-xs font-medium text-[#68736C]">
                            {t(`kharaba.stages.${r.stage}`)} • {t(`kharaba.reasons.${r.reason}`)}
                          </p>
                        </div>
                        <p className="text-sm font-extrabold tabular-nums text-[#BD4545]">
                          {formatIndianNumber(r.totalBricks)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
