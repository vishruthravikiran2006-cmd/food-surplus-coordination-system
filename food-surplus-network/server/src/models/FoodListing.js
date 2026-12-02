import mongoose from 'mongoose';
import {
  FOOD_CATEGORIES,
  DIETS,
  FOOD_CONDITIONS,
  PACKAGING_TYPES,
  LISTING_STATUSES,
  TIMELINE_TYPES,
} from '../utils/constants.js';
import { pointSchema } from './point.js';

const timelineEventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: TIMELINE_TYPES, required: true },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String, default: '' },
    note: { type: String, default: '' },
  },
  { _id: false },
);

const trackPointSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const trackingSchema = new mongoose.Schema(
  {
    last: {
      type: new mongoose.Schema(
        {
          lat: { type: Number, default: null },
          lng: { type: Number, default: null },
          accuracy: { type: Number, default: null },
          speed: { type: Number, default: null },
          at: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    history: { type: [trackPointSchema], default: [] },
    startedAt: { type: Date, default: null },
    updates: { type: Number, default: 0 },
  },
  { _id: false },
);

const foodListingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    category: { type: String, enum: FOOD_CATEGORIES, required: true },
    diet: { type: String, enum: DIETS, default: 'veg' },
    condition: { type: String, enum: FOOD_CONDITIONS, default: 'fresh' },
    packaging: { type: String, enum: PACKAGING_TYPES, default: 'loose' },

    quantityKg: { type: Number, required: true, min: 0.1, max: 5000 },
    servings: { type: Number, required: true, min: 1, max: 10000 },
    reservedServings: { type: Number, default: 0, min: 0 },

    photo: { type: String, required: true },

    preparedAt: { type: Date, required: true },
    safeForHours: { type: Number, required: true, min: 0.5, max: 72 },
    expiresAt: { type: Date, required: true },
    // Half-way point of the safe-to-eat window (escalation trigger).
    escalateAt: { type: Date, required: true },

    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    providerName: { type: String, default: '' },
    providerOrg: { type: String, default: '' },
    providerType: { type: String, default: '' },

    location: { type: pointSchema, required: true },
    address: { type: String, default: '', maxlength: 300 },
    area: { type: String, default: '', maxlength: 80 },

    status: { type: String, enum: LISTING_STATUSES, default: 'available' },

    alertRadiusKm: { type: Number, default: 5 },
    escalatedAt: { type: Date, default: null },
    lastCallAt: { type: Date, default: null },

    claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    claimedByName: { type: String, default: '' },
    claimedByRole: { type: String, default: '' },
    claimedAt: { type: Date, default: null },
    claimDeadline: { type: Date, default: null },
    claimServings: { type: Number, default: 0 },
    firstClaimedAt: { type: Date, default: null },
    releasedCount: { type: Number, default: 0 },

    collectedAt: { type: Date, default: null },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rescuedKg: { type: Number, default: 0 },

    expiredAt: { type: Date, default: null },
    disposedAt: { type: Date, default: null },
    disposal: { type: mongoose.Schema.Types.ObjectId, ref: 'DisposalRecord', default: null },

    tracking: { type: trackingSchema, default: () => ({}) },
    timeline: { type: [timelineEventSchema], default: [] },
  },
  { timestamps: true },
);

foodListingSchema.index({ location: '2dsphere' });
foodListingSchema.index({ status: 1, expiresAt: 1 });
foodListingSchema.index({ status: 1, escalateAt: 1, escalatedAt: 1 });
foodListingSchema.index({ status: 1, claimDeadline: 1 });
foodListingSchema.index({ provider: 1, createdAt: -1 });
foodListingSchema.index({ claimedBy: 1, status: 1 });
foodListingSchema.index({ createdAt: -1 });

export function timelineEvent(type, { by = null, byName = '', note = '', at = new Date() } = {}) {
  return { type, at, by, byName, note };
}

export default mongoose.model('FoodListing', foodListingSchema);
