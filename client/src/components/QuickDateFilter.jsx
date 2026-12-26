import { useState, useEffect, useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import BiText from './BiText';
import {
  getSingleDatePreset,
  getDateRangePreset,
  detectSingleDatePreset,
  detectDateRangePreset,
  isValidDateRange,
} from '../utils/date';

const SINGLE_PRESETS = [
  { key: 'today', labelKey: 'quickDate.today' },
  { key: 'yesterday', labelKey: 'quickDate.yesterday' },
  { key: 'custom', labelKey: 'quickDate.customDate' },
];

const RANGE_PRESETS = [
  { key: 'today', labelKey: 'quickDate.today' },
  { key: 'yesterday', labelKey: 'quickDate.yesterday' },
  { key: 'last7Days', labelKey: 'quickDate.last7Days' },
  { key: 'thisMonth', labelKey: 'quickDate.thisMonth' },
  { key: 'lastMonth', labelKey: 'quickDate.lastMonth' },
  { key: 'custom', labelKey: 'quickDate.customRange' },
];

export default function QuickDateFilter({
  mode = 'single',
  date = '',
  from = '',
  to = '',
  onChange,
  labelKey = 'labour.date',
  fromLabelKey = 'pather.fromDate',
  toLabelKey = 'pather.toDate',
  className = '',
}) {
  const [customForced, setCustomForced] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [rangeError, setRangeError] = useState(false);

  const singleInputRef = useRef(null);
  const fromInputRef = useRef(null);

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    setRangeError(!isValidDateRange(from, to));
  }, [from, to]);

  const activePreset = customForced
    ? 'custom'
    : mode === 'single'
      ? detectSingleDatePreset(date)
      : detectDateRangePreset(draftFrom, draftTo);

  const handleSinglePresetClick = (presetKey) => {
    if (presetKey === 'custom') {
      setCustomForced(true);
      singleInputRef.current?.focus();
      return;
    }
    setCustomForced(false);
    const nextDate = getSingleDatePreset(presetKey);
    if (nextDate !== date) {
      onChange?.(nextDate);
    }
  };

  const handleRangePresetClick = (presetKey) => {
    if (presetKey === 'custom') {
      setCustomForced(true);
      fromInputRef.current?.focus();
      return;
    }
    setCustomForced(false);
    setRangeError(false);
    const nextRange = getDateRangePreset(presetKey);
    setDraftFrom(nextRange.from);
    setDraftTo(nextRange.to);
    if (nextRange.from !== from || nextRange.to !== to) {
      onChange?.(nextRange);
    }
  };

  const handleRangeInputChange = (nextFrom, nextTo) => {
    setCustomForced(false);
    setDraftFrom(nextFrom);
    setDraftTo(nextTo);
    if (!isValidDateRange(nextFrom, nextTo)) {
      setRangeError(true);
      return;
    }
    setRangeError(false);
    if (nextFrom !== from || nextTo !== to) {
      onChange?.({ from: nextFrom, to: nextTo });
    }
  };

  const presets = mode === 'single' ? SINGLE_PRESETS : RANGE_PRESETS;

  return (
    <div
      data-testid="quick-date-filter"
      className={`space-y-3 rounded-2xl border border-[#E5EAE6] bg-white p-4 shadow-sm ${className}`}
    >
      <div className="flex flex-wrap gap-1.5 sm:gap-2" role="group" aria-label="Quick date presets">
        {presets.map((p) => {
          const isActive = activePreset === p.key;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                mode === 'single'
                  ? handleSinglePresetClick(p.key)
                  : handleRangePresetClick(p.key)
              }
              className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-left transition ${
                isActive
                  ? 'border-[#17633D] bg-[#17633D] text-white shadow-sm'
                  : 'border-[#E5EAE6] bg-white text-[#243129] hover:border-[#17633D]/40 hover:bg-[#F5F7F5]'
              }`}
            >
              <BiText
                k={p.labelKey}
                layout="inline"
                hiClassName="text-xs font-bold"
                enClassName={`text-[11px] font-medium ${isActive ? 'text-green-100' : 'text-[#68736C]'}`}
              />
            </button>
          );
        })}
      </div>

      {mode === 'single' ? (
        <div>
          <label className="mb-1.5 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#17633D]" />
            <BiText
              k={labelKey}
              layout="inline"
              hiClassName="text-xs font-bold text-[#243129]"
              enClassName="text-[11px] font-semibold text-[#68736C]"
            />
          </label>
          <input
            ref={singleInputRef}
            type="date"
            value={date}
            onChange={(e) => {
              setCustomForced(false);
              if (e.target.value !== date) {
                onChange?.(e.target.value);
              }
            }}
            className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
          />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-[#17633D]" />
                <BiText
                  k={fromLabelKey}
                  layout="inline"
                  hiClassName="text-xs font-bold text-[#243129]"
                  enClassName="text-[11px] font-semibold text-[#68736C]"
                />
              </label>
              <input
                ref={fromInputRef}
                type="date"
                aria-label="From Date"
                value={draftFrom}
                onChange={(e) => handleRangeInputChange(e.target.value, draftTo)}
                className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3 py-2 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-[#17633D]" />
                <BiText
                  k={toLabelKey}
                  layout="inline"
                  hiClassName="text-xs font-bold text-[#243129]"
                  enClassName="text-[11px] font-semibold text-[#68736C]"
                />
              </label>
              <input
                type="date"
                aria-label="To Date"
                value={draftTo}
                onChange={(e) => handleRangeInputChange(draftFrom, e.target.value)}
                className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3 py-2 text-sm font-bold text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
              />
            </div>
          </div>
          {rangeError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              <BiText k="quickDate.invalidRange" layout="inline" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
