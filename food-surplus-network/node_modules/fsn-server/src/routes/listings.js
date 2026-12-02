import { Router } from 'express';
import mongoose from 'mongoose';
import FoodListing, { timelineEvent } from '../models/FoodListing.js';
import Reservation from '../models/Reservation.js';
import DisposalRecord from '../models/DisposalRecord.js';
import AnimalFeeding from '../models/AnimalFeeding.js';
import User from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validatePatch, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { env } from '../config/env.js';
import {
  FOOD_CATEGORIES,
  DIETS,
  FOOD_CONDITIONS,
  PACKAGING_TYPES,
  LISTING_STATUSES,
  POINTS,
} from '../utils/constants.js';
import { toPoint, fromPoint, haversineKm, etaMinutes, roundKm, isValidLatLng } from '../utils/geo.js';
import { sanitizeImage, PhotoError } from '../utils/photo.js';
import { generatePickupCode } from '../utils/pickupCode.js';
import { serializeListing, serializeReservation , serializeDisposal } from '../services/serializers.js';
import * as notify from '../services/notify.js';

const router = Router();
const POPULATE = [
  { path: 'provider', select: 'name phone organization providerType' },
  { path: 'claimedBy', select: 'name phone role organization' },
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isId = (id) => mongoose.isValidObjectId(id);
const assertId = (id) => {
  if (!isId(id)) throw new AppError(400, 'Invalid listing id.', 'INVALID_ID');
};
const toId = (v) => (v ? String(v._id || v) : null);
const sameId = (a, b) => Boolean(a && b && String(a) === String(b));

const listingFields = {
  title: { type: 'string', minLength: 3, maxLength: 120, label: 'Title' },
  description: { type: 'string', maxLength: 1000 },
  category: { type: 'string', enum: FOOD_CATEGORIES, label: 'Category' },
  diet: { type: 'string', enum: DIETS, label: 'Diet' },
  condition: { type: 'string', enum: FOOD_CONDITIONS, label: 'Condition' },
  packaging: { type: 'string', enum: PACKAGING_TYPES, label: 'Packaging' },
  quantityKg: { type: 'number', min: 0.1, max: 5000, label: 'Quantity (kg)' },
  servings: { type: 'integer', min: 1, max: 10000, label: 'Servings' },
  photo: { type: 'image', label: 'Photo' },
  preparedAt: { type: 'date', label: 'Preparation time' },
  safeForHours: { type: 'number', min: 0.5, max: 72, label: 'Safe-to-eat hours' },
  lat: { type: 'number', min: -90, max: 90, label: 'Latitude' },
  lng: { type: 'number', min: -180, max: 180, label: 'Longitude' },
  address: { type: 'string', maxLength: 300 },
  area: { type: 'string', maxLength: 80 },
};

const createSchema = {
  ...listingFields,
  title: { ...listingFields.title, required: true },
  category: { ...listingFields.category, required: true },
  quantityKg: { ...listingFields.quantityKg, required: true },
  servings: { ...listingFields.servings, required: true },
  photo: { ...listingFields.photo, required: true },
  preparedAt: { ...listingFields.preparedAt, required: true },
  safeForHours: { ...listingFields.safeForHours, required: true },
  lat: { ...listingFields.lat, required: true },
  lng: { ...listingFields.lng, required: true },
  description: { ...listingFields.description, default: '' },
  diet: { ...listingFields.diet, default: 'veg' },
  condition: { ...listingFields.condition, default: 'fresh' },
  packaging: { ...listingFields.packaging, default: 'loose' },
  address: { ...listingFields.address, default: '' },
  area: { ...listingFields.area, default: '' },
};

function computeWindow(preparedAt, safeForHours, now) {
  if (preparedAt.getTime() > now.getTime() + 5 * 60_000) {
    throw new AppError(400, 'Preparation time cannot be in the future.', 'VALIDATION_ERROR');
  }
  if (preparedAt.getTime() < now.getTime() - 72 * 3_600_000) {
    throw new AppError(400, 'Preparation time is more than 3 days old. Please check the date.', 'VALIDATION_ERROR');
  }
  const expiresAt = new Date(preparedAt.getTime() + safeForHours * 3_600_000);
  if (expiresAt.getTime() <= now.getTime() + 15 * 60_000) {
    throw new AppError(
      400,
      'This food would already be unsafe to eat. Increase the safe-to-eat hours or choose a more recent preparation time.',
      'ALREADY_UNSAFE',
    );
  }
  const escalateAt = new Date(preparedAt.getTime() + (safeForHours * 3_600_000) / 2);
  return { expiresAt, escalateAt };
}

function cleanPhoto(photo) {
  try {
    return sanitizeImage(photo);
  } catch (err) {
    if (err instanceof PhotoError) throw new AppError(400, err.message, 'INVALID_PHOTO');
    throw err;
  }
}

async function loadListing(id) {
  assertId(id);
  const listing = await FoodListing.findById(id).populate(POPULATE);
  if (!listing) throw new AppError(404, 'Listing not found.', 'NOT_FOUND');
  return listing;
}

// ---------------------------------------------------------------- create
router.post(
  '/',
  requireAuth,
  requireRole('provider', 'admin'),
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const b = req.body;
    const { expiresAt, escalateAt } = computeWindow(b.preparedAt, b.safeForHours, now);
    const photo = cleanPhoto(b.photo);

    const user = req.user;
    const listing = await FoodListing.create({
      title: b.title,
      description: b.description,
      category: b.category,
      diet: b.diet,
      condition: b.condition,
      packaging: b.packaging,
      quantityKg: b.quantityKg,
      servings: b.servings,
      photo,
      preparedAt: b.preparedAt,
      safeForHours: b.safeForHours,
      expiresAt,
      escalateAt,
      provider: user._id,
      providerName: user.name,
      providerOrg: user.organization || '',
      providerType: user.providerType || '',
      location: toPoint(b.lat, b.lng),
      address: b.address,
      area: b.area,
      status: 'available',
      alertRadiusKm: env.alertRadiusKm,
      createdAt: now,
      timeline: [timelineEvent('posted', { at: now, by: user._id, byName: user.name, note: `Posted ${b.quantityKg} kg for ${b.servings} servings.` })],
    });

    const mins = Math.round((expiresAt.getTime() - now.getTime()) / 60_000);
    const alert = {
      type: 'nearby_food',
      title: 'New food near you',
      message: `"${listing.title}" — ${listing.quantityKg} kg (${listing.servings} servings) at ${listing.area || 'a nearby kitchen'}. Safe for ${mins} min.`,
      link: `/app/food/${listing._id}`,
    };
    await notify.notifyNearby({
      lat: b.lat,
      lng: b.lng,
      radiusKm: env.alertRadiusKm,
      roles: ['volunteer', 'ngo'],
      exclude: user._id,
      payload: alert,
    });
    await notify.notify(user._id, {
      type: 'listing_posted',
      title: 'Listing published',
      message: `"${listing.title}" is live. Volunteers and NGOs within ${env.alertRadiusKm} km have been alerted.`,
      link: `/app/food/${listing._id}`,
    });

    const populated = await FoodListing.findById(listing._id).populate(POPULATE);
    res.status(201).json({ listing: serializeListing(populated, user) });
  }),
);

