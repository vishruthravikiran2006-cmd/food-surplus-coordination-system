/**
 * Unit tests for the monthly statistics computation (pure function).
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMonthlyStats, buildCsv, KPI_KEYS } from '../src/services/stats.js';

const TZ = 'Asia/Kolkata';
const NOW = new Date('2026-08-15T10:00:00+05:30');

const listing = (over) => ({
  status: 'collected',
  category: 'cooked',
  quantityKg: 10,
  createdAt: new Date('2026-08-02T09:00:00+05:30'),
  claimedAt: new Date('2026-08-02T10:00:00+05:30'),
  collectedAt: new Date('2026-08-02T11:00:00+05:30'),
  expiredAt: null,
  rescuedKg: 10,
  provider: 'p1',
  providerName: 'Spice Garden',
  claimedBy: 'v1',
  claimedByName: 'Ananya',
  claimedByRole: 'volunteer',
  location: { type: 'Point', coordinates: [77.61, 12.97] },
  ...over,
});

test('counts posted, claimed, collected and derives rescue rate', () => {
  const listings = [
    listing({}),
    listing({ status: 'expired', claimedAt: null, collectedAt: null, expiredAt: new Date('2026-08-03T09:00:00+05:30'), rescuedKg: 0 }),
    listing({ status: 'available', claimedAt: null, collectedAt: null, rescuedKg: 0 }),
    listing({ status: 'claimed', claimedAt: new Date('2026-08-03T10:00:00+05:30'), collectedAt: null, rescuedKg: 0 }),
  ];
  const result = computeMonthlyStats({ listings, reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-08', months: 1, now: NOW });
  const kpi = Object.fromEntries(Object.entries(result.kpis).map(([k, v]) => [k, v.value]));
  assert.equal(kpi.foodPosted, 4);
  assert.equal(kpi.claimed, 2);
  assert.equal(kpi.collected, 1);
  assert.equal(kpi.expired, 1);
  assert.equal(kpi.rescueRate, 50); // 1 collected out of 1 collected + 1 expired
  assert.equal(kpi.kgRescued, 10);
  assert.equal(kpi.meals, 25); // 10 kg rescued / 0.4 kg per meal
  assert.ok(Math.abs(kpi.co2eAvoided - 25) < 1e-9);
  assert.equal(kpi.avgTimeToClaimMin, 780);
});

test('groups months in Asia/Kolkata, not UTC', () => {
  // 2026-08-01 00:30 IST is still 2026-07-31 in UTC.
  const listings = [listing({ createdAt: new Date('2026-08-01T00:30:00+05:30'), claimedAt: null, collectedAt: null })];
  const result = computeMonthlyStats({ listings, reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-08', months: 1, now: NOW });
  assert.equal(result.kpis.foodPosted.value, 1);
  const july = computeMonthlyStats({ listings, reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-07', months: 1, now: NOW });
  assert.equal(july.kpis.foodPosted.value, 0);
});

test('scope=mine only counts the actor\'s own listings', () => {
  const listings = [listing({ provider: 'p1' }), listing({ provider: 'p2' })];
  const result = computeMonthlyStats(
    { listings, reservations: [], disposals: [], needs: [] },
    { timezone: TZ, month: '2026-08', months: 1, scope: 'mine', actor: { id: 'p1', role: 'provider' }, now: NOW },
  );
  assert.equal(result.kpis.foodPosted.value, 1);
});

test('previous month comparison and deltas', () => {
  const listings = [
    listing({}),
    listing({ createdAt: new Date('2026-07-05T09:00:00+05:30'), claimedAt: new Date('2026-07-05T10:00:00+05:30'), collectedAt: new Date('2026-07-05T11:00:00+05:30') }),
  ];
  const result = computeMonthlyStats({ listings, reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-08', months: 2, now: NOW });
  const posted = result.kpis.foodPosted;
  assert.equal(posted.value, 1);
  assert.equal(posted.previous, 1);
  assert.equal(posted.delta, 0);
});

test('reservations, disposals and needs are counted', () => {
  const reservations = [
    { status: 'collected', portions: 3, createdAt: new Date('2026-08-04T09:00:00+05:30'), recipient: 'r1' },
    { status: 'expired', portions: 2, createdAt: new Date('2026-08-04T09:00:00+05:30'), recipient: 'r1' },
  ];
  const disposals = [
    { status: 'completed', method: 'animal_feed', createdAt: new Date('2026-08-05T09:00:00+05:30'), completedAt: new Date('2026-08-05T12:00:00+05:30'), estimatedKg: 6, co2eAvoidedKg: 11.4 },
    { status: 'scheduled', method: 'compost', createdAt: new Date('2026-08-05T09:00:00+05:30'), completedAt: null, estimatedKg: 4, co2eAvoidedKg: 4.8 },
  ];
  const needs = [
    { status: 'closed', createdAt: new Date('2026-08-06T09:00:00+05:30'), closedAt: new Date('2026-08-07T09:00:00+05:30') },
    { status: 'open', createdAt: new Date('2026-08-06T09:00:00+05:30'), closedAt: null },
  ];
  const result = computeMonthlyStats({ listings: [listing({})], reservations, disposals, needs }, { timezone: TZ, month: '2026-08', months: 1, now: NOW });
  const kpi = Object.fromEntries(Object.entries(result.kpis).map(([k, v]) => [k, v.value]));
  assert.equal(kpi.reserved, 5); // portions, not reservation rows
  assert.equal(kpi.portionsReserved, 5);
  assert.equal(kpi.disposed, 1); // only completed disposals count
  assert.equal(kpi.needsReported, 2);
  assert.equal(kpi.needsClosed, 1);
  assert.equal(result.disposalMethods.length, 2);
  assert.equal(result.disposalMethods[0].method, 'animal_feed');
  assert.equal(result.disposalMethods[0].count, 2); // one created + one completed in the month
});

test('series, daily, category and claim map are produced', () => {
  const listings = [
    listing({}),
    listing({ createdAt: new Date('2026-07-10T09:00:00+05:30'), claimedAt: new Date('2026-07-10T10:00:00+05:30'), collectedAt: new Date('2026-07-10T11:00:00+05:30') }),
  ];
  const result = computeMonthlyStats({ listings, reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-08', months: 2, now: NOW });
  assert.equal(result.series.length, 2);
  assert.equal(result.series[0].month, '2026-07');
  assert.equal(result.daily.length, 31); // full month, zeros for days without activity
  assert.equal(result.daily[1].posted, 1);
  assert.equal(result.categories[0].name, 'cooked');
  assert.equal(result.claimMap.length, 1); // only listings claimed in the selected month
  assert.equal(result.claimMap[0].lat, 12.97);
  assert.equal(result.claimMap[0].lng, 77.61);
});

test('CSV export includes a BOM and one row per month', () => {
  const result = computeMonthlyStats({ listings: [listing({})], reservations: [], disposals: [], needs: [] }, { timezone: TZ, month: '2026-08', months: 2, now: NOW });
  const csv = buildCsv(result.series);
  assert.ok(csv.startsWith('﻿'));
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('Month,Food posted,Claimed'));
  assert.ok(lines[1].startsWith('2026-07'));
  assert.ok(lines[2].startsWith('2026-08'));
});

test('KPI definitions cover every required metric', () => {
  const keys = KPI_KEYS;
  for (const required of ['foodPosted', 'claimed', 'reserved', 'collected', 'expired', 'disposed', 'rescueRate', 'avgTimeToClaimMin', 'kgRescued', 'meals', 'co2eAvoided', 'needsReported', 'needsClosed']) {
    assert.ok(keys.includes(required), `missing KPI ${required}`);
  }
});
