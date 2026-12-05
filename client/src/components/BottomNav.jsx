import { NavLink } from 'react-router-dom';
import { Home, Hammer, BookOpen, Settings } from 'lucide-react';
import BiText from './BiText';

export default function BottomNav() {
  const navItems = [
    { to: '/', key: 'nav.home', icon: Home, disabled: false },
    { to: '/labour', key: 'nav.entries', icon: Hammer, disabled: false },
    { to: '/ledger', key: 'nav.ledger', icon: BookOpen, disabled: true },
    { to: '/settings', key: 'nav.settings', icon: Settings, disabled: false },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-30 border-t-2 border-slate-200 bg-white shadow-lg"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {navItems.map(({ to, key, icon: Icon, disabled }) =>
          disabled ? (
            <div
              key={to}
              aria-disabled="true"
              className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-slate-400 opacity-60"
            >
              <Icon className="h-5 w-5" />
              <BiText
                k={key}
                className="items-center text-center"
                hiClassName="text-xs font-bold leading-tight"
                enClassName="text-[10px] leading-tight"
              />
            </div>
          ) : (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors ${
                  isActive
                    ? 'border-t-2 border-green-700 bg-green-50 text-green-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <BiText
                k={key}
                className="items-center text-center"
                hiClassName="text-xs font-bold leading-tight"
                enClassName="text-[10px] leading-tight"
              />
            </NavLink>
          )
        )}
      </div>
    </nav>
  );
}