// ---------------------------------------------------------------- browse
router.get(
  '/',
  requireAuth,
  validateQuery({
    lat: { type: 'number', min: -90, max: 90 },
    lng: { type: 'number', min: -180, max: 180 },
    radius: { type: 'number', min: 0.5, max: 200 },
    category: { type: 'string', enum: [...FOOD_CATEGORIES, 'all'], default: 'all' },
    diet: { type: 'string', enum: [...DIETS, 'all'], default: 'all' },
    q: { type: 'string', maxLength: 80 },
    sort: { type: 'string', enum: ['distance', 'newest', 'expiring', 'quantity'], default: 'distance' },
    status: { type: 'string', enum: ['available', 'all'], default: 'available' },
    page: { type: 'integer', min: 1, default: 1 },
    limit: { type: 'integer', min: 1, max: 60, default: 24 },
  }),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const { category, diet, q, sort, status, page, limit } = req.query;

    let loc = isValidLatLng(req.query.lat, req.query.lng) ? { lat: req.query.lat, lng: req.query.lng } : null;
    if (!loc) loc = fromPoint(req.user.location);

    const query = {};
    if (status === 'all') {
      if (!['admin', 'ngo'].includes(req.user.role)) {
        throw new AppError(403, 'Only admins and NGOs can browse every listing status.', 'FORBIDDEN');
      }
    } else {
      query.status = 'available';
      query.expiresAt = { $gt: now }; // expired food is never browsable
    }
    if (category !== 'all') query.category = category;
    if (diet !== 'all') query.diet = diet;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      query.$or = [{ title: rx }, { description: rx }, { area: rx }, { providerName: rx }];
    }

    let sortSpec = { createdAt: -1 };
    if (sort === 'expiring') sortSpec = { expiresAt: 1 };
    if (sort === 'quantity') sortSpec = { quantityKg: -1, createdAt: -1 };

    // Default browse order is "nearest first", and that is also what the map and
    // the client's distance labels expect (server-side list and client-side
    // headers must agree on the coordinate system).
    const wantsNear = Boolean(loc) && (!sort || sort === 'distance');

    // `$near` needs `sort()` to be absent, and it may not be combined with a
    // separate countDocuments() call, so distance browsing runs as one pipeline.
    if (wantsNear) {
      const nearStage = {
        $geoNear: {
          near: toPoint(loc.lat, loc.lng),
          distanceField: 'distanceMeters',
          key: 'location',
          spherical: true,
          ...(req.query.radius ? { maxDistance: req.query.radius * 1000 } : {}),
          query,
        },
      };
      const [rows, total] = await Promise.all([
        FoodListing.aggregate([
          nearStage,
          { $sort: { distanceMeters: 1, createdAt: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { _id: 1 } },
        ]),
        FoodListing.countDocuments(query),
      ]);

      const ids = rows.map((r) => String(r._id));
      const found = ids.length
        ? await FoodListing.find({ _id: { $in: ids } }).populate(POPULATE).lean()
        : [];
      const byId = new Map(found.map((d) => [String(d._id), d]));
      const docs = ids.map((id) => byId.get(id)).filter(Boolean);

      const listings = docs.map((doc) => {
        const d = fromPoint(doc.location);
        const distanceKm = d ? roundKm(haversineKm(loc, d)) : null;
        return serializeListing(doc, req.user, { distanceKm, now });
      });

      return res.json({
        listings,
        total,
        page,
        pages: Math.max(1, Math.ceil(total / limit)),
        origin: loc,
      });
    }

    if (loc && req.query.radius) {
      query.location = { $geoWithin: { $centerSphere: [[loc.lng, loc.lat], req.query.radius / 6378.1] } };
    }

    const findQuery = FoodListing.find(query);
    if (sortSpec) findQuery.sort(sortSpec);

    const [docs, total] = await Promise.all([
      findQuery
        .skip((page - 1) * limit)
        .limit(limit)
        .populate(POPULATE)
        .lean(),
      FoodListing.countDocuments(query),
    ]);

    const listings = docs.map((doc) => {
      const d = doc.location ? { lat: doc.location.coordinates[1], lng: doc.location.coordinates[0] } : null;
      const distanceKm = loc && d ? roundKm(haversineKm(loc, d)) : null;
      return serializeListing(doc, req.user, { distanceKm, now });
    });

    res.json({
      listings,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      origin: loc,
    });
  }),
);

