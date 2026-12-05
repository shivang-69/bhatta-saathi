import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

export default function PatherMastersPage() {
  const { t } = useTranslation();
  const [locations, setLocations] = useState([]);
  const [items, setItems] = useState([]);
  const [locName, setLocName] = useState('');
  const [itemHi, setItemHi] = useState('');
  const [itemEn, setItemEn] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [lData, iData] = await Promise.all([
        apiRequest('/pather-locations'),
        apiRequest('/product-items'),
      ]);
      setLocations(lData.locations || []);
      setItems(iData.items || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  }, [t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddLocation = async (e) => {
    e.preventDefault();
    if (!locName.trim()) return;
    setError('');
    try {
      await apiRequest('/pather-locations', {
        method: 'POST',
        body: JSON.stringify({ name: locName.trim() }),
      });
      setLocName('');
      await loadAll();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleDeleteLocation = async (id) => {
    try {
      await apiRequest(`/pather-locations/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!itemHi.trim() || !itemEn.trim()) return;
    setError('');
    try {
      await apiRequest('/product-items', {
        method: 'POST',
        body: JSON.stringify({ nameHi: itemHi.trim(), nameEn: itemEn.trim() }),
      });
      setItemHi('');
      setItemEn('');
      await loadAll();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleDeleteItem = async (id) => {
    try {
      await apiRequest(`/product-items/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to="/pather"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText
          k="pather.mastersTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-xs font-semibold text-slate-500"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Pather Locations */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="pather.location" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAddLocation} className="flex gap-2">
          <input
            type="text"
            value={locName}
            onChange={(e) => setLocName(e.target.value)}
            placeholder={t('pather.locationName')}
            className="flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <button
            type="submit"
            className="flex min-h-[48px] items-center gap-1 rounded-xl bg-green-700 px-4 text-white font-bold"
          >
            <Plus className="h-5 w-5" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {locations.map((loc) => (
            <li key={loc.id} className="flex items-center justify-between py-2.5">
              <span className="font-bold text-slate-900">{loc.name}</span>
              <button
                type="button"
                onClick={() => handleDeleteLocation(loc.id)}
                className="flex min-h-[44px] items-center rounded-xl px-2.5 text-red-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Product Items */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="pather.productItem" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAddItem} className="space-y-2">
          <input
            type="text"
            value={itemHi}
            onChange={(e) => setItemHi(e.target.value)}
            placeholder={t('pather.itemNameHi')}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <input
            type="text"
            value={itemEn}
            onChange={(e) => setItemEn(e.target.value)}
            placeholder={t('pather.itemNameEn')}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <button
            type="submit"
            className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-green-700 px-4 text-white font-bold"
          >
            <Plus className="h-5 w-5" />
            <BiText k="pather.addItem" layout="inline" enClassName="text-xs text-green-100" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-bold text-slate-900">{it.nameHi}</p>
                <p className="text-xs text-slate-500">{it.nameEn}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteItem(it.id)}
                className="flex min-h-[44px] items-center rounded-xl px-2.5 text-red-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
