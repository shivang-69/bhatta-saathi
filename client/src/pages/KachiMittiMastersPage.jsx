import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

export default function KachiMittiMastersPage() {
  const { t } = useTranslation();
  const [ghers, setGhers] = useState([]);
  const [sources, setSources] = useState([]);
  const [gherName, setGherName] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [gData, sData] = await Promise.all([
        apiRequest('/ghers'),
        apiRequest('/mitti-sources'),
      ]);
      setGhers(gData.ghers || []);
      setSources(sData.sources || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  }, [t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddGher = async (e) => {
    e.preventDefault();
    if (!gherName.trim()) return;
    await apiRequest('/ghers', { method: 'POST', body: JSON.stringify({ name: gherName.trim() }) });
    setGherName('');
    await loadAll();
  };

  const handleDeleteGher = async (id) => {
    await apiRequest(`/ghers/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleAddSource = async (e) => {
    e.preventDefault();
    if (!sourceName.trim()) return;
    await apiRequest('/mitti-sources', {
      method: 'POST',
      body: JSON.stringify({ name: sourceName.trim() }),
    });
    setSourceName('');
    await loadAll();
  };

  const handleDeleteSource = async (id) => {
    await apiRequest(`/mitti-sources/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to="/kachi"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="kachi.mastersTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Ghers */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="kachi.gher" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAddGher} className="flex gap-2">
          <input
            type="text"
            value={gherName}
            onChange={(e) => setGherName(e.target.value)}
            placeholder={t('kachi.gherName')}
            className="flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <button type="submit" className="flex min-h-[48px] items-center rounded-xl bg-green-700 px-4 text-white">
            <Plus className="h-5 w-5" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {ghers.map((g) => (
            <li key={g.id} className="flex items-center justify-between py-2.5">
              <span className="font-bold text-slate-900">{g.name}</span>
              <button type="button" onClick={() => handleDeleteGher(g.id)} className="min-h-[44px] px-2 text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Mitti Sources */}
      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="mitti.source" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAddSource} className="flex gap-2">
          <input
            type="text"
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            placeholder={t('mitti.sourceName')}
            className="flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <button type="submit" className="flex min-h-[48px] items-center rounded-xl bg-green-700 px-4 text-white">
            <Plus className="h-5 w-5" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2.5">
              <span className="font-bold text-slate-900">{s.name}</span>
              <button type="button" onClick={() => handleDeleteSource(s.id)} className="min-h-[44px] px-2 text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
