import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Search, AlertTriangle, User } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';

const TYPES = ['all', 'pathera', 'jamadar', 'kachi_bharayee', 'jalayee', 'nikashi', 'other'];

export default function LabourListPage() {
  const { t } = useTranslation();
  const [labours, setLabours] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [onlyDefaulters, setOnlyDefaulters] = useState(false);
  const [loading, setLoading] = useState(true);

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

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText
          k="labour.title"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-500"
        />
        <Link
          to="/labour/new"
          className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-700 px-3.5 py-2 text-white shadow"
        >
          <Plus className="h-5 w-5" />
          <BiText
            k="labour.add"
            layout="inline"
            hiClassName="text-sm font-extrabold"
            enClassName="text-[11px] text-green-100"
          />
        </Link>
      </div>

      {/* Big search box */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-500" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('labour.searchPlaceholder')}
          className="w-full rounded-xl border-2 border-slate-300 bg-white py-3 pl-11 pr-4 text-base font-semibold focus:border-green-700 focus:outline-none"
        />
      </div>

      {/* Filter chips */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setSelectedType(type)}
            className={`shrink-0 rounded-full border-2 px-3.5 py-1.5 ${
              selectedType === type
                ? 'border-green-700 bg-green-700 text-white'
                : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            <BiText
              k={type === 'all' ? 'common.all' : `labour.types.${type}`}
              layout="inline"
              hiClassName="text-xs font-bold"
              enClassName="text-[10px] opacity-80"
            />
          </button>
        ))}

        <button
          type="button"
          onClick={() => setOnlyDefaulters((v) => !v)}
          className={`shrink-0 rounded-full border-2 px-3.5 py-1.5 ${
            onlyDefaulters
              ? 'border-amber-600 bg-amber-500 text-white'
              : 'border-amber-400 bg-amber-50 text-amber-950'
          }`}
        >
          <BiText
            k="labour.defaulterFilter"
            layout="inline"
            hiClassName="text-xs font-bold"
            enClassName="text-[10px] opacity-80"
          />
        </button>
      </div>

      {/* List */}
      {loading ? (
        <div className="py-8 text-center">
          <BiText k="common.loading" className="items-center text-slate-600" />
        </div>
      ) : labours.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
          <BiText k="labour.noResults" className="items-center text-slate-600" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {labours.map((item) => {
            const bal = item.balancePaise || 0;
            const isDue = bal > 0;
            return (
              <Link
                key={item.id}
                to={`/labour/${item.id}`}
                className="flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm hover:border-green-600"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-slate-900">{item.name}</span>
                      {item.isDefaulter && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500 bg-amber-100 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                          <AlertTriangle className="h-3 w-3" />
                          <BiText k="labour.defaulterBadge" layout="inline" hiClassName="text-[11px] font-bold" enClassName="text-[10px]" />
                        </span>
                      )}
                    </div>
                    {[item.village, item.agentId?.name].filter(Boolean).length > 0 && (
                      <div className="text-xs font-medium text-slate-600">
                        {[item.village, item.agentId?.name].filter(Boolean).join(' • ')}
                      </div>
                    )}
                    <BiText
                      k={`labour.types.${item.labourType}`}
                      layout="inline"
                      hiClassName="text-xs font-semibold text-slate-600"
                      enClassName="text-[11px] text-slate-400"
                    />
                  </div>
                </div>

                {typeof item.balancePaise === 'number' && (
                  <div className="text-right">
                    <div
                      className={`text-lg font-black tabular-nums ${
                        isDue ? 'text-red-700' : 'text-green-700'
                      }`}
                    >
                      {formatRupees(bal)}
                    </div>
                    <BiText
                      k={bal > 0 ? 'labour.owesUs' : bal < 0 ? 'labour.weOwe' : 'labour.settled'}
                      layout="inline"
                      hiClassName={`text-[11px] font-bold ${isDue ? 'text-red-700' : 'text-green-700'}`}
                      enClassName="text-[10px] opacity-75"
                    />
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
