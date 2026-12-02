import mongoose from 'mongoose';

const ngoPartnershipSchema = new mongoose.Schema(
  {
    ngo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    focusArea: { type: String, default: '', trim: true, maxlength: 160 },
    coverageAreas: { type: [String], default: [] },
    capacityKgPerDay: { type: Number, default: 0, min: 0, max: 100000 },
    contactPhone: { type: String, default: '', maxlength: 20 },
    contactEmail: { type: String, default: '', maxlength: 160 },
    description: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    verified: { type: Boolean, default: false },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

ngoPartnershipSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('NgoPartnership', ngoPartnershipSchema);
