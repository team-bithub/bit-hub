import { Schema, model, type HydratedDocument, type InferSchemaType, type Types } from 'mongoose';
import { ROLES, USER_STATUSES } from '@bithub/shared';

const userSchema = new Schema(
  {
    // --- PII: only ever returned by admin routes ---
    realName: { type: String, required: true, trim: true },
    usn: { type: String, uppercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    idCardRef: { type: String },
    idCardMime: { type: String },

    // --- Profile ---
    /** Profile picture in the "avatars" GridFS bucket; absent shows initials. */
    avatarRef: { type: String },
    avatarUpdatedAt: { type: Date },
    bio: { type: String, default: null, trim: true, maxlength: 280 },
    branch: { type: String, default: null, trim: true, maxlength: 60 },
    batch: { type: Number, default: null },
    skills: { type: [String], default: [] },

    // --- Public identity ---
    displayName: { type: String, required: true, trim: true },
    /** Lower-cased copy so display names are unique regardless of case. */
    displayNameLower: { type: String, required: true, unique: true },
    role: { type: String, enum: ROLES, required: true },

    // --- Verification ---
    status: { type: String, enum: USER_STATUSES, default: 'pending', required: true },
    /** AI-likelihood % of the ID card; null if the check could not run (left to the admin). */
    aiScore: { type: Number, default: null },
    rejectionReason: { type: String, default: null },
    banReason: { type: String, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },

    // --- Moderation ---
    strikes: { type: Number, default: 0, min: 0 },
    lastStrikeAt: { type: Date, default: null },
    timeoutUntil: { type: Date, default: null },
    restrictedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

// USN is optional (teachers have none) but unique when present.
userSchema.index(
  { usn: 1 },
  { unique: true, partialFilterExpression: { usn: { $type: 'string' } } },
);
userSchema.index({ status: 1, createdAt: 1 });

export type UserFields = InferSchemaType<typeof userSchema> & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};
export type UserDoc = HydratedDocument<UserFields>;

export const User = model<UserFields>('User', userSchema);
