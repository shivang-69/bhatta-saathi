import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, Database, Download, ShieldCheck } from 'lucide-react';
import { apiRequest, apiDownload } from '../api/client';
import { formatIndianNumber } from '../utils/money';
import BiText from '../components/BiText';

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function BackupPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/backup/summary');
      setSummary(data);
    } catch (err) {
      setError(err?.message || 'Failed to load backup summary');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleDownloadBackup = async () => {
    if (downloading) return;
    setDownloading(true);
    setError('');
    setDone(false);
    try {
      const { blob, filename } = await apiDownload('/backup/zip');
      triggerBrowserDownload(blob, filename);
      setDone(true);
      await loadSummary();
    } catch (err) {
      setError(err?.message || 'Backup download failed');
    } finally {
      setDownloading(false);
    }
  };

  const countEntries = Object.entries(summary?.counts || {});

  return (
    <section className="space-y-4 overflow-x-hidden">
      <div className="flex items-center gap-3 rounded-md18 border border-line bg-white p-4 shadow-card">
        <Link
          to="/settings"
          aria-label="Back to settings"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm14 border border-line bg-cream text-ink hover:bg-line/40"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm14 bg-cream text-brick">
          <Database className="h-6 w-6" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="block">
            <BiText
              k="backupPage.title"
              className="block"
              hiClassName="text-lg font-extrabold text-ink sm:text-xl"
              enClassName="text-xs font-semibold text-muted"
            />
          </h1>
          <p className="block">
            <BiText
              k="backupPage.subtitle"
              className="block"
              hiClassName="text-xs text-muted"
              enClassName="text-[11px] text-placeholder"
            />
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-sm14 border border-danger bg-cream p-3 text-sm font-bold text-danger">
          {error}
        </div>
      )}

      {done && (
        <div className="flex items-center gap-2 rounded-sm14 border border-forest bg-cream p-3 text-sm font-bold text-forest">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <BiText k="backupPage.downloaded" layout="inline" />
        </div>
      )}

      {!loading && (
        <div className="flex items-center justify-between gap-3 rounded-sm14 border border-line bg-white px-4 py-3 shadow-card">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="h-4 w-4 shrink-0 text-forest" />
            <BiText
              k="backupPage.lastBackupLabel"
              layout="inline"
              hiClassName="text-xs font-bold text-ink"
              enClassName="text-[11px] font-semibold text-muted"
            />
          </div>
          <div className="text-right text-xs font-bold text-ink">
            {summary?.lastBackupAt ? (
              new Intl.DateTimeFormat('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(new Date(summary.lastBackupAt))
            ) : (
              <BiText k="backupPage.neverBackedUp" layout="inline" className="text-muted" />
            )}
          </div>
        </div>
      )}

      {!loading && summary?.lastBackupConsistency === 'best-effort' && (
        <div className="flex items-start gap-2.5 rounded-sm14 border border-amber bg-cream p-3.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
          <BiText
            k="backupPage.bestEffortNote"
            hiClassName="text-xs font-semibold text-ink"
            enClassName="text-[11px] text-muted"
          />
        </div>
      )}

      <div className="space-y-3 rounded-md18 border border-line bg-white p-4 shadow-card">
        <BiText
          k="backupPage.summaryTitle"
          layout="inline"
          hiClassName="text-sm font-bold text-ink"
          enClassName="text-xs font-semibold text-muted"
        />
        {loading ? (
          <BiText k="common.loading" className="py-4 text-center text-muted" />
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {countEntries.map(([key, count]) => (
              <div key={key} className="min-w-0 rounded-sm14 border border-line bg-cream/60 p-3">
                <BiText
                  k={`backupPage.counts.${key}`}
                  className="block"
                  hiClassName="text-xs font-bold text-ink"
                  enClassName="text-[11px] text-muted"
                />
                <p className="mt-1 text-lg font-extrabold tabular-nums text-forest">
                  {formatIndianNumber(count)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-start gap-2.5 rounded-sm14 border border-line bg-cream p-3.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
        <BiText
          k="backupPage.securityNote"
          hiClassName="text-xs font-semibold text-ink"
          enClassName="text-[11px] text-muted"
        />
      </div>

      <button
        type="button"
        disabled={downloading}
        onClick={handleDownloadBackup}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-sm14 bg-forest px-4 py-3 text-sm font-bold text-white shadow-card transition hover:opacity-95 disabled:opacity-50"
      >
        <Download className="h-4 w-4 shrink-0" />
        <BiText k={downloading ? 'backupPage.downloading' : 'backupPage.downloadBackup'} layout="inline" />
      </button>
    </section>
  );
}
