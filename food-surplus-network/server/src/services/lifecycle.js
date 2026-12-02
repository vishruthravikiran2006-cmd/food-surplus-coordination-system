/**
 * Unclaimed-food lifecycle — fully automated, idempotent and safe to run on
 * several server instances at once.
 *
 * Every transition uses an atomic findOneAndUpdate whose filter contains the
 * state it expects, so only one process can ever win a transition. If the
 * server restarts mid-cycle, the next cycle simply picks the work up again.
 */
import { env } from '../config/env.js';
import FoodListing, { timelineEvent } from '../models/FoodListing.js';
import Reservation from '../models/Reservation.js';
import DisposalRecord from '../models/DisposalRecord.js';
import AnimalFeeding from '../models/AnimalFeeding.js';
import { decideDisposal, disposalLabel } from './disposal.js';
import { fromPoint } from '../utils/geo.js';
import * as notify from './notify.js';

const BATCH = 100;

let timer = null;
let running = false;
let bootTimer = null;

const counters = {
  runs: 0,
  escalated: 0,
  lastCall: 0,
  released: 0,
  expired: 0,
  disposalsPlanned: 0,
  feedingTasks: 0,
  reminders: 0,
  overdue: 0,
  reservationsExpired: 0,
  autoClosed: 0,
};
let lastRunAt = null;
let lastDurationMs = 0;
let lastError = null;

const minutesLeft = (expiresAt, now) => Math.max(0, Math.round((new Date(expiresAt).getTime() - now.getTime()) / 60000));
const clock = (date, tz = env.statsTz) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(date);

// ---------------------------------------------------------------- escalation
async function escalateListings(now, summary) {
  const filter = {
    status: 'available',
    escalatedAt: null,
    escalateAt: { $lte: now },
    expiresAt: { $gt: now },
  };
  const candidates = await FoodListing.find(filter).limit(BATCH).lean();

  for (const c of candidates) {
    const updated = await FoodListing.findOneAndUpdate(
      { _id: c._id, ...filter },
      {
        $set: { escalatedAt: now, alertRadiusKm: env.escalationRadiusKm },
        $push: {
          timeline: timelineEvent('escalated', {
            at: now,
            note: `Half of the safe-to-eat window has passed. Alert radius widened to ${env.escalationRadiusKm} km and NGOs/volunteers notified.`,
          }),
        },
      },
      { new: true },
    );
    if (!updated) continue; // another instance won this transition
    summary.escalated += 1;

    const loc = fromPoint(updated.location);
    const mins = minutesLeft(updated.expiresAt, now);
    await notify.notifyNearby({
      lat: loc?.lat,
      lng: loc?.lng,
      radiusKm: env.escalationRadiusKm,
      roles: ['ngo', 'volunteer'],
      payload: {
        type: 'escalated',
        title: 'Food needs rescuing nearby',
        message: `"${updated.title}" (${updated.quantityKg} kg) is still unclaimed and expires in ${mins} min.`,
        link: `/app/food/${updated._id}`,
      },
    });
    await notify.notify(updated.provider, {
      type: 'escalated',
      title: 'Your listing was escalated',
      message: `Nobody has claimed "${updated.title}" yet. We widened the alert radius to ${env.escalationRadiusKm} km.`,
      link: `/app/food/${updated._id}`,
    });
  }
}

