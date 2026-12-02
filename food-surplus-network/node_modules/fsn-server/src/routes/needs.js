import { Router } from 'express';
import mongoose from 'mongoose';
import NeedRequest from '../models/NeedRequest.js';
import User from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { env } from '../config/env.js';
import { POINTS, URGENCY_LEVELS } from '../utils/constants.js';
import { toPoint, fromPoint, haversineKm, roundKm, isValidLatLng } from '../utils/geo.js';
import { sanitizeImage, jpegSize, PhotoError } from '../utils/photo.js';
import { analyzeNeed } from '../services/assistant/analyze.js';
import * as notify from '../services/notify.js';

const router = Router();
const URGENCY_ORDER = ['urgent', 'priority', 'normal'];
const idOf = (v) => (v ? String(v._id || v) : null);
const assertId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError(400, 'Invalid need report id.', 'INVALID_ID');
};

function serializeNeed(doc, viewer, { distanceKm = null, now = new Date() } = {}) {
  const n = doc.toObject ? doc.toObject() : doc;
  const viewerId = idOf(viewer);
  const isReporter = viewerId && idOf(n.reportedBy) === viewerId;
  const isAssignee = viewerId && n.assignedTo && idOf(n.assignedTo) === viewerId;
  const isAdmin = viewer?.role === 'admin';
  const loc = fromPoint(n.location);

  return {
    id: idOf(n),
    title: n.title,
    description: n.description,
    peopleCount: n.peopleCount,
    photo: n.photo,
    location: loc,
    address: n.address,
    area: n.area,
    distanceKm: distanceKm != null ? roundKm(distanceKm) : null,
    urgency: n.urgency,
    urgencyReason: n.urgencyReason,
    genuineness: n.genuineness,
    status: n.status,
    reportedBy: { id: idOf(n.reportedBy), name: n.reporterName },
    assignedTo: n.assignedTo
      ? {
          id: idOf(n.assignedTo),
          name: n.assignedToName,
          ...(isReporter || isAdmin || isAssignee ? { phone: n.assignedTo?.phone || '' } : {}),
        }
      : null,
    assignedAt: n.assignedAt,
    deliveredAt: n.deliveredAt,
    proofPhoto: n.proofPhoto,
    proofDistanceMeters: n.proofDistanceMeters,
    deliveryNotes: n.deliveryNotes,
    pointsAwarded: n.pointsAwarded,
    flagged: n.flagged?.is ? { is: true, reason: n.flagged.reason, at: n.flagged.at } : { is: false },
    createdAt: n.createdAt,
    ageMinutes: Math.max(0, Math.round((now.getTime() - new Date(n.createdAt).getTime()) / 60000)),
    permissions: {
      canAccept: ['volunteer', 'ngo'].includes(viewer?.role) && n.status === 'open',
      canDeliver: (isAssignee || isAdmin) && n.status === 'assigned',
      canFlag: !isReporter && ['open', 'assigned'].includes(n.status),
      canClose: (isReporter || isAdmin) && n.status === 'open',
      canDelete: (isReporter || isAdmin) && n.status === 'open',
    },
  };
}

