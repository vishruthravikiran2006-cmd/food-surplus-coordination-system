/**
 * Monthly statistics — a single pure function.
 *
 * It receives plain objects (already loaded from MongoDB) and returns every
 * number the Statistics page shows. No database, clock or network access, so
 * the whole computation is unit-testable.
 */
import { MEAL_KG, RESCUE_CO2E_PER_KG } from '../utils/constants.js';
import { monthKey, dayKey, listMonths, daysInMonth, monthLabel, minutesBetween, isMonthKey } from '../utils/time.js';
import { disposalLabel } from './disposal.js';

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

export const idOf = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v;
  if (v._id) return String(v._id);
  if (v.id) return String(v.id);
  return String(v);
};

const dateOf = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

function emptyBucket() {
  return {
    posted: 0,
    claimed: 0,
    claimMinutes: 0,
    claimCount: 0,
    reserved: 0,
    portionsReserved: 0,
    reservationKg: 0,
    collected: 0,
    listingKg: 0,
    live: 0,
    expired: 0,
    disposed: 0,
    disposalCo2e: 0,
    needsReported: 0,
    needsClosed: 0,
  };
}

function finalize(b) {
  const kgRescued = round2(b.listingKg + b.reservationKg);
  // A listing is "closed" once its fate is known: collected, expired, or still
  // live (available / claimed) in a month that has already ended.
  const closed = b.collected + b.expired + b.live;
  return {
    foodPosted: b.posted,
    claimed: b.claimed,
    reserved: b.reserved,
    portionsReserved: b.portionsReserved,
    collected: b.collected,
    expired: b.expired,
    disposed: b.disposed,
    rescueRate: closed ? round1((b.collected / closed) * 100) : 0,
    avgTimeToClaimMin: b.claimCount ? Math.round(b.claimMinutes / b.claimCount) : 0,
    kgRescued,
    meals: Math.round(kgRescued / MEAL_KG),
    co2eAvoided: round1(kgRescued * RESCUE_CO2E_PER_KG + b.disposalCo2e),
    needsReported: b.needsReported,
    needsClosed: b.needsClosed,
  };
}

export const KPI_KEYS = [
  'foodPosted',
  'claimed',
  'reserved',
  'portionsReserved',
  'collected',
  'expired',
  'disposed',
  'rescueRate',
  'avgTimeToClaimMin',
  'kgRescued',
  'meals',
  'co2eAvoided',
  'needsReported',
  'needsClosed',
];

/**
 * Applies "mine" vs "all" scoping.
 *  - provider: only listings, reservations and disposals of their own kitchen
 *  - volunteer / ngo: listings they claimed (plus their own posts)
 *  - recipient / citizen: listings they reserved, their reservations, their need reports
 *  - admin: everything
 */
export function filterByScope(input, scope, actor) {
  const listings = Array.isArray(input.listings) ? input.listings : [];
  const reservations = Array.isArray(input.reservations) ? input.reservations : [];
  const disposals = Array.isArray(input.disposals) ? input.disposals : [];
  const needs = Array.isArray(input.needs) ? input.needs : [];

  if (scope !== 'mine' || !actor?.id) return { listings, reservations, disposals, needs };
  const id = String(actor.id);
  const role = actor.role;

  const reservedListingIds = new Set(
    reservations.filter((r) => idOf(r.recipient) === id).map((r) => idOf(r.listing)),
  );

  const keepListing = (l) => {
    if (role === 'admin') return true;
    if (role === 'provider') return idOf(l.provider) === id;
    if (role === 'volunteer' || role === 'ngo') return idOf(l.claimedBy) === id || idOf(l.provider) === id;
    return reservedListingIds.has(idOf(l._id)) || idOf(l.provider) === id;
  };
  const keepReservation = (r) =>
    role === 'admin' || idOf(r.recipient) === id || idOf(r.provider) === id;
  const keepDisposal = (d) => role === 'admin' || idOf(d.provider) === id;
  const keepNeed = (n) => role === 'admin' || idOf(n.reportedBy) === id || idOf(n.assignedTo) === id;

  return {
    listings: listings.filter(keepListing),
    reservations: reservations.filter(keepReservation),
    disposals: disposals.filter(keepDisposal),
    needs: needs.filter(keepNeed),
  };
}

