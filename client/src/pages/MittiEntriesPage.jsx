import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees } from '../utils/money';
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

export default function MittiEntriesPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  const [date, setDate] = useState(getTodayIST);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const url = canManage ? `/mitti-entries?date=${date}` : '/mitti-entries';
      const data = await apiRequest(url);
      setEntries(data.entries || []);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [canManage, date]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/mitti-entries/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadEntries();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText k="mitti.entriesTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-xs font-semibold text-slate-500" />
        <Link
          to="/mitti/new"
          className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-700 px-3.5 py-2 text-white shadow"
        >
          <Plus className="h-5 w-5" />
          <BiText k="mitti.title" layout="inline" hiClassName="text-sm font-extrabold" enClassName="text-[11px] text-green-100" />
        </Link>
      </div>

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
          {entries.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <p className="text-base font-extrabold text-slate-900">
                  {entry.mittiSourceId?.name || '—'}
                </p>
                <p className="text-xs text-slate-600">
                  {t(`mitti.materials.${entry.materialType}`)} • {formatMilli(entry.quantityMilli)}{' '}
                  {t(`mitti.units.${entry.unit}`)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canManage && typeof entry.costPaise === 'number' && (
                  <span className="text-sm font-extrabold text-slate-800">
                    {formatRupees(entry.costPaise)}
                  </span>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(entry)}
                    className="flex min-h-[44px] items-center rounded-xl border border-red-300 bg-red-50 px-2.5 text-red-800"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        summaryHi={`${deleteTarget?.mittiSourceId?.name || ''} एंट्री हटाएं`}
        summaryEn={`Delete ${deleteTarget?.mittiSourceId?.name || ''} entry`}
        submitting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </section>
  );
}