// ------------------------------------------------------------------ mine
router.get(
  '/mine',
  requireAuth,
  validateQuery({
    status: { type: 'string', enum: [...LISTING_STATUSES, 'all'], default: 'all' },
    page: { type: 'integer', min: 1, default: 1 },
    limit: { type: 'integer', min: 1, max: 60, default: 24 },
  }),
  asyncHandler(async (req, res) => {
    const { status, page, limit } = req.query;
    const query = { provider: req.user._id };
    if (status !== 'all') query.status = status;

    const [docs, total, counts] = await Promise.all([
      FoodListing.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate(POPULATE)
        .lean(),
      FoodListing.countDocuments(query),
      FoodListing.aggregate([
        { $match: { provider: req.user._id } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
    ]);

    const byStatus = Object.fromEntries(LISTING_STATUSES.map((s) => [s, 0]));
    for (const c of counts) byStatus[c._id] = c.n;

    res.json({
      listings: docs.map((d) => serializeListing(d, req.user)),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      counts: byStatus,
    });
  }),
);

// ----------------------------------------------------------- reservations
router.get(
  '/reservations',
  requireAuth,
  validateQuery({
    status: { type: 'string', enum: ['active', 'collected', 'cancelled', 'expired', 'all'], default: 'all' },
  }),
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const base = status === 'all' ? {} : { status };

    let filter;
    if (req.user.role === 'recipient') filter = { ...base, recipient: req.user._id };
    else if (req.user.role === 'provider') filter = { ...base, provider: req.user._id };
    else if (req.user.role === 'admin') filter = base;
    else filter = { ...base, recipient: req.user._id };

    // A claim (POST /:id/claim) is what volunteers and NGOs use, so their
    // pickups have to show up here too — never only for the recipient role.
    if (['volunteer', 'ngo'].includes(req.user.role)) {
      filter = { ...base, $or: [{ recipient: req.user._id }, { claimedBy: req.user._id }] };
    }

    const docs = await Reservation.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate({
        path: 'listing',
        select: 'title category diet photo area address location providerName providerOrg providerPhone expiresAt status',
        populate: { path: 'provider', select: 'name phone organization' },
      })
      .lean();

    res.json({
      reservations: docs.map((r) => serializeReservation(r, req.user, { listing: r.listing })),
    });
  }),
);

// GET /api/listings/claims — the pickups a volunteer/NGO has claimed but not
// yet collected. Public browsing only lists `available` food, so without this
// endpoint a claimer cannot see (or track) the food they are carrying.
router.get(
  '/claims',
  requireAuth,
  requireRole('volunteer', 'ngo', 'admin'),
  validateQuery({
    status: { type: 'string', enum: ['active', 'collected', 'all'], default: 'active' },
  }),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const query =
      req.user.role === 'admin' && req.query.scope === 'all'
        ? { claimedBy: { $ne: null } }
        : { claimedBy: req.user._id };

    if (req.query.status === 'active') {
      query.status = 'claimed';
      query.expiresAt = { $gt: now };
    } else if (req.query.status === 'collected') {
      query.status = 'collected';
    }

    const docs = await FoodListing.find(query)
      .sort({ claimDeadline: 1, claimedAt: -1 })
      .limit(100)
      .populate(POPULATE)
      .lean();

    res.json({
      listings: docs.map((d) =>
        serializeListing(d, req.user, {
          distanceKm: null,
          now,
        }),
      ),
      total: docs.length,
    });
  }),
);

