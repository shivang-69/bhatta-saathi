import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, BarChart3, Settings2, Edit3, Trash2, Check, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees, paiseToRupees, rupeesToPaise } from '../utils/money';
import BiText from '../components/BiText';
import ConfirmActionModal from '../components/ConfirmActionModal';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatMilli(milli) {
  const whole = Math.floor((milli || 0) / 1000);
  const rem = (milli || 0) % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
}

export default function JalayeeEntriesPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  const [date, setDate] = useState(getTodayIST);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editQty, setEditQty] = useState('');
  const [editCostRupees, setEditCostRupees] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const url = canManage ? `/jalayee?date=${date}` : '/jalayee';
      const data = await apiRequest(url);
      setEntries(data.entries || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [canManage, date, t]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setEditQty(formatMilli(entry.fuelQuantityMilli));
    setEditCostRupees(
      typeof entry.fuelCostPaise === 'number' ? paiseToRupees(entry.fuelCostPaise) : ''
    );
  };

  const handleSaveEdit = async (entryId) => {
    setSavingEdit(true);
    setError('');
    try {
      const payload = { fuelQuantity: editQty };
      if (editCostRupees !== '') {
        payload.fuelCostPaise = rupeesToPaise(editCostRupees);
      }
      await apiRequest(`/jalayee/${entryId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditingId(null);
      await loadEntries();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/jalayee/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadEntries();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText k="jalayee.entriesTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-700" />
        <Link
          to="/jalayee/new"
          className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3.5 py-2 text-white shadow"
        >
          <Plus className="h-5 w-5" />
          <BiText k="jalayee.title" layout="inline" hiClassName="text-sm font-extrabold" enClassName="text-[13px] text-green-50" />
        </Link>
      </div>

      {canManage && (
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            to="/jalayee/reports"
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-slate-900"
          >
            <BarChart3 className="h-5 w-5 text-green-800" />
            <BiText k="jalayee.reportsTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
          </Link>
          <Link
            to="/jalayee/masters"
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-slate-900"
          >
            <Settings2 className="h-5 w-5 text-green-800" />
            <BiText k="jalayee.mastersTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
          </Link>
        </div>
      )}

      {canManage && (
        <div className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
          />
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center">
          <BiText k="common.loading" className="items-center" />
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
          <BiText k="common.noEntries" className="items-center text-slate-600" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const isEditing = editingId === entry.id;
            return (
              <div key={entry.id} className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-extrabold text-slate-900">
                      {entry.gherId?.name || '—'}
                    </p>
                    <p className="text-[13px] font-semibold text-slate-700">
                      {entry.fuelTypeId?.nameHi} / {entry.fuelTypeId?.nameEn} •{' '}
                      {t(`jalayee.stages.${entry.stage}`)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black text-green-900">
                      {formatMilli(entry.fuelQuantityMilli)} {t(`jalayee.units.${entry.fuelUnit}`)}
                    </p>
                    {canManage && typeof entry.fuelCostPaise === 'number' && (
                      <p className="text-sm font-extrabold text-slate-800">
                        {formatRupees(entry.fuelCostPaise)}
                      </p>
                    )}
                  </div>
                </div>

                {canManage && !isEditing && (
                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-slate-800"
                    >
                      <Edit3 className="h-4 w-4" />
                      <BiText k="pather.editEntry" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(entry)}
                      className="flex min-h-[44px] items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-red-900"
                    >
                      <Trash2 className="h-4 w-4" />
                      <BiText k="pather.deleteEntry" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px]" />
                    </button>
                  </div>
                )}

                {canManage && isEditing && (
                  <div className="space-y-2 border-t border-slate-200 pt-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editQty}
                        onChange={(e) => setEditQty(e.target.value)}
                        className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
                      />
                      <input
                        type="text"
                        value={editCostRupees}
                        onChange={(e) => setEditCostRupees(e.target.value)}
                        placeholder={t('jalayee.fuelCostRupees')}
                        className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-300"
                      >
                        <X className="h-4 w-4" />
                        <BiText k="common.cancel" layout="inline" hiClassName="text-xs font-bold" />
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(entry.id)}
                        className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-green-800 text-white disabled:opacity-60"
                      >
                        <Check className="h-4 w-4" />
                        <BiText k="common.save" layout="inline" hiClassName="text-xs font-bold" enClassName="text-[11px] text-green-50" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        summaryHi={`${deleteTarget?.gherId?.name || ''} की जलाई एंट्री हटाएं`}
        summaryEn={`Delete jalayee entry for ${deleteTarget?.gherId?.name || ''}`}
        submitting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </section>
  );
}
