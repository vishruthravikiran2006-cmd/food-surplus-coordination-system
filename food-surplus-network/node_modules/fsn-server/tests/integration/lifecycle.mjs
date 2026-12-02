/**
 * Unclaimed-food automation, verified against a running server.
 *
 * It posts a listing whose safe window closes in about a minute, then compresses
 * the timeline by writing the escalation / deadline fields directly into MongoDB
 * (exactly what the passage of time would have done) and lets the scheduler —
 * running every 5 seconds when started with LIFECYCLE_INTERVAL_MS=5000 — finish
 * the job on its own. Nothing is forced through HTTP: the assertions are about
 * what the scheduler did.
 *
 * Requires: server running on API_URL (default http://127.0.0.1:5000) with the
 * demo seed loaded. Run `npm run test:integration`.
 */
import mongoose from 'mongoose';

const BASE = `${process.env.API_URL || 'http://127.0.0.1:5000'}/api`;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = process.env.MONGO_DB || 'food_surplus';

let pass = 0;
let fail = 0;
const log = (ok, name, extra = '') => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const call = async (token, method, path, body) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
};
const login = async (email) => (await call(null, 'POST', '/auth/login', { email, password: 'password123' })).data.token;

// The API requires at least 30 minutes of safe window, so two listings are
// created: one that we push past its escalation point, then past its deadline.
const safeWindowMinutes = 30;

const TINY_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHB0gIC4nICIsIR0dKTsjLDcxNTU1ICs3QDo6N0QwN0A/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=';

const provider = await login('provider@foodsurplus.in');
const volunteer = await login('volunteer@foodsurplus.in');
const recipient = await login('recipient@foodsurplus.in');
const admin = await login('admin@foodsurplus.in');
log(Boolean(provider && volunteer && recipient && admin), 'demo accounts can log in');

// 1. A listing that will expire in about a minute.
const created = await call(provider, 'POST', '/listings', {
  title: 'Lifecycle test khichdi',
  description: 'Posted by the automated lifecycle test on purpose — nobody should claim this.',
  category: 'cooked',
  diet: 'veg',
  condition: 'good',
  packaging: 'loose',
  quantityKg: 9,
  servings: 22,
  safeForHours: safeWindowMinutes / 60,
  preparedAt: new Date().toISOString(),
  lat: 12.9551,
  lng: 77.6001,
  address: 'Lifecycle test kitchen',
  area: 'Jayanagar',
  photo: TINY_JPEG,
});
log(created.status === 201, 'post a listing that expires soon', created.data?.error?.message);
const listingId = created.data?.listing?.id;
const expiresAt = new Date(created.data?.listing?.expiresAt).getTime();
log(expiresAt - Date.now() > 0, 'listing has a live safe-to-eat window', `${Math.round((expiresAt - Date.now()) / 60000)} min`);

// 2. Compress time: move the escalation point into the past.
// mongoose is already a server dependency, so the test needs nothing extra.
await mongoose.connect(`${MONGO_URI}/${DB_NAME}`);
const { connection } = mongoose;
const col = connection.collection('foodlistings');
const toId = (id) => new mongoose.Types.ObjectId(String(id));
await col.updateOne({ _id: toId(listingId) }, { $set: { escalateAt: new Date(Date.now() - 1000) } });

// Give the scheduler (5 s in test mode) time to run at least three cycles.
await sleep(18_000);
let detail = (await call(provider, 'GET', `/listings/${listingId}`)).data;
log(detail?.listing?.escalated === true, 'scheduler escalated the listing at half its window', `radius ${detail?.listing?.alertRadiusKm} km`);
log(detail?.listing?.lastCallAt != null, 'scheduler sent the last call inside 60 minutes', String(detail?.listing?.lastCallAt));
let types = (detail?.listing?.timeline || []).map((t) => t.type);
log(types.includes('escalated') && types.includes('last_call'), 'timeline records escalation and last call', types.join(','));

// 3. Move the deadline into the past so the next cycle locks it.
await col.updateOne({ _id: toId(listingId) }, { $set: { expiresAt: new Date(Date.now() - 2000) } });
await sleep(18_000);

