import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { toPoint } from '../utils/geo.js';

async function safe(label, fn) {
  try {
    return await fn();
  } catch (err) {
    // A failed notification must never break the user-facing request.
    console.error(`[notify] ${label} failed: ${err.message}`);
    return null;
  }
}

export function notify(userId, payload) {
  if (!userId) return null;
  return safe('create', () => Notification.create({ user: userId, ...payload }));
}

export function notifyMany(userIds, payload) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
  if (!ids.length) return null;
  return safe('insertMany', () =>
    Notification.insertMany(ids.map((id) => ({ user: id, ...payload })), { ordered: false }),
  );
}

export async function notifyRoles(roles, payload, { exclude } = {}) {
  const users = await User.find({ role: { $in: roles }, isActive: true }).select('_id').lean();
  const ids = users.map((u) => u._id).filter((id) => String(id) !== String(exclude));
  return notifyMany(ids, payload);
}

export async function notifyNearby({ lat, lng, radiusKm, roles, payload, exclude }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const users = await User.find({
    role: { $in: roles },
    isActive: true,
    location: { $near: { $geometry: toPoint(lat, lng), $maxDistance: radiusKm * 1000 } },
  })
    .select('_id')
    .limit(500)
    .lean();
  const ids = users.map((u) => u._id).filter((id) => String(id) !== String(exclude));
  return notifyMany(ids, payload);
}

export function notifyAdmins(payload) {
  return notifyRoles(['admin'], payload);
}
