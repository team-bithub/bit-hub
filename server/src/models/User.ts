import { Schema, model, type InferSchemaType, type HydratedDocument, type Types } from 'mongoose';
import { ROLES, USER_STATUSES } from '@bithub/shared';

// Owned by Part A. PII fields (realName, usn, phone, email, idCardRef) are select:false,
// so they are never loaded unless a query asks for them explicitly (admin routes only).
const userSchema = new Schema(
  {
    realName: { type: String, required: true, trim: true, select: false },
    // Required for students and alumni only (enforced at sign-up).
    usn: { type: String, trim: true, uppercase: true, select: false },
    phone: { type: String, required: true, trim: true, select: false },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true, select: false },
    passwordHash: { type: String, required: true, select: false },
    // Unique regardless of case: see the collation index below.
    displayName: { type: String, required: true, trim: true },
    role: { type: String, enum: ROLES, required: true },
    status: { type: String, enum: USER_STATUSES, default: 'pending' },
    // GridFS file id of the ID card image (services/idCardStore.ts).
    idCardRef: { type: String, select: false },
    // AI-likelihood % of the ID card; null when the check could not run (the admin decides).
    aiScore: { type: Number, default: null, select: false },
    rejectionReason: { type: String, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    strikes: { type: Number, default: 0 },
    lastStrikeAt: { type: Date },
    timeoutUntil: { type: Date },
    restrictedUntil: { type: Date },
  },
  { timestamps: true },
);

// Case-insensitive collation: "Atul_K" and "atul_k" count as the same display name.
export const DISPLAY_NAME_COLLATION = { locale: 'en', strength: 2 } as const;
userSchema.index({ displayName: 1 }, { unique: true, collation: DISPLAY_NAME_COLLATION });
userSchema.index({ usn: 1 }, { unique: true, sparse: true });
userSchema.index({ status: 1, createdAt: 1 });

export type UserFields = InferSchemaType<typeof userSchema> & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};
export type UserDoc = HydratedDocument<UserFields>;
export const User = model('User', userSchema);

// Pass to .select() on admin routes that need the private fields.
export const PII_FIELDS = '+realName +usn +phone +email +idCardRef +aiScore';
