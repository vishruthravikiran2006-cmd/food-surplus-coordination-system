/**
 * Live database context for the Annapurna assistant.
 * Everything the bot says about "nearby food", "my tasks", "this month" etc.
 * comes from these fresh queries — never from static text.
 */
import FoodListing from '../../models/FoodListing.js';
import Reservation from '../../models/Reservation.js';
import NeedRequest from '../../models/NeedRequest.js';
import AnimalFeeding from '../../models/AnimalFeeding.js';
import User from '../../models/User.js';
import DisposalRecord from '../../models/DisposalRecord.js';
import { env } from '../../config/env.js';
import { fromPoint, haversineKm, roundKm, toPoint } from '../../utils/geo.js';
import { startOfMonthInTz, monthKey } from '../../utils/time.js';
import { computeMonthlyStats } from '../stats.js';

const mins = (date, now) => Math.max(0, Math.round((new Date(date).getTime() - now.getTime()) / 60000));
const iso = (d) => (d ? new Date(d).toISOString() : null);

function distanceFrom(loc, doc) {
  if (!loc || !doc?.location?.coordinates) return null;
  const [lng, lat] = doc.location.coordinates;
  return roundKm(haversineKm(loc, { lat, lng }), 1);
}

export async function buildAssistantContext(user, { now = new Date() } = {}) {
  const loc = fromPoint(user.location);
  const monthStart = startOfMonthInTz(now, env.statsTz);

  const nearQuery = { status: 'available', expiresAt: { $gt: now } };
  if (loc) nearQuery.location = { $near: { $geometry: toPoint(loc.lat, loc.lng), $maxDistance: 20000 } };

  const monthOr = [
    { createdAt: { $gte: monthStart } },
    { firstClaimedAt: { $gte: monthStart } },
    { collectedAt: { $gte: monthStart } },
    { expiredAt: { $gte: monthStart } },
  ];

  const [
    nearbyDocs,
    myListingDocs,
    myClaimDocs,
    myReservationDocs,
    myTaskDocs,
    openTaskDocs,
    myNeedDocs,
    monthListings,
    monthReservations,
    monthDisposals,
    monthNeeds,
    openNeedDocs,
    leaders,
    availableCount,
    claimedCount,
    activeReservationsCount,
  ] = await Promise.all([
    FoodListing.find(nearQuery)
      .sort(loc ? undefined : { createdAt: -1 })
      .limit(8)
      .populate('provider', 'name organization')
      .lean(),
    FoodListing.find({ provider: user._id }).sort({ createdAt: -1 }).limit(5).lean(),
    FoodListing.find({ claimedBy: user._id, status: { $in: ['claimed', 'collected'] } })
      .sort({ claimedAt: -1 })
      .limit(5)
      .lean(),
    Reservation.find({ recipient: user._id, status: { $in: ['active', 'collected'] } })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('listing', 'title area providerName')
      .lean(),
    AnimalFeeding.find({ assignedTo: user._id, status: { $in: ['open', 'assigned'] } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    AnimalFeeding.find({ status: 'open' }).sort({ createdAt: -1 }).limit(5).lean(),
    NeedRequest.find({ $or: [{ reportedBy: user._id }, { assignedTo: user._id }] })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    FoodListing.find({ $or: monthOr })
      .select(
        'title category diet quantityKg servings claimServings status provider providerName providerOrg area location address createdAt firstClaimedAt claimedAt claimedBy claimedByName claimedByRole collectedAt rescuedKg expiredAt releasedCount',
      )
      .lean(),
    Reservation.find({ $or: [{ createdAt: { $gte: monthStart } }, { collectedAt: { $gte: monthStart } }] })
      .select('listing provider recipient portions portionKg status createdAt collectedAt')
      .lean(),
    DisposalRecord.find({ $or: [{ createdAt: { $gte: monthStart } }, { completedAt: { $gte: monthStart } }] })
      .select('listing provider method status estimatedKg co2eAvoidedKg createdAt completedAt')
      .lean(),
    NeedRequest.find({
      $or: [{ createdAt: { $gte: monthStart } }, { deliveredAt: { $gte: monthStart } }, { closedAt: { $gte: monthStart } }],
    })
      .select('reportedBy assignedTo status createdAt deliveredAt closedAt')
      .lean(),
    NeedRequest.find({ status: 'open' }).sort({ createdAt: -1 }).limit(6).lean(),
    User.find({ isActive: true, reputation: { $gt: 0 } })
      .sort({ reputation: -1 })
      .limit(5)
      .select('name role organization reputation')
      .lean(),
    FoodListing.countDocuments({ status: 'available', expiresAt: { $gt: now } }),
    FoodListing.countDocuments({ status: 'claimed' }),
    Reservation.countDocuments({ recipient: user._id, status: 'active' }),
  ]);

  const monthly = computeMonthlyStats(
    { listings: monthListings, reservations: monthReservations, disposals: monthDisposals, needs: monthNeeds },
    { timezone: env.statsTz, now, months: 1 },
  ).kpis;
  const monthValues = Object.fromEntries(Object.entries(monthly).map(([k, v]) => [k, v.value]));

  return {
    now: now.toISOString(),
    timezone: env.statsTz,
    month: monthKey(now, env.statsTz),
    claimPickupMinutes: env.claimPickupMinutes,
    lifecycleIntervalSeconds: Math.round(env.lifecycleIntervalMs / 1000),
    alertRadiusKm: env.alertRadiusKm,
    escalationRadiusKm: env.escalationRadiusKm,
    lastCallMinutes: env.lastCallMinutes,
    user: {
      id: String(user._id),
      name: user.name,
      role: user.role,
      organization: user.organization,
      area: user.area,
      hasLocation: Boolean(loc),
      reputation: user.reputation,
    },
    counts: {
      availableNow: availableCount,
      claimedNow: claimedCount,
      myActiveReservations: activeReservationsCount,
      nearby: nearbyDocs.length,
    },
    nearbyFood: nearbyDocs.map((l) => ({
      id: String(l._id),
      title: l.title,
      category: l.category,
      diet: l.diet,
      quantityKg: l.quantityKg,
      servingsLeft: Math.max(0, l.servings - l.reservedServings),
      minutesLeft: mins(l.expiresAt, now),
      distanceKm: distanceFrom(loc, l),
      provider: l.provider?.organization || l.provider?.name || l.providerName,
      area: l.area,
      lastCall: Boolean(l.lastCallAt),
    })),
    myListings: myListingDocs.map((l) => ({
      id: String(l._id),
      title: l.title,
      status: l.status,
      quantityKg: l.quantityKg,
      servings: l.servings,
      reservedServings: l.reservedServings,
      minutesLeft: l.status === 'available' ? mins(l.expiresAt, now) : 0,
      claimedBy: l.claimedByName || '',
      createdAt: iso(l.createdAt),
    })),
    myClaims: myClaimDocs.map((l) => ({
      id: String(l._id),
      title: l.title,
      status: l.status,
      provider: l.providerName,
      area: l.area,
      quantityKg: l.quantityKg,
      claimMinutesLeft: l.claimDeadline ? mins(l.claimDeadline, now) : null,
      claimedAt: iso(l.claimedAt),
      collectedAt: iso(l.collectedAt),
    })),
    myReservations: myReservationDocs.map((r) => ({
      id: String(r._id),
      code: r.code,
      listingId: String(r.listing?._id || r.listing),
      listingTitle: r.listing?.title || 'Food listing',
      provider: r.listing?.providerName || '',
      area: r.listing?.area || '',
      portions: r.portions,
      status: r.status,
      minutesLeft: r.status === 'active' ? mins(r.pickupBy, now) : null,
    })),
    myTasks: myTaskDocs.map((t) => ({
      id: String(t._id),
      title: t.title,
      area: t.area,
      estimatedKg: t.estimatedKg,
      status: t.status,
    })),
    openTasks: openTaskDocs.map((t) => ({
      id: String(t._id),
      title: t.title,
      area: t.area,
      estimatedKg: t.estimatedKg,
      distanceKm: distanceFrom(loc, t),
    })),
    myNeeds: myNeedDocs.map((n) => ({
      id: String(n._id),
      title: n.title,
      status: n.status,
      urgency: n.urgency,
      peopleCount: n.peopleCount,
      area: n.area,
    })),
    openNeeds: openNeedDocs.map((n) => ({
      id: String(n._id),
      title: n.title,
      urgency: n.urgency,
      peopleCount: n.peopleCount,
      area: n.area,
      distanceKm: distanceFrom(loc, n),
      ageMinutes: Math.max(0, Math.round((now.getTime() - new Date(n.createdAt).getTime()) / 60000)),
    })),
    monthly: monthValues,
    leaderboard: leaders.map((u, i) => ({
      rank: i + 1,
      name: u.name,
      role: u.role,
      organization: u.organization,
      reputation: u.reputation,
    })),
  };
}

/** Renders the context as compact text for the AI system prompt. */
export function contextToText(ctx) {
  const lines = [];
  const km = (v) => (v == null ? '' : `, ${v} km away`);
  const min = (v) => (v == null ? 'n/a' : `${v} min`);

  lines.push(`Current time: ${ctx.now} (${ctx.timezone}). Month: ${ctx.month}.`);
  lines.push(
    `User: ${ctx.user.name}, role=${ctx.user.role}${ctx.user.organization ? `, organisation=${ctx.user.organization}` : ''}, area=${ctx.user.area || 'unknown'}, location=${ctx.user.hasLocation ? 'known' : 'not set'}, reputation=${ctx.user.reputation}.`,
  );
  lines.push(
    `Platform right now: ${ctx.counts.availableNow} available listings, ${ctx.counts.claimedNow} claimed and awaiting pickup.`,
  );

  lines.push(
    ctx.nearbyFood.length
      ? `FOOD AVAILABLE NEAR THE USER (${ctx.nearbyFood.length}, nearest first):`
      : 'FOOD AVAILABLE NEAR THE USER: none right now.',
  );
  for (const f of ctx.nearbyFood) {
    lines.push(
      `- "${f.title}" [${f.category}, ${f.diet}] ${f.quantityKg} kg, ${f.servingsLeft} portions left, ${min(f.minutesLeft)} left${km(f.distanceKm)}, at ${f.provider || 'provider'} (${f.area || 'area unknown'})${f.lastCall ? ', LAST CALL' : ''}. Route: /app/food/${f.id}`,
    );
  }

  if (ctx.myListings.length) {
    lines.push('THE USER\'S OWN LISTINGS (provider):');
    for (const l of ctx.myListings) {
      lines.push(
        `- "${l.title}" status=${l.status}, ${l.quantityKg} kg, ${l.reservedServings}/${l.servings} portions reserved, ${min(l.minutesLeft)} left${l.claimedBy ? `, claimed by ${l.claimedBy}` : ''}. Route: /app/food/${l.id}`,
      );
    }
  }
  if (ctx.myClaims.length) {
    lines.push('THE USER\'S CLAIMS (pickups):');
    for (const c of ctx.myClaims) {
      lines.push(
        `- "${c.title}" status=${c.status}, ${c.quantityKg} kg from ${c.provider} (${c.area || 'area unknown'})${c.status === 'claimed' ? `, pickup deadline in ${min(c.claimMinutesLeft)}` : ''}. Route: ${c.status === 'claimed' ? `/app/navigate/${c.id}` : `/app/food/${c.id}`}`,
      );
    }
  }
  if (ctx.myReservations.length) {
    lines.push('THE USER\'S RESERVATIONS:');
    for (const r of ctx.myReservations) {
      lines.push(
        `- code ${r.code} for "${r.listingTitle}" (${r.portions} portions) status=${r.status}${r.status === 'active' ? `, collect within ${min(r.minutesLeft)}` : ''}, at ${r.provider} (${r.area || 'area unknown'}). Route: /app/reservations`,
      );
    }
  }
  if (ctx.myTasks.length) {
    lines.push('ANIMAL-FEEDING TASKS ASSIGNED TO THE USER:');
    for (const t of ctx.myTasks) lines.push(`- "${t.title}" (${t.estimatedKg} kg, ${t.area || 'area unknown'}) status=${t.status}. Route: /app/community`);
  }
  if (ctx.openTasks.length) {
    lines.push('OPEN ANIMAL-FEEDING TASKS:');
    for (const t of ctx.openTasks) lines.push(`- "${t.title}" (${t.estimatedKg} kg, ${t.area || 'area unknown'}${km(t.distanceKm)}). Route: /app/community`);
  }
  if (ctx.myNeeds.length) {
    lines.push('NEED REPORTS INVOLVING THE USER:');
    for (const n of ctx.myNeeds) lines.push(`- "${n.title}" (${n.peopleCount} people, ${n.urgency}) status=${n.status}, ${n.area || 'area unknown'}. Route: /app/needs`);
  }
  if (ctx.openNeeds.length) {
    lines.push('OPEN NEED REPORTS (people who need food):');
    for (const n of ctx.openNeeds) {
      lines.push(`- "${n.title}" urgency=${n.urgency}, ${n.peopleCount} people, ${n.area || 'area unknown'}${km(n.distanceKm)}, reported ${n.ageMinutes} min ago. Route: /app/needs`);
    }
  }

  const m = ctx.monthly;
  lines.push(
    `THIS MONTH'S PLATFORM STATISTICS (${ctx.month}): posted=${m.foodPosted}, claimed=${m.claimed}, reservations=${m.reserved}, collected=${m.collected}, expired=${m.expired}, disposed=${m.disposed}, rescue rate=${m.rescueRate}%, avg time to claim=${m.avgTimeToClaimMin} min, food rescued=${m.kgRescued} kg (${m.meals} meals), CO2e avoided=${m.co2eAvoided} kg, needs reported=${m.needsReported}, needs closed=${m.needsClosed}.`,
  );

  if (ctx.leaderboard.length) {
    lines.push('LEADERBOARD (top rescuers):');
    for (const u of ctx.leaderboard) {
      lines.push(`- #${u.rank} ${u.name} (${u.role}${u.organization ? `, ${u.organization}` : ''}) — ${u.reputation} points`);
    }
  }

  return lines.join('\n');
}