// ----------------------------------------------------------------- last call
async function sendLastCalls(now, summary) {
  const cutoff = new Date(now.getTime() + env.lastCallMinutes * 60_000);
  const filter = { status: 'available', lastCallAt: null, expiresAt: { $gt: now, $lte: cutoff } };
  const candidates = await FoodListing.find(filter).limit(BATCH).lean();

  for (const c of candidates) {
    const updated = await FoodListing.findOneAndUpdate(
      { _id: c._id, ...filter },
      {
        $set: { lastCallAt: now },
        $push: {
          timeline: timelineEvent('last_call', {
            at: now,
            note: `Last call sent to every NGO and volunteer (${minutesLeft(c.expiresAt, now)} min left).`,
          }),
        },
      },
      { new: true },
    );
    if (!updated) continue;
    summary.lastCall += 1;

    await notify.notifyRoles(['ngo', 'volunteer'], {
      type: 'last_call',
      title: `Last call: ${minutesLeft(updated.expiresAt, now)} min left`,
      message: `"${updated.title}" — ${updated.quantityKg} kg at ${updated.area || 'a nearby kitchen'} expires soon.`,
      link: `/app/food/${updated._id}`,
    });
    await notify.notify(updated.provider, {
      type: 'last_call',
      title: 'Last call sent for your listing',
      message: `"${updated.title}" expires in ${minutesLeft(updated.expiresAt, now)} min. Every NGO and volunteer has been alerted.`,
      link: `/app/food/${updated._id}`,
    });
  }
}

// --------------------------------------------------------- claim time-outs
async function releaseOverdueClaims(now, summary) {
  const filter = { status: 'claimed', claimDeadline: { $lte: now } };
  const candidates = await FoodListing.find(filter).limit(BATCH).lean();

  for (const c of candidates) {
    const before = await FoodListing.findOneAndUpdate(
      { _id: c._id, ...filter },
      {
        $set: {
          status: 'available',
          claimedBy: null,
          claimedByName: '',
          claimedByRole: '',
          claimedAt: null,
          claimDeadline: null,
          claimServings: 0,
        },
        $inc: { releasedCount: 1 },
        $push: {
          timeline: timelineEvent('released', {
            at: now,
            by: c.claimedBy,
            byName: c.claimedByName,
            note: 'Pickup window missed — the claim was released automatically and the food is available again.',
          }),
        },
      },
      { new: false },
    );
    if (!before) continue;
    summary.released += 1;

    await notify.notify(before.provider, {
      type: 'released',
      title: 'Claim released automatically',
      message: `${before.claimedByName || 'The volunteer'} did not collect "${before.title}" within ${env.claimPickupMinutes} minutes. It is available again.`,
      link: `/app/food/${before._id}`,
    });
    await notify.notify(before.claimedBy, {
      type: 'released',
      title: 'Your claim expired',
      message: `The pickup window for "${before.title}" ended, so the claim was released. You can claim it again if it is still available.`,
      link: `/app/food/${before._id}`,
    });
  }
}

// ------------------------------------------------------------------ expiry
async function expireListings(now, summary) {
  const filter = { status: 'available', expiresAt: { $lte: now } };
  const candidates = await FoodListing.find(filter).limit(BATCH).lean();

  for (const c of candidates) {
    const updated = await FoodListing.findOneAndUpdate(
      { _id: c._id, ...filter },
      {
        $set: {
          status: 'expired',
          expiredAt: now,
          claimedBy: null,
          claimedByName: '',
          claimedByRole: '',
          claimedAt: null,
          claimDeadline: null,
          claimServings: 0,
        },
        $push: {
          timeline: timelineEvent('expired', {
            at: now,
            note: 'Safe-to-eat window ended. The listing is locked: it can never be claimed or reserved again.',
          }),
        },
      },
      { new: true },
    );
    if (!updated) continue;
    summary.expired += 1;

    // Reservations that were never picked up expire with the listing.
    const active = await Reservation.find({ listing: updated._id, status: 'active' }).lean();
    if (active.length) {
      await Reservation.updateMany(
        { _id: { $in: active.map((r) => r._id) }, status: 'active' },
        { $set: { status: 'expired', expiredAt: now } },
      );
      await notify.notifyMany(
        active.map((r) => r.recipient),
        {
          type: 'reservation_expired',
          title: 'Reservation expired',
          message: `"${updated.title}" passed its safe-to-eat time before pickup, so your reservation (${active[0].code}) is no longer valid.`,
          link: '/app/reservations',
        },
      );
    }

    await notify.notify(updated.provider, {
      type: 'expired',
      title: 'Listing expired',
      message: `"${updated.title}" was not collected in time. A responsible disposal plan has been created automatically.`,
      link: '/app/unclaimed',
    });

    await ensureDisposal(updated, now, summary);
  }
}

