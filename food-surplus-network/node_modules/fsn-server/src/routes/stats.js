import { Router } from 'express';
import FoodListing from '../models/FoodListing.js';
import Reservation from '../models/Reservation.js';
import DisposalRecord from '../models/DisposalRecord.js';
import NeedRequest from '../models/NeedRequest.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { env } from '../config/env.js';
import { MEAL_KG, RESCUE_CO2E_PER_KG } from '../utils/constants.js';
import { isMonthKey, listMonths, monthKey, startOfMonthKey } from '../utils/time.js';
import { computeMonthlyStats } from '../services/stats.js';

const router = Router();

// ------------------------------------------------------------------ public
let headlineCache = { data: null, expires: 0 };

router.get(
  '/public',
  asyncHandler(async (_req, res) => {
    if (headlineCache.data && headlineCache.expires > Date.now()) {
      return res.json(headlineCache.data);
    }
    const now = new Date();
    const [
      listingsPosted,
      collectedAgg,
      reservationAgg,
      userAgg,
      needAgg,
      disposalAgg,
      activeNow,
      claimedNow,
      areas,
    ] = await Promise.all([
      FoodListing.countDocuments({}),
      FoodListing.aggregate([
        { $match: { status: 'collected' } },
        { $group: { _id: null, kg: { $sum: '$rescuedKg' }, count: { $sum: 1 } } },
      ]),
      Reservation.aggregate([
        { $match: { status: 'collected' } },
        { $group: { _id: null, kg: { $sum: { $multiply: ['$portionKg', '$portions'] } }, count: { $sum: 1 } } },
      ]),
      User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
      NeedRequest.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      DisposalRecord.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: null, co2e: { $sum: '$co2eAvoidedKg' }, count: { $sum: 1 } } },
      ]),
      FoodListing.countDocuments({ status: 'available', expiresAt: { $gt: now } }),
      FoodListing.countDocuments({ status: 'claimed' }),
      FoodListing.distinct('area', { area: { $nin: ['', null] } }),
    ]);

    const kgRescued =
      Math.round(((collectedAgg[0]?.kg || 0) + (reservationAgg[0]?.kg || 0)) * 10) / 10;
    const roles = Object.fromEntries(userAgg.map((r) => [r._id, r.n]));
    const needStatus = Object.fromEntries(needAgg.map((r) => [r._id, r.n]));
    const disposalCo2e = disposalAgg[0]?.co2e || 0;

    const data = {
      kgRescued,
      meals: Math.round(kgRescued / MEAL_KG),
      listingsPosted,
      pickupsCompleted: (collectedAgg[0]?.count || 0) + (reservationAgg[0]?.count || 0),
      activeNow,
      claimedNow,
      providers: roles.provider || 0,
      volunteers: (roles.volunteer || 0) + (roles.ngo || 0),
      ngos: roles.ngo || 0,
      citizens: (roles.citizen || 0) + (roles.recipient || 0),
      needsReported: Object.values(needStatus).reduce((a, b) => a + b, 0),
      needsClosed: (needStatus.delivered || 0) + (needStatus.closed || 0),
      disposalsCompleted: disposalAgg[0]?.count || 0,
      co2eAvoided: Math.round((kgRescued * RESCUE_CO2E_PER_KG + disposalCo2e) * 10) / 10,
      areasServed: areas.length,
      generatedAt: now.toISOString(),
    };

    headlineCache = { data, expires: Date.now() + 60_000 };
    res.json(data);
  }),
);

// ----------------------------------------------------------------- monthly
router.get(
  '/monthly',
  requireAuth,
  validateQuery({
    months: { type: 'integer', min: 1, max: 24, default: 6 },
    month: { type: 'string', maxLength: 7 },
    scope: { type: 'string', enum: ['mine', 'all'] },
  }),
  asyncHandler(async (req, res) => {
    const canSeeAll = ['admin', 'ngo'].includes(req.user.role);
    const scope = req.query.scope || (canSeeAll ? 'all' : 'mine');
    if (scope === 'all' && !canSeeAll) {
      throw new AppError(403, 'Only admins and NGOs can view platform-wide statistics.', 'FORBIDDEN');
    }

    const month = isMonthKey(req.query.month) ? req.query.month : monthKey(new Date(), env.statsTz);
    const months = req.query.months;
    const firstMonth = listMonths(month, months)[0];
    const from = startOfMonthKey(listMonths(firstMonth, 2)[0], env.statsTz);

    const rangeOr = [
      { createdAt: { $gte: from } },
      { firstClaimedAt: { $gte: from } },
      { collectedAt: { $gte: from } },
      { expiredAt: { $gte: from } },
    ];

    const [listings, reservations, disposals, needs] = await Promise.all([
      FoodListing.find({ $or: rangeOr })
        .select(
          'title category diet quantityKg servings claimServings status provider providerName providerOrg area location address createdAt firstClaimedAt claimedAt claimedBy claimedByName claimedByRole collectedAt rescuedKg expiredAt releasedCount',
        )
        .lean(),
      Reservation.find({ $or: [{ createdAt: { $gte: from } }, { collectedAt: { $gte: from } }] })
        .select('listing provider recipient portions portionKg status createdAt collectedAt')
        .lean(),
      DisposalRecord.find({ $or: [{ createdAt: { $gte: from } }, { completedAt: { $gte: from } }] })
        .select('listing provider method status estimatedKg co2eAvoidedKg createdAt completedAt')
        .lean(),
      NeedRequest.find({
        $or: [{ createdAt: { $gte: from } }, { deliveredAt: { $gte: from } }, { closedAt: { $gte: from } }],
      })
        .select('reportedBy assignedTo status createdAt deliveredAt closedAt')
        .lean(),
    ]);

    const stats = computeMonthlyStats(
      { listings, reservations, disposals, needs },
      {
        timezone: env.statsTz,
        month,
        months,
        scope,
        actor: { id: String(req.user._id), role: req.user.role },
      },
    );

    res.json({ ...stats, role: req.user.role, allowedScopes: canSeeAll ? ['all', 'mine'] : ['mine'] });
  }),
);

export default router;