router.post(
  '/reservations/:id/cancel',
  requireAuth,
  requireRole('recipient', 'admin'),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, status: 'active', ...(req.user.role === 'admin' ? {} : { recipient: req.user._id }) },
      { $set: { status: 'cancelled', cancelledAt: now } },
      { new: true },
    );
    if (!reservation) throw new AppError(409, 'This reservation can no longer be cancelled.', 'INVALID_STATE');

    await FoodListing.updateOne(
      { _id: reservation.listing, status: { $ne: 'expired' }, reservedServings: { $gte: reservation.portions } },
      {
        $inc: { reservedServings: -reservation.portions },
        $push: {
          timeline: timelineEvent('reservation_cancelled', {
            at: now,
            by: req.user._id,
            byName: req.user.name,
            note: `${req.user.name} cancelled a reservation for ${reservation.portions} portion(s).`,
          }),
        },
      },
    );

    await notify.notify(reservation.provider, {
      type: 'reservation_cancelled',
      title: 'Reservation cancelled',
      message: `${reservation.recipientName} cancelled ${reservation.portions} portion(s). They are available again.`,
      link: `/app/food/${reservation.listing}`,
    });

    const listing = await FoodListing.findById(reservation.listing).populate(POPULATE).lean();
    res.json({ reservation: serializeReservation(reservation.toObject(), req.user, { listing }) });
  }),
);

async function handOverReservation(reservation, actor) {
  const now = new Date();
  const done = await Reservation.findOneAndUpdate(
    { _id: reservation._id, status: 'active' },
    { $set: { status: 'collected', collectedAt: now } },
    { new: true },
  );
  if (!done) throw new AppError(409, 'This pickup code has already been used or cancelled.', 'INVALID_STATE');

  await FoodListing.updateOne(
    { _id: done.listing, status: { $ne: 'expired' }, reservedServings: { $gte: done.portions } },
    {
      $inc: { reservedServings: -done.portions },
      $push: {
        timeline: timelineEvent('reservation_collected', {
          at: now,
          by: actor._id,
          byName: actor.name,
          note: `Pickup code ${done.code} verified — ${done.portions} portion(s) handed over to ${done.recipientName}.`,
        }),
      },
    },
  );

  await User.updateOne({ _id: done.recipient }, { $inc: { reputation: POINTS.reservationCollected } });
  await notify.notify(done.recipient, {
    type: 'reservation_collected',
    title: 'Pickup confirmed',
    message: `Your pickup code ${done.code} was verified. Enjoy your meal!`,
    link: '/app/reservations',
  });

  const listing = await FoodListing.findById(done.listing).populate(POPULATE).lean();
  return serializeReservation(done.toObject(), actor, { listing });
}

// Provider enters a code on the "Pickup codes" screen without choosing a listing.
router.post(
  '/verify-code',
  requireAuth,
  requireRole('provider', 'admin'),
  validateBody({
    code: { type: 'string', required: true, pattern: /^\d{6}$/, message: 'Pickup code must be 6 digits', label: 'Pickup code' },
    listingId: { type: 'string' },
  }),
  asyncHandler(async (req, res) => {
    const { code, listingId } = req.body;
    const filter = { code, status: 'active' };
    if (listingId) {
      assertId(listingId);
      filter.listing = listingId;
    }
    if (req.user.role !== 'admin') filter.provider = req.user._id;

    const reservation = await Reservation.findOne(filter);
    if (!reservation) {
      throw new AppError(404, 'No active reservation matches this code. Check the 6 digits and try again.', 'CODE_NOT_FOUND');
    }
    res.json({ reservation: await handOverReservation(reservation, req.user) });
  }),
);

// ----------------------------------------------------------------- single
router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    const viewer = req.user;
    const isOwner = sameId(listing.provider?._id, viewer._id);
    const isAdmin = viewer.role === 'admin';

    const [reservations, disposal] = await Promise.all([
      isOwner || isAdmin
        ? Reservation.find({ listing: listing._id }).sort({ createdAt: -1 }).lean()
        : viewer.role === 'recipient'
          ? Reservation.find({ listing: listing._id, recipient: viewer._id }).sort({ createdAt: -1 }).lean()
          : [],
      listing.disposal
        ? DisposalRecord.findById(listing.disposal).populate('animalFeeding').populate('listing').lean()
        : null,
    ]);

    res.json({
      listing: serializeListing(listing, viewer, { includeTimeline: true }),
      reservations: reservations.map((r) => serializeReservation(r, viewer)),
      disposal: disposal ? serializeDisposal(disposal, viewer, new Date()) : null,
    });
  }),
);

