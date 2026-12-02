const formatters = new Map();

function getFormatter(tz, kind) {
  const key = `${tz}|${kind}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    const options =
      kind === 'month'
        ? { timeZone: tz, year: 'numeric', month: '2-digit' }
        : { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' };
    fmt = new Intl.DateTimeFormat('en-CA', options);
    formatters.set(key, fmt);
  }
  return fmt;
}

function parts(date, tz, kind) {
  const d = date instanceof Date ? date : new Date(date);
  if (!d || Number.isNaN(d.getTime())) return null;
  const out = {};
  for (const p of getFormatter(tz, kind).formatToParts(d)) out[p.type] = p.value;
  return out;
}

/** "YYYY-MM" for a date in the given IANA time zone (default Asia/Kolkata). */
export function monthKey(date, tz = 'Asia/Kolkata') {
  const p = parts(date, tz, 'month');
  return p ? `${p.year}-${p.month}` : null;
}

/** "YYYY-MM-DD" for a date in the given IANA time zone. */
export function dayKey(date, tz = 'Asia/Kolkata') {
  const p = parts(date, tz, 'day');
  return p ? `${p.year}-${p.month}-${p.day}` : null;
}

export function isMonthKey(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** "2025-06" -> "June 2025" (English label; the UI localises month names itself). */
export function monthLabel(month, tz = 'Asia/Kolkata') {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(d);
}

/** Returns `count` month keys ending with `endMonth`, oldest first. */
export function listMonths(endMonth, count) {
  const [y, m] = endMonth.split('-').map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/** Number of days in a "YYYY-MM" month. */
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60_000);
}

export function minutesBetween(a, b) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 60_000;
}

const offsetFormatters = new Map();
function offsetFormatter(tz) {
  let fmt = offsetFormatters.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    offsetFormatters.set(tz, fmt);
  }
  return fmt;
}

/** Offset (ms) of a time zone relative to UTC at a given instant. */
export function tzOffsetMs(date, tz = 'Asia/Kolkata') {
  const d = date instanceof Date ? date : new Date(date);
  const p = {};
  for (const part of offsetFormatter(tz).formatToParts(d)) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - d.getTime()) / 1000) * 1000;
}

function localMidnightUtc(year, monthIndex, tz) {
  let guess = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0));
  for (let i = 0; i < 2; i += 1) {
    guess = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0) - tzOffsetMs(guess, tz));
  }
  return guess;
}

/** First instant of the month that `date` falls in, in the given time zone. */
export function startOfMonthInTz(date, tz = 'Asia/Kolkata') {
  const [y, m] = monthKey(date, tz).split('-').map(Number);
  return localMidnightUtc(y, m - 1, tz);
}

/** Last instant (inclusive, ms precision) of the month that `date` falls in. */
export function endOfMonthInTz(date, tz = 'Asia/Kolkata') {
  const [y, m] = monthKey(date, tz).split('-').map(Number);
  return new Date(localMidnightUtc(y, m, tz).getTime() - 1);
}

/** First instant of the month key "YYYY-MM" in the given time zone. */
export function startOfMonthKey(month, tz = 'Asia/Kolkata') {
  const [y, m] = month.split('-').map(Number);
  return localMidnightUtc(y, m - 1, tz);
}
