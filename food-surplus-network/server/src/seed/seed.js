/**
 * Demo data generator — safe to re-run.
 *
 * Creates one demo account per role (password: password123) around Bengaluru,
 * six months of realistic history so the statistics charts look good, and
 * several LIVE listings so the claim + navigation flow can be demonstrated
 * immediately.
 *
 * Only data belonging to the seeded accounts is replaced; anything a real
 * user created is left untouched.
 */
import { connectDb, disconnectDb } from '../config/db.js';
import { env, assertEnv } from '../config/env.js';
import User from '../models/User.js';
import FoodListing, { timelineEvent } from '../models/FoodListing.js';
import Reservation from '../models/Reservation.js';
import NeedRequest from '../models/NeedRequest.js';
import DisposalRecord from '../models/DisposalRecord.js';
import AnimalFeeding from '../models/AnimalFeeding.js';
import Notification from '../models/Notification.js';
import NgoPartnership from '../models/NgoPartnership.js';
import { decideDisposal } from '../services/disposal.js';
import { POINTS } from '../utils/constants.js';
import { toPoint } from '../utils/geo.js';
import { generatePickupCode } from '../utils/pickupCode.js';

const PASSWORD = 'password123';
const IST_OFFSET = 5.5 * 3_600_000;
const HOUR = 3_600_000;
const MIN = 60_000;

// ------------------------------------------------------------- deterministic
function mulberry32(seed) {
  let a = seed;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20251202);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));
const chance = (p) => rand() < p;
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const weighted = (items) => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [value, w] of items) {
    r -= w;
    if (r <= 0) return value;
  }
  return items[items.length - 1][0];
};
const plus = (date, ms) => new Date(date.getTime() + ms);

/** Wall-clock time in Asia/Kolkata -> UTC instant. */
const ist = (y, m, d, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min) - IST_OFFSET);
const istParts = (date) => {
  const shifted = new Date(date.getTime() + IST_OFFSET);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    min: shifted.getUTCMinutes(),
  };
};

// ------------------------------------------------------------------ places
const AREAS = {
  Indiranagar: [12.9784, 77.6408],
  Koramangala: [12.9352, 77.6245],
  Jayanagar: [12.925, 77.5938],
  Whitefield: [12.9698, 77.75],
  Malleshwaram: [13.0031, 77.5709],
  'HSR Layout': [12.9121, 77.6446],
  Hebbal: [13.0358, 77.597],
  'BTM Layout': [12.9166, 77.6101],
  'MG Road': [12.9756, 77.6066],
  'Electronic City': [12.8452, 77.6602],
  Yelahanka: [13.1007, 77.5963],
  Banashankari: [12.9255, 77.5468],
  Rajajinagar: [12.9915, 77.552],
  'JP Nagar': [12.8913, 77.6006],
  Bellandur: [12.9304, 77.6784],
  Marathahalli: [12.9569, 77.7011],
  'Frazer Town': [12.9985, 77.6146],
  Basavanagudi: [12.942, 77.573],
  Vijayanagar: [12.9719, 77.5335],
  'Kalyan Nagar': [13.0221, 77.6403],
};

const jitter = (base) => [round2(base[0] + (rand() - 0.5) * 0.012), round2(base[1] + (rand() - 0.5) * 0.012)];

const DEMO = [
  { key: 'admin', name: 'Ananya Rao', email: 'admin@foodsurplus.in', role: 'admin', phone: '+91 98450 11001', area: 'MG Road', organization: 'Food Surplus Network' },
  { key: 'provider', name: 'Spice Garden Restaurant', email: 'provider@foodsurplus.in', role: 'provider', phone: '+91 98450 11002', area: 'Indiranagar', organization: 'Spice Garden', providerType: 'restaurant', address: '100 Feet Road, Indiranagar, Bengaluru 560038' },
  { key: 'ngo', name: 'Asha Foundation', email: 'ngo@foodsurplus.in', role: 'ngo', phone: '+91 98450 11003', area: 'Koramangala', organization: 'Asha Foundation' },
  { key: 'volunteer', name: 'Ravi Kumar', email: 'volunteer@foodsurplus.in', role: 'volunteer', phone: '+91 98450 11004', area: 'Jayanagar', organization: 'Jayanagar Youth Club' },
  { key: 'recipient', name: 'Lakshmi Devi', email: 'recipient@foodsurplus.in', role: 'recipient', phone: '+91 98450 11005', area: 'Indiranagar', organization: '' },
  { key: 'citizen', name: 'Meera Nair', email: 'citizen@foodsurplus.in', role: 'citizen', phone: '+91 98450 11006', area: 'Malleshwaram', organization: '' },
];

const EXTRA_PROVIDERS = [
  ['Coastal Breeze Kitchen', 'restaurant', 'Koramangala'],
  ['Sunrise PG for Students', 'pg', 'HSR Layout'],
  ['Namma Hostel', 'hostel', 'BTM Layout'],
  ['TechPark Staff Canteen', 'canteen', 'Bellandur'],
  ['Annapoorna Tiffins', 'restaurant', 'Jayanagar'],
  ['Green Leaf Caterers', 'caterer', 'Whitefield'],
  ['Malleswaram Tiffin Room', 'restaurant', 'Malleshwaram'],
  ['Metro View PG', 'pg', 'MG Road'],
  ['Sahyadri Hostel', 'hostel', 'Rajajinagar'],
  ['Silicon Canteen', 'canteen', 'Electronic City'],
  ['Basavanagudi Grand', 'restaurant', 'Basavanagudi'],
];

const EXTRA_VOLUNTEERS = [
  ['Suresh Gowda', 'Koramangala'], ['Priya Menon', 'Indiranagar'], ['Karthik Reddy', 'HSR Layout'],
  ['Deepa Hegde', 'Jayanagar'], ['Arjun Shetty', 'Whitefield'], ['Nandini Rao', 'Malleshwaram'], ['Imran Pasha', 'BTM Layout'],
];
const EXTRA_NGOS = [
  ['Hasiru Dala Trust', 'Banashankari', 'Community kitchens and waste reduction'],
  ['Jeevan Jyothi', 'Hebbal', 'Elder care and night shelters'],
  ['Namma Ooru Aid', 'Yelahanka', 'Rural-urban food distribution'],
];
const EXTRA_RECIPIENTS = [
  ['Suma Bai', 'Koramangala'], ['Ramesh Naik', 'BTM Layout'], ['Fatima Begum', 'Jayanagar'], ['Manjunath', 'HSR Layout'], ['Kavitha', 'Indiranagar'],
];
const EXTRA_CITIZENS = [
  ['Siddharth Pai', 'Kalyan Nagar'], ['Anitha Murthy', 'Basavanagudi'], ['Vikram Singh', 'Marathahalli'], ['Shreya Iyer', 'JP Nagar'], ['Prakash Shetty', 'Vijayanagar'],
];

