import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  HandCoins,
  Layers,
  MapPin,
  MoreHorizontal,
  Plus,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import labourBg from '../assets/kiln-labour-bg.jpg';

const TYPES = ['all', 'pathera', 'jamadar', 'kachi_bharayee', 'jalayee', 'nikashi', 'other'];

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function LabourListPage() {
  const { t } = useTranslation();
  const [labours, setLabours] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [onlyDefaulters, setOnlyDefaulters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [advanceLimitPaise, setAdvanceLimitPaise] = useState(null);

  const [advanceTarget, setAdvanceTarget] = useState(null);
  const [advanceRupees, setAdvanceRupees] = useState('');
  const [advanceNote, setAdvanceNote] = useState('');
  const [advanceSubmitting, setAdvanceSubmitting] = useState(false);
  const [advanceError, setAdvanceError] = useState('');
  const [advanceReqId, setAdvanceReqId] = useState(() => makeUuid());

  const loadLabours = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (selectedType !== 'all') params.set('labourType', selectedType);
      if (onlyDefaulters) params.set('isDefaulter', 'true');
      const data = await apiRequest(`/labour?${params.toString()}`);
      setLabours(data.labours || []);
    } catch {
      setLabours([]);
    } finally {
      setLoading(false);
    }
  }, [search, selectedType, onlyDefaulters]);

  useEffect(() => {
    const timer = setTimeout(loadLabours, 200);
    return () => clearTimeout(timer);
  }, [loadLabours]);

  useEffect(() => {
    apiRequest('/kiln')
      .then((d) => setAdvanceLimitPaise(d.kiln?.settings?.advanceLimitPaise ?? null))
      .catch(() => {});
  }, []);

  const openAdvanceModal = (worker) => {
    setAdvanceTarget(worker);
    setAdvanceRupees('');
    setAdvanceNote('');
    setAdvanceError('');
    setAdvanceReqId(makeUuid());
  };

  const closeAdvanceModal = () => {
    if (advanceSubmitting) return;
    setAdvanceTarget(null);
    setAdvanceError('');
  };

  let amountPaise = 0;
  try {
    if (advanceRupees && Number(advanceRupees) > 0) amountPaise = rupeesToPaise(advanceRupees);
  } catch {
    amountPaise = 0;
  }

  const exceedsLimit =
    advanceTarget &&
    advanceLimitPaise !== null &&
    (advanceTarget.balancePaise || 0) + amountPaise > advanceLimitPaise;

  const handleAdvanceSubmit = async (e) => {
    e.preventDefault();
    if (!advanceTarget || amountPaise <= 0 || advanceSubmitting) return;
    setAdvanceSubmitting(true);
    setAdvanceError('');
    try {
      await apiRequest('/advances', {
        method: 'POST',
        body: JSON.stringify({
          labourId: advanceTarget.id,
          amountPaise,
          entryDate: getTodayIST(),
          mode: 'cash',
          note: advanceNote.trim(),
          clientRequestId: advanceReqId,
        }),
      });
      setAdvanceTarget(null);
      loadLabours();
    } catch (err) {
      setAdvanceError(err.message || t('common.errorGeneric'));
    } finally {
      setAdvanceSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <header
        data-testid="labour-hero-banner"
        className="relative flex min-h-[140px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-[#17633D] bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[170px] sm:px-6"
        style={{ backgroundImage: `url(${labourBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/75 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF6EC] text-[#17633D] shadow-sm">
            <Users className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="labour.heroTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BiText
            k="labour.title"
            hiClassName="text-xl font-extrabold text-[#243129]"
            enClassName="text-xs font-semibold text-[#68736C]"
          />
          {!loading && labours.length > 0 && (
            <span className="rounded-full border border-[#E5EAE6] bg-white px-2.5 py-0.5 text-xs font-bold text-[#17633D]">
              {labours.length}
            </span>
          )}
        </div>
        <Link
          to="/labour/new"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#17633D] px-4 py-2 text-white shadow-sm transition hover:bg-[#104A31]"
        >
          <Plus className="h-4 w-4" />
          <BiText
            k="labour.add"
            layout="inline"
            hiClassName="text-sm font-bold"
            enClassName="text-xs text-green-100"
          />
        </Link>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-[#68736C]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('labour.searchPlaceholder')}
          className="w-full rounded-xl border border-[#E5EAE6] bg-white py-3 pl-11 pr-4 text-sm font-semibold text-[#243129] shadow-sm focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
        />
      </div>

      {/* Pill Filters */}
      <div className="pill-scrollbar flex gap-2 overflow-x-auto pb-2 md:flex-wrap">
        {TYPES.map((type) => {
          const active = selectedType === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedType(type)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 transition ${
                active
                  ? 'border-[#17633D] bg-[#17633D] text-white shadow-sm'
                  : 'border-[#E5EAE6] bg-white text-[#243129] hover:border-slate-300 hover:bg-[#F5F7F5]'
              }`}
            >
              <BiText
                k={type === 'all' ? 'common.all' : `labour.types.${type}`}
                layout="inline"
                hiClassName="text-xs font-bold"
                enClassName="text-[11px] opacity-85"
              />
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setOnlyDefaulters((v) => !v)}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 transition ${
            onlyDefaulters
              ? 'border-[#D99832] bg-[#D99832] text-white shadow-sm'
              : 'border-[#D99832]/50 bg-amber-50 text-amber-900 hover:bg-amber-100'
          }`}
        >
          <BiText
            k="labour.defaulterFilter"
            layout="inline"
            hiClassName="text-xs font-bold"
            enClassName="text-[11px] opacity-85"
          />
        </button>
      </div>

      {/* Worker Cards */}
      {loading ? (
        <div className="py-8 text-center">
          <BiText k="common.loading" className="items-center text-[#68736C]" />
        </div>
      ) : labours.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5EAE6] bg-white p-6 text-center shadow-sm">
          <BiText k="labour.noResults" className="items-center text-[#68736C]" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {labours.map((item) => {
            const bal = item.balancePaise || 0;
            const isDue = bal > 0;
            const isSelected = advanceTarget?.id === item.id;
            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm transition ${
                  isSelected
                    ? 'border-[#17633D] bg-green-50/20 ring-1 ring-[#17633D]/20'
                    : item.isDefaulter
                    ? 'border-amber-300 hover:border-amber-400'
                    : 'border-[#E5EAE6] hover:border-[#17633D]/40'
                }`}
              >
                <Link to={`/labour/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F5F7F5] text-[#17633D]">
                    <User className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-extrabold text-[#243129]">{item.name}</span>
                      {item.isDefaulter && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#D99832]/50 bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900">
                          <AlertTriangle className="h-3 w-3" />
                          <BiText k="labour.defaulterBadge" layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[10px]" />
                        </span>
                      )}
                    </div>
                    {[item.village, item.agentId?.name].filter(Boolean).length > 0 && (
                      <div className="truncate text-xs font-medium text-[#68736C]">
                        {[item.village, item.agentId?.name].filter(Boolean).join(' • ')}
                      </div>
                    )}
                    <BiText
                      k={`labour.types.${item.labourType}`}
                      layout="inline"
                      hiClassName="text-xs font-semibold text-[#68736C]"
                      enClassName="text-[11px] text-[#68736C]/80"
                    />
                  </div>
                </Link>

                <div className="flex items-center gap-3">
                  {typeof item.balancePaise === 'number' && (
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold tabular-nums sm:text-lg ${
                          isDue ? 'text-[#BD4545]' : 'text-[#17633D]'
                        }`}
                      >
                        {formatRupees(Math.abs(bal))}
                      </div>
                      <BiText
                        k={bal > 0 ? 'labour.owesUs' : bal < 0 ? 'labour.weOwe' : 'labour.settled'}
                        layout="inline"
                        hiClassName={`text-[11px] font-bold ${isDue ? 'text-[#BD4545]' : 'text-[#17633D]'}`}
                        enClassName="text-[10px] opacity-80"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => openAdvanceModal(item)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#17633D]/30 bg-[#F5F7F5] px-3 py-2 text-xs font-bold text-[#17633D] transition hover:bg-[#17633D] hover:text-white"
                  >
                    <HandCoins className="h-4 w-4 shrink-0" />
                    <BiText k="labour.giveAdvance" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                  </button>

                  <Link
                    to={`/labour/${item.id}`}
                    aria-label={`${item.name} details`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5EAE6] bg-white text-[#68736C] transition hover:bg-[#F5F7F5] hover:text-[#243129]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Give Advance Modal */}
      {advanceTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="give-advance-modal-title"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E5EAE6] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5" id="give-advance-modal-title">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-[#17633D]">
                  <HandCoins className="h-5 w-5" />
                </div>
                <BiText
                  k="labour.giveAdvance"
                  layout="inline"
                  hiClassName="text-base font-extrabold text-[#243129]"
                  enClassName="text-xs font-semibold text-[#68736C]"
                />
              </div>
              <button
                type="button"
                onClick={closeAdvanceModal}
                aria-label={t('common.cancel')}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68736C] hover:bg-[#F5F7F5] hover:text-[#243129]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 rounded-xl bg-[#F5F7F5] p-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#243129]">
                <User className="h-4 w-4 text-[#17633D]" />
                <span>{advanceTarget.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#68736C]">
                {advanceTarget.village && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {advanceTarget.village}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  <BiText k={`labour.types.${advanceTarget.labourType}`} layout="inline" />
                </span>
              </div>
            </div>

            <form onSubmit={handleAdvanceSubmit} className="space-y-4">
              {advanceError && (
                <div role="alert" className="rounded-xl border border-[#BD4545] bg-[#FFF1F1] p-2.5 text-xs font-bold text-[#BD4545]">
                  {advanceError}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#243129]">
                  <BiText k="labour.amountRupees" layout="inline" /> *
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-2.5 text-sm font-bold text-[#68736C]">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    autoFocus
                    value={advanceRupees}
                    onChange={(e) => setAdvanceRupees(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#E5EAE6] bg-white py-2.5 pl-8 pr-3.5 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
                  />
                </div>
              </div>

              {exceedsLimit && (
                <div className="flex items-center gap-2 rounded-xl border border-[#D99832]/50 bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#D99832]" />
                  <BiText k="labour.advanceLimitWarning" layout="inline" />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#243129]">
                  <BiText k="labour.note" layout="inline" />
                </label>
                <textarea
                  rows={2}
                  value={advanceNote}
                  onChange={(e) => setAdvanceNote(e.target.value)}
                  placeholder={t('labour.note')}
                  className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeAdvanceModal}
                  disabled={advanceSubmitting}
                  className="rounded-xl border border-[#E5EAE6] bg-white px-4 py-2.5 text-xs font-bold text-[#243129] hover:bg-[#F5F7F5]"
                >
                  <BiText k="common.cancel" layout="inline" />
                </button>
                <button
                  type="submit"
                  disabled={amountPaise <= 0 || advanceSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#17633D] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#104A31] disabled:opacity-50"
                >
                  <HandCoins className="h-4 w-4" />
                  <BiText k={advanceSubmitting ? 'common.saving' : 'labour.giveAdvance'} layout="inline" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
