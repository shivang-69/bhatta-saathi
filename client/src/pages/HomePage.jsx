import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Flame,
  Wallet,
  Plus,
  Layers,
  Tractor,
  PackageCheck,
  Trash2,
  Boxes,
  ShoppingCart,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FEATURE_FLAGS } from '../config/featureFlags';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';

export default function HomePage() {
  const { activeRole } = useAuth() || {};
  const isMunshi = activeRole === 'munshi';

  const [todayBricks, setTodayBricks] = useState(null);
  const [todayLoadedBricks, setTodayLoadedBricks] = useState(null);
  const [todayUnloadedBricks, setTodayUnloadedBricks] = useState(null);
  const [todayWastageBricks, setTodayWastageBricks] = useState(null);
  const [todayJalayee, setTodayJalayee] = useState(null);
  const [labourTotalPaise, setLabourTotalPaise] = useState(null);
  const [stockTotals, setStockTotals] = useState(null);
  const [soldTodayPaise, setSoldTodayPaise] = useState(null);
  const [pendingMoneyPaise, setPendingMoneyPaise] = useState(null);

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

    apiRequest('/nikashi/today-summary')
      .then((d) => {
        if (typeof d.totalBricks === 'number') setTodayUnloadedBricks(d.totalBricks);
      })
      .catch(() => {});

    apiRequest('/kharaba/today-summary')
      .then((d) => {
        if (typeof d.totalBricks === 'number') setTodayWastageBricks(d.totalBricks);
      })
      .catch(() => {});

    apiRequest('/jalayee/today-summary')
      .then((d) => {
        if (typeof d.entryCount === 'number') setTodayJalayee(d);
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

      apiRequest('/stock/summary')
        .then((d) => {
          if (d?.totals) setStockTotals(d.totals);
        })
        .catch(() => {});

      apiRequest('/reports/sales/daily')
        .then((d) => {
          if (typeof d?.totals?.totalPaise === 'number') {
            setSoldTodayPaise(d.totals.totalPaise);
          }
        })
        .catch(() => {});

      apiRequest('/parties/summary')
        .then((d) => {
          if (typeof d?.totalReceivablePaise === 'number') {
            setPendingMoneyPaise(d.totalReceivablePaise);
          }
        })
        .catch(() => {});
    }
  }, [isMunshi]);

  const entryButtons = [
    { to: '/mitti/new', key: 'mitti.title', icon: Tractor, tone: 'primary' },
    { to: '/pather/bulk', key: 'pather.title', icon: Plus, tone: 'primary' },
    { to: '/kachi/bulk', key: 'kachi.title', icon: Layers, tone: 'primary' },
    ...(FEATURE_FLAGS.jalayee
      ? [{ to: '/jalayee/new', key: 'vocab.jalayee', icon: Flame, tone: 'primary' }]
      : []),
    { to: '/nikashi/bulk', key: 'nikashi.title', icon: PackageCheck, tone: 'primary' },
    { to: '/kharaba/new', key: 'kharaba.title', icon: Trash2, tone: 'danger' },
    { to: '/labour', key: 'labour.giveAdvance', icon: Wallet, tone: 'attention' },
  ];

  const buttonToneClass = {
    primary: 'border-green-800 bg-green-800 text-white',
    danger: 'border-red-700 bg-red-50 text-red-950',
    attention: 'border-amber-600 bg-amber-50 text-amber-950',
  };

  const entryButtonsGrid = (
    <div className="grid grid-cols-2 gap-2.5">
      {entryButtons.map(({ to, key, icon: Icon, tone }) => (
        <Link
          key={to}
          to={to}
          className={`flex min-h-[52px] items-center gap-2 rounded-xl border-2 px-3 py-2 shadow-sm ${
            buttonToneClass[tone]
          }`}
        >
          <Icon className="h-5 w-5 shrink-0" />
          <BiText
            k={key}
            hiClassName="text-base font-extrabold leading-tight"
            enClassName={`text-[13px] font-semibold leading-tight ${
              tone === 'primary' ? 'text-green-50' : ''
            }`}
          />
        </Link>
      ))}
    </div>
  );

  return (
    <section className="space-y-3.5">
      <BiText
        k="home.title"
        hiClassName="text-xl font-extrabold text-slate-900"
        enClassName="text-[13px] font-semibold text-slate-700"
      />

      {/* Munshi sees entry actions first with no scrolling required */}
      {isMunshi && entryButtonsGrid}

      {/* Top 2x2 compact summary grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link to="/pather" className="block">
          <StatCard
            compact
            titleKey="home.bricksMadeToday"
            hintKey="common.view"
            value={todayBricks !== null ? formatIndianNumber(todayBricks) : '—'}
            icon={Flame}
            tone="green"
          />
        </Link>

        <Link to="/kachi" className="block">
          <StatCard
            compact
            titleKey="kachi.loadedToday"
            hintKey="common.view"
            value={todayLoadedBricks !== null ? formatIndianNumber(todayLoadedBricks) : '—'}
            icon={Layers}
            tone="green"
          />
        </Link>

        <Link to="/nikashi" className="block">
          <StatCard
            compact
            titleKey="nikashi.unloadedToday"
            hintKey="common.view"
            value={todayUnloadedBricks !== null ? formatIndianNumber(todayUnloadedBricks) : '—'}
            icon={PackageCheck}
            tone="green"
          />
        </Link>

        <Link to="/kharaba" className="block">
          <StatCard
            compact
            titleKey="kharaba.wastageToday"
            hintKey="common.view"
            value={todayWastageBricks !== null ? formatIndianNumber(todayWastageBricks) : '—'}
            icon={Trash2}
            tone="red"
          />
        </Link>
      </div>

      {/* Firing today card: visible to all roles, no money */}
      <Link to="/jalayee" className="block">
        <StatCard
          compact
          titleKey="jalayee.firingToday"
          hintKey="common.view"
          value={
            todayJalayee !== null
              ? `${formatIndianNumber(todayJalayee.ghersFiredCount)} / ${formatIndianNumber(todayJalayee.entryCount)}`
              : '—'
          }
          icon={Flame}
          tone="green"
        />
      </Link>

      {/* Money & Stock rows: owner/accountant only */}
      {!isMunshi && (
        <div className="space-y-2.5">
          <Link to="/labour" className="block">
            <StatCard
              titleKey="home.labourAdvances"
              hintKey="common.view"
              value={labourTotalPaise !== null ? formatRupees(labourTotalPaise) : '₹ —'}
              icon={Wallet}
              tone="yellow"
            />
          </Link>

          <Link to="/stock" className="grid grid-cols-2 gap-2.5">
            <StatCard
              compact
              titleKey="stock.totalKacha"
              hintKey="common.view"
              value={stockTotals ? formatIndianNumber(stockTotals.kacha) : '—'}
              icon={Boxes}
              tone={stockTotals && stockTotals.kacha < 0 ? 'red' : 'green'}
            />
            <StatCard
              compact
              titleKey="stock.totalPakka"
              hintKey="common.view"
              value={stockTotals ? formatIndianNumber(stockTotals.pakka) : '—'}
              icon={Boxes}
              tone={stockTotals && stockTotals.pakka < 0 ? 'red' : 'green'}
            />
          </Link>

          <div className="grid grid-cols-2 gap-2.5">
            <Link to="/sales" className="block">
              <StatCard
                compact
                titleKey="sales.soldToday"
                hintKey="common.view"
                value={soldTodayPaise !== null ? formatRupees(soldTodayPaise) : '₹ —'}
                icon={ShoppingCart}
                tone="green"
              />
            </Link>
            <Link to="/parties" className="block">
              <StatCard
                compact
                titleKey="parties.pendingMoney"
                hintKey="common.view"
                value={pendingMoneyPaise !== null ? formatRupees(pendingMoneyPaise) : '₹ —'}
                icon={Wallet}
                tone={pendingMoneyPaise > 0 ? 'red' : 'green'}
              />
            </Link>
          </div>
        </div>
      )}

      {/* Entry buttons in real kiln work order for owner/accountant */}
      {!isMunshi && entryButtonsGrid}
    </section>
  );
}