const TITLES = {
  cooked: ['Veg thali meals', 'Rice and dal lunch', 'Vegetable pulao', 'Chapati and curry', 'Curd rice and sambar', 'South Indian lunch plates', 'North Indian thali', 'Fried rice and manchurian'],
  bakery: ['Fresh bread loaves', 'Pav and buns', 'Veg puffs and rolls', 'Rusk and biscuits', 'Whole wheat bread'],
  produce: ['Fresh vegetables crate', 'Bananas and apples', 'Leafy greens bundle', 'Tomatoes and carrots', 'Mixed fruit basket'],
  dairy: ['Milk pouches', 'Curd and paneer', 'Buttermilk cans', 'Paneer trays'],
  sweets: ['Ladoo and barfi', 'Gulab jamun trays', 'Mysore pak boxes', 'Jalebi and rabri'],
  raw: ['Rice and dal sacks', 'Wheat flour bags', 'Dry groceries', 'Pulses and grains'],
  packaged: ['Sealed snack boxes', 'Packed meal trays', 'Biscuit packets', 'Instant food packs'],
  beverages: ['Fruit juice bottles', 'Sugarcane juice', 'Tea and coffee flasks', 'Soup containers'],
};

const CATEGORY_WEIGHTS = [['cooked', 40], ['bakery', 14], ['produce', 12], ['dairy', 8], ['sweets', 8], ['raw', 6], ['packaged', 7], ['beverages', 5]];
const KG_RANGE = { cooked: [4, 24], bakery: [2, 10], produce: [4, 18], dairy: [2, 10], sweets: [2, 9], raw: [5, 25], packaged: [3, 14], beverages: [2, 10] };
const SAFE_HOURS = { cooked: [4, 6], bakery: [10, 24], produce: [18, 48], dairy: [6, 12], sweets: [10, 24], raw: [36, 72], packaged: [36, 72], beverages: [5, 12] };
const DIETS = [['veg', 78], ['non-veg', 10], ['vegan', 5], ['jain', 4], ['eggetarian', 3]];
const PACKAGING = { cooked: [['loose', 5], ['packed', 4], ['mixed', 1]], bakery: [['loose', 4], ['packed', 5], ['mixed', 1]], produce: [['loose', 8], ['packed', 1], ['mixed', 1]], dairy: [['packed', 9], ['mixed', 1]], sweets: [['packed', 7], ['loose', 2], ['mixed', 1]], raw: [['packed', 8], ['loose', 2]], packaged: [['packed', 9], ['mixed', 1]], beverages: [['packed', 9], ['mixed', 1]] };

const NEED_TITLES = [
  'Family of four with no food today', 'Elderly couple needs cooked meals', 'Daily-wage workers need dinner',
  'Children at shelter need lunch', 'Pregnant mother needs nutritious food', 'Hospital attendants need food packets',
  'Homeless group near bus stand', 'Senior citizens at night shelter', 'Migrant workers camp needs meals',
  'School children need evening snacks', 'Widow and two children need groceries', 'Construction workers need lunch',
];