detail = (await call(provider, 'GET', `/listings/${listingId}`)).data;
log(detail?.listing?.status === 'expired', 'scheduler locked the listing as expired', detail?.listing?.status);
log(Boolean(detail?.disposal), 'a disposal plan was created automatically', detail?.disposal ? `${detail.disposal.method} · rank ${detail.disposal.hierarchyRank}` : 'missing');

if (detail?.disposal) {
  log(detail.disposal.method === 'animal_feed', 'good-condition cooked food goes to animal feed', detail.disposal.method);
  log((detail.disposal.instructions || []).length >= 3, 'the plan includes step-by-step instructions', `${detail.disposal.instructions?.length} steps`);
  log(detail.disposal.co2eAvoidedKg > 0, 'the plan records avoided CO2e', `${detail.disposal.co2eAvoidedKg} kg`);

  types = (detail.listing.timeline || []).map((t) => t.type);
  log(types.includes('expired') && types.includes('disposal_planned'), 'timeline records expiry and the disposal plan');

  const claimAfter = await call(volunteer, 'POST', `/listings/${listingId}/claim`, {});
  const reserveAfter = await call(recipient, 'POST', `/listings/${listingId}/reserve`, { portions: 2 });
  log(claimAfter.status >= 400 && reserveAfter.status >= 400, 'expired food can never be claimed or reserved', `${claimAfter.status}/${reserveAfter.status}`);

  // 4. The volunteer completes the feeding task; the disposal closes itself.
  const overview = await call(volunteer, 'GET', '/community/overview?status=all');
  const task = (overview.data?.tasks || []).find((t) => t.disposalId === detail.disposal.id);
  log(Boolean(task), 'an animal-feeding task is waiting on the community hub', task ? task.status : 'missing');
  if (task) {
    const accepted = await call(volunteer, 'POST', `/community/animal-feeding/${task.id}/accept`, {});
    log(accepted.status === 200, 'volunteer accepts the feeding task', accepted.data?.error?.message);
    const done = await call(volunteer, 'POST', `/community/animal-feeding/${task.id}/complete`, {});
    log(done.status === 200, 'volunteer completes the feeding task', done.data?.error?.message);
    const list = await call(provider, 'GET', '/disposal?status=all');
    const record = (list.data?.disposals || []).find((d) => d.id === detail.disposal.id);
    log(record?.status === 'completed', 'the disposal record auto-closed when the task completed', record?.status);
  }

  // 5. The provider completion route still works (409 = already completed, also fine).
  const providerDone = await call(provider, 'POST', `/disposal/${detail.disposal.id}/complete`, { notes: 'Lifecycle test.' });
  log([200, 409].includes(providerDone.status), 'provider can complete a disposal plan', `${providerDone.status} ${providerDone.data?.error?.code || ''}`);
}

// 6. Claim release: a claim that is not collected inside its window comes back.
const claimedListing = await call(provider, 'POST', '/listings', {
  title: 'Lifecycle test claim release',
  description: 'Claim then abandon to check the automatic release.',
  category: 'bakery',
  diet: 'veg',
  quantityKg: 4,
  servings: 10,
  safeForHours: 8,
  preparedAt: new Date(Date.now() - 60_000).toISOString(),
  lat: 12.9611,
  lng: 77.5901,
  address: 'Release test',
  area: 'Jayanagar',
  photo: TINY_JPEG,
});
const claimId = claimedListing.data?.listing?.id;
const claim = await call(volunteer, 'POST', `/listings/${claimId}/claim`, {});
log(claim.status === 200, 'volunteer claims the second listing');
await col.updateOne({ _id: toId(claimId) }, { $set: { claimDeadline: new Date(Date.now() - 2000) } });
await sleep(18_000);
const released = (await call(provider, 'GET', `/listings/${claimId}`)).data;
log(released?.listing?.status === 'available', 'an uncollected claim is released automatically', released?.listing?.status);
log((released?.listing?.releasedCount || 0) >= 1, 'the release is counted on the listing', `releasedCount=${released?.listing?.releasedCount}`);

// 7. Scheduler progress is reported by /api/health.
const health = await call(admin, 'GET', '/health');
const totals = health.data?.lifecycle?.totals || {};
log(totals.escalated > 0 && totals.released > 0, 'scheduler counters advanced', JSON.stringify(totals));

await mongoose.disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
