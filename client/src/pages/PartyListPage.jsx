import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Search, Users, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';

export default function PartyListPage() {
  const { t } = useTranslation();
  const [parties, setParties] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [partyType, setPartyType] = useState('customer');
  const [mobile, setMobile] = useState('');
  const [openingRupees, setOpeningRupees] = useState('');
  const [supplierOpeningRupees, setSupplierOpeningRupees] = useState('');
  const [creditLimitRupees, setCreditLimitRupees] = useState('');
  const [saving, setSaving] = useState(false);

  const loadParties = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const data = await apiRequest(`/parties${qs}`);
      setParties(data.parties || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [search, t]);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  const handleAddParty = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest('/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          partyType,
          mobile: mobile.trim(),
          openingBalancePaise: openingRupees ? rupeesToPaise(openingRupees) : 0,
          supplierOpeningBalancePaise:
            (partyType === 'supplier' || partyType === 'both') && supplierOpeningRupees
              ? -Math.abs(rupeesToPaise(supplierOpeningRupees))
              : 0,
          creditLimitPaise: creditLimitRupees ? rupeesToPaise(creditLimitRupees) : null,
        }),
      });
      setShowAdd(false);
      setName('');
      setMobile('');
      setOpeningRupees('');
      setSupplierOpeningRupees('');
      setCreditLimitRupees('');
      await loadParties();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText
          k="parties.listTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3 text-white shadow"
        >
          {showAdd ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <BiText k="parties.addParty" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px] text-green-50" />
        </button>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddParty} className="space-y-3 rounded-2xl border-2 border-green-700 bg-white p-4 shadow-sm">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('parties.name')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />
          <div className="grid grid-cols-3 gap-2">
            {['customer', 'supplier', 'both'].map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => setPartyType(pt)}
                className={`min-h-[48px] rounded-xl border-2 px-2 py-1.5 ${
                  partyType === pt ? 'border-green-800 bg-green-800 text-white' : 'border-slate-300 text-slate-900'
                }`}
              >
                <BiText
                  k={`parties.types.${pt}`}
                  layout="inline"
                  hiClassName="text-sm font-bold"
                  enClassName={`text-[13px] ${partyType === pt ? 'text-green-100' : 'text-slate-600'}`}
                />
              </button>
            ))}
          </div>
          <input
            type="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder={t('parties.mobile')}
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={openingRupees}
              onChange={(e) => setOpeningRupees(e.target.value)}
              placeholder={t('parties.openingBalance')}
              className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
            />
            <input
              type="text"
              inputMode="decimal"
              value={creditLimitRupees}
              onChange={(e) => setCreditLimitRupees(e.target.value)}
              placeholder={t('parties.creditLimit')}
              className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
            />
          </div>
          {(partyType === 'supplier' || partyType === 'both') && (
            <input
              type="text"
              inputMode="decimal"
              value={supplierOpeningRupees}
              onChange={(e) => setSupplierOpeningRupees(e.target.value)}
              placeholder={t('supplierAccounting.supplierOpeningPayable')}
              className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
            />
          )}
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-green-800 px-4 py-2 text-white shadow disabled:opacity-50"
          >
            <BiText k="common.save" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-[13px] text-green-50" />
          </button>
        </form>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('common.search')}
          className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-10 pr-3 text-base"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : parties.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {parties.map((p) => {
            const bal = p.balancePaise || 0;
            const balClass = bal > 0 ? 'text-red-700' : bal < 0 ? 'text-green-800' : 'text-slate-700';
            const badgeKey = bal > 0 ? 'parties.due' : bal < 0 ? 'parties.advance' : 'parties.settled';
            return (
              <Link
                key={p.id}
                to={`/parties/${p.id}`}
                className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm"
              >
                <div className="flex items-center gap-2.5">
                  <Users className="h-5 w-5 shrink-0 text-slate-500" />
                  <div>
                    <p className="text-base font-extrabold text-slate-900">{p.name}</p>
                    {p.mobile && <p className="text-[13px] font-semibold text-slate-600">{p.mobile}</p>}
                  </div>
                </div>
                <div className="text-right">
                  {p.partyType === 'supplier' ? (
                    <>
                      <p className={`text-lg font-black tabular-nums ${(p.supplierBalancePaise || 0) < 0 ? 'text-red-700' : (p.supplierBalancePaise || 0) > 0 ? 'text-green-800' : 'text-slate-700'}`}>
                        {formatRupees(Math.abs(p.supplierBalancePaise || 0))}
                      </p>
                      <BiText
                        k={(p.supplierBalancePaise || 0) < 0 ? 'supplierAccounting.supplierPayable' : (p.supplierBalancePaise || 0) > 0 ? 'supplierAccounting.supplierAdvance' : 'parties.settled'}
                        layout="inline"
                        hiClassName={`text-xs font-bold ${(p.supplierBalancePaise || 0) < 0 ? 'text-red-700' : (p.supplierBalancePaise || 0) > 0 ? 'text-green-800' : 'text-slate-700'}`}
                        enClassName="text-[11px] font-semibold text-slate-600"
                      />
                    </>
                  ) : (
                    <>
                      <p className={`text-lg font-black tabular-nums ${balClass}`}>
                        {formatRupees(Math.abs(bal))}
                      </p>
                      <BiText
                        k={badgeKey}
                        layout="inline"
                        hiClassName={`text-xs font-bold ${balClass}`}
                        enClassName="text-[11px] font-semibold text-slate-600"
                      />
                      {p.partyType === 'both' && (p.supplierBalancePaise || 0) !== 0 && (
                        <p className="text-xs font-bold text-slate-600">
                          {t('supplierAccounting.supplierLane')}: {formatRupees(Math.abs(p.supplierBalancePaise))}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
