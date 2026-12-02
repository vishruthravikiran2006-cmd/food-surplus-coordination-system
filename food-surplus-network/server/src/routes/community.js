import { Router } from 'express';
import mongoose from 'mongoose';
import AnimalFeeding from '../models/AnimalFeeding.js';
import NgoPartnership from '../models/NgoPartnership.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { POINTS } from '../utils/constants.js';
import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { sanitizeImage, PhotoError } from '../utils/photo.js';
import { completeDisposal } from '../services/lifecycle.js';
import * as notify from '../services/notify.js';

const router = Router();

function serializeTask(doc, viewer, now = new Date()) {
  const t = doc.toObject ? doc.toObject() : doc;
  const viewerId = String(viewer._id);
  const isAssignee = t.assignedTo && String(t.assignedTo) === viewerId;
  const isAdmin = viewer.role === 'admin';
  const loc = fromPoint(t.location);
  const viewerLoc = fromPoint(viewer.location);

  return {
    id: String(t._id),
    disposalId: t.disposal ? String(t.disposal._id || t.disposal) : null,
    listingId: t.listing ? String(t.listing._id || t.listing) : null,
    title: t.title,
    description: t.description,
    location: loc,
    address: t.address,
    area: t.area,
    distanceKm: viewerLoc && loc ? roundKm(haversineKm(viewerLoc, loc)) : null,
    estimatedKg: t.estimatedKg,
    status: t.status,
    assignedTo: t.assignedTo ? { id: String(t.assignedTo), name: t.assignedToName } : null,
    assignedAt: t.assignedAt,
    completedAt: t.completedAt,
    notes: t.notes,
    proofPhoto: t.proofPhoto,
    pointsAwarded: t.pointsAwarded,
    createdAt: t.createdAt,
    canAccept: ['volunteer', 'ngo'].includes(viewer.role) && t.status === 'open',
    canComplete: (isAssignee || isAdmin) && t.status === 'assigned',
  };
}

function serializePartnership(doc) {
  const p = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(p._id),
    ngoId: String(p.ngo?._id || p.ngo),
    name: p.name,
    focusArea: p.focusArea,
    coverageAreas: p.coverageAreas,
    capacityKgPerDay: p.capacityKgPerDay,
    contactPhone: p.contactPhone,
    contactEmail: p.contactEmail,
    description: p.description,
    status: p.status,
    verified: p.verified,
    createdAt: p.createdAt,
  };
}

// ---------------------------------------------------------------- overview
router.get(
  '/overview',
  requireAuth,
  validateQuery({
    status: { type: 'string', enum: ['open', 'assigned', 'completed', 'all'], default: 'all' },
  }),
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const taskFilter = status === 'all' ? {} : { status };

    const partnershipFilter =
      req.user.role === 'admin'
        ? {}
        : req.user.role === 'ngo'
          ? { $or: [{ status: 'approved' }, { ngo: req.user._id }] }
          : { status: 'approved' };

    const [tasks, partnerships, taskAgg, partnerAgg] = await Promise.all([
      AnimalFeeding.find(taskFilter)
        .sort({ createdAt: -1 })
        .limit(100)
        .populate('listing', 'title category photo')
        .lean(),
      NgoPartnership.find(partnershipFilter).sort({ status: 1, createdAt: -1 }).limit(100).lean(),
      AnimalFeeding.aggregate([
        { $group: { _id: '$status', n: { $sum: 1 }, kg: { $sum: '$estimatedKg' } } },
      ]),
      NgoPartnership.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);

    const taskSummary = { open: 0, assigned: 0, completed: 0, kgFed: 0 };
    for (const row of taskAgg) {
      taskSummary[row._id] = row.n;
      if (row._id === 'completed') taskSummary.kgFed = Math.round(row.kg * 10) / 10;
    }
    const partnerSummary = { approved: 0, pending: 0, rejected: 0 };
    for (const row of partnerAgg) partnerSummary[row._id] = row.n;

    res.json({
      tasks: tasks.map((t) => serializeTask(t, req.user)),
      partnerships: partnerships.map(serializePartnership),
      summary: { ...taskSummary, partners: partnerSummary },
    });
  }),
);

// ---------------------------------------------------------- animal feeding
router.post(
  '/animal-feeding/:id/accept',
  requireAuth,
  requireRole('volunteer', 'ngo'),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'Invalid task id.', 'INVALID_ID');
    const now = new Date();
    const task = await AnimalFeeding.findOneAndUpdate(
      { _id: req.params.id, status: 'open' },
      { $set: { status: 'assigned', assignedTo: req.user._id, assignedToName: req.user.name, assignedAt: now } },
      { new: true },
    );
    if (!task) throw new AppError(409, 'This task has already been taken.', 'INVALID_STATE');

    await notify.notify(req.user._id, {
      type: 'task_assigned',
      title: 'Animal-feeding task accepted',
      message: `Collect ${task.estimatedKg} kg from ${task.area || 'the provider'} and feed at a designated spot.`,
      link: '/app/community',
    });
    res.json({ task: serializeTask(task, req.user) });
  }),
);

