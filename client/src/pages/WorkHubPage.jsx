import { Link } from 'react-router-dom';
import {
  Tractor,
  Plus,
  Layers,
  Flame,
  PackageCheck,
  Trash2,
  Wallet,
  BarChart3,
  Settings2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FEATURE_FLAGS } from '../config/featureFlags';
import BiText from '../components/BiText';

export default function WorkHubPage() {
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  const entryLinks = [
    { to: '/mitti/new', key: 'mitti.title', icon: Tractor },
    { to: '/pather/bulk', key: 'pather.title', icon: Plus },
    { to: '/kachi/bulk', key: 'kachi.title', icon: Layers },
    ...(FEATURE_FLAGS.jalayee ? [{ to: '/jalayee/new', key: 'vocab.jalayee', icon: Flame }] : []),
    { to: '/nikashi/bulk', key: 'nikashi.title', icon: PackageCheck },
    { to: '/kharaba/new', key: 'kharaba.title', icon: Trash2 },
    { to: '/labour', key: 'labour.giveAdvance', icon: Wallet },
  ];

  const reportLinks = [
    { to: '/pather/reports', key: 'pather.reportsTitle' },
    { to: '/kachi/reports', key: 'kachi.reportsTitle' },
    { to: '/nikashi/reports', key: 'nikashi.reportsTitle' },
    { to: '/jalayee/reports', key: 'jalayee.reportsTitle' },
    { to: '/stock', key: 'stock.title' },
    { to: '/sales', key: 'sales.title' },
    { to: '/parties', key: 'parties.title' },
    { to: '/sales/reports', key: 'sales.reportsTitle' },
  ];

  const masterLinks = [
    { to: '/pather/masters', key: 'pather.mastersTitle' },
    { to: '/kachi/masters', key: 'kachi.mastersTitle' },
    { to: '/nikashi/masters', key: 'nikashi.mastersTitle' },
    { to: '/jalayee/masters', key: 'jalayee.mastersTitle' },
  ];

  return (
    <section className="space-y-5">
      <BiText
        k="workHub.title"
        hiClassName="text-xl font-extrabold text-slate-900"
        enClassName="text-[13px] font-semibold text-slate-700"
      />

      <div className="space-y-2.5">
        <BiText
          k="workHub.entriesSection"
          hiClassName="text-base font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-700"
        />
        <div className="grid grid-cols-2 gap-2.5">
          {entryLinks.map(({ to, key, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex min-h-[54px] items-center gap-2.5 rounded-xl border-2 border-green-800 bg-green-800 px-3 py-2 text-white shadow-sm"
            >
              <Icon className="h-5 w-5 shrink-0 text-white" />
              <BiText
                k={key}
                hiClassName="text-base font-extrabold leading-tight text-white"
                enClassName="text-[13px] font-semibold leading-tight text-green-50"
              />
            </Link>
          ))}
        </div>
      </div>

      {canManage && (
        <>
          <div className="space-y-2.5">
            <BiText
              k="workHub.reportsSection"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-700"
            />
            <div className="space-y-2">
              {reportLinks.map(({ to, key }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex min-h-[48px] items-center gap-3 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-slate-900 shadow-sm"
                >
                  <BarChart3 className="h-5 w-5 shrink-0 text-green-800" />
                  <BiText
                    k={key}
                    hiClassName="text-base font-bold text-slate-900"
                    enClassName="text-[13px] font-semibold text-slate-700"
                  />
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <BiText
              k="workHub.mastersSection"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-700"
            />
            <div className="space-y-2">
              {masterLinks.map(({ to, key }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex min-h-[48px] items-center gap-3 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-slate-900 shadow-sm"
                >
                  <Settings2 className="h-5 w-5 shrink-0 text-green-800" />
                  <BiText
                    k={key}
                    hiClassName="text-base font-bold text-slate-900"
                    enClassName="text-[13px] font-semibold text-slate-700"
                  />
                </Link>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