// ------------------------------------------------------------------ create
router.post(
  '/',
  requireAuth,
  requireRole('citizen', 'volunteer', 'ngo', 'admin'),
  validateBody({
    title: { type: 'string', required: true, minLength: 5, maxLength: 140, label: 'Title' },
    description: { type: 'string', maxLength: 1200, default: '' },
    peopleCount: { type: 'integer', required: true, min: 1, max: 10000, label: 'Number of people' },
    photo: { type: 'image', required: true, label: 'Photo' },
    lat: { type: 'number', required: true, min: -90, max: 90, label: 'Latitude' },
    lng: { type: 'number', required: true, min: -180, max: 180, label: 'Longitude' },
    address: { type: 'string', maxLength: 300, default: '' },
    area: { type: 'string', maxLength: 80, default: '' },
  }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    let photo;
    try {
      // Strips EXIF/GPS metadata on the server, whatever the client sent.
      photo = sanitizeImage(b.photo, { maxBytes: 900_000 });
    } catch (err) {
      if (err instanceof PhotoError) throw new AppError(400, err.message, 'INVALID_PHOTO');
      throw err;
    }
    if (photo.startsWith('data:image/jpeg')) {
      const size = jpegSize(Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64'));
      if (size && (size.width > 1280 || size.height > 1280)) {
        throw new AppError(
          400,
          'The photo must be blurred and resized before upload (maximum 1280 px). Please retake it.',
          'PHOTO_TOO_LARGE',
        );
      }
    }

    const analysis = await analyzeNeed({
      title: b.title,
      description: b.description,
      peopleCount: b.peopleCount,
      area: b.area,
      hasPhoto: true,
    });

    const now = new Date();
    const need = await NeedRequest.create({
      reportedBy: req.user._id,
      reporterName: req.user.name,
      title: b.title,
      description: b.description,
      peopleCount: b.peopleCount,
      photo,
      location: toPoint(b.lat, b.lng),
      address: b.address,
      area: b.area,
      urgency: analysis.urgency,
      urgencyReason: analysis.urgencyReason,
      genuineness: analysis.genuineness,
      status: 'open',
      createdAt: now,
      ...(analysis.flagForReview
        ? { flagged: { is: true, reason: 'Urgent report flagged automatically for admin review.', at: now } }
        : {}),
    });

    const radiusKm = analysis.urgency === 'urgent' ? env.escalationRadiusKm : analysis.urgency === 'priority' ? 10 : env.alertRadiusKm;
    await notify.notifyNearby({
      lat: b.lat,
      lng: b.lng,
      radiusKm,
      roles: ['volunteer', 'ngo'],
      exclude: req.user._id,
      payload: {
        type: 'need_reported',
        title: analysis.urgency === 'urgent' ? 'Urgent need nearby' : 'Someone nearby needs food',
        message: `"${need.title}" — ${need.peopleCount} people${need.area ? ` at ${need.area}` : ''}.`,
        link: `/app/needs/${need._id}`,
      },
    });
    if (analysis.flagForReview) {
      await notify.notifyAdmins({
        type: 'need_flagged',
        title: 'Need report needs review',
        message: `"${need.title}" was marked urgent but scored low on genuineness.`,
        link: '/app/admin',
      });
    }

    res.status(201).json({ need: serializeNeed(need, req.user) });
  }),
);

