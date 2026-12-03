import type {
  AdminUserPii,
  AdminUserSummary,
  MeUser,
  PublicUser,
  Role,
  UserStatus,
  WarningItem,
} from '@bithub/shared';
import type { UserFields } from '../models/User.js';
import type { WarningFields } from '../models/Warning.js';
import type { Types } from 'mongoose';

// Every user object leaving the API goes through one of these, so PII cannot leak by accident.

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** The profile picture's version for PublicUser.avatar: changes on each upload, null if none. */
export function avatarVersion(u: { avatarRef?: string | null; avatarUpdatedAt?: Date | null }) {
  return u.avatarRef && u.avatarUpdatedAt ? u.avatarUpdatedAt.getTime().toString(36) : null;
}

export function toPublicUser(u: UserFields): PublicUser {
  return {
    id: u._id.toString(),
    displayName: u.displayName,
    role: u.role as Role,
    avatar: avatarVersion(u),
  };
}

export function toMeUser(u: UserFields): MeUser {
  return {
    ...toPublicUser(u),
    status: u.status as UserStatus,
    restrictedUntil: iso(u.restrictedUntil),
    timeoutUntil: iso(u.timeoutUntil),
  };
}

export function toAdminSummary(u: UserFields): AdminUserSummary {
  return {
    ...toMeUser(u),
    aiScore: u.aiScore ?? null,
    strikes: u.strikes ?? 0,
    hasIdCard: Boolean(u.idCardRef),
    banReason: u.banReason ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export function toAdminPii(u: UserFields): AdminUserPii {
  return {
    ...toAdminSummary(u),
    realName: u.realName,
    usn: u.usn ?? null,
    phone: u.phone,
    email: u.email,
    rejectionReason: u.rejectionReason ?? null,
  };
}

/** Accepts a Warning with `user` populated ('displayName role') or as a bare id. */
export function toWarningItem(
  w: Omit<WarningFields, 'user'> & {
    user: Types.ObjectId | { _id: Types.ObjectId; displayName: string; role: string } | null;
  },
): WarningItem {
  const u = w.user && 'displayName' in w.user ? w.user : null;
  return {
    id: w._id.toString(),
    userId: u ? u._id.toString() : (w.user?.toString() ?? ''),
    user: u ? { id: u._id.toString(), displayName: u.displayName, role: u.role as Role } : null,
    postSnippet: w.postSnippet,
    action: w.action,
    strikesAfter: w.strikesAfter,
    createdAt: w.createdAt.toISOString(),
  };
}
