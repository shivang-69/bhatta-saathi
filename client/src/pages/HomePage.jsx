import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Truck, Wallet, AlertCircle, Plus, ClipboardList } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

export default function HomePage() {
  const { activeRole } = useAuth() || {};
  const isMunshi = activeRole === 'munshi';

  const [todayBricks, setTodayBricks] = useState(null);
  const [labourTotalPaise, setLabourTotalPaise] = useState(null);

  useEffect(() => {
    apiRequest('/pather-entries/today-summary')
      .then((d) => {
        if (typeof d.totalBricks === 'number') {
          setTodayBricks(d.totalBricks);
        }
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

      {/* Quick actions for Pather */}
      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/pather/bulk"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-green-700 px-3 py-2.5 text-white shadow"
        >
          <Plus className="h-5 w-5 shrink-0" />
          <BiText
            k="pather.title"
            hiClassName="text-sm font-extrabold"
            enClassName="text-[11px] text-green-100"
          />
        </Link>
        <Link
          to="/pather"
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-slate-900 shadow-sm"
        >
          <ClipboardList className="h-5 w-5 shrink-0 text-green-700" />
          <BiText
            k="pather.viewEntries"
            hiClassName="text-sm font-extrabold"
            enClassName="text-[11px] text-slate-500"
          />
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
