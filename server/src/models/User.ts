import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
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
    displayName: { type: String, required: true, trim: true, unique: true },
    role: { type: String, enum: ROLES, required: true },
    status: { type: String, enum: USER_STATUSES, default: 'pending' },
    idCardRef: { type: String, select: false },
    aiScore: { type: Number, select: false },
    strikes: { type: Number, default: 0 },
    lastStrikeAt: { type: Date },
    timeoutUntil: { type: Date },
    restrictedUntil: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ usn: 1 }, { unique: true, sparse: true });

export type UserFields = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserFields>;
export const User = model('User', userSchema);
