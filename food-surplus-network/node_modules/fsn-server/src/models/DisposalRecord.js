import mongoose from 'mongoose';
import { DISPOSAL_METHODS, DISPOSAL_STATUSES } from '../utils/constants.js';

const disposalRecordSchema = new mongoose.Schema(
  {
    // One disposal plan per listing — the unique index makes planning idempotent.
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodListing', required: true, unique: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    providerName: { type: String, default: '' },
    listingTitle: { type: String, default: '' },
    category: { type: String, default: '' },
    condition: { type: String, default: 'good' },

    method: { type: String, enum: DISPOSAL_METHODS, required: true },
    hierarchyRank: { type: Number, default: 5 },
    reason: { type: String, default: '' },
    instructions: { type: [String], default: [] },
    estimatedKg: { type: Number, default: 0 },
    co2eAvoidedKg: { type: Number, default: 0 },

    status: { type: String, enum: DISPOSAL_STATUSES, default: 'scheduled' },
    dueAt: { type: Date, required: true },
    remindAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    overdueAt: { type: Date, default: null },
    adminAlertedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    completedByName: { type: String, default: '' },
    notes: { type: String, default: '', maxlength: 800 },

    animalFeeding: { type: mongoose.Schema.Types.ObjectId, ref: 'AnimalFeeding', default: null },
  },
  { timestamps: true },
);

disposalRecordSchema.index({ status: 1, dueAt: 1 });
disposalRecordSchema.index({ status: 1, remindAt: 1 });
disposalRecordSchema.index({ provider: 1, createdAt: -1 });
disposalRecordSchema.index({ completedAt: -1 });

export default mongoose.model('DisposalRecord', disposalRecordSchema);
