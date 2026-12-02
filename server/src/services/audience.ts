import { AUDIENCE_TAGS, type AudienceTag, type Role } from '@bithub/shared';

// Which thread tags each role may read and post in.
// Students-only threads: students and admins. Teachers-only threads: teachers and admins.
const VISIBLE: Record<Role, readonly AudienceTag[]> = {
  admin: AUDIENCE_TAGS,
  student: ['all', 'students'],
  teacher: ['all', 'teachers'],
  alumni: ['all'],
};

export function visibleTags(role: Role): readonly AudienceTag[] {
  return VISIBLE[role];
}

export function canAccess(role: Role, tag: AudienceTag): boolean {
  return VISIBLE[role].includes(tag);
}