// ------------------------------------------------------------------- board
router.get(
  '/',
  requireAuth,
  requireRole('volunteer', 'ngo', 'admin'),
  validateQuery({
    status: { type: 'string', enum: ['open', 'assigned', 'delivered', 'all'], default: 'open' },
    urgency: { type: 'string', enum: [...URGENCY_LEVELS, 'all'], default: 'all' },
    lat: { type: 'number', min: -90, max: 90 },
    lng: { type: 'number', min: -180, max: 180 },
    radius: { type: 'number', min: 0.5, max: 200 },
    page: { type: 'integer', min: 1, default: 1 },
    limit: { type: 'integer', min: 1, max: 60, default: 24 },
  }),
  asyncHandler(async (req, res) => {
    const { status, urgency, page, limit } = req.query;
    let loc = isValidLatLng(req.query.lat, req.query.lng) ? { lat: req.query.lat, lng: req.query.lng } : null;
    if (!loc) loc = fromPoint(req.user.location);

    const match = {};
    if (status !== 'all') match.status = status;
    if (urgency !== 'all') match.urgency = urgency;
    if (loc && req.query.radius) {
      match.location = { $geoWithin: { $centerSphere: [[loc.lng, loc.lat], req.query.radius / 6378.1] } };
    }

    const pipeline = [
      { $match: match },
      { $addFields: { urgencyRank: { $indexOfArray: [URGENCY_ORDER, '$urgency'] } } },
      { $sort: { urgencyRank: 1, createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'assignedTo', foreignField: '_id', as: 'assignedToDocs' } },
      { $addFields: { assignedTo: { $arrayElemAt: ['$assignedToDocs', 0] } } },
      { $project: { assignedToDocs: 0 } },
    ];

    const [docs, total] = await Promise.all([
      NeedRequest.aggregate(pipeline),
      NeedRequest.countDocuments(match),
    ]);

    res.json({
      needs: docs.map((doc) => {
        const d = doc.location?.coordinates ? { lat: doc.location.coordinates[1], lng: doc.location.coordinates[0] } : null;
        return serializeNeed(doc, req.user, { distanceKm: loc && d ? haversineKm(loc, d) : null });
      }),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

router.get(
  '/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const docs = await NeedRequest.find({
      $or: [{ reportedBy: req.user._id }, { assignedTo: req.user._id }],
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('assignedTo', 'name phone')
      .lean();
    res.json({ needs: docs.map((d) => serializeNeed(d, req.user)) });
  }),
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const need = await NeedRequest.findById(req.params.id).populate('assignedTo', 'name phone').lean();
    if (!need) throw new AppError(404, 'Need report not found.', 'NOT_FOUND');

    const isReporter = idOf(need.reportedBy) === idOf(req.user);
    const isAssignee = need.assignedTo && idOf(need.assignedTo) === idOf(req.user);
    if (!isReporter && !isAssignee && !['volunteer', 'ngo', 'admin'].includes(req.user.role)) {
      throw new AppError(403, 'You do not have access to this need report.', 'FORBIDDEN');
    }

    const loc = fromPoint(req.user.location);
    const d = need.location?.coordinates ? { lat: need.location.coordinates[1], lng: need.location.coordinates[0] } : null;
    res.json({ need: serializeNeed(need, req.user, { distanceKm: loc && d ? haversineKm(loc, d) : null }) });
  }),
);

// ------------------------------------------------------------------ accept
router.post(
  '/:id/accept',
  requireAuth,
  requireRole('volunteer', 'ngo'),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const need = await NeedRequest.findOneAndUpdate(
      { _id: req.params.id, status: 'open' },
      {
        $set: {
          status: 'assigned',
          assignedTo: req.user._id,
          assignedToName: req.user.name,
          assignedAt: now,
        },
      },
      { new: true },
    ).populate('assignedTo', 'name phone');
    if (!need) {
      const current = await NeedRequest.findById(req.params.id).lean();
      if (!current) throw new AppError(404, 'Need report not found.', 'NOT_FOUND');
      throw new AppError(409, `This report is already ${current.status}.`, 'INVALID_STATE');
    }

    await Promise.all([
      notify.notify(need.reportedBy, {
        type: 'need_assigned',
        title: 'A volunteer is on the way',
        message: `${req.user.name} accepted your report "${need.title}".`,
        link: `/app/needs/${need._id}`,
      }),
      notify.notify(req.user._id, {
        type: 'need_assigned',
        title: 'Need report accepted',
        message: `Deliver food to "${need.title}" and upload a proof photo within ${Math.round(env.needProofRadiusMeters)} m of the location.`,
        link: `/app/needs/${need._id}`,
      }),
    ]);

    res.json({ need: serializeNeed(need, req.user) });
  }),
);

