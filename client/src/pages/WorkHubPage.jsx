import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
  Hammer,
  ChevronRight,
  Search,
  Filter,
  Boxes,
  Mountain,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import { FEATURE_FLAGS } from '../config/featureFlags';
import BiText from '../components/BiText';

export default function WorkHubPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const { mode } = useDisplayMode();
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  const [reportQuery, setReportQuery] = useState('');
  const [reportCategory, setReportCategory] = useState('all');

  const entryLinks = [
    {
      to: '/mitti/new',
      key: 'mitti.title',
      descKey: 'workHub.mittiDesc',
      icon: Tractor,
      iconBg: 'bg-forest/10 text-forest',
      borderHover: 'hover:border-forest/40',
    },
    {
      to: '/pather/bulk',
      key: 'pather.title',
      descKey: 'workHub.patherDesc',
      icon: Plus,
      iconBg: 'bg-amber-100 text-amber-800',
      borderHover: 'hover:border-amber-400',
    },
    {
      to: '/kachi/bulk',
      key: 'kachi.title',
      descKey: 'workHub.kachiDesc',
      icon: Layers,
      iconBg: 'bg-amber-100 text-amber-800',
      borderHover: 'hover:border-amber-400',
    },
    ...(FEATURE_FLAGS.jalayee
      ? [
          {
            to: '/jalayee/new',
            key: 'vocab.jalayee',
            descKey: 'workHub.jalayeeDesc',
            icon: Flame,
            iconBg: 'bg-brick/10 text-brick',
            borderHover: 'hover:border-brick/40',
          },
        ]
      : []),
    {
      to: '/nikashi/bulk',
      key: 'nikashi.title',
      descKey: 'workHub.nikashiDesc',
      icon: PackageCheck,
      iconBg: 'bg-forest/10 text-forest',
      borderHover: 'hover:border-forest/40',
    },
    {
      to: '/kharaba/new',
      key: 'kharaba.title',
      descKey: 'workHub.kharabaDesc',
      icon: Trash2,
      iconBg: 'bg-danger/10 text-danger',
      borderHover: 'hover:border-danger/40',
    },
    {
      to: '/labour',
      key: 'labour.giveAdvance',
      descKey: 'workHub.advanceDesc',
      icon: Wallet,
      iconBg: 'bg-amber-100 text-amber-800',
      borderHover: 'hover:border-amber-400',
    },
    {
      to: '/raw-stock/consume',
      key: 'rawStock.consumeTitle',
      descKey: 'workHubExtra.rawConsumeDesc',
      icon: Flame,
      iconBg: 'bg-forest/10 text-forest',
      borderHover: 'hover:border-forest/40',
    },
  ];

  const reportLinks = useMemo(
    () => [
      { to: '/pather/reports', key: 'pather.reportsTitle', descKey: 'workHub.repPatherDesc', category: 'production' },
      { to: '/kachi/reports', key: 'kachi.reportsTitle', descKey: 'workHub.repKachiDesc', category: 'production' },
      { to: '/nikashi/reports', key: 'nikashi.reportsTitle', descKey: 'workHub.repNikashiDesc', category: 'production' },
      { to: '/jalayee/reports', key: 'jalayee.reportsTitle', descKey: 'workHub.repJalayeeDesc', category: 'production' },
      { to: '/stock', key: 'stock.title', descKey: 'workHub.repStockDesc', category: 'stock' },
      { to: '/raw-stock', key: 'rawStock.summaryTitle', descKey: 'workHubExtra.repRawStockDesc', category: 'stock' },
      { to: '/purchases', key: 'purchases.listTitle', descKey: 'workHubExtra.repPurchasesDesc', category: 'stock' },
      { to: '/purchases/reports', key: 'purchases.reportsTitle', descKey: 'workHubExtra.repPurchaseReportsDesc', category: 'stock' },
      { to: '/sales', key: 'sales.title', descKey: 'workHub.repSalesDesc', category: 'sales' },
      { to: '/parties', key: 'parties.title', descKey: 'workHub.repPartiesDesc', category: 'sales' },
      { to: '/sales/reports', key: 'sales.reportsTitle', descKey: 'workHub.repSalesDuesDesc', category: 'sales' },
    ],
    []
  );

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase();
    return reportLinks.filter((item) => {
      if (reportCategory !== 'all' && item.category !== reportCategory) return false;
      if (!q) return true;
      const hiTitle = t(item.key, { lng: 'hi' }).toLowerCase();
      const enTitle = t(item.key, { lng: 'en' }).toLowerCase();
      const hiDesc = t(item.descKey, { lng: 'hi' }).toLowerCase();
      const enDesc = t(item.descKey, { lng: 'en' }).toLowerCase();
      return hiTitle.includes(q) || enTitle.includes(q) || hiDesc.includes(q) || enDesc.includes(q);
    });
  }, [reportLinks, reportQuery, reportCategory, t]);

  const masterLinks = [
    {
      to: '/pather/masters',
      key: 'pather.mastersTitle',
      descKey: 'workHub.masPatherDesc',
      actionKey: 'workHub.manageSetup',
      icon: Boxes,
      iconBg: 'bg-brick/10 text-brick',
    },
    {
      to: '/kachi/masters',
      key: 'kachi.mastersTitle',
      descKey: 'workHub.masKachiDesc',
      actionKey: 'workHub.manageSetup',
      icon: Mountain,
      iconBg: 'bg-forest/10 text-forest',
    },
    {
      to: '/nikashi/masters',
      key: 'nikashi.mastersTitle',
      descKey: 'workHub.masNikashiDesc',
      actionKey: 'workHub.configure',
      icon: Settings2,
      iconBg: 'bg-amber-100 text-amber-800',
    },
    {
      to: '/jalayee/masters',
      key: 'jalayee.mastersTitle',
      descKey: 'workHub.masJalayeeDesc',
      actionKey: 'workHub.configure',
      icon: Flame,
      iconBg: 'bg-forest/10 text-forest',
    },
    {
      to: '/raw-materials/masters',
      key: 'rawMaterials.mastersTitle',
      descKey: 'workHubExtra.masRawMaterialDesc',
      actionKey: 'workHub.configure',
      icon: Boxes,
      iconBg: 'bg-brick/10 text-brick',
    },
  ];

  const categoryLabel = (catKey) =>
    mode === 'en'
      ? t(catKey, { lng: 'en' })
      : mode === 'hi'
        ? t(catKey, { lng: 'hi' })
        : `${t(catKey, { lng: 'hi' })} / ${t(catKey, { lng: 'en' })}`;

  return (
    <div className="space-y-6">
      {/* Work Page Header */}
      <section className="flex items-center justify-between gap-4 rounded-2xl border border-[#E5EAE6] bg-white px-5 py-4 shadow-sm sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
            <Hammer className="h-5 w-5" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <BiText
              k="workHub.title"
              className="block"
              hiClassName="text-xs font-bold uppercase tracking-wider text-forest"
              enClassName="text-[11px] font-semibold uppercase tracking-wider text-muted"
            />
            <BiText
              k="workHub.pageTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold text-ink sm:text-2xl"
              enClassName="text-xs font-semibold text-muted"
            />
            <BiText
              k="workHub.pageSubtitle"
              className="block"
              hiClassName="font-devanagari text-xs font-medium text-muted sm:text-sm"
              enClassName="text-[11px] text-muted"
            />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="hidden h-14 w-20 shrink-0 items-center justify-center rounded-xl bg-forest/5 sm:flex"
        >
          <svg viewBox="0 0 96 96" className="h-10 w-10">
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

      {/* SECTION ONE — DAILY ENTRIES */}
      <section className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
            <Layers className="h-4 w-4" />
          </div>
          <div className="flex flex-col gap-1">
            <BiText
              k="workHub.entriesSection"
              className="block"
              hiClassName="font-devanagari text-lg font-extrabold text-ink"
              enClassName="text-xs font-semibold text-muted"
            />
            <BiText
              k="workHub.entriesDesc"
              className="block"
              hiClassName="text-xs text-muted"
              enClassName="text-[11px] text-muted"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {entryLinks.map(({ to, key, descKey, icon: Icon, iconBg, borderHover }) => (
            <Link
              key={to}
              to={to}
              className={`group flex min-h-[76px] items-center justify-between gap-3 rounded-xl border border-[#E5EAE6] bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest ${borderHover}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <BiText
                    k={key}
                    className="block"
                    hiClassName="font-devanagari text-sm font-bold leading-snug text-ink"
                    enClassName="text-xs font-medium leading-tight text-muted"
                  />
                  <BiText
                    k={descKey}
                    className="block"
                    hiClassName="text-[11px] text-muted"
                    enClassName="text-[11px] text-muted"
                  />
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </section>

      {canManage && (
        <>
          {/* SECTION TWO — REPORTS */}
          <section className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div className="flex flex-col gap-1">
                  <BiText
                    k="workHub.reportsSection"
                    className="block"
                    hiClassName="font-devanagari text-lg font-extrabold text-ink"
                    enClassName="text-xs font-semibold text-muted"
                  />
                  <BiText
                    k="workHub.reportsDesc"
                    className="block"
                    hiClassName="text-xs text-muted"
                    enClassName="text-[11px] text-muted"
                  />
                </div>
              </div>

              {/* Search & Category Filter */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1 sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                    placeholder={t('workHub.searchReportsPlaceholder')}
                    aria-label={t('workHub.searchReportsPlaceholder')}
                    className="w-full rounded-xl border border-[#E5EAE6] bg-[#F5F7F5] py-2 pl-9 pr-3 text-sm text-ink placeholder:text-placeholder focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-forest/20"
                  />
                </div>

                <div className="relative">
                  <Filter
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                    aria-label={categoryLabel('workHub.filterAll')}
                    className="w-full rounded-xl border border-[#E5EAE6] bg-white py-2 pl-9 pr-8 text-sm font-medium text-ink focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 sm:w-auto"
                  >
                    <option value="all">{categoryLabel('workHub.filterAll')}</option>
                    <option value="production">{categoryLabel('workHub.filterProduction')}</option>
                    <option value="stock">{categoryLabel('workHub.filterStock')}</option>
                    <option value="sales">{categoryLabel('workHub.filterSales')}</option>
                  </select>
                </div>
              </div>
            </div>

            {filteredReports.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#E5EAE6] bg-[#F5F7F5] px-4 py-8 text-center">
                <BiText
                  k="workHub.noMatchingReports"
                  hiClassName="font-devanagari text-sm font-semibold text-muted"
                  enClassName="text-xs text-muted"
                />
                <button
                  type="button"
                  onClick={() => {
                    setReportQuery('');
                    setReportCategory('all');
                  }}
                  className="min-h-[36px] rounded-lg border border-[#E5EAE6] bg-white px-3 py-1 text-xs font-semibold text-forest hover:bg-cream"
                >
                  <BiText k="workHub.clearFilters" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filteredReports.map(({ to, key, descKey }) => (
                  <Link
                    key={to}
                    to={to}
                    className="group flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-[#E5EAE6] bg-white px-4 py-3 shadow-sm transition-all hover:border-forest/40 hover:bg-[#F5F7F5]/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
                        <BarChart3 className="h-5 w-5" />
                      </span>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <BiText
                          k={key}
                          className="block"
                          hiClassName="font-devanagari text-sm font-bold text-ink"
                          enClassName="text-xs font-medium text-muted"
                        />
                        <BiText
                          k={descKey}
                          className="block"
                          hiClassName="text-[11px] text-muted"
                          enClassName="text-[11px] text-muted"
                        />
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* SECTION THREE — MASTER SETUP */}
          <section className="rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div className="flex flex-col gap-1">
                <BiText
                  k="workHub.mastersSection"
                  className="block"
                  hiClassName="font-devanagari text-lg font-extrabold text-ink"
                  enClassName="text-xs font-semibold text-muted"
                />
                <BiText
                  k="workHub.mastersDesc"
                  className="block"
                  hiClassName="text-xs text-muted"
                  enClassName="text-[11px] text-muted"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {masterLinks.map(({ to, key, descKey, actionKey, icon: Icon, iconBg }) => (
                <Link
                  key={to}
                  to={to}
                  className="group flex min-h-[124px] flex-col justify-between gap-3 rounded-xl border border-[#E5EAE6] bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-forest/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <BiText
                        k={key}
                        className="block"
                        hiClassName="font-devanagari text-sm font-bold leading-snug text-ink"
                        enClassName="text-xs font-medium leading-tight text-muted"
                      />
                      <BiText
                        k={descKey}
                        className="block"
                        hiClassName="text-[11px] text-muted"
                        enClassName="text-[11px] text-muted"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#F5F7F5] px-2.5 py-1 text-xs font-bold text-forest group-hover:bg-forest group-hover:text-white">
                      <BiText k={actionKey} layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