const extraSpecs = () => [
  ...EXTRA_PROVIDERS.map(([name, type, area], i) => ({
    name,
    email: `${area.toLowerCase().replace(/\s+/g, '.')}.${i + 1}@foodsurplus.in`,
    role: 'provider',
    organization: name,
    providerType: type,
    area,
    phone: `+91 98451 ${String(21001 + i)}`,
  })),
  ...EXTRA_VOLUNTEERS.map(([name, area], i) => ({
    name,
    email: `${area.toLowerCase().replace(/\s+/g, '.')}.vol${i + 1}@foodsurplus.in`,
    role: 'volunteer',
    area,
    phone: `+91 98452 ${String(22001 + i)}`,
  })),
  ...EXTRA_NGOS.map(([name, area], i) => ({
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@foodsurplus.in`,
    role: 'ngo',
    area,
    organization: name,
    phone: `+91 98453 ${String(23001 + i)}`,
  })),
  ...EXTRA_RECIPIENTS.map(([name, area], i) => ({
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@foodsurplus.in`,
    role: 'recipient',
    area,
    phone: `+91 98454 ${String(24001 + i)}`,
  })),
  ...EXTRA_CITIZENS.map(([name, area], i) => ({
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@foodsurplus.in`,
    role: 'citizen',
    area,
    phone: `+91 98455 ${String(25001 + i)}`,
  })),
];

// --------------------------------------------------------------- generation
function locationFor(area) {
  const [lat, lng] = jitter(AREAS[area]);
  return { lat, lng, point: toPoint(lat, lng) };
}

function randomTimeInMonth(y, m, maxDate) {
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastDay = maxDate ? Math.min(days, istParts(maxDate).d) : days;
  const day = randInt(1, Math.max(1, lastDay));
  const hour = weighted([[12, 3], [13, 4], [14, 3], [19, 3], [20, 4], [21, 3], [10, 2], [11, 2], [16, 2], [18, 2], [9, 1], [15, 1], [17, 1], [22, 1]]);
  let date = ist(y, m, day, hour, randInt(0, 59));
  if (maxDate && date > maxDate) date = new Date(maxDate.getTime() - randInt(10, 120) * MIN);
  return date;
}

function buildHistory({ y, m, idx, isCurrent, now, providers, rescuers, recipients, usersByKey }) {
  const listings = [];
  const reservations = [];
  const disposals = [];
  const tasks = [];
  const notifications = [];

  const target = [78, 92, 104, 116, 128, 136][idx];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const count = isCurrent
    ? Math.max(18, Math.round((target * istParts(now).d) / daysInMonth))
    : target;

  const pCollected = [0.57, 0.61, 0.65, 0.68, 0.71, 0.74][idx];
  const pReleasedCollected = 0.08;
  const pReleasedExpired = 0.05;
  const claimBase = [92, 82, 72, 62, 54, 46][idx];

  for (let i = 0; i < count; i += 1) {
    const createdAt = randomTimeInMonth(y, m, isCurrent ? new Date(now.getTime() - 3 * HOUR) : null);
    const category = weighted(CATEGORY_WEIGHTS);
    const title = pick(TITLES[category]);
    const kg = round1(randInt(KG_RANGE[category][0] * 10, KG_RANGE[category][1] * 10) / 10);
    const servings = Math.max(1, Math.round(kg / 0.4));
    const safeForHours = randInt(SAFE_HOURS[category][0], SAFE_HOURS[category][1]);
    const preparedAt = plus(createdAt, -randInt(20, 80) * MIN);
    const expiresAt = plus(preparedAt, safeForHours * HOUR);
    const escalateAt = plus(preparedAt, (safeForHours * HOUR) / 2);
    const lastCallTime = plus(expiresAt, -60 * MIN);
    const provider = pick(providers);
    const loc = locationFor(provider.area);
    const condition = weighted([['fresh', 6], ['good', 3], ['stale', 1]]);
    const packaging = weighted(PACKAGING[category]);
    const photo = `/images/food/${category}.jpg`;

    const timeline = [timelineEvent('posted', { at: createdAt, by: provider._id, byName: provider.name, note: `Posted ${kg} kg for ${servings} servings.` })];
    const listing = {
      title, description: `${title} from ${provider.organization || provider.name}. Please bring clean containers.`,
      category, diet: weighted(DIETS), condition, packaging,
      quantityKg: kg, servings, reservedServings: 0, photo,
      preparedAt, safeForHours, expiresAt, escalateAt,
      provider: provider._id, providerName: provider.name, providerOrg: provider.organization || '', providerType: provider.providerType || '',
      location: loc.point, address: provider.address || `${provider.area}, Bengaluru`, area: provider.area,
      alertRadiusKm: env.alertRadiusKm,
      createdAt, updatedAt: createdAt,
      timeline,
    };

    const r = rand();
    let outcome;
    if (r < pCollected) outcome = 'collected';
    else if (r < pCollected + pReleasedCollected) outcome = 'released_collected';
    else if (r < pCollected + pReleasedCollected + pReleasedExpired) outcome = 'released_expired';
    else outcome = 'expired';

    const markEscalation = (at) => {
      if (at >= escalateAt && !listing.escalatedAt) {
        listing.escalatedAt = at;
        listing.alertRadiusKm = env.escalationRadiusKm;
        timeline.push(timelineEvent('escalated', { at, note: `Half of the safe-to-eat window passed. Alert radius widened to ${env.escalationRadiusKm} km.` }));
      }
    };
    const markLastCall = (at) => {
      if (at >= lastCallTime && !listing.lastCallAt) {
        listing.lastCallAt = at;
        timeline.push(timelineEvent('last_call', { at, note: 'Last call sent to every NGO and volunteer.' }));
      }
    };

    const windowMs = expiresAt.getTime() - createdAt.getTime();

    if (outcome !== 'expired') {
      const windowMin = Math.floor(windowMs / MIN);
      const delay = Math.max(8, Math.min(Math.round(claimBase * (0.45 + rand() * 1.1)), windowMin - 110));
      const firstClaimAt = plus(createdAt, delay * MIN);
      const releaseAt = plus(firstClaimAt, randInt(62, 90) * MIN);
      const secondClaimAt = plus(releaseAt, randInt(8, 35) * MIN);
      const canReclaim = secondClaimAt.getTime() < expiresAt.getTime() - 100 * MIN;
      const finalOutcome = outcome === 'released_collected' && !canReclaim ? 'released_expired' : outcome;

      // Reservations on a share of the listings that end up collected.
      let reserved = 0;
      if (finalOutcome === 'collected' && chance(0.24)) {
        const n = randInt(1, 2);
        for (let k = 0; k < n; k += 1) {
          const recipient = pick(recipients);
          const portions = Math.min(randInt(1, 3), Math.max(1, Math.floor(servings * 0.25)));
          const reservedAt = plus(createdAt, randInt(4, 45) * MIN);
          const pickupBy = new Date(Math.min(expiresAt.getTime(), reservedAt.getTime() + 120 * MIN));
          const collected = chance(0.86);
          reservations.push({
            listingRef: listing,
            provider: provider._id,
            recipient: recipient._id,
            recipientName: recipient.name,
            recipientPhone: recipient.phone || '',
            portions,
            code: generatePickupCode(),
            status: collected ? 'collected' : 'expired',
            pickupBy,
            portionKg: round2(kg / servings),
            collectedAt: collected
              ? new Date(Math.min(pickupBy.getTime() - MIN, reservedAt.getTime() + randInt(25, 95) * MIN))
              : null,
            expiredAt: collected ? null : pickupBy,
            createdAt: reservedAt,
            updatedAt: reservedAt,
          });
          reserved += portions;
        }
        listing.reservedServings = reserved;
        timeline.push(
          timelineEvent('reserved', { at: plus(createdAt, 5 * MIN), note: `${reserved} portion(s) reserved by recipients.` }),
        );
      }

      let claimer = pick(rescuers);
      let claimedAt = firstClaimAt;

      if (outcome === 'collected') {
        markEscalation(claimedAt);
        markLastCall(claimedAt);
        timeline.push(timelineEvent('claimed', { at: claimedAt, by: claimer._id, byName: claimer.name, note: `Claimed by ${claimer.name}.` }));
        listing.firstClaimedAt = claimedAt;
      } else {
        // The first claim was missed and released automatically.
        markEscalation(firstClaimAt);
        markLastCall(firstClaimAt);
        timeline.push(timelineEvent('claimed', { at: firstClaimAt, by: claimer._id, byName: claimer.name, note: `Claimed by ${claimer.name}.` }));
        timeline.push(
          timelineEvent('released', {
            at: releaseAt,
            by: claimer._id,
            byName: claimer.name,
            note: 'Pickup window missed — claim released automatically.',
          }),
        );
        listing.releasedCount = 1;
        listing.firstClaimedAt = firstClaimAt;
        if (canReclaim) {
          claimer = pick(rescuers);
          claimedAt = secondClaimAt;
          markEscalation(claimedAt);
          markLastCall(claimedAt);
          timeline.push(timelineEvent('claimed', { at: claimedAt, by: claimer._id, byName: claimer.name, note: `Claimed by ${claimer.name}.` }));
        } else {
          claimer = null;
        }
      }

      if (claimer) {
        listing.claimedBy = claimer._id;
        listing.claimedByName = claimer.name;
        listing.claimedByRole = claimer.role;
      }

      if (finalOutcome === 'collected') {
        const collectedAt = new Date(
          Math.min(expiresAt.getTime() - 5 * MIN, claimedAt.getTime() + randInt(24, 78) * MIN),
        );
        const claimServings = servings - reserved;
        listing.status = 'collected';
        listing.claimedAt = claimedAt;
        listing.claimDeadline = plus(claimedAt, env.claimPickupMinutes * MIN);
        listing.claimServings = claimServings;
        listing.collectedAt = collectedAt;
        listing.rescuedKg = round2((kg * claimServings) / servings);
        listing.updatedAt = collectedAt;
        timeline.push(
          timelineEvent('collected', { at: collectedAt, by: provider._id, byName: provider.name, note: `Collected by ${listing.claimedByName}.` }),
        );
      } else {
        listing.status = 'expired';
        listing.expiredAt = expiresAt;
        timeline.push(timelineEvent('expired', { at: expiresAt, note: 'Safe-to-eat window ended after the claim was released.' }));
      }
    }

    if (listing.status !== 'collected') {
      // Expired, with an automatic disposal plan.
      const expiredAt = expiresAt;
      markEscalation(expiredAt);
      markLastCall(expiredAt);
      if (!listing.expiredAt) {
        listing.status = 'expired';
        listing.expiredAt = expiredAt;
        timeline.push(timelineEvent('expired', { at: expiredAt, note: 'Safe-to-eat window ended. The listing is locked.' }));
      }
      listing.claimedBy = null;
      listing.claimedByName = '';
      listing.claimedByRole = '';
      listing.claimedAt = null;
      listing.claimDeadline = null;
      listing.claimServings = 0;

      const plan = decideDisposal({ category, quantityKg: kg, condition, packaging });
      const planAt = plus(expiredAt, 2 * MIN);
      const dueAt = plus(planAt, plan.dueInHours * HOUR);
      let disposalStatus;
      if (isCurrent) disposalStatus = weighted([['scheduled', 5], ['overdue', 2], ['completed', 4]]);
      else if (idx === 4) disposalStatus = weighted([['completed', 9], ['overdue', 1], ['scheduled', 1]]);
      else disposalStatus = 'completed';

      let completedAt = null;
      if (disposalStatus === 'completed') {
        completedAt = new Date(Math.min(now.getTime() - 5 * MIN, planAt.getTime() + randInt(40, Math.round(plan.dueInHours * 50)) * MIN));
      }
      if (disposalStatus === 'overdue' && dueAt > now) {
        // Keep the demo consistent: an overdue plan must really be past its due time.
        disposalStatus = 'scheduled';
      }

      const disposal = {
        listingRef: listing,
        listing: null,
        provider: provider._id,
        providerName: provider.name,
        listingTitle: title,
        category,
        condition: plan.condition,
        method: plan.method,
        hierarchyRank: plan.hierarchyRank,
        reason: plan.reason,
        instructions: plan.instructions,
        estimatedKg: plan.estimatedKg,
        co2eAvoidedKg: plan.co2eAvoidedKg,
        status: disposalStatus,
        dueAt: disposalStatus === 'overdue' ? plus(now, -randInt(3, 40) * HOUR) : dueAt,
        remindAt: plus(planAt, (plan.dueInHours * HOUR) / 2),
        reminderSentAt: disposalStatus === 'scheduled' ? null : plus(planAt, (plan.dueInHours * HOUR) / 2),
        overdueAt: disposalStatus === 'overdue' ? plus(now, -randInt(1, 20) * HOUR) : null,
        adminAlertedAt: disposalStatus === 'overdue' ? plus(now, -randInt(1, 20) * HOUR) : null,
        completedAt,
        completedByName: disposalStatus === 'completed' ? provider.name : '',
        notes: disposalStatus === 'completed' ? pick(['Handed over to the collection vehicle.', 'Completed as per the instructions.', 'Done by the kitchen staff.']) : '',
        createdAt: planAt,
        updatedAt: completedAt || planAt,
      };
      disposals.push(disposal);

      timeline.push(timelineEvent('disposal_planned', { at: planAt, note: `Disposal planned: ${plan.label}. Estimated ${plan.estimatedKg} kg.` }));
      if (disposalStatus === 'completed') {
        listing.status = 'disposed';
        listing.disposedAt = completedAt;
        timeline.push(timelineEvent('disposed', { at: completedAt, by: provider._id, byName: provider.name, note: `Disposal completed via ${plan.label}.` }));
      }

      if (plan.method === 'animal_feed') {
        const done = disposalStatus === 'completed';
        const rescuer = pick(rescuers);
        tasks.push({
          disposalRef: disposal,
          listingRef: listing,
          listing: null,
          disposal: null,
          title: `Animal feeding: ${title}`,
          description: `${plan.estimatedKg} kg of ${category} food that is no longer safe for people but still wholesome.`,
          location: loc.point,
          address: listing.address,
          area: provider.area,
          estimatedKg: plan.estimatedKg,
          status: done ? 'completed' : isCurrent && chance(0.5) ? 'assigned' : 'open',
          assignedTo: done || !isCurrent || chance(0.6) ? rescuer._id : null,
          assignedToName: '',
          assignedAt: plus(planAt, randInt(10, 90) * MIN),
          completedAt: done ? plus(completedAt, -randInt(5, 60) * MIN) : null,
          notes: done ? 'Fed at the designated spot.' : '',
          pointsAwarded: done ? POINTS.animalFeeding : 0,
          createdBy: provider._id,
          createdAt: planAt,
          updatedAt: done ? completedAt : planAt,
          _rescuerKey: rescuer._id,
        });
      }
    }

    listings.push(listing);
  }

  return { listings, reservations, disposals, tasks, notifications, usersByKey };
}

function buildNeed({ y, m, isCurrent, now, citizens, rescuers, usersByKey }) {
  const createdAt = randomTimeInMonth(y, m, isCurrent ? new Date(now.getTime() - 2 * HOUR) : null);
  const area = pick(Object.keys(AREAS));
  const loc = locationFor(area);
  const title = pick(NEED_TITLES);
  const peopleCount = randInt(1, 24);
  const urgent = chance(0.22);
  const priority = !urgent && chance(0.35);
  const urgency = urgent ? 'urgent' : priority ? 'priority' : 'normal';
  const reporter = pick(citizens);

  const need = {
    reportedBy: reporter._id,
    reporterName: reporter.name,
    title,
    description: `${title}. Reported near ${area}, Bengaluru. Please coordinate by phone before visiting.`,
    peopleCount,
    photo: `/images/needs/need-${randInt(1, 3)}.jpg`,
    location: loc.point,
    address: `${area}, Bengaluru`,
    area,
    urgency,
    urgencyReason: urgent ? 'The report mentions vulnerable people.' : priority ? 'Several people are affected.' : 'No urgent indicators were found in the report.',
    genuineness: {
      score: randInt(62, 96),
      verdict: 'likely_genuine',
      reasons: ['A photo was attached', 'The description is detailed', 'A specific area was given'],
      source: 'rules',
    },
    status: 'open',
    createdAt,
    updatedAt: createdAt,
  };

  const r = rand();
  if (isCurrent && r < 0.4) {
    need.status = 'open';
  } else if (isCurrent && r < 0.55) {
    const rescuer = pick(rescuers);
    need.status = 'assigned';
    need.assignedTo = rescuer._id;
    need.assignedToName = rescuer.name;
    need.assignedAt = plus(createdAt, randInt(10, 70) * MIN);
    need._rescuerKey = rescuer._id;
  } else if (r < 0.9) {
    const rescuer = pick(rescuers);
    const deliveredAt = plus(createdAt, randInt(60, 260) * MIN);
    need.status = 'delivered';
    need.assignedTo = rescuer._id;
    need.assignedToName = rescuer.name;
    need.assignedAt = plus(createdAt, randInt(10, 60) * MIN);
    need.deliveredAt = deliveredAt;
    need.closedAt = deliveredAt;
    need.proofPhoto = '/images/food/cooked.jpg';
    need.proofDistanceMeters = randInt(12, 320);
    need.deliveryNotes = 'Food packets handed over.';
    need.pointsAwarded = urgency === 'urgent' ? POINTS.urgentNeedDelivered : POINTS.needDelivered;
    need._rescuerKey = rescuer._id;
  } else if (r < 0.96) {
    need.status = 'closed';
    need.closedAt = plus(createdAt, randInt(60, 300) * MIN);
  } else {
    need.status = 'rejected';
    need.closedAt = plus(createdAt, randInt(30, 200) * MIN);
    need.flagged = { is: false, reason: 'Duplicate report', byName: 'Ananya Rao', at: plus(createdAt, 20 * MIN) };
    need.adminReview = { at: plus(createdAt, 30 * MIN), action: 'rejected', note: 'Duplicate of an existing report.' };
  }

  need._reporterKey = reporter._id;
  return need;
}

// --------------------------------------------------------------------- main
async function main() {
  assertEnv();
  await connectDb();
  const now = new Date();
  const started = Date.now();
  console.log('[seed] Preparing demo data for Bengaluru...');

  // ---- 1. Remove previous demo data (and only demo data).
  const EXTRA = extraSpecs();
  const allEmails = [...DEMO.map((d) => d.email), ...EXTRA.map((u) => u.email)];
  const oldUsers = await User.find({ email: { $in: allEmails } }).select('_id').lean();
  const oldIds = oldUsers.map((u) => u._id);
  const oldListings = await FoodListing.find({ provider: { $in: oldIds } }).select('_id').lean();
  const oldListingIds = oldListings.map((l) => l._id);

  await Promise.all([
    Notification.deleteMany({ user: { $in: oldIds } }),
    AnimalFeeding.deleteMany({ $or: [{ listing: { $in: oldListingIds } }, { createdBy: { $in: oldIds } }, { assignedTo: { $in: oldIds } }] }),
    DisposalRecord.deleteMany({ $or: [{ listing: { $in: oldListingIds } }, { provider: { $in: oldIds } }] }),
    Reservation.deleteMany({ $or: [{ listing: { $in: oldListingIds } }, { recipient: { $in: oldIds } }, { provider: { $in: oldIds } }] }),
    NeedRequest.deleteMany({ $or: [{ reportedBy: { $in: oldIds } }, { assignedTo: { $in: oldIds } }] }),
    NgoPartnership.deleteMany({ ngo: { $in: oldIds } }),
  ]);
  await FoodListing.deleteMany({ $or: [{ provider: { $in: oldIds } }, { _id: { $in: oldListingIds } }] });
  await User.deleteMany({ _id: { $in: oldIds } });

  // ---- 2. Users
  const passwordHash = await User.hashPassword(PASSWORD);
  const makeUser = (u) => {
    const loc = locationFor(u.area);
    return {
      ...u,
      passwordHash,
      location: loc.point,
      address: u.address || `${u.area}, Bengaluru`,
      language: 'en',
      isActive: true,
      reputation: 0,
      createdAt: plus(now, -randInt(150, 200) * 24 * HOUR),
    };
  };

  const demoUsers = DEMO.map((d) => {
    const [lat, lng] = AREAS[d.area];
    return {
      key: d.key,
      name: d.name,
      email: d.email,
      role: d.role,
      phone: d.phone,
      organization: d.organization || '',
      providerType: d.providerType || '',
      area: d.area,
      address: d.address || `${d.area}, Bengaluru`,
      location: toPoint(lat, lng),
      passwordHash,
      language: 'en',
      reputation: 0,
      isActive: true,
      createdAt: plus(now, -190 * 24 * HOUR),
    };
  });

  const extra = EXTRA.map((u) => ({ key: u.email, ...makeUser(u) }));

  const insertedUsers = await User.insertMany([...demoUsers, ...extra], { ordered: false });
  const usersByKey = {};
  const usersByEmail = {};
  for (const u of insertedUsers) {
    usersByEmail[u.email] = u;
    const src = [...demoUsers, ...extra].find((s) => s.email === u.email);
    usersByKey[src.key] = u;
  }

  const providers = insertedUsers.filter((u) => u.role === 'provider');
  const rescuers = insertedUsers.filter((u) => u.role === 'volunteer' || u.role === 'ngo');
  const recipients = insertedUsers.filter((u) => u.role === 'recipient');
  const citizens = insertedUsers.filter((u) => u.role === 'citizen');
  const demo = Object.fromEntries(DEMO.map((d) => [d.key, usersByKey[d.key]]));

  // ---- 3. Six months of history
  const allListings = [];
  const allReservations = [];
  const allDisposals = [];
  const allTasks = [];
  const allNeeds = [];

  const p = istParts(now);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(p.y, p.m - 1 - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const isCurrent = i === 0;
    const batch = buildHistory({ y, m, idx: 5 - i, isCurrent, now, providers, rescuers, recipients, usersByKey });
    allListings.push(...batch.listings);
    allReservations.push(...batch.reservations);
    allDisposals.push(...batch.disposals);
    allTasks.push(...batch.tasks);

    const needCount = isCurrent ? Math.max(6, Math.round((16 * p.d) / 30)) : randInt(10, 16);
    for (let k = 0; k < needCount; k += 1) {
      allNeeds.push(buildNeed({ y, m, isCurrent, now, citizens, rescuers, usersByKey }));
    }
  }

  // ---- 4. Live listings for the demo
  const liveSpecs = [
    { title: 'Veg thali meals', category: 'cooked', diet: 'veg', kg: 14, agoMin: 60, safe: 5, provider: demo.provider, packaging: 'packed' },
    { title: 'Fresh bread loaves', category: 'bakery', diet: 'veg', kg: 6, agoMin: 180, safe: 12, provider: demo.provider, packaging: 'packed' },
    { title: 'Rice and dal lunch', category: 'cooked', diet: 'veg', kg: 18, agoMin: 120, safe: 4, provider: providers[1], packaging: 'loose' },
    { title: 'Ladoo and barfi', category: 'sweets', diet: 'veg', kg: 5, agoMin: 300, safe: 345 / 60, provider: providers[2], packaging: 'packed' },
    { title: 'Fresh vegetables crate', category: 'produce', diet: 'vegan', kg: 12, agoMin: 240, safe: 24, provider: providers[3], packaging: 'loose' },
    { title: 'Milk pouches', category: 'dairy', diet: 'veg', kg: 8, agoMin: 60, safe: 8, provider: providers[4], packaging: 'packed' },
    { title: 'Fruit juice bottles', category: 'beverages', diet: 'vegan', kg: 6, agoMin: 120, safe: 6, provider: providers[5], packaging: 'packed' },
    { title: 'Pav and buns', category: 'bakery', diet: 'veg', kg: 4, agoMin: 345, safe: 6.25, provider: providers[6], packaging: 'packed' },
    { title: 'Sealed snack boxes', category: 'packaged', diet: 'veg', kg: 9, agoMin: 300, safe: 48, provider: providers[7], packaging: 'packed' },
    { title: 'Curd rice and sambar', category: 'cooked', diet: 'veg', kg: 10, agoMin: 30, safe: 4, provider: providers[8], packaging: 'loose' },
  ];

  const liveListings = liveSpecs.map((s) => {
    const createdAt = plus(now, -Math.max(5, s.agoMin - 20) * MIN);
    const preparedAt = plus(now, -s.agoMin * MIN);
    const expiresAt = plus(preparedAt, s.safe * HOUR);
    const escalateAt = plus(preparedAt, (s.safe * HOUR) / 2);
    const loc = locationFor(s.provider.area);
    const servings = Math.max(1, Math.round(s.kg / 0.4));
    return {
      title: s.title,
      description: `${s.title} from ${s.provider.organization || s.provider.name}. Fresh and safe to eat until the deadline.`,
      category: s.category, diet: s.diet, condition: 'fresh', packaging: s.packaging,
      quantityKg: s.kg, servings, reservedServings: 0, photo: `/images/food/${s.category}.jpg`,
      preparedAt, safeForHours: s.safe, expiresAt, escalateAt,
      provider: s.provider._id, providerName: s.provider.name, providerOrg: s.provider.organization || '', providerType: s.provider.providerType || '',
      location: loc.point, address: s.provider.address, area: s.provider.area,
      status: 'available', alertRadiusKm: env.alertRadiusKm,
      createdAt, updatedAt: createdAt,
      timeline: [timelineEvent('posted', { at: createdAt, by: s.provider._id, byName: s.provider.name, note: `Posted ${s.kg} kg for ${servings} servings.` })],
    };
  });
  allListings.push(...liveListings);

  // Active claims so the Navigate and Track screens have something to show.
  const claimSpecs = [
    { title: 'Vegetable pulao', category: 'cooked', kg: 12, provider: demo.provider, claimer: demo.volunteer, claimedAgo: 22, packaging: 'packed' },
    { title: 'Chapati and curry', category: 'cooked', kg: 16, provider: providers[1], claimer: demo.ngo, claimedAgo: 34, packaging: 'loose' },
  ];
  const claimedListings = claimSpecs.map((s) => {
    const claimedAt = plus(now, -s.claimedAgo * MIN);
    const createdAt = plus(claimedAt, -40 * MIN);
    const preparedAt = plus(createdAt, -45 * MIN);
    const safe = 5;
    const expiresAt = plus(preparedAt, safe * HOUR);
    const loc = locationFor(s.provider.area);
    const servings = Math.round(s.kg / 0.4);
    const [plat, plng] = loc.point.coordinates;
    // A short breadcrumb trail heading towards the provider.
    const history = [];
    for (let k = 5; k >= 1; k -= 1) {
      history.push({
        lat: round2(plat + 0.011 * k * 0.6 + 0.002),
        lng: round2(plng - 0.012 * k * 0.6),
        at: plus(now, -(k * 55 + 8) * 1000),
      });
    }
    history.push({ lat: round2(plat + 0.0055), lng: round2(plng - 0.0062), at: plus(now, -12 * 1000) });
    return {
      title: s.title,
      description: `${s.title} from ${s.provider.organization || s.provider.name}. Claimed for distribution.`,
      category: s.category, diet: 'veg', condition: 'fresh', packaging: s.packaging,
      quantityKg: s.kg, servings, reservedServings: 0, photo: `/images/food/${s.category}.jpg`,
      preparedAt, safeForHours: safe, expiresAt, escalateAt: plus(preparedAt, (safe * HOUR) / 2),
      provider: s.provider._id, providerName: s.provider.name, providerOrg: s.provider.organization || '', providerType: s.provider.providerType || '',
      location: loc.point, address: s.provider.address, area: s.provider.area,
      status: 'claimed', alertRadiusKm: env.alertRadiusKm,
      claimedBy: s.claimer._id, claimedByName: s.claimer.name, claimedByRole: s.claimer.role,
      claimedAt, claimDeadline: plus(claimedAt, env.claimPickupMinutes * MIN), claimServings: servings, firstClaimedAt: claimedAt,
      tracking: { last: { lat: history[history.length - 1].lat, lng: history[history.length - 1].lng, accuracy: 18, speed: 6.2, at: history[history.length - 1].at }, history, startedAt: claimedAt, updates: history.length },
      createdAt, updatedAt: claimedAt,
      timeline: [
        timelineEvent('posted', { at: createdAt, by: s.provider._id, byName: s.provider.name, note: `Posted ${s.kg} kg for ${servings} servings.` }),
        timelineEvent('claimed', { at: claimedAt, by: s.claimer._id, byName: s.claimer.name, note: `Claimed by ${s.claimer.name} (${s.claimer.role}).` }),
      ],
      _rescuerKey: s.claimer._id,
    };
  });
  allListings.push(...claimedListings);

  // One pickup already completed today.
  {
    const s = { title: 'South Indian lunch plates', category: 'cooked', kg: 11, provider: demo.provider, claimer: demo.volunteer };
    const createdAt = plus(now, -4.5 * HOUR);
    const preparedAt = plus(createdAt, -40 * MIN);
    const claimedAt = plus(createdAt, 28 * MIN);
    const collectedAt = plus(claimedAt, 47 * MIN);
    const servings = Math.round(s.kg / 0.4);
    const loc = locationFor(s.provider.area);
    allListings.push({
      title: s.title,
      description: `${s.title} from ${s.provider.organization}. Collected this morning.`,
      category: s.category, diet: 'veg', condition: 'fresh', packaging: 'packed',
      quantityKg: s.kg, servings, reservedServings: 0, photo: `/images/food/${s.category}.jpg`,
      preparedAt, safeForHours: 5, expiresAt: plus(preparedAt, 5 * HOUR), escalateAt: plus(preparedAt, 2.5 * HOUR),
      provider: s.provider._id, providerName: s.provider.name, providerOrg: s.provider.organization || '', providerType: s.provider.providerType || '',
      location: loc.point, address: s.provider.address, area: s.provider.area,
      status: 'collected', alertRadiusKm: env.alertRadiusKm,
      claimedBy: s.claimer._id, claimedByName: s.claimer.name, claimedByRole: s.claimer.role,
      claimedAt, claimDeadline: plus(claimedAt, env.claimPickupMinutes * MIN), claimServings: servings, firstClaimedAt: claimedAt,
      collectedAt, collectedBy: s.provider._id, rescuedKg: s.kg,
      createdAt, updatedAt: collectedAt,
      timeline: [
        timelineEvent('posted', { at: createdAt, by: s.provider._id, byName: s.provider.name, note: `Posted ${s.kg} kg for ${servings} servings.` }),
        timelineEvent('claimed', { at: claimedAt, by: s.claimer._id, byName: s.claimer.name, note: `Claimed by ${s.claimer.name}.` }),
        timelineEvent('collected', { at: collectedAt, by: s.provider._id, byName: s.provider.name, note: 'Collected and handed over.' }),
      ],
      _rescuerKey: s.claimer._id,
    });
  }

  // ---- 5. Insert listings
  const listingDocs = allListings.map((l) => {
    const copy = { ...l };
    delete copy._rescuerKey;
    delete copy._reservationKg;
    copy.timeline = [...copy.timeline].sort((a, b) => new Date(a.at) - new Date(b.at));
    return copy;
  });
  const insertedListings = await FoodListing.insertMany(listingDocs);
  // insertMany keeps the input order, so references can be resolved by index.
  const listingByRef = new Map();
  allListings.forEach((src, i) => listingByRef.set(src, insertedListings[i]));
  const liveInserted = insertedListings.slice(-13, -3);
  const claimedInserted = insertedListings.slice(-3, -1);

  // ---- 6. Reservations
  const reservationDocs = allReservations.map((r) => {
    const listing = listingByRef.get(r.listingRef);
    return {
      listing: listing._id,
      provider: r.provider,
      recipient: r.recipient,
      recipientName: r.recipientName,
      recipientPhone: r.recipientPhone,
      portions: r.portions,
      code: r.code,
      status: r.status,
      pickupBy: r.pickupBy,
      portionKg: r.portionKg,
      collectedAt: r.collectedAt,
      expiredAt: r.expiredAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });
  // Demo recipient holds an active reservation on a live listing.
  const liveTarget = liveInserted[0];
  reservationDocs.push({
    listing: liveTarget._id,
    provider: liveTarget.provider,
    recipient: demo.recipient._id,
    recipientName: demo.recipient.name,
    recipientPhone: demo.recipient.phone,
    portions: 2,
    code: '482915',
    status: 'active',
    pickupBy: new Date(Math.min(liveTarget.expiresAt.getTime(), now.getTime() + 120 * MIN)),
    portionKg: round2(liveTarget.quantityKg / liveTarget.servings),
    createdAt: plus(now, -12 * MIN),
    updatedAt: plus(now, -12 * MIN),
  });
  await FoodListing.updateOne({ _id: liveTarget._id }, { $set: { reservedServings: 2 } });
  await FoodListing.updateOne(
    { _id: liveTarget._id },
    { $push: { timeline: timelineEvent('reserved', { at: plus(now, -12 * MIN), by: demo.recipient._id, byName: demo.recipient.name, note: `${demo.recipient.name} reserved 2 portion(s).` }) } },
  );
  await Reservation.insertMany(reservationDocs, { ordered: false });

  // ---- 7. Disposals + animal-feeding tasks
  const disposalDocs = allDisposals.map((d) => {
    const listing = listingByRef.get(d.listingRef);
    return {
      listing: listing._id,
      provider: d.provider,
      providerName: d.providerName,
      listingTitle: d.listingTitle,
      category: d.category,
      condition: d.condition,
      method: d.method,
      hierarchyRank: d.hierarchyRank,
      reason: d.reason,
      instructions: d.instructions,
      estimatedKg: d.estimatedKg,
      co2eAvoidedKg: d.co2eAvoidedKg,
      status: d.status,
      dueAt: d.dueAt,
      remindAt: d.remindAt,
      reminderSentAt: d.reminderSentAt,
      overdueAt: d.overdueAt,
      adminAlertedAt: d.adminAlertedAt,
      completedAt: d.completedAt,
      completedByName: d.completedByName,
      notes: d.notes,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  });
  const insertedDisposals = await DisposalRecord.insertMany(disposalDocs, { ordered: false });
  const disposalByRef = new Map();
  allDisposals.forEach((src, i) => disposalByRef.set(src, insertedDisposals[i]));

  const taskDocs = allTasks.map((t) => {
    const disposal = disposalByRef.get(t.disposalRef);
    const listing = listingByRef.get(t.listingRef);
    const assignee = t.assignedTo ? insertedUsers.find((u) => String(u._id) === String(t.assignedTo)) : null;
    return {
      disposal: disposal._id,
      listing: listing._id,
      title: t.title,
      description: t.description,
      location: t.location,
      address: t.address,
      area: t.area,
      estimatedKg: t.estimatedKg,
      status: t.status,
      assignedTo: t.assignedTo,
      assignedToName: assignee ? assignee.name : '',
      assignedAt: t.assignedAt,
      completedAt: t.completedAt,
      notes: t.notes,
      pointsAwarded: t.pointsAwarded,
      createdBy: t.createdBy,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  });
  const insertedTasks = await AnimalFeeding.insertMany(taskDocs, { ordered: false });
  for (let i = 0; i < allTasks.length; i += 1) {
    const disposal = disposalByRef.get(allTasks[i].disposalRef);
    await DisposalRecord.updateOne({ _id: disposal._id }, { $set: { animalFeeding: insertedTasks[i]._id } });
  }

  // ---- 8. Needs
  const needDocs = allNeeds.map((n) => {
    const copy = { ...n };
    delete copy._rescuerKey;
    delete copy._reporterKey;
    return copy;
  });
  const insertedNeeds = await NeedRequest.insertMany(needDocs, { ordered: false });

  // ---- 9. Reputation
  const points = new Map();
  const addPoints = (id, pts) => {
    if (!id) return;
    const key = String(id);
    points.set(key, (points.get(key) || 0) + pts);
  };
  for (const l of insertedListings) {
    if (l.status === 'collected') {
      addPoints(l.claimedBy, POINTS.listingCollected);
      addPoints(l.provider, POINTS.listingPosted);
    }
  }
  for (const r of reservationDocs) if (r.status === 'collected') addPoints(r.recipient, POINTS.reservationCollected);
  for (const n of insertedNeeds) if (n.status === 'delivered') addPoints(n.assignedTo, n.pointsAwarded || POINTS.needDelivered);
  for (const t of insertedTasks) if (t.status === 'completed') addPoints(t.assignedTo, POINTS.animalFeeding);
  await Promise.all(
    [...points.entries()].map(([id, pts]) => User.updateOne({ _id: id }, { $set: { reputation: pts } })),
  );

  // ---- 10. Partnerships
  const ngos = insertedUsers.filter((u) => u.role === 'ngo');
  await NgoPartnership.insertMany(
    ngos.map((ngo, i) => ({
      ngo: ngo._id,
      name: ngo.organization || ngo.name,
      focusArea: ['Community kitchens and waste reduction', 'Elder care and night shelters', 'Rural-urban food distribution', 'Child nutrition and school meals'][i % 4],
      coverageAreas: [ngo.area, ...Object.keys(AREAS).slice(i * 3, i * 3 + 3)],
      capacityKgPerDay: [120, 80, 150, 60][i % 4],
      contactPhone: ngo.phone,
      contactEmail: ngo.email,
      description: `${ngo.organization || ngo.name} partners with Food Surplus Network to collect surplus food in ${ngo.area} and nearby areas.`,
      status: i < 3 ? 'approved' : 'pending',
      verified: i < 3,
      verifiedAt: i < 3 ? plus(now, -120 * 24 * HOUR) : null,
      createdAt: plus(now, -(150 - i * 10) * 24 * HOUR),
    })),
    { ordered: false },
  );

  // ---- 11. Notifications for the demo accounts
  const notifications = [];
  const push = (user, type, title, message, link, minutesAgo) =>
    notifications.push({ user: user._id, type, title, message, link, read: minutesAgo > 240, createdAt: plus(now, -minutesAgo * MIN) });

  push(demo.admin, 'info', 'Welcome to Food Surplus Network', 'You are signed in as the platform administrator. Review flagged reports from the Admin page.', '/app/admin', 600);
  push(demo.admin, 'disposal_overdue', 'Overdue disposal', 'A provider has not completed a disposal plan on time.', '/app/unclaimed', 95);
  push(demo.provider, 'listing_posted', 'Listing published', '"Veg thali meals" is live. Volunteers and NGOs within 5 km have been alerted.', `/app/food/${liveInserted[0]._id}`, 38);
  push(demo.provider, 'claimed', 'Your food was claimed', `${demo.volunteer.name} claimed "Vegetable pulao" and is on the way.`, `/app/track/${claimedInserted[0]._id}`, 22);
  push(demo.provider, 'reservation_created', 'New reservation', `${demo.recipient.name} reserved 2 portions of "Veg thali meals".`, '/app/pickup-codes', 12);
  push(demo.volunteer, 'nearby_food', 'New food near you', '"Veg thali meals" — 14 kg at Indiranagar. Safe for 4 hours.', `/app/food/${liveInserted[0]._id}`, 40);
  push(demo.volunteer, 'claimed', 'Claim confirmed — start navigating', 'Collect "Vegetable pulao" from Spice Garden Restaurant before the pickup deadline.', `/app/navigate/${claimedInserted[0]._id}`, 22);
  push(demo.ngo, 'nearby_food', 'New food near you', '"Rice and dal lunch" — 18 kg at Koramangala.', `/app/food/${liveInserted[2]._id}`, 75);
  push(demo.ngo, 'claimed', 'Claim confirmed — start navigating', 'Collect "Chapati and curry" from Coastal Breeze Kitchen.', `/app/navigate/${claimedInserted[1]._id}`, 34);
  push(demo.ngo, 'need_reported', 'Urgent need nearby', 'A family of four with no food today was reported in Koramangala.', '/app/needs', 50);
  push(demo.recipient, 'reservation_created', 'Pickup code 482915', 'You reserved 2 portions of "Veg thali meals". Show this code at Spice Garden Restaurant.', '/app/reservations', 12);
  push(demo.citizen, 'info', 'Thank you for reporting', 'Your reports help volunteers reach people who need food. Track them on the Needs page.', '/app/needs', 300);

  if (notifications.length) await Notification.insertMany(notifications, { ordered: false });

  // ---- 12. Summary
  const [listingCount, collectedCount, expiredCount, reservationCount, needCount, disposalCount, taskCount] = await Promise.all([
    FoodListing.countDocuments({}),
    FoodListing.countDocuments({ status: 'collected' }),
    FoodListing.countDocuments({ status: { $in: ['expired', 'disposed'] } }),
    Reservation.countDocuments({}),
    NeedRequest.countDocuments({}),
    DisposalRecord.countDocuments({}),
    AnimalFeeding.countDocuments({}),
  ]);

  console.log('');
  console.log('  Demo data ready');
  console.log(`  ➜  ${insertedUsers.length} users, ${listingCount} listings (${collectedCount} collected, ${expiredCount} expired/disposed)`);
  console.log(`  ➜  ${reservationCount} reservations, ${needCount} need reports, ${disposalCount} disposal plans, ${taskCount} animal-feeding tasks`);
  console.log(`  ➜  ${liveListings.length} live available listings, ${claimedListings.length} active claims`);
  console.log('');
  console.log('  Demo logins (password for all: password123)');
  for (const d of DEMO) console.log(`  ➜  ${d.role.padEnd(9)} ${d.email}`);
  console.log('');
  console.log(`[seed] Done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main()
  .then(async () => {
    await disconnectDb();
    process.exit(0);
  })
  .catch(async (err) => {
    if (err?.isConfigError) console.error(err.message);
    else console.error('[seed] Failed:', err);
    await disconnectDb().catch(() => {});
    process.exit(1);
  });
