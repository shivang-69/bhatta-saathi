import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

const CATEGORIES = ['coal', 'wood', 'mitti', 'sand', 'other'];
const WEIGHT_UNITS = new Set(['kg', 'quintal', 'tonne']);
const ALL_UNITS = ['kg', 'quintal', 'tonne', 'trolley', 'truck', 'tractor', 'bag', 'other'];
const BASE_UNIT_OPTIONS = ['kg', 'trolley', 'truck', 'tractor', 'bag', 'other'];

export default function RawMaterialMastersPage() {
  const { t } = useTranslation();
  const [materials, setMaterials] = useState([]);
  const [fuelTypes, setFuelTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [nameHi, setNameHi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [category, setCategory] = useState('coal');
  const [baseUnit, setBaseUnit] = useState('kg');
  const [fuelTypeId, setFuelTypeId] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [conversions, setConversions] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [matRes, ftRes] = await Promise.all([
        apiRequest('/raw-materials'),
        apiRequest('/fuel-types?isActive=true'),
      ]);
      setMaterials(matRes.materials || []);
      setFuelTypes(ftRes.fuelTypes || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addConversionRow = () => {
    const available = ALL_UNITS.filter(
      (u) => u !== baseUnit && !(baseUnit === 'kg' && WEIGHT_UNITS.has(u))
    );
    const defaultFrom = available[0] || 'trolley';
    setConversions([...conversions, { fromUnit: defaultFrom, numerator: '1', denominator: '1' }]);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!nameHi.trim() || !nameEn.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest('/raw-materials', {
        method: 'POST',
        body: JSON.stringify({
          nameHi: nameHi.trim(),
          nameEn: nameEn.trim(),
          category,
          baseUnit,
          fuelTypeId: fuelTypeId || null,
          reorderLevel: reorderLevel.trim() ? reorderLevel.trim() : null,
          unitConversions: conversions.map((c) => ({
            fromUnit: c.fromUnit,
            numerator: parseInt(c.numerator, 10) || 1,
            denominator: parseInt(c.denominator, 10) || 1,
          })),
        }),
      });
      setShowForm(false);
      setNameHi('');
      setNameEn('');
      setFuelTypeId('');
      setReorderLevel('');
      setConversions([]);
      await loadData();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (mat) => {
    setError('');
    try {
      await apiRequest(`/raw-materials/${mat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !mat.isActive }),
      });
      await loadData();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            to="/work"
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <BiText
            k="rawMaterials.mastersTitle"
            hiClassName="text-xl font-extrabold text-slate-900"
            enClassName="text-[13px] font-semibold text-slate-600"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3.5 py-2 text-white shadow"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <BiText
            k="rawMaterials.addMaterial"
            layout="inline"
            hiClassName="text-sm font-bold"
            enClassName="text-[12px] text-green-100"
          />
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-800">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="space-y-3 rounded-2xl border-2 border-green-800 bg-white p-4 shadow">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rm-name-hi" className="mb-1 block">
                <BiText k="rawMaterials.nameHi" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <input
                id="rm-name-hi"
                required
                value={nameHi}
                onChange={(e) => setNameHi(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="rm-name-en" className="mb-1 block">
                <BiText k="rawMaterials.nameEn" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <input
                id="rm-name-en"
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="rm-cat" className="mb-1 block">
                <BiText k="rawMaterials.category" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <select
                id="rm-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`rawMaterials.categories.${c}`, { lng: 'hi' })} / {t(`rawMaterials.categories.${c}`, { lng: 'en' })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-unit" className="mb-1 block">
                <BiText k="rawMaterials.baseUnit" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <select
                id="rm-unit"
                value={baseUnit}
                onChange={(e) => setBaseUnit(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              >
                {BASE_UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {t(`rawMaterials.units.${u}`, { lng: 'hi' })} / {t(`rawMaterials.units.${u}`, { lng: 'en' })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-fuel" className="mb-1 block">
                <BiText k="rawMaterials.fuelTypeLink" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <select
                id="rm-fuel"
                value={fuelTypeId}
                onChange={(e) => setFuelTypeId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              >
                <option value="">{t('rawMaterials.noFuelLink')}</option>
                {fuelTypes.map((ft) => (
                  <option key={ft.id} value={ft.id}>
                    {ft.nameHi} / {ft.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-reorder" className="mb-1 block">
                <BiText k="rawMaterials.reorderLevel" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              </label>
              <input
                id="rm-reorder"
                type="number"
                step="0.001"
                min="0"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-base"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <BiText k="rawMaterials.conversions" layout="inline" hiClassName="text-sm font-bold text-slate-800" enClassName="text-xs text-slate-500" />
              <button
                type="button"
                onClick={addConversionRow}
                className="min-h-[40px] rounded-lg border border-green-800 px-3 text-xs font-bold text-green-900"
              >
                + {t('rawMaterials.addConversion')}
              </button>
            </div>
            <p className="text-xs text-slate-500">{t('rawMaterials.conversionHelp')}</p>
            {conversions.map((c, idx) => (
              <div key={idx} className="grid grid-cols-4 items-center gap-2">
                <select
                  value={c.fromUnit}
                  onChange={(e) => {
                    const next = [...conversions];
                    next[idx] = { ...next[idx], fromUnit: e.target.value };
                    setConversions(next);
                  }}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2 text-sm"
                >
                  {ALL_UNITS.filter((u) => u !== baseUnit && !(baseUnit === 'kg' && WEIGHT_UNITS.has(u))).map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={c.numerator}
                  onChange={(e) => {
                    const next = [...conversions];
                    next[idx] = { ...next[idx], numerator: e.target.value };
                    setConversions(next);
                  }}
                  placeholder={t('rawMaterials.numerator')}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2 text-sm"
                />
                <input
                  type="number"
                  min="1"
                  value={c.denominator}
                  onChange={(e) => {
                    const next = [...conversions];
                    next[idx] = { ...next[idx], denominator: e.target.value };
                    setConversions(next);
                  }}
                  placeholder={t('rawMaterials.denominator')}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setConversions(conversions.filter((_, i) => i !== idx))}
                  className="flex min-h-[44px] items-center justify-center rounded-lg border border-red-200 text-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[50px] w-full rounded-xl bg-green-800 px-4 py-2 font-bold text-white disabled:opacity-50"
          >
            <BiText k={saving ? 'common.saving' : 'common.save'} layout="inline" hiClassName="text-base font-bold" enClassName="text-xs text-green-100" />
          </button>
        </form>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : materials.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.noEntries" hiClassName="text-base font-semibold text-slate-600" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {materials.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <p className="text-base font-bold text-slate-900">{m.nameHi} / {m.nameEn}</p>
                <p className="text-xs text-slate-600">
                  {t(`rawMaterials.categories.${m.category}`)} • {m.baseUnit}
                  {m.reorderLevelMilli !== null && m.reorderLevelMilli !== undefined
                    ? ` • Alert ≤ ${m.reorderLevelMilli / 1000} ${m.baseUnit}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleActive(m)}
                className={`min-h-[40px] rounded-xl px-3 text-xs font-bold ${
                  m.isActive ? 'bg-green-100 text-green-900' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {m.isActive ? t('common.active') : t('common.inactive')}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
