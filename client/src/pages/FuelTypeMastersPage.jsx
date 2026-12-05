import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import BiText from '../components/BiText';

const UNITS = ['kg', 'quintal', 'tonne', 'other'];

export default function FuelTypeMastersPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const isOwner = activeRole === 'owner';

  const [fuelTypes, setFuelTypes] = useState([]);
  const [nameHi, setNameHi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [defaultUnit, setDefaultUnit] = useState('tonne');
  const [error, setError] = useState('');

  const loadFuelTypes = useCallback(async () => {
    try {
      const d = await apiRequest('/fuel-types');
      setFuelTypes(d.fuelTypes || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  }, [t]);

  useEffect(() => {
    loadFuelTypes();
  }, [loadFuelTypes]);

  const handleSeed = async () => {
    setError('');
    try {
      await apiRequest('/fuel-types/seed', { method: 'POST' });
      await loadFuelTypes();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!nameHi.trim() || !nameEn.trim()) return;
    setError('');
    try {
      await apiRequest('/fuel-types', {
        method: 'POST',
        body: JSON.stringify({ nameHi: nameHi.trim(), nameEn: nameEn.trim(), defaultUnit }),
      });
      setNameHi('');
      setNameEn('');
      await loadFuelTypes();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleDelete = async (id) => {
    await apiRequest(`/fuel-types/${id}`, { method: 'DELETE' });
    await loadFuelTypes();
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/jalayee"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="jalayee.mastersTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-700" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {isOwner && fuelTypes.length === 0 && (
        <button
          type="button"
          onClick={handleSeed}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-600 bg-amber-50 px-4 py-2.5 text-amber-950 font-bold"
        >
          <Sparkles className="h-5 w-5" />
          <BiText k="jalayee.seedDefaults" layout="inline" />
        </button>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="jalayee.fuelType" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAdd} className="space-y-2">
          <input
            type="text"
            value={nameHi}
            onChange={(e) => setNameHi(e.target.value)}
            placeholder={t('pather.itemNameHi')}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <input
            type="text"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder={t('pather.itemNameEn')}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <select
            value={defaultUnit}
            onChange={(e) => setDefaultUnit(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-base font-bold"
          >
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`jalayee.units.${u}`, { lng: 'hi' })} / {t(`jalayee.units.${u}`, { lng: 'en' })}
              </option>
            ))}
          </select>
          <button type="submit" className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-green-800 px-4 text-white font-bold">
            <Plus className="h-5 w-5" />
            <BiText k="jalayee.addFuelType" layout="inline" enClassName="text-[13px] text-green-50" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {fuelTypes.map((ft) => (
            <li key={ft.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-bold text-slate-900">{ft.nameHi} / {ft.nameEn}</p>
                <p className="text-[13px] text-slate-700">{t(`jalayee.units.${ft.defaultUnit}`)}</p>
              </div>
              <button type="button" onClick={() => handleDelete(ft.id)} className="min-h-[44px] px-2 text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