// ----------------------------------------------------------------- deliver
router.post(
  '/:id/deliver',
  requireAuth,
  requireRole('volunteer', 'ngo', 'admin'),
  validateBody({
    lat: { type: 'number', required: true, min: -90, max: 90, label: 'Latitude' },
    lng: { type: 'number', required: true, min: -180, max: 180, label: 'Longitude' },
    proofPhoto: { type: 'image', required: true, label: 'Proof photo' },
    notes: { type: 'string', maxLength: 500, default: '' },
  }),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const current = await NeedRequest.findById(req.params.id).lean();
    if (!current) throw new AppError(404, 'Need report not found.', 'NOT_FOUND');

    const isAssignee = idOf(current.assignedTo) === idOf(req.user);
    if (!isAssignee && req.user.role !== 'admin') {
      throw new AppError(403, 'Only the assigned volunteer can mark this delivery as done.', 'FORBIDDEN');
    }

    const target = fromPoint(current.location);
    const distanceMeters = Math.round(haversineKm({ lat: req.body.lat, lng: req.body.lng }, target) * 1000);
    if (distanceMeters > env.needProofRadiusMeters) {
      throw new AppError(
        400,
        `The proof photo must be taken within ${env.needProofRadiusMeters} m of the reported location. You are ${distanceMeters} m away.`,
        'TOO_FAR',
      );
    }

    let proofPhoto;
    try {
      proofPhoto = sanitizeImage(req.body.proofPhoto);
    } catch (err) {
      if (err instanceof PhotoError) throw new AppError(400, err.message, 'INVALID_PHOTO');
      throw err;
    }

    const now = new Date();
    const points = current.urgency === 'urgent' ? POINTS.urgentNeedDelivered : POINTS.needDelivered;
    const need = await NeedRequest.findOneAndUpdate(
      { _id: current._id, status: 'assigned' },
      {
        $set: {
          status: 'delivered',
          deliveredAt: now,
          closedAt: now,
          proofPhoto,
          proofDistanceMeters: distanceMeters,
          deliveryNotes: req.body.notes,
          pointsAwarded: points,
        },
      },
      { new: true },
    ).populate('assignedTo', 'name phone');
    if (!need) throw new AppError(409, 'This report is no longer awaiting delivery.', 'INVALID_STATE');

    const assigneeId = idOf(need.assignedTo) || idOf(current.assignedTo);
    await Promise.all([
      User.updateOne({ _id: assigneeId }, { $inc: { reputation: points } }),
      notify.notify(need.reportedBy, {
        type: 'need_delivered',
        title: 'Food delivered',
        message: `"${need.title}" was delivered by ${need.assignedToName}. Thank you for reporting.`,
        link: `/app/needs/${need._id}`,
      }),
      notify.notify(assigneeId, {
        type: 'need_delivered',
        title: `+${points} reputation points`,
        message: `Your delivery for "${need.title}" was verified ${distanceMeters} m from the reported location.`,
        link: `/app/needs/${need._id}`,
      }),
    ]);

    res.json({ need: serializeNeed(need, req.user) });
  }),
);

// -------------------------------------------------------------------- flag
router.post(
  '/:id/flag',
  requireAuth,
  validateBody({
    reason: { type: 'string', required: true, minLength: 5, maxLength: 300, label: 'Reason' },
  }),
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const need = await NeedRequest.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['open', 'assigned'] }, reportedBy: { $ne: req.user._id } },
      {
        $set: {
          'flagged.is': true,
          'flagged.reason': req.body.reason,
          'flagged.by': req.user._id,
          'flagged.byName': req.user.name,
          'flagged.at': now,
        },
      },
      { new: true },
    ).populate('assignedTo', 'name phone');
    if (!need) {
      throw new AppError(409, 'This report cannot be flagged (it may already be delivered or closed).', 'INVALID_STATE');
    }

    await notify.notifyAdmins({
      type: 'need_flagged',
      title: 'Need report flagged',
      message: `"${need.title}" was flagged by ${req.user.name}: ${req.body.reason}`,
      link: '/app/admin',
    });

    res.json({ need: serializeNeed(need, req.user) });
  }),
);

// ------------------------------------------------------------------- close
router.post(
  '/:id/close',
  requireAuth,
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const now = new Date();
    const need = await NeedRequest.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'open',
        ...(req.user.role === 'admin' ? {} : { reportedBy: req.user._id }),
      },
      { $set: { status: 'closed', closedAt: now } },
      { new: true },
    ).populate('assignedTo', 'name phone');
    if (!need) throw new AppError(409, 'This report can no longer be closed.', 'INVALID_STATE');
    res.json({ need: serializeNeed(need, req.user) });
  }),
);

router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    assertId(req.params.id);
    const need = await NeedRequest.findOneAndDelete({
      _id: req.params.id,
      status: 'open',
      ...(req.user.role === 'admin' ? {} : { reportedBy: req.user._id }),
    });
    if (!need) throw new AppError(409, 'Only open reports can be deleted.', 'INVALID_STATE');
    res.json({ deleted: true, id: String(need._id) });
  }),
);

export default router;
