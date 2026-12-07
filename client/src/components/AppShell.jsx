import { Outlet } from 'react-router-dom';
import brand from '@shared/brand.json';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import BiText from './BiText';
import BottomNav from './BottomNav';
import PwaUpdateBanner from './PwaUpdateBanner';

export default function AppShell() {
  const { activeKiln, activeRole } = useAuth() || {};
  const { mode } = useDisplayMode();

  const brandTitle =
    mode === 'en'
      ? brand.name
      : mode === 'hi'
      ? brand.nameHi
      : `${brand.nameHi} • ${brand.name}`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 pb-24">
      <header className="sticky top-0 z-20 border-b border-green-900 bg-green-800 px-3 py-2.5 text-white shadow">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold tracking-tight">{brandTitle}</h1>
            {activeKiln?.name && (
              <p className="truncate text-[13px] font-semibold text-green-50">{activeKiln.name}</p>
            )}
          </div>

          {activeRole && (
            <div className="shrink-0 rounded-xl border border-green-600 bg-green-900 px-2.5 py-1 text-right text-white">
              <BiText
                k={`roles.${activeRole}`}
                className="items-end"
                hiClassName="text-base font-extrabold leading-tight text-white"
                enClassName="text-[13px] font-semibold leading-tight text-green-100"
              />
            </div>
          )}
        </div>
      </header>

      <PwaUpdateBanner />

      <main className="mx-auto max-w-lg px-3 py-3.5">
        <Outlet />
      </main>

      <BottomNav />
    </div>
  );
}
