import mongoose from 'mongoose';
import { TASK_STATUSES } from '../utils/constants.js';
import { pointSchema } from './point.js';

const animalFeedingSchema = new mongoose.Schema(
  {
    // One task per disposal record.
    disposal: { type: mongoose.Schema.Types.ObjectId, ref: 'DisposalRecord', required: true, unique: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodListing', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 800 },
    location: { type: pointSchema, required: true },
    address: { type: String, default: '' },
    area: { type: String, default: '' },
    estimatedKg: { type: Number, default: 0 },
    status: { type: String, enum: TASK_STATUSES, default: 'open' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedToName: { type: String, default: '' },
    assignedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    notes: { type: String, default: '', maxlength: 600 },
    proofPhoto: { type: String, default: '' },
    pointsAwarded: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

animalFeedingSchema.index({ status: 1, createdAt: -1 });
animalFeedingSchema.index({ location: '2dsphere' });
animalFeedingSchema.index({ assignedTo: 1, status: 1 });

export default mongoose.model('AnimalFeeding', animalFeedingSchema);
