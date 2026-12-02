import mongoose from 'mongoose';
import { RESERVATION_STATUSES } from '../utils/constants.js';

const reservationSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodListing', required: true },
    // Denormalised so provider-scoped statistics never need a join.
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipientName: { type: String, default: '' },
    recipientPhone: { type: String, default: '' },
    portions: { type: Number, required: true, min: 1, max: 100 },
    code: { type: String, required: true },
    status: { type: String, enum: RESERVATION_STATUSES, default: 'active' },
    pickupBy: { type: Date, required: true },
    // Portion weight captured at reservation time so statistics stay correct if a listing is edited.
    portionKg: { type: Number, default: 0 },
    collectedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    expiredAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// A recipient can hold only one active reservation per listing (enforced by the DB, not only in code).
reservationSchema.index(
  { listing: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);
reservationSchema.index({ recipient: 1, status: 1, createdAt: -1 });
reservationSchema.index({ listing: 1, status: 1 });
reservationSchema.index({ status: 1, pickupBy: 1 });
reservationSchema.index({ createdAt: -1 });

export default mongoose.model('Reservation', reservationSchema);