// ------------------------------------------------------------------- edit
router.patch(
  '/:id',
  requireAuth,
  validatePatch(listingFields),
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    if (!sameId(listing.provider?._id, req.user._id)) {
      throw new AppError(403, 'You can only edit your own listings.', 'FORBIDDEN');
    }
    if (listing.status !== 'available') {
      throw new AppError(409, `A ${listing.status} listing can no longer be edited.`, 'INVALID_STATE');
    }

    const now = new Date();
    const b = req.body;
    const preparedAt = b.preparedAt || listing.preparedAt;
    const safeForHours = b.safeForHours ?? listing.safeForHours;
    const { expiresAt, escalateAt } = computeWindow(new Date(preparedAt), safeForHours, now);

    const servings = b.servings ?? listing.servings;
    if (servings < listing.reservedServings) {
      throw new AppError(
        400,
        `You cannot reduce servings below the ${listing.reservedServings} portion(s) already reserved.`,
        'VALIDATION_ERROR',
      );
    }

    const hasLat = Number.isFinite(b.lat);
    const hasLng = Number.isFinite(b.lng);
    if (hasLat !== hasLng) throw new AppError(400, 'Both latitude and longitude are required.', 'VALIDATION_ERROR');

    const changes = [];
    const set = {
      preparedAt: new Date(preparedAt),
      safeForHours,
      expiresAt,
      escalateAt,
      servings,
    };
    for (const field of ['title', 'description', 'category', 'diet', 'condition', 'packaging', 'quantityKg', 'address', 'area']) {
      if (b[field] !== undefined) {
        if (String(listing[field]) !== String(b[field])) changes.push(field);
        set[field] = b[field];
      }
    }
    if (b.photo !== undefined) set.photo = cleanPhoto(b.photo);
    if (hasLat && hasLng) {
      set.location = toPoint(b.lat, b.lng);
      changes.push('location');
    }
    if (changes.includes('servings')) changes.push('servings');

    const updated = await FoodListing.findOneAndUpdate(
      { _id: listing._id, status: 'available', provider: req.user._id },
      {
        $set: set,
        $push: {
          timeline: timelineEvent('edited', {
            at: now,
            by: req.user._id,
            byName: req.user.name,
            note: `Edited: ${[...new Set(changes)].join(', ') || 'details'}.`,
          }),
        },
      },
      { new: true },
    ).populate(POPULATE);
    if (!updated) throw new AppError(409, 'This listing was changed while you were editing. Please reload.', 'INVALID_STATE');

    res.json({ listing: serializeListing(updated, req.user) });
  }),
);

// ----------------------------------------------------------------- delete
router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    const isOwner = sameId(listing.provider?._id, req.user._id);
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError(403, 'You can only delete your own listings.', 'FORBIDDEN');
    }
    if (!['available', 'expired'].includes(listing.status)) {
      throw new AppError(409, `A ${listing.status} listing cannot be deleted.`, 'INVALID_STATE');
    }

    await Promise.all([
      Reservation.deleteMany({ listing: listing._id }),
      AnimalFeeding.deleteMany({ listing: listing._id }),
      DisposalRecord.deleteMany({ listing: listing._id }),
    ]);
    await FoodListing.deleteOne({ _id: listing._id });
    res.json({ deleted: true, id: String(listing._id) });
  }),
);

