/** Formatting helpers shared by every page. All numbers are Indian-locale aware. */

const NUM = new Intl.NumberFormat('en-IN');
const NUM1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const NUM2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export const num = (v) => (Number.isFinite(Number(v)) ? NUM.format(Number(v)) : '0');
export const num1 = (v) => (Number.isFinite(Number(v)) ? NUM1.format(Number(v)) : '0');
export const num2 = (v) => (Number.isFinite(Number(v)) ? NUM2.format(Number(v)) : '0');

/** 12.4 kg -> "12.4 kg" (never "12.40 kg"). */
export const kg = (v) => `${num1(v)} kg`;

export function compact(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1_00_00_000) return `${NUM1.format(n / 1_00_00_000)} Cr`;
  if (Math.abs(n) >= 1_00_000) return `${NUM1.format(n / 1_00_000)} L`;
  if (Math.abs(n) >= 1_000) return `${NUM1.format(n / 1_000)}k`;
  return NUM.format(n);
}

export const distance = (km) => {
  if (km == null || Number.isNaN(Number(km))) return '';
  const n = Number(km);
  if (n < 1) return `${Math.max(10, Math.round((n * 1000) / 10) * 10)} m`;
  return `${NUM1.format(n)} km`;
};

export function timeAgo(value, now = Date.now()) {
  if (!value) return '';
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.round((now - t) / 1000);
  if (diff < 0) return 'just now';
  if (diff < 45) return 'just now';
  if (diff < 90) return 'a minute ago';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 7200) return 'an hour ago';
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 172800) return 'yesterday';
  if (diff < 2592000) return `${Math.round(diff / 86400)} days ago`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "in 2 h 15 m" / "expired 4 min ago" — used for countdowns. */
export function minutesLeft(min) {
  if (min == null || Number.isNaN(Number(min))) return '';
  const m = Math.round(Number(min));
  if (m <= 0) {
    const past = Math.abs(m);
    if (past < 60) return `ended ${past} min ago`;
    if (past < 1440) return `ended ${Math.round(past / 60)} h ago`;
    return 'ended';
  }
  if (m < 60) return `${m} min left`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h < 24) return rest ? `${h} h ${rest} m left` : `${h} h left`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? 's' : ''} left`;
}

export function countdown(min) {
  if (min == null) return '—';
  const m = Math.max(0, Math.round(Number(min)));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (h <= 0) return `${String(mm).padStart(2, '0')}:${'00'}`.replace(':', 'm ') + 's';
  return `${h}h ${String(mm).padStart(2, '0')}m`;
}

export function dateShort(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function dateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function timeOnly(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** "2026-08" -> "Aug 2026" */
export function monthLabel(key) {
  if (!key || !/^\d{4}-\d{2}$/.test(key)) return key || '—';
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export const monthShort = (key) => {
  if (!key || !/^\d{4}-\d{2}$/.test(key)) return key || '';
  const [, m] = key.split('-').map(Number);
  return new Date(2020, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
};

export function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

export const titleCase = (s = '') =>
  String(s)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function plural(n, one, many = `${one}s`) {
  return `${num(n)} ${Number(n) === 1 ? one : many}`;
}

export function pct(v) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return `${NUM1.format(Number(v))}%`;
}

/** Seconds since a timestamp, clamped at 0. */
export const secondsSince = (iso, now = Date.now()) => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 1000));
};

export const greetingKey = () => {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
};
