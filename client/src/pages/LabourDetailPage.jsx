import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Wallet,
  Banknote,
  Undo2,
  CheckCircle2,
  AlertTriangle,
  Edit3,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';
import ConfirmActionModal from '../components/ConfirmActionModal';

export default function LabourDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { activeRole } = useAuth();
  const canViewFinance = activeRole === 'owner' || activeRole === 'accountant';

  const [labour, setLabour] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [defaulterNote, setDefaulterNote] = useState('');
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [settling, setSettling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const lData = await apiRequest(`/labour/${id}`);
      setLabour(lData.labour);
      setDefaulterNote(lData.labour.defaulterNote || '');

      if (canViewFinance) {
        const ledData = await apiRequest(`/labour/${id}/ledger?limit=50`);
        setLedger(ledData);
      }
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [id, canViewFinance, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleDefaulter = async () => {
    if (!labour) return;
    try {
      const next = !labour.isDefaulter;
      const data = await apiRequest(`/labour/${id}/defaulter`, {
        method: 'PATCH',
        body: JSON.stringify({ isDefaulter: next, defaulterNote }),
      });
      setLabour(data.labour);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSettle = async () => {
    setSettling(true);
    try {
      await apiRequest(`/labour/${id}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'cash',
          clientRequestId: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        }),
      });
      setSettleModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.message);
      setSettleModalOpen(false);
    } finally {
      setSettling(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 text-center">
        <BiText k="common.loading" className="items-center" />
      </div>
    );
  }

  if (!labour) {
    return (
      <div className="rounded-xl border-2 border-red-600 bg-red-50 p-4 font-bold text-red-900">
        {error || t('common.errorGeneric')}
      </div>
    );
  }

  const bal = labour.balancePaise || 0;
  const isDue = bal > 0;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/labour"
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-slate-800"
        >
          <ArrowLeft className="h-5 w-5" />
          <BiText k="common.back" layout="inline" hiClassName="text-sm font-bold" />
        </Link>

        {canViewFinance && (
          <Link
            to={`/labour/${id}/edit`}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-slate-800"
          >
            <Edit3 className="h-4 w-4" />
            <BiText k="labour.edit" layout="inline" hiClassName="text-sm font-bold" />
          </Link>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Profile + Balance Card */}
      <div
        className={`rounded-2xl border-2 p-4 shadow-sm ${
          isDue ? 'border-red-600 bg-red-50' : 'border-green-600 bg-green-50'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black text-slate-900">{labour.name}</h2>
            <BiText k={`labour.types.${labour.labourType}`} layout="inline" hiClassName="text-sm font-bold text-slate-700" />
            {labour.village && <p className="mt-0.5 text-xs text-slate-600">{labour.village}</p>}
          </div>
          {typeof labour.balancePaise === 'number' && (
            <div className="text-right">
              <div className={`text-2xl font-black tabular-nums ${isDue ? 'text-red-800' : 'text-green-800'}`}>
                {formatRupees(Math.abs(bal))}
              </div>
              <BiText
                k={bal > 0 ? 'labour.owesUs' : bal < 0 ? 'labour.weOwe' : 'labour.settled'}
                layout="inline"
                hiClassName={`text-xs font-extrabold ${isDue ? 'text-red-800' : 'text-green-800'}`}
              />
            </div>
          )}
        </div>
      </div>

      {/* Big Action Buttons */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Link
          to={`/labour/${id}/advance`}
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-white shadow"
        >
          <Wallet className="h-5 w-5" />
          <BiText k="labour.giveAdvance" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-xs text-amber-100" />
        </Link>

        <Link
          to={`/labour/${id}/payment?type=wage_payment`}
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3 text-white shadow"
        >
          <Banknote className="h-5 w-5" />
          <BiText k="labour.wagePayment" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-xs text-green-100" />
        </Link>

        <Link
          to={`/labour/${id}/payment?type=advance_return`}
          className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-green-700 bg-white px-4 py-3 text-green-900"
        >
          <Undo2 className="h-5 w-5" />
          <BiText k="labour.advanceReturn" layout="inline" hiClassName="text-base font-extrabold" />
        </Link>

        {canViewFinance && bal !== 0 && (
          <button
            type="button"
            onClick={() => setSettleModalOpen(true)}
            className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-slate-800 bg-slate-900 px-4 py-3 text-white"
          >
            <CheckCircle2 className="h-5 w-5" />
            <BiText k="labour.settle" layout="inline" hiClassName="text-base font-extrabold" enClassName="text-xs text-slate-300" />
          </button>
        )}
      </div>

      {/* Owner / Accountant: Defaulter Toggle */}
      {canViewFinance && (
        <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <BiText k="labour.defaulterToggle" layout="inline" />
            </div>
            <button
              type="button"
              onClick={handleToggleDefaulter}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-extrabold ${
                labour.isDefaulter
                  ? 'bg-amber-500 text-white'
                  : 'border-2 border-slate-300 bg-slate-100 text-slate-800'
              }`}
            >
              {labour.isDefaulter ? 'ON' : 'OFF'}
            </button>
          </div>
          <input
            type="text"
            value={defaulterNote}
            onChange={(e) => setDefaulterNote(e.target.value)}
            placeholder={t('labour.defaulterNote')}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {/* Ledger */}
      {!canViewFinance ? (
        <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 text-center">
          <BiText k="labour.munshiNoLedger" className="items-center text-slate-600" />
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <BiText k="labour.ledgerTitle" layout="inline" hiClassName="text-lg font-extrabold" />
          {!ledger?.entries?.length ? (
            <div className="py-4 text-center">
              <BiText k="labour.noLedger" className="items-center text-slate-500" />
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {ledger.entries.map((entry) => {
                const isDebit = entry.debitPaise > 0;
                const amt = isDebit ? entry.debitPaise : entry.creditPaise;
                return (
                  <div key={entry.id} className="flex items-center justify-between gap-2 py-3">
                    <div>
                      <BiText
                        k={`labour.refTypes.${entry.refType}`}
                        layout="inline"
                        hiClassName="text-sm font-extrabold text-slate-900"
                      />
                      <p className="text-xs text-slate-500">
                        {entry.entryDate} {entry.narration ? `• ${entry.narration}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className={`text-base font-black ${isDebit ? 'text-red-700' : 'text-green-700'}`}>
                        {isDebit ? '+' : '-'} {formatRupees(amt)}
                      </div>
                      <div className="text-xs font-semibold text-slate-600">
                        {formatRupees(entry.runningBalancePaise)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmActionModal
        open={settleModalOpen}
        summaryHi={`${labour.name} का पूरा हिसाब (${formatRupees(Math.abs(bal))}) साफ़ करें`}
        summaryEn={`Settle ${labour.name}'s account (${formatRupees(Math.abs(bal))})`}
        submitting={settling}
        onCancel={() => setSettleModalOpen(false)}
        onConfirm={handleSettle}
      />
    </section>
  );
}
