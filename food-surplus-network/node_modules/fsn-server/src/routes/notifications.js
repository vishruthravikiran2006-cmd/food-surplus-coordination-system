import { Router } from 'express';
import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  validateQuery({ limit: { type: 'integer', min: 1, max: 100, default: 40 } }),
  asyncHandler(async (req, res) => {
    const [notifications, unread] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(req.query.limit).lean(),
      Notification.countDocuments({ user: req.user._id, read: false }),
    ]);
    res.json({
      notifications: notifications.map((n) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        message: n.message,
        link: n.link,
        read: n.read,
        createdAt: n.createdAt,
      })),
      unread,
    });
  }),
);

router.get(
  '/unread-count',
  requireAuth,
  asyncHandler(async (req, res) => {
    const unread = await Notification.countDocuments({ user: req.user._id, read: false });
    res.json({ unread });
  }),
);

router.post(
  '/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true, readAt: new Date() } },
    );
    res.json({ updated: result.modifiedCount, unread: 0 });
  }),
);

router.post(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(400, 'Invalid notification id.', 'INVALID_ID');
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { read: true, readAt: new Date() } },
      { new: true },
    );
    if (!notification) throw new AppError(404, 'Notification not found.', 'NOT_FOUND');
    const unread = await Notification.countDocuments({ user: req.user._id, read: false });
    res.json({ id: String(notification._id), read: true, unread });
  }),
);

export default router;