function csvCell(value) {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = [
  'Month',
  'Food posted',
  'Claimed',
  'Reservations',
  'Portions reserved',
  'Collected',
  'Expired',
  'Disposed',
  'Rescue rate (%)',
  'Avg time to claim (min)',
  'Food rescued (kg)',
  'Meals equivalent',
  'CO2e avoided (kg)',
  'Needs reported',
  'Needs closed',
];

export function buildCsv(series) {
  const lines = [CSV_HEADER.join(',')];
  for (const s of series) {
    lines.push(
      [
        s.month,
        s.foodPosted,
        s.claimed,
        s.reserved,
        s.portionsReserved,
        s.collected,
        s.expired,
        s.disposed,
        s.rescueRate,
        s.avgTimeToClaimMin,
        s.kgRescued,
        s.meals,
        s.co2eAvoided,
        s.needsReported,
        s.needsClosed,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  // UTF-8 BOM so Excel opens it with the right encoding.
  return `\uFEFF${lines.join('\n')}`;
}

/**
 * @param {object} input  { listings, reservations, disposals, needs } as plain objects
 * @param {object} options
 * @param {string} [options.timezone='Asia/Kolkata']
 * @param {string} [options.month='YYYY-MM']   selected month (defaults to the current month in `timezone`)
 * @param {number} [options.months=6]          size of the comparison range
 * @param {'all'|'mine'} [options.scope='all']
 * @param {{id:string, role:string}} [options.actor]
 * @param {Date|string} [options.now]
 */
export function computeMonthlyStats(input = {}, options = {}) {
  const timezone = options.timezone || 'Asia/Kolkata';
  const now = dateOf(options.now) || new Date();
  const month = isMonthKey(options.month) ? options.month : monthKey(now, timezone);
  const monthsCount = Math.min(24, Math.max(1, parseInt(options.months, 10) || 6));
  const scope = options.scope === 'mine' ? 'mine' : 'all';
  const range = listMonths(month, monthsCount);
  const previousMonth = listMonths(month, 2)[0];
  const currentMonth = monthKey(now, timezone);

  const { listings, reservations, disposals, needs } = filterByScope(input, scope, options.actor);

  const buckets = new Map();
  for (const m of [...range, previousMonth]) buckets.set(m, emptyBucket());
  const bucketFor = (value) => {
    const d = dateOf(value);
    if (!d) return null;
    const m = monthKey(d, timezone);
    if (!buckets.has(m)) return null;
    return { b: buckets.get(m), m, day: dayKey(d, timezone) };
  };

  // Selected-month detail.
  const dailyMap = new Map();
  const dayBucket = (day) => {
    if (!dailyMap.has(day)) dailyMap.set(day, { day, posted: 0, claimed: 0, collected: 0, expired: 0 });
    return dailyMap.get(day);
  };
  const categories = new Map();
  const providers = new Map();
  const claimers = new Map();
  const areas = new Map();
  const disposalMethods = new Map();
  const claimedRows = [];

  const bump = (map, key, patch) => {
    if (!map.has(key)) map.set(key, { ...patch });
    const row = map.get(key);
    for (const [k, v] of Object.entries(patch)) if (typeof v === 'number') row[k] = round2((row[k] || 0) + v);
    return row;
  };

  for (const l of listings) {
    const kg = toNum(l.quantityKg);
    const coords = l.location?.coordinates;
    const area = (l.area || 'Unspecified area').trim() || 'Unspecified area';

    const created = bucketFor(l.createdAt);
    if (created) {
      created.b.posted += 1;
      if (created.m === month) {
        dayBucket(created.day).posted += 1;
        bump(categories, l.category || 'other', { name: l.category || 'other', count: 1, kg });
        bump(providers, idOf(l.provider) || l.providerName || 'unknown', {
          id: idOf(l.provider),
          name: l.providerName || 'Provider',
          org: l.providerOrg || '',
          postedKg: kg,
          rescuedKg: 0,
          count: 1,
        });
        bump(areas, area, { area, postedKg: kg, rescuedKg: 0, count: 1 });
      }
    }

    const firstClaim = l.firstClaimedAt || l.claimedAt;
    const claimed = bucketFor(firstClaim);
    if (claimed) {
      claimed.b.claimed += 1;
      claimed.b.claimMinutes += Math.max(0, minutesBetween(l.createdAt, firstClaim));
      claimed.b.claimCount += 1;
      if (claimed.m === month) {
        dayBucket(claimed.day).claimed += 1;
        claimedRows.push({
          id: idOf(l._id),
          title: l.title || 'Food listing',
          category: l.category || 'other',
          diet: l.diet || 'veg',
          quantityKg: round2(kg),
          servings: toNum(l.servings),
          claimServings: toNum(l.claimServings),
          status: l.status || 'available',
          providerId: idOf(l.provider),
          providerName: l.providerName || 'Provider',
          providerOrg: l.providerOrg || '',
          claimedById: idOf(l.claimedBy),
          claimedByName: l.claimedByName || 'Unknown',
          claimedByRole: l.claimedByRole || '',
          area,
          address: l.address || '',
          lat: Array.isArray(coords) ? toNum(coords[1]) : null,
          lng: Array.isArray(coords) ? toNum(coords[0]) : null,
          createdAt: dateOf(l.createdAt)?.toISOString() || null,
          claimedAt: dateOf(firstClaim)?.toISOString() || null,
          collectedAt: dateOf(l.collectedAt)?.toISOString() || null,
          timeToClaimMin: Math.max(0, Math.round(minutesBetween(l.createdAt, firstClaim))),
          releasedCount: toNum(l.releasedCount),
        });
      }
    }

    const collected = bucketFor(l.collectedAt);
    if (collected) {
      const rescuedKg = toNum(l.rescuedKg) || kg;
      collected.b.collected += 1;
      collected.b.listingKg += rescuedKg;
      if (collected.m === month) {
        dayBucket(collected.day).collected += 1;
        bump(providers, idOf(l.provider) || l.providerName || 'unknown', {
          id: idOf(l.provider),
          name: l.providerName || 'Provider',
          org: l.providerOrg || '',
          postedKg: 0,
          rescuedKg,
          count: 0,
        });
        bump(areas, area, { area, postedKg: 0, rescuedKg, count: 0 });
        bump(claimers, idOf(l.claimedBy) || l.claimedByName || 'unknown', {
          id: idOf(l.claimedBy),
          name: l.claimedByName || 'Unknown rescuer',
          role: l.claimedByRole || 'volunteer',
          rescuedKg,
          count: 1,
        });
      }
    }

    const expired = bucketFor(l.expiredAt);
    if (expired) {
      expired.b.expired += 1;
      if (expired.m === month) dayBucket(expired.day).expired += 1;
    }

    // Listings that are still live (available or claimed) count as closed once
    // the month they were posted in has fully passed, so the rescue rate is
    // meaningful for historical months.
    if ((l.status === 'available' || l.status === 'claimed') && created && created.m !== currentMonth) {
      created.b.live += 1;
    }
  }

  for (const r of reservations) {
    const portions = toNum(r.portions);
    const created = bucketFor(r.createdAt);
    if (created) {
      created.b.reserved += portions;
      created.b.portionsReserved += portions;
    }
    if (r.status === 'collected') {
      const collected = bucketFor(r.collectedAt);
      if (collected) collected.b.reservationKg += toNum(r.portionKg) * portions;
    }
  }

  for (const d of disposals) {
    const created = bucketFor(d.createdAt);
    if (created && created.m === month) {
      bump(disposalMethods, d.method || 'landfill', {
        method: d.method || 'landfill',
        label: disposalLabel(d.method || 'landfill'),
        count: 1,
        kg: toNum(d.estimatedKg),
      });
    }
    if (d.status === 'completed') {
      const completed = bucketFor(d.completedAt);
      if (completed) {
        completed.b.disposed += 1;
        completed.b.disposalCo2e += toNum(d.co2eAvoidedKg);
      }
    }
  }

  for (const n of needs) {
    const created = bucketFor(n.createdAt);
    if (created) created.b.needsReported += 1;
    const closed = bucketFor(n.deliveredAt || n.closedAt);
    if (closed) closed.b.needsClosed += 1;
  }

  const selected = finalize(buckets.get(month));
  const previous = finalize(buckets.get(previousMonth));
  const kpis = {};
  for (const key of KPI_KEYS) {
    const value = selected[key];
    const prev = previous[key];
    kpis[key] = {
      value,
      previous: prev,
      delta: round1(value - prev),
      pct: prev ? round1(((value - prev) / prev) * 100) : null,
    };
  }

  const series = range.map((m) => ({ month: m, label: monthLabel(m), ...finalize(buckets.get(m)) }));

  const daily = [];
  const totalDays = daysInMonth(month);
  for (let d = 1; d <= totalDays; d += 1) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    daily.push(dailyMap.get(key) || { day: key, posted: 0, claimed: 0, collected: 0, expired: 0 });
  }

  const byCount = (a, b) => b.count - a.count || b.kg - a.kg;
  const byPosted = (a, b) => b.postedKg - a.postedKg || b.rescuedKg - a.rescuedKg;
  const byRescued = (a, b) => b.rescuedKg - a.rescuedKg || b.count - a.count;

  claimedRows.sort((a, b) => (a.claimedAt < b.claimedAt ? 1 : -1));

  return {
    timezone,
    month,
    months: monthsCount,
    scope,
    previousMonth,
    kpis,
    series,
    daily,
    categories: [...categories.values()].sort(byCount),
    disposalMethods: [...disposalMethods.values()].sort((a, b) => a.method.localeCompare(b.method)),
    topProviders: [...providers.values()].sort(byPosted).slice(0, 8),
    topClaimers: [...claimers.values()].sort(byRescued).slice(0, 8),
    topAreas: [...areas.values()].sort(byPosted).slice(0, 8),
    claimed: claimedRows.slice(0, 400),
    claimMap: claimedRows
      .filter((r) => r.lat != null && r.lng != null)
      .map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        quantityKg: r.quantityKg,
        providerName: r.providerName,
        providerOrg: r.providerOrg,
        claimedByName: r.claimedByName,
        claimedByRole: r.claimedByRole,
        area: r.area,
        lat: r.lat,
        lng: r.lng,
        claimedAt: r.claimedAt,
        collectedAt: r.collectedAt,
      })),
    csv: buildCsv(series),
  };
}
