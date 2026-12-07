import { NavLink } from 'react-router-dom';
import { Home, Hammer, BookOpen, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';

export default function BottomNav() {
  const { activeRole } = useAuth() || {};
  const isMunshi = activeRole === 'munshi';

  const navItems = [
    { to: '/', key: 'nav.home', icon: Home },
    { to: '/work', key: 'nav.entries', icon: Hammer },
    ...(!isMunshi ? [{ to: '/labour', key: 'nav.ledger', icon: BookOpen }] : []),
    { to: '/settings', key: 'nav.settings', icon: Settings },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-30 border-t-2 border-slate-300 bg-white shadow-lg lg:hidden"
    >
      <div
        className={`mx-auto grid max-w-lg ${
          isMunshi ? 'grid-cols-3' : 'grid-cols-4'
        }`}
      >
        {navItems.map(({ to, key, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors ${
                isActive
                  ? 'border-t-2 border-green-800 bg-green-50 text-green-900'
                  : 'text-slate-900 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <BiText
              k={key}
              className="items-center text-center"
              hiClassName="text-base font-extrabold leading-tight"
              enClassName="text-[13px] font-semibold leading-tight text-slate-700"
            />
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
