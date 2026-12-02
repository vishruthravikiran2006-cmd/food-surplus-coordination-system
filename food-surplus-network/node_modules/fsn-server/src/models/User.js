import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES, PROVIDER_TYPES } from '../utils/constants.js';
import { fromPoint } from '../utils/geo.js';
import { pointSchema } from './point.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'citizen', index: true },
    phone: { type: String, default: '', trim: true, maxlength: 20 },
    organization: { type: String, default: '', trim: true, maxlength: 120 },
    providerType: { type: String, enum: [...PROVIDER_TYPES, ''], default: '' },
    address: { type: String, default: '', trim: true, maxlength: 300 },
    area: { type: String, default: '', trim: true, maxlength: 80 },
    // Optional: a user may register without a location.
    location: { type: pointSchema, default: undefined },
    language: { type: String, enum: ['en', 'hi', 'kn'], default: 'en' },
    reputation: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Sparse 2dsphere index: users without a location are not indexed and never break it.
userSchema.index({ location: '2dsphere' }, { sparse: true });
userSchema.index({ role: 1, reputation: -1 });

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
};

userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    role: this.role,
    phone: this.phone,
    organization: this.organization,
    providerType: this.providerType,
    address: this.address,
    area: this.area,
    location: fromPoint(this.location),
    language: this.language,
    reputation: this.reputation,
    isActive: this.isActive,
    createdAt: this.createdAt,
  };
};

userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model('User', userSchema);
