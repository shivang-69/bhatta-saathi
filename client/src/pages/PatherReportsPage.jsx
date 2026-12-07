import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Flame, Wallet } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function PatherReportsPage() {
  const [tab, setTab] = useState('daily');
  const [date, setDate] = useState(getTodayIST);
  const [fromDate, setFromDate] = useState(getTodayIST);
  const [toDate, setToDate] = useState(getTodayIST);

  const [dailyData, setDailyData] = useState(null);
  const [rangeRows, setRangeRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/reports/pather/daily?date=${date}`);
      setDailyData(data);
    } catch {
      setDailyData(null);
    } finally {
      setLoading(false);
    }
  }, [date]);

  const loadRange = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/reports/pather/by-labour?from=${fromDate}&to=${toDate}`);
      setRangeRows(data.rows || []);
    } catch {
      setRangeRows([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    if (tab === 'daily') loadDaily();
    else loadRange();
  }, [tab, loadDaily, loadRange]);

  const renderTable = (titleKey, rows, labelFn) => (
    <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
      <BiText k={titleKey} layout="inline" hiClassName="text-base font-extrabold" />
      {rows.length === 0 ? (
        <div className="py-2">
          <BiText k="common.noEntries" className="text-slate-500" />
        </div>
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
          to="/pather"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="pather.reportsTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-500"
        />
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`min-h-[48px] rounded-xl border-2 px-3 py-2 ${
            tab === 'daily'
              ? 'border-green-700 bg-green-700 text-white'
              : 'border-slate-300 bg-white text-slate-800'
          }`}
        >
          <BiText k="pather.dailyReport" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] opacity-80" />
        </button>
        <button
          type="button"
          onClick={() => setTab('byLabour')}
          className={`min-h-[48px] rounded-xl border-2 px-3 py-2 ${
            tab === 'byLabour'
              ? 'border-green-700 bg-green-700 text-white'
              : 'border-slate-300 bg-white text-slate-800'
          }`}
        >
          <BiText k="pather.byLabourReport" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[11px] opacity-80" />
        </button>
      </div>

      {tab === 'daily' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
            <label className="mb-1 block">
              <BiText k="labour.date" layout="inline" />
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
            />
          </div>

          {loading ? (
            <div className="py-8 text-center">
              <BiText k="common.loading" className="items-center" />
            </div>
          ) : (
            <>
              {/* Cards first */}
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

              {/* Tables second */}
              {renderTable('pather.byLocation', dailyData?.byLocation || [], (r) => r.name || '—')}
              {renderTable('pather.byItem', dailyData?.byItem || [], (r) => `${r.nameHi || ''} / ${r.nameEn || ''}`)}
              {renderTable('pather.byJamadar', dailyData?.byAgent || [], (r) => r.name || '—')}
              {renderTable('pather.byLabour', dailyData?.byLabour || [], (r) => r.name || '—')}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
            <div>
              <label className="mb-1 block">
                <BiText k="pather.fromDate" layout="inline" hiClassName="text-xs font-bold" />
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-2.5 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block">
                <BiText k="pather.toDate" layout="inline" hiClassName="text-xs font-bold" />
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-2.5 py-2 text-sm font-bold"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-8 text-center">
              <BiText k="common.loading" className="items-center" />
            </div>
          ) : (
            renderTable('pather.byLabour', rangeRows, (r) => r.name || '—')
          )}
        </div>
      )}
    </section>
  );
}