// ------------------------------------------------------------------ claim
router.post(
  '/:id/claim',
  requireAuth,
  requireRole('volunteer', 'ngo'),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const user = req.user;
    const pickupMs = env.claimPickupMinutes * 60_000;

    const event = timelineEvent('claimed', {
      at: now,
      by: user._id,
      byName: user.name,
      note: `Claimed by ${user.name} (${user.role}). Pickup within ${env.claimPickupMinutes} minutes.`,
    });

    const updated = await FoodListing.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'available',
        expiresAt: { $gt: now },
        $expr: { $lt: ['$reservedServings', '$servings'] },
      },
      [
        {
          $set: {
            status: 'claimed',
            claimedBy: user._id,
            claimedByName: user.name,
            claimedByRole: user.role,
            claimedAt: now,
            claimDeadline: { $min: [new Date(now.getTime() + pickupMs), '$expiresAt'] },
            claimServings: { $subtract: ['$servings', '$reservedServings'] },
            firstClaimedAt: { $ifNull: ['$firstClaimedAt', now] },
            tracking: {
              last: { lat: null, lng: null, accuracy: null, speed: null, at: null },
              history: [],
              startedAt: now,
              updates: 0,
            },
            timeline: { $concatArrays: [{ $ifNull: ['$timeline', []] }, [event]] },
            updatedAt: now,
          },
        },
      ],
      { new: true },
    ).populate(POPULATE);

    if (!updated) {
      const current = await FoodListing.findById(req.params.id).lean();
      if (!current) throw new AppError(404, 'Listing not found.', 'NOT_FOUND');
      if (current.status === 'claimed') {
        throw new AppError(409, 'This food has already been claimed by someone else.', 'ALREADY_CLAIMED');
      }
      if (current.status !== 'available') {
        throw new AppError(409, `This listing is ${current.status} and can no longer be claimed.`, 'INVALID_STATE');
      }
      if (new Date(current.expiresAt).getTime() <= now.getTime()) {
        throw new AppError(409, 'This food has passed its safe-to-eat time and is locked.', 'EXPIRED');
      }
      throw new AppError(409, 'Every portion is reserved by recipients; there is nothing left to claim.', 'FULLY_RESERVED');
    }

    await Promise.all([
      notify.notify(updated.provider?._id, {
        type: 'claimed',
        title: 'Your food was claimed',
        message: `${user.name} (${user.role}) claimed "${updated.title}" and will collect within ${env.claimPickupMinutes} minutes.`,
        link: `/app/track/${updated._id}`,
      }),
      notify.notify(user._id, {
        type: 'claimed',
        title: 'Claim confirmed — start navigating',
        message: `Collect "${updated.title}" from ${updated.providerName} before the pickup deadline.`,
        link: `/app/navigate/${updated._id}`,
      }),
    ]);

    res.json({ listing: serializeListing(updated, user, { includeTimeline: true }) });
  }),
);

// ---------------------------------------------------------------- unclaim
router.post(
  '/:id/unclaim',
  requireAuth,
  requireRole('volunteer', 'ngo', 'admin'),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const user = req.user;

    const event = timelineEvent('released', {
      at: now,
      by: user._id,
      byName: user.name,
      note: `${user.name} released the claim. The food is available again.`,
    });

    const updated = await FoodListing.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'claimed',
        ...(user.role === 'admin' ? {} : { claimedBy: user._id }),
      },
      [
        {
          $set: {
            status: 'available',
            claimedBy: null,
            claimedByName: '',
            claimedByRole: '',
            claimedAt: null,
            claimDeadline: null,
            claimServings: 0,
            releasedCount: { $add: [{ $ifNull: ['$releasedCount', 0] }, 1] },
            timeline: { $concatArrays: [{ $ifNull: ['$timeline', []] }, [event]] },
            updatedAt: now,
          },
        },
      ],
      { new: true },
    ).populate(POPULATE);

    if (!updated) throw new AppError(409, 'This claim can no longer be released.', 'INVALID_STATE');

    await notify.notify(updated.provider?._id, {
      type: 'released',
      title: 'Claim released',
      message: `${user.name} released the claim on "${updated.title}". It is available again.`,
      link: `/app/food/${updated._id}`,
    });

    res.json({ listing: serializeListing(updated, user, { includeTimeline: true }) });
  }),
);

// ---------------------------------------------------------------- collect
router.post(
  '/:id/collect',
  requireAuth,
  requireRole('provider', 'admin'),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const user = req.user;

    const event = timelineEvent('collected', {
      at: now,
      by: user._id,
      byName: user.name,
      note: `Collected by ${user.name}. Pickup confirmed.`,
    });

    const updated = await FoodListing.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'claimed',
        claimedBy: { $ne: null },
        ...(user.role === 'admin' ? {} : { provider: user._id }),
      },
      [
        {
          $set: {
            status: 'collected',
            collectedAt: now,
            collectedBy: user._id,
            // Only the portions the claimer actually took count as rescued.
            rescuedKg: {
              $multiply: [
                '$quantityKg',
                { $divide: [{ $ifNull: ['$claimServings', '$servings'] }, '$servings'] },
              ],
            },
            timeline: { $concatArrays: [{ $ifNull: ['$timeline', []] }, [event]] },
            updatedAt: now,
          },
        },
      ],
      { new: true },
    ).populate(POPULATE);

    if (!updated) throw new AppError(409, 'This listing is not waiting for collection.', 'INVALID_STATE');

    const claimerId = updated.claimedBy?._id || updated.claimedBy;
    await Promise.all([
      User.updateOne({ _id: claimerId }, { $inc: { reputation: POINTS.listingCollected } }),
      User.updateOne({ _id: updated.provider?._id || updated.provider }, { $inc: { reputation: POINTS.listingPosted } }),
      notify.notify(claimerId, {
        type: 'collected',
        title: 'Pickup marked collected',
        message: `"${updated.title}" was marked collected. You earned ${POINTS.listingCollected} reputation points.`,
        link: `/app/food/${updated._id}`,
      }),
    ]);

    res.json({ listing: serializeListing(updated, user, { includeTimeline: true }) });
  }),
);

