import { Router } from 'express';
import User from '../models/User.js';
import FoodListing from '../models/FoodListing.js';
import NeedRequest from '../models/NeedRequest.js';
import AnimalFeeding from '../models/AnimalFeeding.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validateBody, validatePatch, validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { PUBLIC_ROLES, PROVIDER_TYPES, ROLES } from '../utils/constants.js';
import { toPoint } from '../utils/geo.js';

const router = Router();

const phoneRule = {
  type: 'string',
  maxLength: 20,
  pattern: /^[0-9+\-\s()]{7,20}$/,
  message: 'Phone number has an invalid format',
};

const registerSchema = {
  name: { type: 'string', required: true, minLength: 2, maxLength: 80, label: 'Name' },
  email: { type: 'email', required: true },
  password: { type: 'string', required: true, minLength: 6, maxLength: 72, label: 'Password' },
  role: { type: 'string', enum: PUBLIC_ROLES, default: 'citizen', label: 'Role' },
  phone: { ...phoneRule, default: '' },
  organization: { type: 'string', maxLength: 120, default: '' },
  providerType: { type: 'string', enum: [...PROVIDER_TYPES, ''], default: '' },
  address: { type: 'string', maxLength: 300, default: '' },
  area: { type: 'string', maxLength: 80, default: '' },
  lat: { type: 'number', min: -90, max: 90 },
  lng: { type: 'number', min: -180, max: 180 },
  language: { type: 'string', enum: ['en', 'hi', 'kn'], default: 'en' },
};

const loginSchema = {
  email: { type: 'email', required: true },
  password: { type: 'string', required: true, minLength: 1, maxLength: 72, label: 'Password' },
};

const patchSchema = {
  name: { type: 'string', minLength: 2, maxLength: 80, label: 'Name' },
  phone: phoneRule,
  organization: { type: 'string', maxLength: 120 },
  providerType: { type: 'string', enum: [...PROVIDER_TYPES, ''] },
  address: { type: 'string', maxLength: 300 },
  area: { type: 'string', maxLength: 80 },
  language: { type: 'string', enum: ['en', 'hi', 'kn'] },
  lat: { type: 'number', min: -90, max: 90 },
  lng: { type: 'number', min: -180, max: 180 },
  clearLocation: { type: 'boolean' },
  currentPassword: { type: 'string', maxLength: 72 },
  newPassword: { type: 'string', minLength: 6, maxLength: 72, label: 'New password' },
};

router.post(
  '/register',
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, role, phone, organization, providerType, address, area, lat, lng, language } =
      req.body;

    if (await User.exists({ email })) {
      throw new AppError(409, 'An account with this email already exists. Please log in instead.', 'EMAIL_TAKEN');
    }

    const user = new User({
      name,
      email,
      passwordHash: await User.hashPassword(password),
      role,
      phone,
      organization,
      providerType: role === 'provider' ? providerType : '',
      address,
      area,
      language,
    });
    // A user may register without a location; the sparse 2dsphere index simply skips them.
    if (Number.isFinite(lat) && Number.isFinite(lng)) user.location = toPoint(lat, lng);

    await user.save();
    res.status(201).json({ token: signToken(user), user: user.toPublic() });
  }),
);

router.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await user.verifyPassword(password))) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    if (!user.isActive) {
      throw new AppError(403, 'Your account has been deactivated by an administrator.', 'ACCOUNT_DISABLED');
    }
    user.lastLoginAt = new Date();
    await user.save();
    res.json({ token: signToken(user), user: user.toPublic() });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user.toPublic() });
  }),
);

router.patch(
  '/me',
  requireAuth,
  validatePatch(patchSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    const { name, phone, organization, providerType, address, area, language, lat, lng, clearLocation, currentPassword, newPassword } =
      req.body;

    if (name !== undefined) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (organization !== undefined) user.organization = organization;
    if (providerType !== undefined) user.providerType = providerType;
    if (address !== undefined) user.address = address;
    if (area !== undefined) user.area = area;
    if (language !== undefined) user.language = language;

    const hasLat = Number.isFinite(lat);
    const hasLng = Number.isFinite(lng);
    if (hasLat !== hasLng) {
      throw new AppError(400, 'Both latitude and longitude are required to update your location.', 'VALIDATION_ERROR');
    }
    if (hasLat && hasLng) user.location = toPoint(lat, lng);

    if (newPassword) {
      if (!currentPassword || !(await user.verifyPassword(currentPassword))) {
        throw new AppError(400, 'Your current password is incorrect.', 'INVALID_PASSWORD');
      }
      user.passwordHash = await User.hashPassword(newPassword);
    }

    await user.save();

    if (clearLocation) {
      // Unset the whole GeoJSON field so the sparse 2dsphere index skips this user.
      await User.collection.updateOne({ _id: user._id }, { $unset: { location: 1 } });
    }

    const fresh = await User.findById(user._id);
    res.json({ user: fresh.toPublic() });
  }),
);

router.get(
  '/leaderboard',
  requireAuth,
  validateQuery({
    role: { type: 'string', enum: [...ROLES, 'all'], default: 'all' },
    limit: { type: 'integer', min: 1, max: 50, default: 20 },
  }),
  asyncHandler(async (req, res) => {
    const { role, limit } = req.query;
    const filter = { isActive: true, reputation: { $gt: 0 } };
    if (role && role !== 'all') filter.role = role;

    const users = await User.find(filter)
      .sort({ reputation: -1, createdAt: 1 })
      .limit(limit)
      .select('name role organization area reputation')
      .lean();

    const leaderboard = await Promise.all(
      users.map(async (u, index) => {
        const [pickups, deliveries, feedings, posts] = await Promise.all([
          FoodListing.countDocuments({ claimedBy: u._id, status: 'collected' }),
          NeedRequest.countDocuments({ assignedTo: u._id, status: 'delivered' }),
          AnimalFeeding.countDocuments({ assignedTo: u._id, status: 'completed' }),
          FoodListing.countDocuments({ provider: u._id }),
        ]);
        return {
          rank: index + 1,
          id: String(u._id),
          name: u.name,
          role: u.role,
          organization: u.organization,
          area: u.area,
          reputation: u.reputation,
          pickups,
          deliveries,
          feedings,
          posts,
        };
      }),
    );

    res.json({ leaderboard });
  }),
);

export default router;
