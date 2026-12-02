import type { PublicUser, Role } from '@bithub/shared';

// Maps a populated author to the only fields non-admins may see.
// A missing author (deleted account) is shown as a placeholder.
export function toPublicUser(user: unknown): PublicUser {
  if (!user || typeof user !== 'object' || !('displayName' in user)) {
    return { id: '', displayName: 'Deleted user', role: 'student' };
  }
  const u = user as { _id: unknown; displayName: string; role: Role };
  return { id: String(u._id), displayName: u.displayName, role: u.role };
}

// Use in .populate('author', PUBLIC_USER_FIELDS) so PII is never loaded.
export const PUBLIC_USER_FIELDS = 'displayName role';
