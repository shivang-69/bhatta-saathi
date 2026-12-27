import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import { apiDownload } from '../api/client';
import BiText from '../components/BiText';

const DATASETS = [
  'labour',
  'pather',
  'kachi',
  'nikashi',
  'kharaba',
  'jalayee',
  'mitti',
  'sales',
  'sales-register',
  'transactions',
  'stock-ledger',
  'stock-summary',
  'party-ledger',
  'parties-outstanding',
  'raw-materials',
  'raw-stock-ledger',
  'purchases',
];

const SNAPSHOT_DATASETS = new Set(['labour', 'stock-summary', 'parties-outstanding', 'raw-materials']);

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

export default function ExportPage() {
  const [dataset, setDataset] = useState('labour');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    setError('');
    setDone(false);
    try {
      const params = new URLSearchParams({ dataset });
      if (!SNAPSHOT_DATASETS.has(dataset)) {
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
      }
      const { blob, filename } = await apiDownload(`/exports/csv?${params.toString()}`);
      triggerBrowserDownload(blob, filename);
      setDone(true);
    } catch (err) {
      setError(err?.message || 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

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
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm14 bg-cream text-forest">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="block">
            <BiText
              k="exportPage.title"
              className="block"
              hiClassName="text-lg font-extrabold text-ink sm:text-xl"
              enClassName="text-xs font-semibold text-muted"
            />
          </h1>
          <p className="block">
            <BiText
              k="exportPage.subtitle"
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
          <BiText k="exportPage.downloaded" layout="inline" />
        </div>
      )}

      <div className="space-y-3 rounded-md18 border border-line bg-white p-4 shadow-card">
        <BiText
          k="exportPage.selectDataset"
          layout="inline"
          hiClassName="text-sm font-bold text-ink"
          enClassName="text-xs font-semibold text-muted"
        />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {DATASETS.map((key) => {
            const active = dataset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDataset(key);
                  setDone(false);
                }}
                className={`flex min-h-[48px] items-center justify-between gap-2 rounded-sm14 border px-3.5 py-2.5 text-left transition ${
                  active
                    ? 'border-forest bg-cream text-forest'
                    : 'border-line bg-white text-ink hover:bg-cream/60'
                }`}
              >
                <BiText
                  k={`exportPage.datasets.${key}`}
                  layout="inline"
                  hiClassName="text-sm font-bold"
                  enClassName="text-xs opacity-80"
                />
              </button>
            );
          })}
        </div>
      </div>

      {!SNAPSHOT_DATASETS.has(dataset) && (
        <div className="space-y-3 rounded-md18 border border-line bg-white p-4 shadow-card">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-forest" />
            <BiText
              k="exportPage.dateRange"
              layout="inline"
              hiClassName="text-sm font-bold text-ink"
              enClassName="text-xs font-semibold text-muted"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-ink">
                <BiText k="pather.fromDate" layout="inline" />
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-[48px] w-full rounded-sm14 border border-line bg-white px-3 py-2 text-sm font-bold text-ink focus:border-forest focus:outline-none"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-ink">
                <BiText k="pather.toDate" layout="inline" />
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-[48px] w-full rounded-sm14 border border-line bg-white px-3 py-2 text-sm font-bold text-ink focus:border-forest focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={downloading}
        onClick={handleDownload}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-sm14 bg-forest px-4 py-3 text-sm font-bold text-white shadow-card transition hover:opacity-95 disabled:opacity-50"
      >
        <Download className="h-4 w-4 shrink-0" />
        <BiText k={downloading ? 'exportPage.downloading' : 'exportPage.downloadCsv'} layout="inline" />
      </button>
    </section>
  );
}
