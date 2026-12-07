import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Flame, Wallet } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatMilli(milli) {
  const whole = Math.floor((milli || 0) / 1000);
  const rem = (milli || 0) % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
}

export default function KachiMittiReportsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('kachiDaily');
  const [date, setDate] = useState(getTodayIST);
  const [fromDate, setFromDate] = useState(getTodayIST);
  const [toDate, setToDate] = useState(getTodayIST);

  const [dailyData, setDailyData] = useState(null);
  const [mittiRows, setMittiRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'kachiDaily') {
        const d = await apiRequest(`/reports/kachi-bharayee/daily?date=${date}`);
        setDailyData(d);
      } else {
        const d = await apiRequest(`/reports/mitti/summary?from=${fromDate}&to=${toDate}`);
        setMittiRows(d.rows || []);
      }
    } catch {
      setDailyData(null);
      setMittiRows([]);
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
          to="/kachi"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="kachi.reportsTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setTab('kachiDaily')}
          className={`min-h-[48px] rounded-xl border-2 px-3 py-2 ${
            tab === 'kachiDaily' ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 bg-white'
          }`}
        >
          <BiText k="pather.dailyReport" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] opacity-80" />
        </button>
        <button
          type="button"
          onClick={() => setTab('mittiSummary')}
          className={`min-h-[48px] rounded-xl border-2 px-3 py-2 ${
            tab === 'mittiSummary' ? 'border-green-700 bg-green-700 text-white' : 'border-slate-300 bg-white'
          }`}
        >
          <BiText k="mitti.summaryTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] opacity-80" />
        </button>
      </div>

      {tab === 'kachiDaily' ? (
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
                  icon={Flame}
                  tone="green"
                />
                <StatCard
                  titleKey="pather.wage"
                  value={formatRupees(dailyData?.summary?.totalWagePaise || 0)}
                  icon={Wallet}
                  tone="yellow"
                />
              </div>

              {renderTable('kachi.byGher', dailyData?.byGher || [], (r) => r.name || '—')}
              {renderTable('pather.byItem', dailyData?.byItem || [], (r) => `${r.nameHi || ''} / ${r.nameEn || ''}`)}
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
          ) : (
            <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
              {mittiRows.length === 0 ? (
                <BiText k="common.noEntries" className="text-slate-500" />
              ) : (
                <div className="divide-y divide-slate-200">
                  {mittiRows.map((r, i) => (
                    <div key={i} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-bold text-slate-900">{r.sourceName || '—'}</p>
                        <p className="text-xs text-slate-600">
                          {t(`mitti.materials.${r.materialType}`)} • {t(`mitti.units.${r.unit}`)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-green-800">
                          {formatMilli(r.totalQuantityMilli)} {t(`mitti.units.${r.unit}`)}
                        </p>
                        <p className="text-xs font-bold text-slate-600">{formatRupees(r.totalCostPaise)}</p>
                      </div>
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
