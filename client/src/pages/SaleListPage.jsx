import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, BarChart3, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber, formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import ConfirmActionModal from '../components/ConfirmActionModal';

export default function SaleListPage() {
  const { t } = useTranslation();
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/sales');
      setSales(data.sales || []);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/sales/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadSales();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText k="sales.listTitle" hiClassName="text-xl font-extrabold text-slate-900" enClassName="text-[13px] font-semibold text-slate-600" />
        <div className="flex items-center gap-2">
          <Link
            to="/sales/reports"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 text-slate-900"
          >
            <BarChart3 className="h-4 w-4" />
            <BiText k="sales.dailyReport" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
          </Link>
          <Link
            to="/sales/new"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3 text-white shadow"
          >
            <Plus className="h-4 w-4" />
            <BiText k="sales.newTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px] text-green-50" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : sales.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {sales.map((s) => {
            const totalQty = (s.lines || []).reduce((sum, l) => sum + l.quantity, 0);
            return (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-sm">
                <div>
                  <p className="text-base font-extrabold text-slate-900">
                    {s.partyId?.name || ''} · {formatIndianNumber(totalQty)}
                  </p>
                  <p className="text-[13px] font-semibold text-slate-600">
                    {s.entryDate} {s.vehicleNo ? `· ${s.vehicleNo}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <p className="text-base font-black text-green-800">{formatRupees(s.totalPaise)}</p>
                    {s.receivedNowPaise > 0 && (
                      <p className="text-[12px] font-bold text-slate-600">
                        {formatRupees(s.receivedNowPaise)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(s)}
                    className="flex min-h-[48px] min-w-[48px] items-center justify-center text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        summaryHi={deleteTarget ? `${deleteTarget.partyId?.name || ''} · ${formatRupees(deleteTarget.totalPaise)}` : ''}
        summaryEn={deleteTarget ? `${deleteTarget.entryDate} · ${formatRupees(deleteTarget.totalPaise)}` : ''}
        submitting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </section>
  );
}
