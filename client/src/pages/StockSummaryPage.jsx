import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  FileText,
  Layers,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';
import ConfirmActionModal from '../components/ConfirmActionModal';
import stockHeroBg from '../assets/kiln-nikashi-bg.jpg';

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
      <header
        data-testid="stock-summary-hero-banner"
        className="relative flex min-h-[150px] items-center overflow-hidden rounded-2xl border border-[#E5EAE6] bg-[#17633D] bg-cover bg-center px-4 py-4 shadow-sm sm:min-h-[180px] sm:px-6"
        style={{ backgroundImage: `url(${stockHeroBg})` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#104A31]/95 via-[#17633D]/75 to-transparent"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF6EC] text-[#A7472D] shadow-sm">
            <Boxes className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <BiText
              k="stock.summaryTitle"
              className="block"
              hiClassName="font-devanagari text-xl font-extrabold leading-tight text-white drop-shadow-sm sm:text-2xl"
              enClassName="text-xs font-semibold text-green-100 sm:text-sm"
            />
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <BiText
          k="stock.summaryTitle"
          hiClassName="text-xl font-extrabold text-[#243129]"
          enClassName="text-xs font-semibold text-[#68736C]"
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/stock/ledger"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-4 py-2 text-[#243129] shadow-sm transition hover:bg-[#F5F7F5]"
          >
            <BookOpen className="h-4 w-4 text-[#17633D]" />
            <BiText k="stock.ledgerTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-xs text-[#68736C]" />
          </Link>
          <Link
            to="/stock/adjust"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#17633D] px-4 py-2 text-white shadow-sm transition hover:bg-[#104A31]"
          >
            <Plus className="h-4 w-4" />
            <BiText k="stock.adjustTitle" layout="inline" hiClassName="text-sm font-bold" enClassName="text-xs text-green-100" />
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BD4545] bg-[#FFF1F1] p-4 text-sm font-semibold text-[#BD4545]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadSummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#BD4545]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#BD4545] hover:bg-red-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <BiText k="common.retry" layout="inline" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={`flex items-center justify-between rounded-2xl border p-5 shadow-sm ${
            kachaTotal < 0
              ? 'border-[#BD4545]/40 bg-[#FFF1F1]'
              : 'border-green-200 bg-green-50/70'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                kachaTotal < 0 ? 'bg-[#BD4545]' : 'bg-[#17633D]'
              }`}
            >
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <BiText
                k="stock.totalKacha"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
              <div
                className={`mt-0.5 text-2xl font-extrabold tabular-nums ${
                  kachaTotal < 0 ? 'text-[#BD4545]' : 'text-[#104A31]'
                }`}
              >
                {summary ? formatIndianNumber(kachaTotal) : '—'}
              </div>
            </div>
          </div>
        </div>

        <div
          className={`flex items-center justify-between rounded-2xl border p-5 shadow-sm ${
            pakkaTotal < 0
              ? 'border-[#BD4545]/40 bg-[#FFF1F1]'
              : 'border-amber-200/80 bg-[#FFF9ED]'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                pakkaTotal < 0 ? 'bg-[#BD4545]' : 'bg-[#A7472D]'
              }`}
            >
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <BiText
                k="stock.totalPakka"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
              <div
                className={`mt-0.5 text-2xl font-extrabold tabular-nums ${
                  pakkaTotal < 0 ? 'text-[#BD4545]' : 'text-[#A7472D]'
                }`}
              >
                {summary ? formatIndianNumber(pakkaTotal) : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {summary?.hasNegative && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#BD4545]/40 bg-[#FFF1F1] p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#BD4545]" />
          <BiText
            k="stock.negativeExplanation"
            hiClassName="text-sm font-bold text-[#BD4545]"
            enClassName="text-xs font-semibold text-[#BD4545]/85"
          />
        </div>
      )}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-32 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
          <div className="h-32 animate-pulse rounded-2xl border border-[#E5EAE6] bg-white p-5" />
          <BiText k="common.loading" className="items-center text-center text-[#68736C]" />
        </div>
      ) : (
        <>
          {/* Kacha Stock */}
          <div className="overflow-hidden rounded-2xl border border-[#E5EAE6] bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-[#E5EAE6] bg-[#F5F7F5]/80 px-5 py-3">
              <Boxes className="h-4 w-4 text-[#17633D]" />
              <BiText
                k="stock.kacha"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
            </div>
            {(summary?.kachaByItem || []).length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                  <FileText className="h-5 w-5" />
                </div>
                <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAE6]">
                {(summary?.kachaByItem || []).map((row) => (
                  <Link
                    key={row.productItemId}
                    to={`/stock/ledger?stockType=kacha&productItemId=${row.productItemId}`}
                    className="flex min-h-[56px] items-center justify-between gap-3 px-5 py-3 transition hover:bg-[#F5F7F5]/70"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#243129]">{row.nameHi}</p>
                      <p className="text-xs font-medium text-[#68736C]">{row.nameEn}</p>
                    </div>
                    <span
                      className={`rounded-lg px-3 py-1 text-sm font-extrabold tabular-nums ${
                        row.isNegative
                          ? 'bg-[#FFF1F1] text-[#BD4545]'
                          : 'bg-green-50 text-[#17633D]'
                      }`}
                    >
                      {formatIndianNumber(row.quantity)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Pakka Stock */}
          <div className="overflow-hidden rounded-2xl border border-[#E5EAE6] bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-[#E5EAE6] bg-[#F5F7F5]/80 px-5 py-3">
              <Layers className="h-4 w-4 text-[#17633D]" />
              <BiText
                k="stock.pakka"
                layout="inline"
                hiClassName="text-sm font-bold text-[#243129]"
                enClassName="text-xs font-semibold text-[#68736C]"
              />
            </div>
            {(summary?.pakkaByItemChakka || []).length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#F5F7F5] text-[#68736C]/70">
                  <FileText className="h-5 w-5" />
                </div>
                <BiText k="common.noEntries" className="items-center text-xs font-medium text-[#68736C]" />
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAE6]">
                {(summary?.pakkaByItemChakka || []).map((row, idx) => (
                  <Link
                    key={`${row.productItemId}-${row.chakkaId || 'none'}-${idx}`}
                    to={`/stock/ledger?stockType=pakka&productItemId=${row.productItemId}&chakkaId=${row.chakkaId || 'null'}`}
                    className="flex min-h-[56px] items-center justify-between gap-3 px-5 py-3 transition hover:bg-[#F5F7F5]/70"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#243129]">
                        {row.nameHi} · {row.chakkaName}
                      </p>
                      <p className="text-xs font-medium text-[#68736C]">{row.nameEn}</p>
                    </div>
                    <span
                      className={`rounded-lg px-3 py-1 text-sm font-extrabold tabular-nums ${
                        row.isNegative
                          ? 'bg-[#FFF1F1] text-[#BD4545]'
                          : 'bg-green-50 text-[#17633D]'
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
        <div className="space-y-2 rounded-2xl border border-[#E5EAE6] bg-white p-4 shadow-sm">
          <button
            type="button"
            disabled={rebuilding}
            onClick={() => setRebuildConfirmOpen(true)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#A7472D]/50 bg-[#FFF9ED] px-4 py-2.5 text-[#A7472D] transition hover:bg-[#FFF6EC] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${rebuilding ? 'animate-spin' : ''}`} />
            <BiText
              k="stock.rebuildButton"
              layout="inline"
              hiClassName="text-sm font-extrabold"
              enClassName="text-xs font-semibold"
            />
          </button>

          {rebuildResult && (
            <p className="text-center text-sm font-bold text-[#17633D]">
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
