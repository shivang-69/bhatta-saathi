import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Boxes, Plus, BookOpen, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';
import StatCard from '../components/StatCard';
import ConfirmActionModal from '../components/ConfirmActionModal';

export default function StockSummaryPage() {
  const { t } = useTranslation();
  const { activeRole } = useAuth() || {};
  const isOwner = activeRole === 'owner';

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [rebuildConfirmOpen, setRebuildConfirmOpen] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildResult, setRebuildResult] = useState(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/stock/summary');
      setSummary(data);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleConfirmRebuild = async () => {
    setRebuilding(true);
    setError('');
    try {
      const res = await apiRequest('/stock/rebuild', { method: 'POST' });
      setRebuildResult(res);
      setRebuildConfirmOpen(false);
      await loadSummary();
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
      setRebuildConfirmOpen(false);
    } finally {
      setRebuilding(false);
    }
  };

  const kachaTotal = summary?.totals?.kacha ?? 0;
  const pakkaTotal = summary?.totals?.pakka ?? 0;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BiText
          k="stock.summaryTitle"
          hiClassName="text-xl font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-600"
        />
        <div className="flex items-center gap-2">
          <Link
            to="/stock/ledger"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3 text-slate-900"
          >
            <BookOpen className="h-4 w-4" />
            <BiText k="stock.ledgerTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px]" />
          </Link>
          <Link
            to="/stock/adjust"
            className="flex min-h-[48px] items-center gap-1.5 rounded-xl bg-green-800 px-3 text-white shadow"
          >
            <Plus className="h-4 w-4" />
            <BiText k="stock.adjustTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[13px] text-green-50" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {/* Cards first */}
      <div className="grid grid-cols-2 gap-2.5">
        <StatCard
          compact
          titleKey="stock.totalKacha"
          value={summary ? formatIndianNumber(kachaTotal) : '—'}
          icon={Boxes}
          tone={kachaTotal < 0 ? 'red' : 'green'}
        />
        <StatCard
          compact
          titleKey="stock.totalPakka"
          value={summary ? formatIndianNumber(pakkaTotal) : '—'}
          icon={Boxes}
          tone={pakkaTotal < 0 ? 'red' : 'green'}
        />
      </div>

      {summary?.hasNegative && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3.5">
          <BiText
            k="stock.negativeExplanation"
            hiClassName="text-base font-bold text-red-900"
            enClassName="text-[13px] font-semibold text-red-800"
          />
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : (
        <>
          {/* Tables second: Kacha per item */}
          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText
              k="stock.kacha"
              layout="inline"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-600"
            />
            {(summary?.kachaByItem || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {(summary?.kachaByItem || []).map((row) => (
                  <Link
                    key={row.productItemId}
                    to={`/stock/ledger?stockType=kacha&productItemId=${row.productItemId}`}
                    className="flex min-h-[48px] items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="text-base font-bold text-slate-900">{row.nameHi}</p>
                      <p className="text-[13px] font-semibold text-slate-600">{row.nameEn}</p>
                    </div>
                    <span
                      className={`text-lg font-black tabular-nums ${
                        row.isNegative ? 'text-red-700' : 'text-green-800'
                      }`}
                    >
                      {formatIndianNumber(row.quantity)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Pakka per item x chakka */}
          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText
              k="stock.pakka"
              layout="inline"
              hiClassName="text-base font-extrabold text-slate-900"
              enClassName="text-[13px] font-semibold text-slate-600"
            />
            {(summary?.pakkaByItemChakka || []).length === 0 ? (
              <BiText k="common.noEntries" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {(summary?.pakkaByItemChakka || []).map((row, idx) => (
                  <Link
                    key={`${row.productItemId}-${row.chakkaId || 'none'}-${idx}`}
                    to={`/stock/ledger?stockType=pakka&productItemId=${row.productItemId}&chakkaId=${row.chakkaId || 'null'}`}
                    className="flex min-h-[48px] items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="text-base font-bold text-slate-900">
                        {row.nameHi} · {row.chakkaName}
                      </p>
                      <p className="text-[13px] font-semibold text-slate-600">{row.nameEn}</p>
                    </div>
                    <span
                      className={`text-lg font-black tabular-nums ${
                        row.isNegative ? 'text-red-700' : 'text-green-800'
                      }`}
                    >
                      {formatIndianNumber(row.quantity)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {isOwner && (
        <div className="space-y-2 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
          <button
            type="button"
            onClick={() => setRebuildConfirmOpen(true)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-700 bg-amber-50 px-3 py-2 text-amber-950"
          >
            <RefreshCw className="h-4 w-4" />
            <BiText
              k="stock.rebuildButton"
              layout="inline"
              hiClassName="text-base font-extrabold"
              enClassName="text-[13px] font-semibold"
            />
          </button>

          {rebuildResult && (
            <p className="text-center text-base font-bold text-green-800">
              {t('stock.rebuildDone')}: +{rebuildResult.created} / ~{rebuildResult.corrected} / -{rebuildResult.removed}
            </p>
          )}
        </div>
      )}

      <ConfirmActionModal
        open={rebuildConfirmOpen}
        summaryHi={t('stock.rebuildConfirmHi')}
        summaryEn={t('stock.rebuildConfirmEn')}
        submitting={rebuilding}
        onCancel={() => setRebuildConfirmOpen(false)}
        onConfirm={handleConfirmRebuild}
      />
    </section>
  );
}