// ----------------------------------------------------------------- disposal
export async function ensureDisposal(listing, now, summary = null) {
  const existing = await DisposalRecord.findOne({ listing: listing._id }).lean();
  if (existing) return existing;

  const plan = decideDisposal({
    category: listing.category,
    quantityKg: listing.quantityKg,
    condition: listing.condition,
    packaging: listing.packaging,
  });
  const dueAt = new Date(now.getTime() + plan.dueInHours * 3_600_000);
  const remindAt = new Date(now.getTime() + (plan.dueInHours * 3_600_000) / 2);

  let record;
  try {
    record = await DisposalRecord.create({
      listing: listing._id,
      provider: listing.provider,
      providerName: listing.providerName,
      listingTitle: listing.title,
      category: listing.category,
      condition: plan.condition,
      method: plan.method,
      hierarchyRank: plan.hierarchyRank,
      reason: plan.reason,
      instructions: plan.instructions,
      estimatedKg: plan.estimatedKg,
      co2eAvoidedKg: plan.co2eAvoidedKg,
      status: 'scheduled',
      dueAt,
      remindAt,
    });
  } catch (err) {
    if (err.code === 11000) return DisposalRecord.findOne({ listing: listing._id }).lean(); // another instance planned it
    throw err;
  }

  await FoodListing.updateOne(
    { _id: listing._id, disposal: null },
    {
      $set: { disposal: record._id },
      $push: {
        timeline: timelineEvent('disposal_planned', {
          at: now,
          note: `Disposal planned: ${plan.label}. Estimated ${plan.estimatedKg} kg, ${plan.co2eAvoidedKg} kg CO2e avoided. Due by ${clock(dueAt)}.`,
        }),
      },
    },
  );
  if (summary) summary.disposalsPlanned += 1;

  await notify.notify(listing.provider, {
    type: 'disposal_planned',
    title: `Disposal plan: ${plan.label}`,
    message: `"${listing.title}" expired. Follow the ${plan.label.toLowerCase()} steps and mark it done by ${clock(dueAt)}.`,
    link: '/app/unclaimed',
  });

  if (plan.method === 'animal_feed') {
    const task = await ensureAnimalFeeding(record, listing, now);
    if (task && summary) summary.feedingTasks += 1;
  }

  return record;
}

async function ensureAnimalFeeding(record, listing, now) {
  let task;
  try {
    task = await AnimalFeeding.create({
      disposal: record._id,
      listing: listing._id,
      title: `Animal feeding: ${listing.title}`,
      description: `${record.estimatedKg} kg of ${listing.category} food that is no longer safe for people but still wholesome. Collect from ${listing.providerName || 'the provider'} and feed at a designated spot.`,
      location: listing.location,
      address: listing.address,
      area: listing.area,
      estimatedKg: record.estimatedKg,
      status: 'open',
      createdBy: listing.provider,
      createdAt: now,
    });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }

  await DisposalRecord.updateOne({ _id: record._id, animalFeeding: null }, { $set: { animalFeeding: task._id } });

  const loc = fromPoint(listing.location);
  await notify.notifyNearby({
    lat: loc?.lat,
    lng: loc?.lng,
    radiusKm: env.escalationRadiusKm,
    roles: ['volunteer', 'ngo'],
    payload: {
      type: 'animal_feeding',
      title: 'Animal-feeding task available',
      message: `${record.estimatedKg} kg of wholesome surplus at ${listing.area || 'a nearby kitchen'} can be used for animal feeding.`,
      link: '/app/community',
    },
  });
  return task;
}

/** Safety net: any expired listing without a disposal plan gets one. */
async function planMissingDisposals(now, summary) {
  const orphans = await FoodListing.find({ status: 'expired', disposal: null }).limit(BATCH);
  for (const listing of orphans) {
    await ensureDisposal(listing, now, summary);
  }
}