router.post(
  '/animal-feeding/:id/complete',
  requireAuth,
  requireRole('volunteer', 'ngo', 'admin'),
  validateBody({
    notes: { type: 'string', maxLength: 600, default: '' },
    proofPhoto: { type: 'image' },
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'Invalid task id.', 'INVALID_ID');
    const now = new Date();

    let proofPhoto = '';
    if (req.body.proofPhoto) {
      try {
        proofPhoto = sanitizeImage(req.body.proofPhoto);
      } catch (err) {
        if (err instanceof PhotoError) throw new AppError(400, err.message, 'INVALID_PHOTO');
        throw err;
      }
    }

    const task = await AnimalFeeding.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'assigned',
        ...(req.user.role === 'admin' ? {} : { assignedTo: req.user._id }),
      },
      {
        $set: {
          status: 'completed',
          completedAt: now,
          notes: req.body.notes,
          proofPhoto,
          pointsAwarded: POINTS.animalFeeding,
        },
      },
      { new: true },
    );
    if (!task) throw new AppError(409, 'This task is not awaiting completion.', 'INVALID_STATE');

    const assigneeId = task.assignedTo || req.user._id;
    await req.user.constructor.updateOne({ _id: assigneeId }, { $inc: { reputation: POINTS.animalFeeding } });

    // Completing the feeding task closes the linked disposal plan automatically.
    let disposalClosed = false;
    if (task.disposal) {
      const record = await completeDisposal(task.disposal, {
        userId: assigneeId,
        userName: task.assignedToName || req.user.name,
        notes: 'Auto-closed: the linked animal-feeding task was completed.',
      });
      disposalClosed = Boolean(record);
    }

    await notify.notify(assigneeId, {
      type: 'task_completed',
      title: `+${POINTS.animalFeeding} reputation points`,
      message: `Thank you for completing "${task.title}".`,
      link: '/app/community',
    });

    res.json({ task: serializeTask(task, req.user), disposalClosed });
  }),
);

// ------------------------------------------------------------ partnerships
router.get(
  '/partnerships',
  requireAuth,
  asyncHandler(async (req, res) => {
    const filter =
      req.user.role === 'admin'
        ? {}
        : req.user.role === 'ngo'
          ? { $or: [{ status: 'approved' }, { ngo: req.user._id }] }
          : { status: 'approved' };
    const docs = await NgoPartnership.find(filter).sort({ status: 1, createdAt: -1 }).limit(100).lean();
    res.json({ partnerships: docs.map(serializePartnership) });
  }),
);

router.post(
  '/partnerships',
  requireAuth,
  requireRole('ngo'),
  validateBody({
    name: { type: 'string', required: true, minLength: 3, maxLength: 140, label: 'Organisation name' },
    focusArea: { type: 'string', maxLength: 160, default: '' },
    coverageAreas: { type: 'array', maxItems: 20, default: [] },
    capacityKgPerDay: { type: 'number', min: 0, max: 100000, default: 0 },
    contactPhone: { type: 'string', maxLength: 20, default: '' },
    contactEmail: { type: 'email' },
    description: { type: 'string', maxLength: 1000, default: '' },
  }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const coverageAreas = b.coverageAreas
      .filter((a) => typeof a === 'string')
      .map((a) => a.trim())
      .filter(Boolean);

    const existing = await NgoPartnership.findOne({ ngo: req.user._id });
    let partnership;
    if (existing) {
      if (existing.status === 'approved') {
        throw new AppError(409, 'Your partnership is already verified. Contact an admin to change the details.', 'INVALID_STATE');
      }
      existing.set({
        name: b.name,
        focusArea: b.focusArea,
        coverageAreas,
        capacityKgPerDay: b.capacityKgPerDay,
        contactPhone: b.contactPhone || existing.contactPhone,
        contactEmail: b.contactEmail || existing.contactEmail,
        description: b.description,
        status: 'pending',
      });
      partnership = await existing.save();
    } else {
      partnership = await NgoPartnership.create({
        ngo: req.user._id,
        name: b.name,
        focusArea: b.focusArea,
        coverageAreas,
        capacityKgPerDay: b.capacityKgPerDay,
        contactPhone: b.contactPhone || req.user.phone || '',
        contactEmail: b.contactEmail || req.user.email,
        description: b.description,
        status: 'pending',
      });
      await notify.notifyAdmins({
        type: 'partnership_pending',
        title: 'New NGO partnership request',
        message: `${b.name} applied to become a verified partner.`,
        link: '/app/community',
      });
    }

    res.status(existing ? 200 : 201).json({ partnership: serializePartnership(partnership) });
  }),
);

router.patch(
  '/partnerships/:id',
  requireAuth,
  requireRole('admin'),
  validateBody({
    status: { type: 'string', required: true, enum: ['approved', 'rejected', 'pending'], label: 'Status' },
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'Invalid partnership id.', 'INVALID_ID');
    const now = new Date();
    const partnership = await NgoPartnership.findOneAndUpdate(
      { _id: req.params.id },
      {
        $set: {
          status: req.body.status,
          verified: req.body.status === 'approved',
          verifiedBy: req.user._id,
          verifiedAt: now,
        },
      },
      { new: true },
    );
    if (!partnership) throw new AppError(404, 'Partnership not found.', 'NOT_FOUND');

    await notify.notify(partnership.ngo, {
      type: 'partnership_status',
      title: `Partnership ${req.body.status}`,
      message:
        req.body.status === 'approved'
          ? `${partnership.name} is now a verified Food Surplus Network partner.`
          : `Your partnership request for ${partnership.name} was ${req.body.status}.`,
      link: '/app/community',
    });

    res.json({ partnership: serializePartnership(partnership) });
  }),
);

export default router;
