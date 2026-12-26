const IST_TIMEZONE = 'Asia/Kolkata';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function getTodayIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function parseDateParts(dateStr) {
  const m = DATE_RE.exec(String(dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function addDaysIST(dateStr, deltaDays) {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr;
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

export function getSingleDatePreset(preset, now = new Date()) {
  const today = getTodayIST(now);
  if (preset === 'today') return today;
  if (preset === 'yesterday') return addDaysIST(today, -1);
  return today;
}

export function getDateRangePreset(preset, now = new Date()) {
  const today = getTodayIST(now);
  const parts = parseDateParts(today);
  if (!parts) return { from: today, to: today };

  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const yest = addDaysIST(today, -1);
      return { from: yest, to: yest };
    }
    case 'last7Days':
      return { from: addDaysIST(today, -6), to: today };
    case 'thisMonth':
      return { from: `${parts.year}-${pad2(parts.month)}-01`, to: today };
    case 'lastMonth': {
      const prevMonth = parts.month === 1 ? 12 : parts.month - 1;
      const prevYear = parts.month === 1 ? parts.year - 1 : parts.year;
      const lastDay = getDaysInMonth(prevYear, prevMonth);
      return {
        from: `${prevYear}-${pad2(prevMonth)}-01`,
        to: `${prevYear}-${pad2(prevMonth)}-${pad2(lastDay)}`,
      };
    }
    default:
      return { from: today, to: today };
  }
}

export function detectSingleDatePreset(dateStr, now = new Date()) {
  if (!dateStr) return 'custom';
  if (dateStr === getSingleDatePreset('today', now)) return 'today';
  if (dateStr === getSingleDatePreset('yesterday', now)) return 'yesterday';
  return 'custom';
}

export function detectDateRangePreset(fromStr, toStr, now = new Date()) {
  if (!fromStr || !toStr) return 'custom';
  const presets = ['today', 'yesterday', 'last7Days', 'thisMonth', 'lastMonth'];
  for (const p of presets) {
    const r = getDateRangePreset(p, now);
    if (r.from === fromStr && r.to === toStr) return p;
  }
  return 'custom';
}

export function isValidDateRange(fromStr, toStr) {
  if (!fromStr || !toStr) return true;
  if (!parseDateParts(fromStr) || !parseDateParts(toStr)) return false;
  return fromStr <= toStr;
}
