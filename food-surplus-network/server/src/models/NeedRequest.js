import mongoose from 'mongoose';
import { NEED_STATUSES, URGENCY_LEVELS } from '../utils/constants.js';
import { pointSchema } from './point.js';

const needRequestSchema = new mongoose.Schema(
  {
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reporterName: { type: String, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1200 },
    peopleCount: { type: Number, required: true, min: 1, max: 10000 },
    // Blurred, metadata-stripped photo (stored as a data URL).
    photo: { type: String, default: '' },

    location: { type: pointSchema, required: true },
    address: { type: String, default: '', maxlength: 300 },
    area: { type: String, default: '', maxlength: 80 },

    urgency: { type: String, enum: URGENCY_LEVELS, default: 'normal' },
    urgencyReason: { type: String, default: '' },
    genuineness: {
      score: { type: Number, default: 70, min: 0, max: 100 },
      verdict: { type: String, enum: ['likely_genuine', 'needs_review', 'likely_fake'], default: 'likely_genuine' },
      reasons: { type: [String], default: [] },
      source: { type: String, enum: ['ai', 'rules'], default: 'rules' },
    },

    status: { type: String, enum: NEED_STATUSES, default: 'open' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedToName: { type: String, default: '' },
    assignedAt: { type: Date, default: null },

    deliveredAt: { type: Date, default: null },
    proofPhoto: { type: String, default: '' },
    proofDistanceMeters: { type: Number, default: null },
    deliveryNotes: { type: String, default: '', maxlength: 500 },
    pointsAwarded: { type: Number, default: 0 },

    flagged: {
      is: { type: Boolean, default: false },
      reason: { type: String, default: '' },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      byName: { type: String, default: '' },
      at: { type: Date, default: null },
    },
    adminReview: {
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      at: { type: Date, default: null },
      action: { type: String, enum: ['', 'approved', 'rejected'], default: '' },
      note: { type: String, default: '' },
    },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

needRequestSchema.index({ location: '2dsphere' });
needRequestSchema.index({ status: 1, createdAt: -1 });
needRequestSchema.index({ reportedBy: 1, createdAt: -1 });
needRequestSchema.index({ assignedTo: 1, status: 1 });
needRequestSchema.index({ 'flagged.is': 1, status: 1 });
needRequestSchema.index({ urgency: 1, status: 1 });

export default mongoose.model('NeedRequest', needRequestSchema);
