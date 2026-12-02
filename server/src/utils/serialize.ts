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

// Every user object leaving the API goes through one of these, so PII cannot leak by accident.

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function toPublicUser(u: UserFields): PublicUser {
  return { id: u._id.toString(), displayName: u.displayName, role: u.role as Role };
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

export function toWarningItem(w: WarningFields): WarningItem {
  return {
    id: w._id.toString(),
    userId: w.user.toString(),
    postSnippet: w.postSnippet,
    action: w.action,
    strikesAfter: w.strikesAfter,
    createdAt: w.createdAt.toISOString(),
  };
}
