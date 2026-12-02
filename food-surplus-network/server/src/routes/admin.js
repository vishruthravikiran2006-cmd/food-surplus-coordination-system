import { Router } from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import FoodListing from '../models/FoodListing.js';
import NeedRequest from '../models/NeedRequest.js';
import DisposalRecord from '../models/DisposalRecord.js';
import AnimalFeeding from '../models/AnimalFeeding.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validatePatch, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { ROLES, LISTING_STATUSES } from '../utils/constants.js';
import * as notify from '../services/notify.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

const countBy = async (Model, field = 'status') => {
  const rows = await Model.aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n]));
};

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const [
      usersByRole,
      listingsByStatus,
      needsByStatus,
      flaggedOpen,
      overdueDisposals,
      openTasks,
      recentUsers,
      recentListings,
      recentNeeds,
    ] = await Promise.all([
      countBy(User, 'role'),
      countBy(FoodListing),
      countBy(NeedRequest),
      NeedRequest.countDocuments({ 'flagged.is': true, status: { $in: ['open', 'assigned'] } }),
      DisposalRecord.countDocuments({ status: 'overdue' }),
      AnimalFeeding.countDocuments({ status: 'open' }),
      User.find().sort({ createdAt: -1 }).limit(6).select('name email role organization createdAt isActive').lean(),
      FoodListing.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('title status quantityKg area providerName createdAt')
        .lean(),
      NeedRequest.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('title status urgency area reporterName createdAt flagged')
        .lean(),
    ]);

    res.json({
      users: { total: Object.values(usersByRole).reduce((a, b) => a + b, 0), byRole: usersByRole },
      listings: {
        total: Object.values(listingsByStatus).reduce((a, b) => a + b, 0),
        byStatus: Object.fromEntries(LISTING_STATUSES.map((s) => [s, listingsByStatus[s] || 0])),
      },
      needs: {
        total: Object.values(needsByStatus).reduce((a, b) => a + b, 0),
        byStatus: needsByStatus,
        flaggedOpen,
      },
      disposals: { overdue: overdueDisposals },
      tasks: { open: openTasks },
      recentUsers: recentUsers.map((u) => ({ id: String(u._id), ...u, _id: undefined })),
      recentListings: recentListings.map((l) => ({ id: String(l._id), ...l, _id: undefined })),
      recentNeeds: recentNeeds.map((n) => ({
        id: String(n._id),
        ...n,
        _id: undefined,
        flagged: Boolean(n.flagged?.is),
      })),
    });
  }),
);

router.get(
  '/users',
  validateQuery({
    search: { type: 'string', maxLength: 80 },
    role: { type: 'string', enum: [...ROLES, 'all'], default: 'all' },
    page: { type: 'integer', min: 1, default: 1 },
    limit: { type: 'integer', min: 1, max: 100, default: 25 },
  }),
  asyncHandler(async (req, res) => {
    const { search, role, page, limit } = req.query;
    const filter = {};
    if (role !== 'all') filter.role = role;
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { organization: rx }];
    }

    const [docs, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('name email role phone organization providerType area reputation isActive createdAt lastLoginAt'),
      User.countDocuments(filter),
    ]);

    // Documents (not lean objects) so the model's toPublic() mapper applies and
    // passwordHash can never leak into an admin response.
    res.json({
      users: docs.map((u) => ({ ...u.toPublic(), lastLoginAt: u.lastLoginAt || null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

router.patch(
  '/users/:id',
  validatePatch({
    role: { type: 'string', enum: ROLES, label: 'Role' },
    isActive: { type: 'boolean' },
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'Invalid user id.', 'INVALID_ID');
    const user = await User.findById(req.params.id);
    if (!user) throw new AppError(404, 'User not found.', 'NOT_FOUND');

    if (String(user._id) === String(req.user._id)) {
      if (req.body.isActive === false) throw new AppError(400, 'You cannot deactivate your own account.', 'INVALID_STATE');
      if (req.body.role && req.body.role !== 'admin') {
        throw new AppError(400, 'You cannot remove your own admin role.', 'INVALID_STATE');
      }
    }

    if (req.body.role) user.role = req.body.role;
    if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
    await user.save();

    res.json({ user: user.toPublic() });
  }),
);

router.get(
  '/needs/flagged',
  asyncHandler(async (_req, res) => {
    const docs = await NeedRequest.find({ 'flagged.is': true })
      .sort({ 'flagged.at': -1 })
      .limit(100)
      .populate('assignedTo', 'name phone')
      .lean();

    res.json({
      needs: docs.map((n) => ({
        id: String(n._id),
        title: n.title,
        description: n.description,
        peopleCount: n.peopleCount,
        photo: n.photo,
        area: n.area,
        address: n.address,
        location: n.location?.coordinates ? { lat: n.location.coordinates[1], lng: n.location.coordinates[0] } : null,
        urgency: n.urgency,
        urgencyReason: n.urgencyReason,
        genuineness: n.genuineness,
        status: n.status,
        reporterName: n.reporterName,
        assignedToName: n.assignedToName,
        flagged: {
          is: true,
          reason: n.flagged.reason,
          byName: n.flagged.byName,
          at: n.flagged.at,
        },
        adminReview: n.adminReview,
        createdAt: n.createdAt,
      })),
    });
  }),
);

router.post(
  '/needs/:id/review',
  validateBody({
    action: { type: 'string', required: true, enum: ['approved', 'rejected'], label: 'Action' },
    note: { type: 'string', maxLength: 400, default: '' },
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(400, 'Invalid need id.', 'INVALID_ID');
    const need = await NeedRequest.findById(req.params.id);
    if (!need) throw new AppError(404, 'Need report not found.', 'NOT_FOUND');

    const now = new Date();
    need.flagged.is = false;
    need.adminReview = { by: req.user._id, at: now, action: req.body.action, note: req.body.note };
    if (req.body.action === 'rejected' && ['open', 'assigned'].includes(need.status)) {
      need.status = 'rejected';
      need.closedAt = now;
    }
    await need.save();

    await notify.notify(need.reportedBy, {
      type: 'need_reviewed',
      title: req.body.action === 'approved' ? 'Your report was verified' : 'Your report was not accepted',
      message:
        req.body.action === 'approved'
          ? `An admin verified "${need.title}".`
          : `An admin could not accept "${need.title}".${req.body.note ? ` Note: ${req.body.note}` : ''}`,
      link: `/app/needs/${need._id}`,
    });
    if (need.assignedTo) {
      await notify.notify(need.assignedTo, {
        type: 'need_reviewed',
        title: 'Need report closed by admin',
        message: `"${need.title}" was closed after review.`,
        link: `/app/needs/${need._id}`,
      });
    }

    res.json({
      need: {
        id: String(need._id),
        status: need.status,
        flagged: { is: need.flagged.is },
        adminReview: need.adminReview,
      },
    });
  }),
);

export default router;
