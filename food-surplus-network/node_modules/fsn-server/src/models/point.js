import mongoose from 'mongoose';

/**
 * GeoJSON point. `coordinates` is [longitude, latitude] (MongoDB order).
 * `default: undefined` is important: documents that never set a location must
 * omit the field entirely so the sparse 2dsphere index simply skips them.
 */
export const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: undefined },
  },
  { _id: false },
);

export function setPoint(doc, lat, lng) {
  doc.location = { type: 'Point', coordinates: [Number(lng), Number(lat)] };
}

export function clearPoint(doc) {
  doc.location = undefined;
}
