import { AUDIENCE_TAGS, type AudienceTag, type Role } from '@bithub/shared';

// Which boards each role may read and answer in.
// Students-only threads: students, alumni (to help juniors with placements, Phase I slide 3) and
// admins. Teachers-only threads: teachers and admins.
const VISIBLE: Record<Role, readonly AudienceTag[]> = {
  admin: AUDIENCE_TAGS,
  student: ['all', 'students'],
  teacher: ['all', 'teachers'],
  alumni: ['all', 'students'],
};

// Which boards each role may start a new thread on. Alumni answer on the students board but
// do not open threads there, so it stays the students' own space.
const POSTABLE: Record<Role, readonly AudienceTag[]> = {
  admin: AUDIENCE_TAGS,
  student: ['all', 'students'],
  teacher: ['all', 'teachers'],
  alumni: ['all'],
};

export function visibleTags(role: Role): readonly AudienceTag[] {
  return VISIBLE[role];
}

/** May this role read (and answer) threads on this board? */
export function canAccess(role: Role, tag: AudienceTag): boolean {
  return VISIBLE[role].includes(tag);
}

/** May this role start a new thread on this board? */
export function canPostThread(role: Role, tag: AudienceTag): boolean {
  return POSTABLE[role].includes(tag);
}
