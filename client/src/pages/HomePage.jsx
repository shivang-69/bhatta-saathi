import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Truck, Wallet, AlertCircle } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

export default function HomePage() {
  const { activeRole } = useAuth() || {};
  const [labourTotalPaise, setLabourTotalPaise] = useState(null);

  useEffect(() => {
    if (activeRole === 'munshi') return;
    apiRequest('/labour/summary')
      .then((d) => {
        if (typeof d.totalAdvancesOutstandingPaise === 'number') {
          setLabourTotalPaise(d.totalAdvancesOutstandingPaise);
        }
      })
      .catch(() => {});
  }, [activeRole]);

  return (
    <section className="space-y-4">
      <div className="pt-1">
        <BiText
          k="home.title"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-600"
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5">
        <StatCard
          titleKey="home.bricksMadeToday"
          subKey="vocab.pather"
          value="—"
          icon={Flame}
          tone="green"
        />
        <StatCard
          titleKey="home.soldToday"
          subKey="vocab.stock"
          value="—"
          icon={Truck}
          tone="green"
        />
        <Link to="/labour" className="block">
          <StatCard
            titleKey="home.labourAdvances"
            subKey="vocab.advance"
            value={labourTotalPaise !== null ? formatRupees(labourTotalPaise) : '₹ —'}
            icon={Wallet}
            tone="yellow"
          />
        </Link>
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
