import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  Hammer,
  HelpCircle,
  Home,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import brand from '@shared/brand.json';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import BiText from './BiText';
import BottomNav from './BottomNav';
import Logo from './Logo';
import PwaUpdateBanner from './PwaUpdateBanner';

export default function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, activeKiln, activeRole, logout } = useAuth() || {};
  const { mode } = useDisplayMode();

  const [collapsed, setCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const isMunshi = activeRole === 'munshi';

  const brandTitle =
    mode === 'en'
      ? brand.name
      : mode === 'hi'
        ? brand.nameHi
        : `${brand.nameHi} • ${brand.name}`;

  const todayFormatted = new Intl.DateTimeFormat(mode === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const avatarInitial = (user?.name || activeKiln?.name || 'B').trim().charAt(0).toUpperCase();

  const sidebarItems = [
    { to: '/', key: 'nav.home', icon: Home, end: true },
    { to: '/work', key: 'nav.entries', icon: Hammer },
    ...(!isMunshi
      ? [
          { to: '/labour', key: 'nav.ledger', icon: BookOpen },
          { to: '/stock', key: 'nav.reports', icon: BarChart3 },
        ]
      : []),
    { to: '/settings', key: 'nav.settings', icon: Settings },
  ];

  const handleLogout = async () => {
    setProfileOpen(false);
    if (logout) {
      await logout();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F5F7F5] text-ink lg:flex lg:h-screen lg:overflow-hidden">
      {/* Desktop Left Sidebar (>=1024px, fixed full-height inside 100vh shell) */}
      <aside
        aria-label="Sidebar Navigation"
        className={`hidden shrink-0 flex-col justify-between bg-forest text-cream transition-all duration-200 lg:flex lg:h-full lg:overflow-y-auto ${
          collapsed ? 'w-[80px]' : 'w-[250px]'
        }`}
      >
        <div>
          <div
            className={`flex items-center border-b border-white/10 ${
              collapsed ? 'flex-col gap-2 px-2 py-3' : 'justify-between px-4 py-4'
            }`}
          >
            <Link to="/" className="flex min-h-0 items-center overflow-hidden">
              <Logo variant={collapsed ? 'mark' : 'reversed'} size={36} />
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
              title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
              className="flex h-9 w-9 min-h-0 shrink-0 items-center justify-center rounded-lg text-cream/80 hover:bg-white/10 hover:text-white"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="mt-4 space-y-1.5 px-3">
            {sidebarItems.map(({ to, key, icon: Icon, end }) => {
              const labelText = `${t(key, { lng: 'hi' })} / ${t(key, { lng: 'en' })}`;
              return (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={collapsed ? labelText : undefined}
                  aria-label={collapsed ? labelText : undefined}
                  className={({ isActive }) =>
                    `flex min-h-[48px] items-center rounded-xl py-2.5 transition-all duration-150 ${
                      collapsed ? 'justify-center px-0' : 'gap-3 px-3'
                    } ${
                      isActive
                        ? 'border-l-4 border-accent bg-white/15 text-white shadow-sm ring-1 ring-white/15'
                        : 'border-l-4 border-transparent text-cream/85 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {!collapsed && (
                    <BiText
                      k={key}
                      layout="inline"
                      className="items-baseline"
                      hiClassName="font-devanagari text-sm font-bold leading-tight"
                      enClassName="text-xs font-medium opacity-85"
                    />
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/10 p-3">
          <Link
            to="/settings"
            title={collapsed ? `${t('nav.support', { lng: 'hi' })} / ${t('nav.support', { lng: 'en' })}` : undefined}
            aria-label={collapsed ? t('nav.support') : undefined}
            className={`flex min-h-[48px] items-center rounded-xl bg-white/10 py-2.5 text-cream/90 hover:bg-white/15 ${
              collapsed ? 'justify-center px-0' : 'gap-3 px-3'
            }`}
          >
            <HelpCircle className="h-5 w-5 shrink-0 text-accent" />
            {!collapsed && (
              <BiText
                k="nav.support"
                hiClassName="font-devanagari text-xs font-semibold text-cream"
                enClassName="text-[11px] text-cream/75"
              />
            )}
          </Link>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0">
        {/* Unified Responsive Top Header */}
        <header className="sticky top-0 z-20 shrink-0 border-b border-green-900 bg-forest px-3 py-2.5 text-white shadow lg:border-line lg:bg-white lg:px-7 lg:py-3 lg:text-ink lg:shadow-none">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 lg:max-w-none">
            <div className="flex min-w-0 items-center gap-3">
              <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest lg:flex">
                <MapPin className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold tracking-tight lg:hidden">
                  {brandTitle}
                </h1>
                {activeKiln?.name && (
                  <p className="truncate text-[13px] font-semibold text-green-50 lg:text-sm lg:font-bold lg:text-ink">
                    {activeKiln.name}
                  </p>
                )}
                {activeKiln?.location && (
                  <p className="hidden truncate text-xs text-muted lg:block">{activeKiln.location}</p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 lg:gap-4">
              <div className="hidden items-center gap-2 rounded-xl border border-line bg-[#F5F7F5] px-3 py-1.5 text-xs font-semibold text-ink lg:inline-flex">
                <Calendar className="h-4 w-4 text-forest" />
                <span>{todayFormatted}</span>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-expanded={profileOpen}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-green-600 bg-green-900 px-2.5 py-1 text-right text-white lg:border-line lg:bg-white lg:py-1.5 lg:text-left lg:text-ink lg:hover:bg-cream"
                >
                  <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-bold text-white lg:flex">
                    {avatarInitial}
                  </span>
                  <div className="min-w-0">
                    {user?.name && (
                      <p className="hidden truncate text-xs font-bold text-ink lg:block">{user.name}</p>
                    )}
                    {activeRole && (
                      <BiText
                        k={`roles.${activeRole}`}
                        className="items-end lg:items-start"
                        hiClassName="text-base font-extrabold leading-tight text-white lg:text-[11px] lg:font-semibold lg:text-forest"
                        enClassName="text-[13px] font-semibold leading-tight text-green-100 lg:text-[11px] lg:text-muted"
                      />
                    )}
                  </div>
                  <ChevronDown className="hidden h-4 w-4 text-muted lg:block" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-48 rounded-xl border border-line bg-white p-1.5 text-ink shadow-card">
                    <Link
                      to="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-cream"
                    >
                      <Settings className="h-4 w-4 text-forest" />
                      <BiText k="nav.settings" layout="inline" hiClassName="text-sm font-bold" enClassName="text-xs" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-danger hover:bg-danger/10"
                    >
                      <LogOut className="h-4 w-4" />
                      <BiText k="auth.logout" layout="inline" hiClassName="text-sm font-bold" enClassName="text-xs" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <PwaUpdateBanner />

        <main className="mx-auto w-full max-w-2xl flex-1 px-3 py-3.5 pb-24 lg:min-h-0 lg:max-w-none lg:overflow-y-auto lg:overflow-x-hidden lg:px-7 lg:py-6 lg:pb-8">
          <Outlet />
        </main>
      </div>

      <BottomNav />
    </div>
  );
}