// ------------------------------------------------------------------ track
router.get(
  '/:id/track',
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    const viewer = req.user;
    const isOwner = sameId(listing.provider?._id, viewer._id);
    const isClaimer = sameId(listing.claimedBy?._id, viewer._id);
    const isAdmin = viewer.role === 'admin';
    if (!isOwner && !isClaimer && !isAdmin) {
      throw new AppError(403, 'Live tracking is private: only the provider, the claimer and admins can see it.', 'FORBIDDEN');
    }

    const now = new Date();
    const last = listing.tracking?.last || {};
    const hasPosition = Number.isFinite(last.lat) && Number.isFinite(last.lng);
    const providerLoc = fromPoint(listing.location);
    const distanceKm = hasPosition && providerLoc ? roundKm(haversineKm({ lat: last.lat, lng: last.lng }, providerLoc)) : null;
    const speedKmh = Number.isFinite(last.speed) && last.speed > 0 ? last.speed * 3.6 : null;
    const lastSeenSecondsAgo = last.at ? Math.max(0, Math.round((now.getTime() - new Date(last.at).getTime()) / 1000)) : null;

    res.json({
      listing: {
        id: String(listing._id),
        title: listing.title,
        status: listing.status,
        area: listing.area,
        address: listing.address,
        location: providerLoc,
        quantityKg: listing.quantityKg,
        claimServings: listing.claimServings,
        claimDeadline: listing.claimDeadline,
        claimMinutesLeft: listing.claimDeadline ? Math.round((new Date(listing.claimDeadline).getTime() - now.getTime()) / 60000) : null,
      },
      tracking: {
        last: hasPosition ? { lat: last.lat, lng: last.lng, accuracy: last.accuracy, speed: last.speed, at: last.at } : null,
        history: listing.tracking?.history || [],
        startedAt: listing.tracking?.startedAt || null,
        updates: listing.tracking?.updates || 0,
        live: lastSeenSecondsAgo != null && lastSeenSecondsAgo <= 30,
        lastSeenSecondsAgo,
        distanceKm,
        etaMinutes: distanceKm != null ? etaMinutes(distanceKm, speedKmh) : null,
      },
      provider: {
        id: toId(listing.provider),
        name: listing.provider?.name || listing.providerName,
        org: listing.provider?.organization || listing.providerOrg,
        phone: listing.provider?.phone || '',
      },
      claimer: listing.claimedBy
        ? {
            id: toId(listing.claimedBy),
            name: listing.claimedBy?.name || listing.claimedByName,
            role: listing.claimedBy?.role || listing.claimedByRole,
            org: listing.claimedBy?.organization || '',
            phone: listing.claimedBy?.phone || '',
          }
        : null,
    });
  }),
);

router.post(
  '/:id/track',
  requireAuth,
  requireRole('volunteer', 'ngo'),
  validateBody({
    lat: { type: 'number', required: true, min: -90, max: 90, label: 'Latitude' },
    lng: { type: 'number', required: true, min: -180, max: 180, label: 'Longitude' },
    accuracy: { type: 'number', min: 0, max: 100000 },
    speed: { type: 'number', min: 0, max: 100 },
  }),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const { lat, lng, accuracy, speed } = req.body;
    const point = { lat, lng, at: now };

    const updated = await FoodListing.findOneAndUpdate(
      { _id: req.params.id, status: 'claimed', claimedBy: req.user._id },
      {
        $set: { 'tracking.last': { lat, lng, accuracy: accuracy ?? null, speed: speed ?? null, at: now } },
        $push: { 'tracking.history': { $each: [point], $slice: -150 } },
        $inc: { 'tracking.updates': 1 },
      },
      { new: true, projection: { tracking: 1, claimDeadline: 1 } },
    );
    if (!updated) {
      throw new AppError(409, 'Live tracking is only available while you hold an active claim.', 'INVALID_STATE');
    }

    // Keep the volunteer's own location fresh so nearby alerts follow them.
    await User.updateOne({ _id: req.user._id }, { $set: { location: toPoint(lat, lng) } }).catch(() => {});

    res.json({
      ok: true,
      at: now,
      claimDeadline: updated.claimDeadline,
      updates: updated.tracking?.updates || 0,
    });
  }),
);

