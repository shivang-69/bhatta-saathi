import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Flame,
  Wallet,
  Plus,
  Layers,
  Tractor,
  PackageCheck,
  Trash2,
  ShoppingCart,
  LayoutGrid,
  ChevronRight,
  Building2,
  MapPin,
  Pencil,
  Clock,
  Database,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import { FEATURE_FLAGS } from '../config/featureFlags';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';
import WeeklyProductionChart from '../components/dashboard/WeeklyProductionChart';
import StockDonutCard from '../components/dashboard/StockDonutCard';

function getISTDateString(offsetDays = 0) {
  const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400000);
  return now.toISOString().slice(0, 10);
}

export default function HomePage() {
  const { user, activeKiln, activeRole } = useAuth() || {};
  const { mode } = useDisplayMode();
  const isMunshi = activeRole === 'munshi';

  const [todayBricks, setTodayBricks] = useState({ status: 'loading', value: 0 });
  const [todayLoadedBricks, setTodayLoadedBricks] = useState({ status: 'loading', value: 0 });
  const [todayUnloadedBricks, setTodayUnloadedBricks] = useState({ status: 'loading', value: 0 });
  const [todayWastageBricks, setTodayWastageBricks] = useState({ status: 'loading', value: 0 });
  const [todayJalayee, setTodayJalayee] = useState({ status: 'loading', value: null });
  const [labourTotalPaise, setLabourTotalPaise] = useState({ status: 'loading', value: 0 });
  const [stockState, setStockState] = useState({ status: 'loading', value: null });
  const [soldTodayPaise, setSoldTodayPaise] = useState({ status: 'loading', value: 0 });
  const [pendingMoneyPaise, setPendingMoneyPaise] = useState({ status: 'loading', value: 0 });
  const [weeklyPatherEntries, setWeeklyPatherEntries] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [needsBackupReminder, setNeedsBackupReminder] = useState(false);

  const todayStr = useMemo(() => getISTDateString(0), []);
  const weekStartStr = useMemo(() => getISTDateString(-6), []);

  useEffect(() => {
    let cancelled = false;

    apiRequest('/pather-entries/today-summary')
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.totalBricks === 'number') {
          setTodayBricks({ status: 'ready', value: d.totalBricks });
        } else {
          setTodayBricks({ status: 'error', value: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) setTodayBricks({ status: 'error', value: 0 });
      });

    apiRequest('/kachi-bharayee/today-summary')
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.totalBricks === 'number') {
          setTodayLoadedBricks({ status: 'ready', value: d.totalBricks });
        } else {
          setTodayLoadedBricks({ status: 'error', value: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) setTodayLoadedBricks({ status: 'error', value: 0 });
      });

    apiRequest('/nikashi/today-summary')
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.totalBricks === 'number') {
          setTodayUnloadedBricks({ status: 'ready', value: d.totalBricks });
        } else {
          setTodayUnloadedBricks({ status: 'error', value: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) setTodayUnloadedBricks({ status: 'error', value: 0 });
      });

    apiRequest('/kharaba/today-summary')
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.totalBricks === 'number') {
          setTodayWastageBricks({ status: 'ready', value: d.totalBricks });
        } else {
          setTodayWastageBricks({ status: 'error', value: 0 });
        }
      })
      .catch(() => {
        if (!cancelled) setTodayWastageBricks({ status: 'error', value: 0 });
      });

    apiRequest('/jalayee/today-summary')
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.entryCount === 'number') {
          setTodayJalayee({ status: 'ready', value: d });
        } else {
          setTodayJalayee({ status: 'error', value: null });
        }
      })
      .catch(() => {
        if (!cancelled) setTodayJalayee({ status: 'error', value: null });
      });

    if (!isMunshi) {
      apiRequest('/labour/summary')
        .then((d) => {
          if (cancelled) return;
          if (typeof d?.totalAdvancesOutstandingPaise === 'number') {
            setLabourTotalPaise({ status: 'ready', value: d.totalAdvancesOutstandingPaise });
          } else {
            setLabourTotalPaise({ status: 'error', value: 0 });
          }
        })
        .catch(() => {
          if (!cancelled) setLabourTotalPaise({ status: 'error', value: 0 });
        });

      apiRequest('/stock/summary')
        .then((d) => {
          if (cancelled) return;
          if (d?.totals) {
            setStockState({ status: 'ready', value: d.totals });
          } else {
            setStockState({ status: 'error', value: null });
          }
        })
        .catch(() => {
          if (!cancelled) setStockState({ status: 'error', value: null });
        });

      apiRequest('/reports/sales/daily')
        .then((d) => {
          if (cancelled) return;
          if (typeof d?.totals?.totalPaise === 'number') {
            setSoldTodayPaise({ status: 'ready', value: d.totals.totalPaise });
          } else {
            setSoldTodayPaise({ status: 'error', value: 0 });
          }
        })
        .catch(() => {
          if (!cancelled) setSoldTodayPaise({ status: 'error', value: 0 });
        });

      apiRequest('/parties/summary')
        .then((d) => {
          if (cancelled) return;
          if (typeof d?.totalReceivablePaise === 'number') {
            setPendingMoneyPaise({ status: 'ready', value: d.totalReceivablePaise });
          } else {
            setPendingMoneyPaise({ status: 'error', value: 0 });
          }
        })
        .catch(() => {
          if (!cancelled) setPendingMoneyPaise({ status: 'error', value: 0 });
        });
    }

    const patherUrl = isMunshi
      ? '/pather-entries?limit=5'
      : `/pather-entries?fromDate=${weekStartStr}&toDate=${todayStr}&limit=100`;

    Promise.all([
      apiRequest(patherUrl).catch(() => ({})),
      apiRequest('/kachi-bharayee?limit=5').catch(() => ({})),
      apiRequest('/nikashi?limit=5').catch(() => ({})),
    ]).then(([patherData, kachiData, nikashiData]) => {
      if (cancelled) return;
      const pEntries = Array.isArray(patherData?.entries) ? patherData.entries : [];
      const kEntries = Array.isArray(kachiData?.entries) ? kachiData.entries : [];
      const nEntries = Array.isArray(nikashiData?.entries) ? nikashiData.entries : [];

      if (!isMunshi) {
        setWeeklyPatherEntries(pEntries);
      }

      const merged = [
        ...pEntries.slice(0, 5).map((e) => ({
          id: `p-${e.id}`,
          typeKey: 'vocab.pather',
          date: e.entryDate,
          createdAt: e.createdAt,
          qty: e.quantity,
          actor: e.labour?.name || '',
          to: '/pather',
        })),
        ...kEntries.slice(0, 5).map((e) => ({
          id: `k-${e.id}`,
          typeKey: 'vocab.kachi_bharayee',
          date: e.entryDate,
          createdAt: e.createdAt,
          qty: e.quantity,
          actor: e.labour?.name || '',
          to: '/kachi',
        })),
        ...nEntries.slice(0, 5).map((e) => ({
          id: `n-${e.id}`,
          typeKey: 'vocab.nikashi',
          date: e.entryDate,
          createdAt: e.createdAt,
          qty: e.quantity,
          actor: e.labour?.name || '',
          to: '/nikashi',
        })),
      ]
        .sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0))
        .slice(0, 5);

      setRecentActivity(merged);
    });

    if (activeRole === 'owner') {
      apiRequest('/backup/summary')
        .then((d) => {
          if (!cancelled && d?.needsBackupReminder) {
            setNeedsBackupReminder(true);
          }
        })
        .catch(() => {
          // Non-critical reminder; ignore errors
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isMunshi, activeRole, todayStr, weekStartStr]);

  const weeklyDays = useMemo(() => {
    const byDate = new Map();
    for (const e of weeklyPatherEntries) {
      if (e.entryDate && typeof e.quantity === 'number') {
        byDate.set(e.entryDate, (byDate.get(e.entryDate) || 0) + e.quantity);
      }
    }
    const fmt = new Intl.DateTimeFormat(mode === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short' });
    const days = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const dateStr = getISTDateString(offset);
      const label = fmt.format(new Date(`${dateStr}T00:00:00Z`));
      days.push({
        date: dateStr,
        label,
        totalBricks: byDate.get(dateStr) || 0,
      });
    }
    return days;
  }, [weeklyPatherEntries, mode]);

  const todayDisplay = useMemo(
    () =>
      new Intl.DateTimeFormat(mode === 'hi' ? 'hi-IN' : 'en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    [mode]
  );

  const quickActions = [
    {
      to: '/mitti/new',
      key: 'mitti.title',
      icon: Tractor,
      iconBg: 'bg-forest/10 text-forest',
      cardBg: 'bg-white border-line hover:border-forest/40',
    },
    {
      to: '/pather/bulk',
      key: 'pather.title',
      icon: Plus,
      iconBg: 'bg-amber-100 text-amber-800',
      cardBg: 'bg-white border-line hover:border-amber-400',
    },
    {
      to: '/kachi/bulk',
      key: 'kachi.title',
      icon: Layers,
      iconBg: 'bg-amber-100 text-amber-800',
      cardBg: 'bg-white border-line hover:border-amber-400',
    },
    ...(FEATURE_FLAGS.jalayee
      ? [
          {
            to: '/jalayee/new',
            key: 'vocab.jalayee',
            icon: Flame,
            iconBg: 'bg-brick/10 text-brick',
            cardBg: 'bg-white border-line hover:border-brick/40',
          },
        ]
      : []),
    {
      to: '/nikashi/bulk',
      key: 'nikashi.title',
      icon: PackageCheck,
      iconBg: 'bg-forest/10 text-forest',
      cardBg: 'bg-white border-line hover:border-forest/40',
    },
    {
      to: '/kharaba/new',
      key: 'kharaba.title',
      icon: Trash2,
      iconBg: 'bg-danger/10 text-danger',
      cardBg: 'bg-white border-line hover:border-danger/40',
    },
    {
      to: '/labour',
      key: 'labour.giveAdvance',
      icon: Wallet,
      iconBg: 'bg-amber-100 text-amber-800',
      cardBg: 'bg-white border-line hover:border-amber-400',
    },
    {
      to: '/work',
      key: 'home.allOperations',
      icon: LayoutGrid,
      iconBg: 'bg-forest text-white',
      cardBg: 'bg-green-50/70 border-green-200 hover:border-forest/50',
    },
  ];

  const kpiSection = (
    <div className="space-y-3">
      <BiText
        k="home.title"
        className="block"
        hiClassName="font-devanagari text-lg font-extrabold text-ink"
        enClassName="text-xs font-medium text-muted"
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link to="/pather" className="block">
          <StatCard
            compact
            titleKey="home.bricksMadeToday"
            hintKey="common.view"
            loading={todayBricks.status === 'loading'}
            error={todayBricks.status === 'error'}
            value={formatIndianNumber(todayBricks.value)}
            icon={Flame}
            tone="green"
          />
        </Link>

        <Link to="/kachi" className="block">
          <StatCard
            compact
            titleKey="kachi.loadedToday"
            hintKey="common.view"
            loading={todayLoadedBricks.status === 'loading'}
            error={todayLoadedBricks.status === 'error'}
            value={formatIndianNumber(todayLoadedBricks.value)}
            icon={Layers}
            tone="green"
          />
        </Link>

        <Link to="/nikashi" className="block">
          <StatCard
            compact
            titleKey="nikashi.unloadedToday"
            hintKey="common.view"
            loading={todayUnloadedBricks.status === 'loading'}
            error={todayUnloadedBricks.status === 'error'}
            value={formatIndianNumber(todayUnloadedBricks.value)}
            icon={PackageCheck}
            tone="green"
          />
        </Link>

        <Link to="/kharaba" className="block">
          <StatCard
            compact
            titleKey="kharaba.wastageToday"
            hintKey="common.view"
            loading={todayWastageBricks.status === 'loading'}
            error={todayWastageBricks.status === 'error'}
            value={formatIndianNumber(todayWastageBricks.value)}
            icon={Trash2}
            tone="red"
          />
        </Link>
      </div>

      {/* Firing today card: visible to all roles, no money */}
      <Link to="/jalayee" className="block">
        <StatCard
          titleKey="jalayee.firingToday"
          hintKey="common.view"
          loading={todayJalayee.status === 'loading'}
          error={todayJalayee.status === 'error'}
          value={
            todayJalayee.value
              ? `${formatIndianNumber(todayJalayee.value.ghersFiredCount)} / ${formatIndianNumber(todayJalayee.value.entryCount)}`
              : '0 / 0'
          }
          icon={Flame}
          tone="green"
        />
      </Link>
    </div>
  );

  const quickActionsSection = (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-col gap-1">
        <h2 className="block">
          <BiText
            k="home.quickActionsTitle"
            className="block"
            hiClassName="font-devanagari text-lg font-extrabold text-ink"
            enClassName="text-xs font-medium text-muted"
          />
        </h2>
        <p className="block">
          <BiText
            k="home.quickActionsSubtitle"
            className="block"
            hiClassName="text-xs text-muted"
            enClassName="text-[11px] text-muted"
          />
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quickActions.map(({ to, key, icon: Icon, iconBg, cardBg }) => (
          <Link
            key={to}
            to={to}
            className={`group flex min-h-[64px] items-center justify-between gap-2.5 rounded-xl border p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${cardBg}`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconBg}`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <BiText
                k={key}
                hiClassName="font-devanagari text-sm font-bold leading-tight text-ink"
                enClassName="text-[11px] font-medium leading-tight text-muted"
              />
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Dashboard Welcome Banner */}
      <section className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-white px-5 py-4 shadow-sm sm:px-6 sm:py-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <BiText
              k="home.welcomeBack"
              layout="inline"
              hiClassName="font-devanagari text-xl font-extrabold text-ink sm:text-2xl"
              enClassName="text-sm font-semibold text-forest"
            />
            {user?.name && (
              <span className="font-devanagari text-lg font-bold text-forest sm:text-xl">
                {user.name}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {activeKiln?.name && <span className="font-semibold text-ink">{activeKiln.name}</span>}
            {activeKiln?.name && <span aria-hidden="true">•</span>}
            <span>{todayDisplay}</span>
          </div>
          <BiText
            k="home.welcomeSubline"
            hiClassName="font-devanagari text-xs font-medium text-muted sm:text-sm"
            enClassName="text-[11px] text-muted"
          />
        </div>

        {/* Subtle kiln accent on larger screens */}
        <div
          aria-hidden="true"
          className="hidden h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-forest/5 sm:flex"
        >
          <svg viewBox="0 0 96 96" className="h-12 w-12">
            <rect width="96" height="96" rx="22" fill="var(--bs-forest)" />
            <rect x="56" y="24" width="16" height="36" rx="3" fill="var(--bs-cream)" />
            <path d="M64 6c4 4 6.5 7.5 6.5 11a6.5 6.5 0 01-13 0c0-3.5 2.5-7 6.5-11z" fill="var(--bs-amber)" />
            <g fill="var(--bs-cream)">
              <rect x="16" y="61" width="29" height="12" rx="2.5" />
              <rect x="47" y="61" width="33" height="12" rx="2.5" />
              <rect x="16" y="75" width="13" height="12" rx="2.5" />
              <rect x="31" y="75" width="31" height="12" rx="2.5" />
              <rect x="64" y="75" width="16" height="12" rx="2.5" />
            </g>
          </svg>
        </div>
      </section>

      {activeRole === 'owner' && needsBackupReminder && (
        <div
          role="region"
          aria-label="Backup reminder"
          className="flex flex-col gap-3 rounded-2xl border border-amber bg-cream px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber/15 text-amber">
              <Database className="h-5 w-5" />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="block">
                <BiText
                  k="backupPage.reminderTitle"
                  className="block"
                  hiClassName="text-sm font-extrabold text-ink"
                  enClassName="text-xs font-semibold text-muted"
                />
              </h3>
              <p className="block">
                <BiText
                  k="backupPage.reminderBody"
                  className="block"
                  hiClassName="text-xs text-muted"
                  enClassName="text-[11px] text-placeholder"
                />
              </p>
            </div>
          </div>
          <Link
            to="/settings/backup"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-forest px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <Database className="h-4 w-4" />
            <BiText k="backupPage.backupNow" layout="inline" />
          </Link>
        </div>
      )}

      {/* Main Enterprise Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Primary Column */}
        <div className="space-y-5 xl:col-span-8">
          {isMunshi ? (
            <>
              {quickActionsSection}
              {kpiSection}
            </>
          ) : (
            <>
              {kpiSection}
              {quickActionsSection}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <WeeklyProductionChart days={weeklyDays} />
                <StockDonutCard stockTotals={stockState.value} status={stockState.status} />
              </div>
            </>
          )}
        </div>

        {/* Secondary Business Information Panel */}
        <aside className="space-y-5 xl:col-span-4">
          {/* Kiln Details */}
          <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <BiText
                k="home.kilnDetailsTitle"
                hiClassName="font-devanagari text-base font-bold text-ink"
                enClassName="text-xs font-medium text-muted"
              />
              {!isMunshi && (
                <Link
                  to="/settings"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-forest hover:bg-cream"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <BiText k="home.editKiln" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                </Link>
              )}
            </div>

            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Building2 className="h-4 w-4 text-forest" />
                  <BiText k="home.kilnNameLabel" layout="inline" hiClassName="text-xs font-semibold" enClassName="text-[11px]" />
                </dt>
                <dd className="truncate font-bold text-ink">{activeKiln?.name || '—'}</dd>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Layers className="h-4 w-4 text-forest" />
                  <BiText k="home.kilnTypeLabel" layout="inline" hiClassName="text-xs font-semibold" enClassName="text-[11px]" />
                </dt>
                <dd className="truncate font-semibold text-ink">
                  {activeKiln?.kilnType ? (
                    <BiText k={`kilnTypes.${activeKiln.kilnType}`} layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                  ) : (
                    '—'
                  )}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-muted">
                  <MapPin className="h-4 w-4 text-forest" />
                  <BiText k="home.locationLabel" layout="inline" hiClassName="text-xs font-semibold" enClassName="text-[11px]" />
                </dt>
                <dd className="truncate font-semibold text-ink">{activeKiln?.location || '—'}</dd>
              </div>
            </dl>
          </section>

          {/* Financial Overview: owner/accountant only */}
          {!isMunshi && (
            <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
              <div className="mb-3.5">
                <BiText
                  k="home.financialOverviewTitle"
                  hiClassName="font-devanagari text-base font-bold text-ink"
                  enClassName="text-xs font-medium text-muted"
                />
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <Link to="/sales" className="block">
                    <StatCard
                      compact
                      titleKey="sales.soldToday"
                      hintKey="common.view"
                      loading={soldTodayPaise.status === 'loading'}
                      error={soldTodayPaise.status === 'error'}
                      value={formatRupees(soldTodayPaise.value)}
                      icon={ShoppingCart}
                      tone="green"
                    />
                  </Link>
                  <Link to="/parties" className="block">
                    <StatCard
                      compact
                      titleKey="parties.pendingMoney"
                      hintKey="common.view"
                      loading={pendingMoneyPaise.status === 'loading'}
                      error={pendingMoneyPaise.status === 'error'}
                      value={formatRupees(pendingMoneyPaise.value)}
                      icon={Wallet}
                      tone={pendingMoneyPaise.status === 'ready' && pendingMoneyPaise.value > 0 ? 'red' : 'green'}
                    />
                  </Link>
                </div>

                <Link to="/labour" className="block">
                  <StatCard
                    titleKey="home.labourAdvances"
                    hintKey="common.view"
                    loading={labourTotalPaise.status === 'loading'}
                    error={labourTotalPaise.status === 'error'}
                    value={formatRupees(labourTotalPaise.value)}
                    icon={Wallet}
                    tone="yellow"
                  />
                </Link>
              </div>
            </section>
          )}

          {/* Recent Activity */}
          <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <BiText
                k="home.recentActivityTitle"
                hiClassName="font-devanagari text-base font-bold text-ink"
                enClassName="text-xs font-medium text-muted"
              />
              <Link
                to="/work"
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-bold text-forest hover:underline"
              >
                <BiText k="home.viewAll" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {recentActivity.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-[#F5F7F5] px-4 py-6 text-center">
                <BiText
                  k="home.noRecentActivity"
                  hiClassName="font-devanagari text-xs font-semibold text-muted"
                  enClassName="text-[11px] text-muted"
                />
              </div>
            ) : (
              <ul className="space-y-2.5">
                {recentActivity.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={item.to}
                      className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl border border-line/70 bg-[#F5F7F5] px-3 py-2 transition-colors hover:border-forest/40 hover:bg-cream"
                    >
                      <div className="min-w-0">
                        <BiText
                          k={item.typeKey}
                          layout="inline"
                          hiClassName="font-devanagari text-xs font-bold text-ink"
                          enClassName="text-[11px] text-muted"
                        />
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{item.date}</span>
                          {item.actor && (
                            <>
                              <span aria-hidden="true">•</span>
                              <span className="truncate">{item.actor}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-green-100 px-2 py-1 text-xs font-extrabold tabular-nums text-forest">
                        {typeof item.qty === 'number' ? formatIndianNumber(item.qty) : '—'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