async function remindDisposals(now, summary) {
  const dueReminders = await DisposalRecord.find({
    status: 'scheduled',
    reminderSentAt: null,
    remindAt: { $lte: now },
  })
    .limit(BATCH)
    .lean();

  for (const rec of dueReminders) {
    const updated = await DisposalRecord.findOneAndUpdate(
      { _id: rec._id, status: 'scheduled', reminderSentAt: null, remindAt: { $lte: now } },
      { $set: { reminderSentAt: now } },
      { new: true },
    );
    if (!updated) continue;
    summary.reminders += 1;
    await notify.notify(updated.provider, {
      type: 'disposal_reminder',
      title: 'Disposal reminder',
      message: `Please complete the ${disposalLabel(updated.method).toLowerCase()} disposal for "${updated.listingTitle}" by ${clock(updated.dueAt)}.`,
      link: '/app/unclaimed',
    });
  }

  const overdue = await DisposalRecord.find({ status: 'scheduled', dueAt: { $lte: now } })
    .limit(BATCH)
    .lean();

  for (const rec of overdue) {
    const updated = await DisposalRecord.findOneAndUpdate(
      { _id: rec._id, status: 'scheduled', dueAt: { $lte: now } },
      { $set: { status: 'overdue', overdueAt: now, adminAlertedAt: now } },
      { new: true },
    );
    if (!updated) continue;
    summary.overdue += 1;
    await notify.notify(updated.provider, {
      type: 'disposal_overdue',
      title: 'Disposal is overdue',
      message: `The ${disposalLabel(updated.method).toLowerCase()} disposal for "${updated.listingTitle}" is past its deadline. Please complete it now.`,
      link: '/app/unclaimed',
    });
    await notify.notifyAdmins({
      type: 'disposal_overdue',
      title: 'Overdue disposal',
      message: `${updated.providerName || 'A provider'} has not completed the ${disposalLabel(updated.method).toLowerCase()} disposal for "${updated.listingTitle}".`,
      link: '/app/unclaimed',
    });
  }
}

/** Marks a disposal (and its listing) as done. Used by the API and by auto-close. */
export async function completeDisposal(id, { userId = null, userName = '', notes = '' } = {}) {
  const now = new Date();
  const record = await DisposalRecord.findOneAndUpdate(
    { _id: id, status: { $in: ['scheduled', 'overdue'] } },
    {
      $set: {
        status: 'completed',
        completedAt: now,
        completedBy: userId,
        completedByName: userName,
        notes: notes || '',
      },
    },
    { new: true },
  );
  if (!record) return null;

  await FoodListing.updateOne(
    { _id: record.listing },
    {
      $set: { status: 'disposed', disposedAt: now },
      $push: {
        timeline: timelineEvent('disposed', {
          at: now,
          by: userId,
          byName: userName,
          note: `Disposal completed via ${disposalLabel(record.method)}.${notes ? ` ${notes}` : ''}`,
        }),
      },
    },
  );

  // If the linked animal-feeding task is still open, close it with the disposal.
  await AnimalFeeding.updateOne(
    { disposal: record._id, status: { $ne: 'completed' } },
    {
      $set: {
        status: 'completed',
        completedAt: now,
        notes: 'Closed automatically when the disposal was marked done.',
      },
    },
  );

  await notify.notify(record.provider, {
    type: 'disposal_completed',
    title: 'Disposal completed',
    message: `The ${disposalLabel(record.method).toLowerCase()} disposal for "${record.listingTitle}" is now closed. Thank you.`,
    link: '/app/unclaimed',
  });

  return record;
}

/** Auto-close: an animal-feeding task that is completed closes its disposal record. */
async function autoCloseFeedingDisposals(now, summary) {
  const open = await DisposalRecord.find({
    status: { $in: ['scheduled', 'overdue'] },
    animalFeeding: { $ne: null },
  })
    .populate('animalFeeding')
    .limit(BATCH)
    .lean();

  for (const rec of open) {
    const task = rec.animalFeeding;
    if (!task || task.status !== 'completed') continue;
    const done = await completeDisposal(rec._id, {
      userId: task.assignedTo,
      userName: task.assignedToName || 'Volunteer',
      notes: 'Auto-closed: the linked animal-feeding task was completed.',
    });
    if (done) summary.autoClosed += 1;
  }
}

