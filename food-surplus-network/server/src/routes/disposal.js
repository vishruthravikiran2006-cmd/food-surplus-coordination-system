import { Router } from 'express';
import mongoose from 'mongoose';
import DisposalRecord from '../models/DisposalRecord.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { env } from '../config/env.js';
import { DISPOSAL_METHODS, DISPOSAL_STATUSES } from '../utils/constants.js';
import { DISPOSAL_HIERARCHY } from '../services/disposal.js';
import { serializeDisposal } from '../services/serializers.js';
import { completeDisposal } from '../services/lifecycle.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  validateQuery({
    status: { type: 'string', enum: [...DISPOSAL_STATUSES, 'all'], default: 'all' },
    method: { type: 'string', enum: [...DISPOSAL_METHODS, 'all'], default: 'all' },
  }),
  asyncHandler(async (req, res) => {
    const { status, method } = req.query;
    const filter = {};
    if (status !== 'all') filter.status = status;
    if (method !== 'all') filter.method = method;
    // Providers see only their own kitchen's disposals; everyone else sees the community picture.
    if (req.user.role === 'provider') filter.provider = req.user._id;

    const [docs, counts] = await Promise.all([
      DisposalRecord.find(filter)
        .sort({ createdAt: -1 })
        .limit(200)
        .populate('listing', 'title category diet quantityKg servings photo area address expiredAt status')
        .populate('animalFeeding', 'status assignedToName completedAt')
        .lean(),
      DisposalRecord.aggregate([
        ...(req.user.role === 'provider' ? [{ $match: { provider: req.user._id } }] : []),
        { $group: { _id: '$status', n: { $sum: 1 }, kg: { $sum: '$estimatedKg' } } },
      ]),
    ]);

    const summary = { scheduled: 0, overdue: 0, completed: 0, totalKg: 0, co2eAvoided: 0 };
    for (const c of counts) {
      summary[c._id] = c.n;
      summary.totalKg = Math.round((summary.totalKg + c.kg) * 10) / 10;
    }
    summary.co2eAvoided = Math.round(docs.reduce((sum, d) => sum + (d.co2eAvoidedKg || 0), 0) * 10) / 10;

    res.json({
      disposals: docs.map((d) => serializeDisposal(d, req.user)),
      summary,
      hierarchy: DISPOSAL_HIERARCHY,
      config: {
        lifecycleIntervalSeconds: Math.round(env.lifecycleIntervalMs / 1000),
        claimPickupMinutes: env.claimPickupMinutes,
        alertRadiusKm: env.alertRadiusKm,
        escalationRadiusKm: env.escalationRadiusKm,
        lastCallMinutes: env.lastCallMinutes,
      },
    });
  }),
);

router.post(
  '/:id/complete',
  requireAuth,
  requireRole('provider', 'admin'),
  validateBody({
    notes: { type: 'string', maxLength: 800, default: '' },
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'Invalid disposal id.', 'INVALID_ID');
    }
    const existing = await DisposalRecord.findById(req.params.id).lean();
    if (!existing) throw new AppError(404, 'Disposal record not found.', 'NOT_FOUND');
    if (req.user.role !== 'admin' && String(existing.provider) !== String(req.user._id)) {
      throw new AppError(403, 'You can only complete disposal plans for your own listings.', 'FORBIDDEN');
    }

    const record = await completeDisposal(existing._id, {
      userId: req.user._id,
      userName: req.user.name,
      notes: req.body.notes,
    });
    if (!record) throw new AppError(409, 'This disposal is already marked as completed.', 'INVALID_STATE');

    const populated = await DisposalRecord.findById(record._id)
      .populate('listing', 'title category diet quantityKg servings photo area address expiredAt status')
      .populate('animalFeeding', 'status assignedToName completedAt')
      .lean();
    res.json({ disposal: serializeDisposal(populated, req.user) });
  }),
);

export default router;
