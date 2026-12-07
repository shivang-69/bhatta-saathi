import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Truck, Wallet } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'daily') {
        setDailyData(await apiRequest(`/reports/nikashi/daily?date=${date}`));
      } else if (tab === 'grades') {
        setGradeData(await apiRequest(`/reports/nikashi/grade-percentage?from=${fromDate}&to=${toDate}`));
      } else {
        const d = await apiRequest(`/reports/kharaba/summary?from=${fromDate}&to=${toDate}`);
        setKharabaRows(d.rows || []);
      }
    } catch {
      setDailyData(null);
      setGradeData(null);
      setKharabaRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, date, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const renderTable = (titleKey, rows, labelFn) => (
    <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
      <BiText k={titleKey} layout="inline" hiClassName="text-base font-extrabold" />
      {rows.length === 0 ? (
        <BiText k="common.noEntries" className="text-slate-500" />
      ) : (
        <div className="divide-y divide-slate-200">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center justify-between py-2.5">
              <span className="font-bold text-slate-900">{labelFn(r)}</span>
              <div className="text-right">
                <p className="font-black text-green-800">{formatIndianNumber(r.totalBricks)}</p>
                <p className="text-xs font-bold text-slate-600">{formatRupees(r.totalWagePaise)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/nikashi"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="nikashi.reportsTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { key: 'daily', label: 'pather.dailyReport' },
          { key: 'grades', label: 'nikashi.gradePercentage' },
          { key: 'kharaba', label: 'kharaba.summaryTitle' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
              tab === item.key ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 bg-white'
            }`}
          >
            <BiText k={item.label} hiClassName="text-xs font-bold" enClassName="text-[10px] opacity-80" />
          </button>
        ))}
      </div>

      {tab === 'daily' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
            />
          </div>

          {loading ? (
            <BiText k="common.loading" className="items-center" />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3">
                <StatCard
                  titleKey="pather.runningTotal"
                  value={formatIndianNumber(dailyData?.summary?.totalBricks || 0)}
                  icon={Truck}
                  tone="green"
                />
                <StatCard
                  titleKey="pather.wage"
                  value={formatRupees(dailyData?.summary?.totalWagePaise || 0)}
                  icon={Wallet}
                  tone="yellow"
                />
              </div>

              {renderTable('nikashi.byGrade', dailyData?.byGrade || [], (r) => `${r.nameHi || ''} / ${r.nameEn || ''}`)}
              {renderTable('kachi.byGher', dailyData?.byGher || [], (r) => r.name || '—')}
              {renderTable('nikashi.byChakka', dailyData?.byChakka || [], (r) => r.name || '—')}
              {renderTable('pather.byLabour', dailyData?.byLabour || [], (r) => r.name || '—')}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-2.5 py-2 text-sm font-bold"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-2.5 py-2 text-sm font-bold"
            />
          </div>

          {loading ? (
            <BiText k="common.loading" className="items-center" />
          ) : tab === 'grades' ? (
            <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
              {!gradeData?.grades?.length ? (
                <BiText k="common.noEntries" className="text-slate-500" />
              ) : (
                <div className="divide-y divide-slate-200">
                  {gradeData.grades.map((g) => (
                    <div key={g.productItemId} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-bold text-slate-900">{g.nameHi}</p>
                        <p className="text-xs text-slate-500">{g.nameEn}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-green-800">{formatBasisPoints(g.basisPoints)}</p>
                        <p className="text-xs font-bold text-slate-600">{formatIndianNumber(g.totalBricks)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
              {!kharabaRows.length ? (
                <BiText k="common.noEntries" className="text-slate-500" />
              ) : (
                <div className="divide-y divide-slate-200">
                  {kharabaRows.map((r, i) => (
                    <div key={i} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-bold text-slate-900">{r.nameHi} / {r.nameEn}</p>
                        <p className="text-xs text-slate-600">
                          {t(`kharaba.stages.${r.stage}`)} • {t(`kharaba.reasons.${r.reason}`)}
                        </p>
                      </div>
                      <p className="font-black text-red-700">{formatIndianNumber(r.totalBricks)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
