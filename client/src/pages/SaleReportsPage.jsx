import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShoppingCart, Wallet } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function SaleReportsPage() {
  const [tab, setTab] = useState('daily');
  const [date, setDate] = useState(getTodayIST);
  const [dailyData, setDailyData] = useState(null);
  const [outstandingData, setOutstandingData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'daily') {
        setDailyData(await apiRequest(`/reports/sales/daily?date=${date}`));
      } else {
        setOutstandingData(await apiRequest('/reports/parties/outstanding'));
      }
    } catch {
      setDailyData(null);
      setOutstandingData(null);
    } finally {
      setLoading(false);
    }
  }, [tab, date]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/sales"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="sales.reportsTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-600" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        {[
          { key: 'daily', label: 'sales.dailyReport' },
          { key: 'outstanding', label: 'parties.outstandingTitle' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[48px] rounded-xl border-2 px-2 py-2 ${
              tab === item.key ? 'border-green-800 bg-green-800 text-white' : 'border-slate-300 bg-white text-slate-900'
            }`}
          >
            <BiText
              k={item.label}
              layout="inline"
              hiClassName="text-base font-bold"
              enClassName={`text-[13px] ${tab === item.key ? 'text-green-100' : 'text-slate-600'}`}
            />
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-900"
        />
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : tab === 'daily' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <StatCard
              compact
              titleKey="sales.totalAmount"
              value={dailyData ? formatRupees(dailyData.totals?.totalPaise || 0) : '₹ 0'}
              icon={ShoppingCart}
              tone="green"
            />
            <StatCard
              compact
              titleKey="stock.quantity"
              value={dailyData ? formatIndianNumber(dailyData.totals?.totalQuantity || 0) : '0'}
              icon={ShoppingCart}
              tone="green"
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText k="parties.title" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px] text-slate-600" />
            {(dailyData?.byParty || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px]" />
            ) : (
              <div className="divide-y divide-slate-200">
                {dailyData.byParty.map((r) => (
                  <div key={r.partyId} className="flex items-center justify-between py-2.5">
                    <span className="text-base font-bold text-slate-900">{r.partyName}</span>
                    <span className="text-base font-black text-green-800">{formatRupees(r.totalPaise)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <StatCard
            compact
            titleKey="parties.pendingMoney"
            value={outstandingData ? formatRupees(outstandingData.totalOutstandingPaise || 0) : '₹ 0'}
            icon={Wallet}
            tone="red"
          />

          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            {(outstandingData?.parties || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px]" />
            ) : (
              <div className="divide-y divide-slate-200">
                {outstandingData.parties.map((p) => (
                  <Link
                    key={p.partyId}
                    to={`/parties/${p.partyId}`}
                    className="flex min-h-[48px] items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="text-base font-bold text-slate-900">{p.name}</p>
                      {p.mobile && <p className="text-[13px] font-semibold text-slate-600">{p.mobile}</p>}
                    </div>
                    <span className="text-base font-black text-red-700">{formatRupees(p.balancePaise)}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