// ---------------------------------------------------------------- reserve
router.post(
  '/:id/reserve',
  requireAuth,
  requireRole('recipient'),
  validateBody({
    portions: { type: 'integer', required: true, min: 1, max: 100, label: 'Portions' },
  }),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const user = req.user;
    const { portions } = req.body;

    // Atomic guard: the reservation can never push reservedServings above servings.
    const updated = await FoodListing.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'available',
        expiresAt: { $gt: now },
        $expr: { $lte: [{ $add: ['$reservedServings', portions] }, '$servings'] },
      },
      { $inc: { reservedServings: portions }, $set: { updatedAt: now } },
      { new: true },
    ).populate(POPULATE);

    if (!updated) {
      const current = await FoodListing.findById(req.params.id).lean();
      if (!current) throw new AppError(404, 'Listing not found.', 'NOT_FOUND');
      if (current.status === 'claimed') {
        throw new AppError(409, 'This food has just been claimed for pickup and can no longer be reserved.', 'ALREADY_CLAIMED');
      }
      if (current.status !== 'available') {
        throw new AppError(409, `This listing is ${current.status} and can no longer be reserved.`, 'INVALID_STATE');
      }
      if (new Date(current.expiresAt).getTime() <= now.getTime()) {
        throw new AppError(409, 'This food has passed its safe-to-eat time and is locked.', 'EXPIRED');
      }
      const left = current.servings - current.reservedServings;
      throw new AppError(
        409,
        left > 0 ? `Only ${left} portion(s) are left to reserve.` : 'All portions are already reserved.',
        'OVER_RESERVED',
      );
    }

    const pickupBy = new Date(
      Math.min(updated.expiresAt.getTime(), now.getTime() + env.reservationPickupMinutes * 60_000),
    );

    let reservation;
    try {
      reservation = await Reservation.create({
        listing: updated._id,
        provider: updated.provider?._id || updated.provider,
        recipient: user._id,
        recipientName: user.name,
        recipientPhone: user.phone || '',
        portions,
        code: generatePickupCode(),
        status: 'active',
        pickupBy,
        portionKg: updated.quantityKg / updated.servings,
        createdAt: now,
      });
    } catch (err) {
      // Roll the counter back so the listing is never left over-reserved.
      await FoodListing.updateOne({ _id: updated._id }, { $inc: { reservedServings: -portions } });
      if (err.code === 11000) {
        throw new AppError(
          409,
          'You already have an active reservation for this listing. Cancel it first if you want to change the quantity.',
          'ALREADY_RESERVED',
        );
      }
      throw err;
    }

    await FoodListing.updateOne(
      { _id: updated._id },
      {
        $push: {
          timeline: timelineEvent('reserved', {
            at: now,
            by: user._id,
            byName: user.name,
            note: `${user.name} reserved ${portions} portion(s). Pickup code issued.`,
          }),
        },
      },
    );

    await Promise.all([
      notify.notify(user._id, {
        type: 'reservation_created',
        title: `Pickup code ${reservation.code}`,
        message: `You reserved ${portions} portion(s) of "${updated.title}". Show this code at ${updated.providerName} before ${new Intl.DateTimeFormat('en-IN', { timeZone: env.statsTz, dateStyle: 'medium', timeStyle: 'short' }).format(pickupBy)}.`,
        link: '/app/reservations',
      }),
      notify.notify(updated.provider?._id, {
        type: 'reservation_created',
        title: 'New reservation',
        message: `${user.name} reserved ${portions} portion(s) of "${updated.title}".`,
        link: `/app/food/${updated._id}`,
      }),
    ]);

    const listing = await FoodListing.findById(updated._id).populate(POPULATE).lean();
    res.status(201).json({
      reservation: serializeReservation(reservation.toObject(), user, { listing }),
      listing: serializeListing(listing, user),
    });
  }),
);

router.get(
  '/:id/reservations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    const isOwner = sameId(listing.provider?._id, req.user._id);
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError(403, 'Only the provider can see the reservations for this listing.', 'FORBIDDEN');
    }
    const docs = await Reservation.find({ listing: listing._id }).sort({ createdAt: -1 }).lean();
    res.json({ reservations: docs.map((r) => serializeReservation(r, req.user)) });
  }),
);

router.post(
  '/:id/verify-code',
  requireAuth,
  requireRole('provider', 'admin'),
  validateBody({
    code: { type: 'string', required: true, pattern: /^\d{6}$/, message: 'Pickup code must be 6 digits', label: 'Pickup code' },
  }),
  asyncHandler(async (req, res) => {
    const listing = await loadListing(req.params.id);
    if (!sameId(listing.provider?._id, req.user._id) && req.user.role !== 'admin') {
      throw new AppError(403, 'You can only verify codes for your own listings.', 'FORBIDDEN');
    }
    const reservation = await Reservation.findOne({ listing: listing._id, code: req.body.code, status: 'active' });
    if (!reservation) {
      throw new AppError(404, 'No active reservation matches this code. Check the 6 digits and try again.', 'CODE_NOT_FOUND');
    }
    res.json({ reservation: await handOverReservation(reservation, req.user) });
  }),
);

export default router;
