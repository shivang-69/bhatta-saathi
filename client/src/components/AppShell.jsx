import { Outlet } from 'react-router-dom';
import brand from '@shared/brand.json';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import BottomNav from './BottomNav';

export default function AppShell() {
  const { activeKiln } = useAuth();
  const { mode } = useDisplayMode();

  const brandTitle =
    mode === 'en'
      ? brand.name
      : mode === 'hi'
      ? brand.nameHi
      : `${brand.nameHi} • ${brand.name}`;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <header className="sticky top-0 z-20 border-b border-green-800 bg-green-700 px-4 py-3 text-white shadow">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">{brandTitle}</h1>
            {activeKiln?.name && (
              <p className="text-xs font-medium text-green-100">{activeKiln.name}</p>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-4">
        <Outlet />
      </main>

      <BottomNav />
    </div>
  );
}
