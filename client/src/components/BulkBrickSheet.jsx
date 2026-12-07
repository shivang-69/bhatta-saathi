import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Flame, Plus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatIndianNumber } from '../utils/money';
import BiText from './BiText';
import NumericKeypad from './NumericKeypad';
import ConfirmActionModal from './ConfirmActionModal';
import EmptyMasterHint from './EmptyMasterHint';

function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isStaleDate(entryDate) {
  const today = getTodayIST();
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${entryDate}T00:00:00Z`)) / 86400000;
  return diff > 30;
}

export default function BulkBrickSheet({
  labourType,
  locationEndpoint,
  locationResponseKey,
  locationFieldName,
  secondaryEndpoint = null,
  secondaryResponseKey = null,
  secondaryFieldName = null,
  secondaryLabel = null,
  submitEndpoint,
  keys,
}) {
  const { t } = useTranslation();

  const [entryDate, setEntryDate] = useState(getTodayIST);
  const [locations, setLocations] = useState([]);
  const [secondaryOptions, setSecondaryOptions] = useState([]);
  const [items, setItems] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [jamadars, setJamadars] = useState([]);

  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [selectedSecondaryId, setSelectedSecondaryId] = useState('');
  const [productItemId, setProductItemId] = useState('');
  const [jamadarFilter, setJamadarFilter] = useState('');

  const [quantities, setQuantities] = useState({});
  const [activeLabourId, setActiveLabourId] = useState(null);
  const [rowErrors, setRowErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedResult, setSavedResult] = useState(null);

  const requestIdsRef = useRef({});

  const getOrCreateRequestId = (labourId, quantity) => {
    const signature = `${entryDate}|${selectedLocationId}|${selectedSecondaryId}|${productItemId}|${quantity}`;
    const existing = requestIdsRef.current[labourId];
    if (existing && existing.signature === signature) {
      return existing.id;
    }
    const id = makeUuid();
    requestIdsRef.current[labourId] = { id, signature };
    return id;
  };

  useEffect(() => {
    const requests = [
      apiRequest(locationEndpoint),
      apiRequest('/product-items?isActive=true'),
      apiRequest(`/labour?labourType=${labourType}&isActive=true&limit=100`),
      apiRequest('/labour?labourType=jamadar&isActive=true&limit=100'),
    ];
    if (secondaryEndpoint) {
      requests.push(apiRequest(secondaryEndpoint));
    }

    Promise.all(requests)
      .then(([locData, itemData, workerData, jamData, secData]) => {
        const locs = locData[locationResponseKey] || [];
        const prodItems = itemData.items || [];
        const list = workerData.labours || [];
        setLocations(locs);
        setItems(prodItems);
        setWorkers(list);
        setJamadars(jamData.labours || []);
        if (secData && secondaryResponseKey) {
          setSecondaryOptions(secData[secondaryResponseKey] || []);
        }

        if (locs[0]) setSelectedLocationId(locs[0].id);
        if (prodItems[0]) setProductItemId(prodItems[0].id);
        requestIdsRef.current = {};
      })
      .catch((err) => setError(err.message || t('common.errorGeneric')))
      .finally(() => setLoading(false));
  }, [locationEndpoint, locationResponseKey, secondaryEndpoint, secondaryResponseKey, labourType, t]);

  const visibleWorkers = jamadarFilter
    ? workers.filter((p) => String(p.agentId || '') === jamadarFilter)
    : workers;

  const nonZeroRows = workers
    .map((p) => ({
      labour: p,
      quantity: parseInt(quantities[p.id] || '0', 10) || 0,
    }))
    .filter((r) => r.quantity > 0);

  const totalBricks = nonZeroRows.reduce((sum, r) => sum + r.quantity, 0);
  const staleWarning = isStaleDate(entryDate);

  const handleConfirmSave = async () => {
    if (submitting) return;
    setError('');
    setRowErrors({});
    setSubmitting(true);

    try {
      const payload = {
        entryDate,
        [locationFieldName]: selectedLocationId,
        productItemId,
        entries: nonZeroRows.map((r) => ({
          labourId: r.labour.id,
          quantity: r.quantity,
          clientRequestId: getOrCreateRequestId(r.labour.id, r.quantity),
        })),
      };
      if (secondaryFieldName && selectedSecondaryId) {
        payload[secondaryFieldName] = selectedSecondaryId;
      }

      const data = await apiRequest(submitEndpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setConfirmOpen(false);
      setSavedResult({
        totalBricks,
        count: (data.entries || nonZeroRows).length,
        warnings: data.warnings || [],
      });
    } catch (err) {
      setConfirmOpen(false);
      const msg = err.message || t('common.errorGeneric');
      const rowMatch = /^Row (\d+):/i.exec(msg);
      if (rowMatch) {
        const idx = parseInt(rowMatch[1], 10) - 1;
        const badRow = nonZeroRows[idx];
        if (badRow) {
          setRowErrors({
            [badRow.labour.id]:
              err.code === 'MISSING_PATHER_RATE' || err.code === 'MISSING_KACHI_RATE'
                ? keys.missingRateError
                : msg,
          });
        }
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMore = () => {
    requestIdsRef.current = {};
    setQuantities({});
    setActiveLabourId(null);
    setRowErrors({});
    setError('');
    setSavedResult(null);
  };

  if (loading) {
    return (
      <div className="py-10 text-center">
        <BiText k="common.loading" className="items-center" />
      </div>
    );
  }

  if (savedResult) {
    return (
      <section className="space-y-4 rounded-2xl border-2 border-green-600 bg-green-50 p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-14 w-14 text-green-700" />
        <BiText
          k={keys.savedSuccess}
          className="items-center text-green-950"
          hiClassName="text-2xl font-black"
          enClassName="text-sm font-bold"
        />
        <p className="text-3xl font-black tabular-nums text-green-800">
          {formatIndianNumber(savedResult.totalBricks)}
        </p>
        <BiText k="pather.bricksUnit" className="items-center text-green-900" />

        {savedResult.warnings.length > 0 && (
          <div className="space-y-2 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 text-left text-amber-950">
            {savedResult.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <BiText
                  k={
                    w.code === 'STALE_ENTRY_DATE'
                      ? keys.staleWarning
                      : w.code === 'NON_PER_THOUSAND_LABOUR'
                      ? keys.nonPerThousandWarning
                      : keys.duplicateWarning
                  }
                  hiClassName="text-xs font-extrabold"
                  enClassName="text-[11px]"
                />
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 pt-2">
          <button
            type="button"
            onClick={handleAddMore}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3 text-white shadow"
          >
            <Plus className="h-5 w-5" />
            <BiText k="pather.addMore" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-xs text-green-100" />
          </button>
          <Link
            to="/"
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-slate-800"
          >
            <BiText k="nav.home" layout="inline" />
          </Link>
        </div>
      </section>
    );
  }

  const summaryHi = `${nonZeroRows
    .map((r) => `${r.labour.name} ${formatIndianNumber(r.quantity)}`)
    .join(', ')} — कुल ${formatIndianNumber(totalBricks)} ईंट`;
  const summaryEn = `${nonZeroRows
    .map((r) => `${r.labour.name} ${formatIndianNumber(r.quantity)}`)
    .join(', ')} — Total ${formatIndianNumber(totalBricks)} bricks`;

  return (
    <section className="space-y-4" data-unsaved={nonZeroRows.length > 0 ? 'true' : 'false'}>
      <div className="sticky top-16 z-10 flex items-center justify-between rounded-2xl border-2 border-green-700 bg-green-700 px-4 py-3 text-white shadow">
        <div className="flex items-center gap-2">
          <Flame className="h-6 w-6" />
          <BiText k="pather.runningTotal" hiClassName="text-base font-extrabold" enClassName="text-xs text-green-100" />
        </div>
        <div className="text-right">
          <span data-testid="running-total" className="text-2xl font-black tabular-nums">
            {formatIndianNumber(totalBricks)}
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {staleWarning && (
        <div role="status" className="flex items-start gap-2 rounded-xl border-2 border-amber-500 bg-amber-50 p-3 text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <BiText k={keys.staleWarning} hiClassName="text-sm font-extrabold" enClassName="text-xs" />
        </div>
      )}

      <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block">
            <BiText k="labour.date" layout="inline" />
          </label>
          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-base font-bold"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block">
              <BiText k={keys.locationLabel} layout="inline" />
            </label>
            {locations.length === 0 ? (
              <EmptyMasterHint
                titleKey={keys.noLocations}
                addTo={
                  labourType === 'pathera'
                    ? '/pather/masters'
                    : labourType === 'kachi_bharayee'
                    ? '/kachi/masters'
                    : '/nikashi/masters'
                }
              />
            ) : (
              <select
                value={selectedLocationId}
                onChange={(e) => setSelectedLocationId(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="mb-1 block">
              <BiText k="pather.productItem" layout="inline" />
            </label>
            {items.length === 0 ? (
              <EmptyMasterHint titleKey="pather.noItemsHint" addTo="/pather/masters" />
            ) : (
              <select
                value={productItemId}
                onChange={(e) => setProductItemId(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nameHi} / {it.nameEn}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {secondaryEndpoint && secondaryLabel && (
          <div>
            <label className="mb-1 block">
              <BiText k={secondaryLabel} layout="inline" />
            </label>
            <select
              value={selectedSecondaryId}
              onChange={(e) => setSelectedSecondaryId(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
            >
              <option value="">{t('pather.noneOptional')}</option>
              {secondaryOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {jamadars.length > 0 && (
          <div>
            <label className="mb-1 block">
              <BiText k="pather.filterJamadar" layout="inline" />
            </label>
            <select
              value={jamadarFilter}
              onChange={(e) => setJamadarFilter(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-semibold"
            >
              <option value="">{t('pather.allJamadars')}</option>
              {jamadars.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {visibleWorkers.length === 0 ? (
        <EmptyMasterHint titleKey={keys.noWorkers} addTo="/labour/new" />
      ) : (
        <div className="space-y-2.5">
          {visibleWorkers.map((p) => {
            const qtyStr = quantities[p.id] || '';
            const qtyNum = parseInt(qtyStr || '0', 10) || 0;
            const isActive = activeLabourId === p.id;
            const rowErr = rowErrors[p.id];
            const jamadarName = p.agentId
              ? typeof p.agentId === 'object'
                ? p.agentId.name
                : jamadars.find((j) => j.id === String(p.agentId))?.name
              : null;
            const subtext = [p.village, jamadarName].filter(Boolean).join(' • ');

            return (
              <div
                key={p.id}
                className={`rounded-2xl border-2 bg-white p-3.5 shadow-sm ${
                  rowErr
                    ? 'border-red-600 bg-red-50'
                    : isActive
                    ? 'border-green-700'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-lg font-extrabold text-slate-900">{p.name}</span>
                    {subtext && (
                      <span className="block text-[13px] font-semibold text-slate-600">{subtext}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveLabourId(isActive ? null : p.id)}
                    aria-label={p.name}
                    className={`min-h-[48px] min-w-[120px] rounded-xl border-2 px-4 py-2 text-right text-xl font-black tabular-nums ${
                      qtyNum > 0
                        ? 'border-green-700 bg-green-50 text-green-950'
                        : 'border-slate-300 bg-slate-50 text-slate-500'
                    }`}
                  >
                    {qtyNum > 0 ? formatIndianNumber(qtyNum) : '0'}
                  </button>
                </div>

                {rowErr && (
                  <div className="mt-2 rounded-lg bg-red-100 px-2.5 py-1.5 text-red-900">
                    {rowErr === keys.missingRateError ? (
                      <BiText k={keys.missingRateError} hiClassName="text-xs font-extrabold" enClassName="text-[11px]" />
                    ) : (
                      <p className="text-xs font-bold">{rowErr}</p>
                    )}
                  </div>
                )}

                {isActive && (
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    <NumericKeypad
                      value={qtyStr}
                      onChange={(val) =>
                        setQuantities((prev) => ({
                          ...prev,
                          [p.id]: val.replace(/\./g, ''),
                        }))
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        disabled={totalBricks <= 0 || !selectedLocationId || !productItemId || submitting}
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white shadow disabled:opacity-50"
      >
        <BiText k="common.save" layout="inline" hiClassName="text-lg font-extrabold" enClassName="text-xs text-green-100" />
      </button>

      <ConfirmActionModal
        open={confirmOpen}
        summaryHi={summaryHi}
        summaryEn={summaryEn}
        warning={staleWarning}
        submitting={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSave}
      />
    </section>
  );
}
