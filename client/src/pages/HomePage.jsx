import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Truck, Wallet, AlertCircle, Plus, ClipboardList, Layers, Tractor } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

export default function HomePage() {
  const { activeRole } = useAuth() || {};
  const isMunshi = activeRole === 'munshi';

  const [todayBricks, setTodayBricks] = useState(null);
  const [todayLoadedBricks, setTodayLoadedBricks] = useState(null);
  const [labourTotalPaise, setLabourTotalPaise] = useState(null);

  useEffect(() => {
    apiRequest('/pather-entries/today-summary')
      .then((d) => {
        if (typeof d.totalBricks === 'number') setTodayBricks(d.totalBricks);
      })
      .catch(() => {});

    apiRequest('/kachi-bharayee/today-summary')
      .then((d) => {
        if (typeof d.totalBricks === 'number') setTodayLoadedBricks(d.totalBricks);
      })
      .catch(() => {});

    if (!isMunshi) {
      apiRequest('/labour/summary')
        .then((d) => {
          if (typeof d.totalAdvancesOutstandingPaise === 'number') {
            setLabourTotalPaise(d.totalAdvancesOutstandingPaise);
          }
        })
        .catch(() => {});
    }
  }, [isMunshi]);

  return (
    <section className="space-y-4">
      <div className="pt-1">
        <BiText
          k="home.title"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-600"
        />
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          to="/pather/bulk"
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-green-700 px-3 py-2 text-white shadow"
        >
          <Plus className="h-5 w-5 shrink-0" />
          <BiText k="pather.title" hiClassName="text-xs font-extrabold" enClassName="text-[10px] text-green-100" />
        </Link>
        <Link
          to="/kachi/bulk"
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-green-800 px-3 py-2 text-white shadow"
        >
          <Layers className="h-5 w-5 shrink-0" />
          <BiText k="kachi.title" hiClassName="text-xs font-extrabold" enClassName="text-[10px] text-green-100" />
        </Link>
        <Link
          to="/mitti/new"
          className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-slate-900 shadow-sm"
        >
          <Tractor className="h-5 w-5 shrink-0 text-green-700" />
          <BiText k="mitti.title" hiClassName="text-xs font-extrabold" enClassName="text-[10px] text-slate-500" />
        </Link>
        <Link
          to="/pather"
          className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-slate-900 shadow-sm"
        >
          <ClipboardList className="h-5 w-5 shrink-0 text-green-700" />
          <BiText k="pather.viewEntries" hiClassName="text-xs font-extrabold" enClassName="text-[10px] text-slate-500" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3.5">
        <Link to="/pather/bulk" className="block">
          <StatCard
            titleKey="home.bricksMadeToday"
            subKey="vocab.pather"
            value={todayBricks !== null ? formatIndianNumber(todayBricks) : '—'}
            icon={Flame}
            tone="green"
          />
        </Link>

        <Link to="/kachi" className="block">
          <StatCard
            titleKey="kachi.loadedToday"
            subKey="vocab.kachi_bharayee"
            value={todayLoadedBricks !== null ? formatIndianNumber(todayLoadedBricks) : '—'}
            icon={Layers}
            tone="green"
          />
        </Link>

        <StatCard
          titleKey="home.soldToday"
          subKey="vocab.stock"
          value="—"
          icon={Truck}
          tone="green"
        />

        {!isMunshi && (
          <Link to="/labour" className="block">
            <StatCard
              titleKey="home.labourAdvances"
              subKey="vocab.advance"
              value={labourTotalPaise !== null ? formatRupees(labourTotalPaise) : '₹ —'}
              icon={Wallet}
              tone="yellow"
            />
          </Link>
        )}

        <StatCard
          titleKey="home.pendingMoney"
          subKey="vocab.ledger"
          value="₹ —"
          icon={AlertCircle}
          tone="red"
        />
      </div>
    </section>
  );
}