// ------------------------------------------------------------- reservations
async function expireReservations(now, summary) {
  const candidates = await Reservation.find({ status: 'active', pickupBy: { $lte: now } })
    .limit(BATCH)
    .lean();

  for (const r of candidates) {
    const before = await Reservation.findOneAndUpdate(
      { _id: r._id, status: 'active', pickupBy: { $lte: now } },
      { $set: { status: 'expired', expiredAt: now } },
      { new: false },
    );
    if (!before) continue;
    summary.reservationsExpired += 1;

    // Return the portions to the pool when the listing is still live.
    await FoodListing.updateOne(
      {
        _id: before.listing,
        status: { $in: ['available', 'claimed'] },
        reservedServings: { $gte: before.portions },
      },
      {
        $inc: { reservedServings: -before.portions },
        $push: {
          timeline: timelineEvent('reservation_cancelled', {
            at: now,
            by: before.recipient,
            byName: before.recipientName,
            note: `Reservation ${before.code} was not picked up — ${before.portions} portion(s) returned to the pool.`,
          }),
        },
      },
    );

    await notify.notify(before.recipient, {
      type: 'reservation_expired',
      title: 'Pickup code expired',
      message: `Your reservation ${before.code} was not collected before the pickup deadline, so the portions were released.`,
      link: '/app/reservations',
    });
  }
}

// ------------------------------------------------------------------- cycle
export async function runLifecycleCycle(now = new Date()) {
  const summary = {
    escalated: 0,
    lastCall: 0,
    released: 0,
    expired: 0,
    disposalsPlanned: 0,
    feedingTasks: 0,
    reminders: 0,
    overdue: 0,
    reservationsExpired: 0,
    autoClosed: 0,
    errors: [],
  };
  if (running) return summary; // never overlap cycles inside one process

  running = true;
  const started = Date.now();
  try {
    await escalateListings(now, summary);
    await sendLastCalls(now, summary);
    await releaseOverdueClaims(now, summary);
    await expireListings(now, summary);
    await planMissingDisposals(now, summary);
    await remindDisposals(now, summary);
    await expireReservations(now, summary);
    await autoCloseFeedingDisposals(now, summary);

    counters.runs += 1;
    for (const key of Object.keys(summary)) {
      if (key !== 'errors') counters[key] += summary[key];
    }
    lastRunAt = now;
    lastError = null;
    const did = Object.entries(summary)
      .filter(([k, v]) => k !== 'errors' && v > 0)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
    if (did) console.log(`[lifecycle] ${did}`);
  } catch (err) {
    lastError = err.message;
    summary.errors.push(err.message);
    console.error('[lifecycle] cycle failed:', err);
  } finally {
    lastDurationMs = Date.now() - started;
    running = false;
  }
  return summary;
}

export function startLifecycle() {
  if (timer) return;
  const tick = () => {
    runLifecycleCycle().catch((err) => console.error('[lifecycle] unexpected error:', err));
  };
  timer = setInterval(tick, env.lifecycleIntervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  bootTimer = setTimeout(tick, 1500); // catch up right after a restart
  if (typeof bootTimer.unref === 'function') bootTimer.unref();
  console.log(`[lifecycle] Scheduler started (every ${Math.round(env.lifecycleIntervalMs / 1000)} s)`);
}

export function stopLifecycle() {
  if (timer) clearInterval(timer);
  if (bootTimer) clearTimeout(bootTimer);
  timer = null;
  bootTimer = null;
}

export function lifecycleStatus() {
  return {
    running: Boolean(timer),
    intervalMs: env.lifecycleIntervalMs,
    claimPickupMinutes: env.claimPickupMinutes,
    alertRadiusKm: env.alertRadiusKm,
    escalationRadiusKm: env.escalationRadiusKm,
    lastCallMinutes: env.lastCallMinutes,
    lastRunAt,
    lastDurationMs,
    lastError,
    totals: { ...counters },
  };
}
