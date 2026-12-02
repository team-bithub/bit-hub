import type {
  AdminUserPii,
  AdminUserSummary,
  MeUser,
  Role,
  UserStatus,
  WarningItem,
} from '@bithub/shared';
import type { UserFields } from '../models/User';
import type { WarningFields } from '../models/Warning';

// Owned by Part A. Every user object Part A sends goes through one of these, so PII only
// ever leaves through toAdminPii (admin routes). Non-admin views use lib/publicUser.ts.

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function toMeUser(u: UserFields): MeUser {
  return {
    id: String(u._id),
    displayName: u.displayName,
    role: u.role as Role,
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

// Needs a document loaded with .select(PII_FIELDS).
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
    id: String(w._id),
    userId: String(w.user),
    postSnippet: w.postSnippet,
    action: w.action,
    strikesAfter: w.strikesAfter ?? null,
    createdAt: w.createdAt.toISOString(),
  };
}
