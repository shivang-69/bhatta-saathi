import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

export default function ChakkaMastersPage() {
  const { t } = useTranslation();
  const [chakkas, setChakkas] = useState([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const loadChakkas = useCallback(async () => {
    try {
      const d = await apiRequest('/chakkas');
      setChakkas(d.chakkas || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  }, [t]);

  useEffect(() => {
    loadChakkas();
  }, [loadChakkas]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiRequest('/chakkas', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
    setName('');
    await loadChakkas();
  };

  const handleDelete = async (id) => {
    await apiRequest(`/chakkas/${id}`, { method: 'DELETE' });
    await loadChakkas();
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/nikashi"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <BiText k="nikashi.mastersTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <BiText k="nikashi.chakka" layout="inline" hiClassName="text-lg font-extrabold" />
        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('nikashi.chakkaName')}
            className="flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base"
          />
          <button type="submit" className="flex min-h-[48px] items-center rounded-xl bg-green-700 px-4 text-white">
            <Plus className="h-5 w-5" />
          </button>
        </form>
        <ul className="divide-y divide-slate-200">
          {chakkas.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2.5">
              <span className="font-bold text-slate-900">{c.name}</span>
              <button type="button" onClick={() => handleDelete(c.id)} className="min-h-[44px] px-2 text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
