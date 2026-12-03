import { AUDIENCE_TAGS, type AudienceTag, type Role } from './constants.js';

// Which boards each role may read and answer in. Shared so the server enforces, and the client
// shows, the same rules.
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

/** Boards this role may read (and answer in). */
export function visibleTags(role: Role): readonly AudienceTag[] {
  return VISIBLE[role];
}

/** Boards this role may start a thread on. */
export function postableTags(role: Role): readonly AudienceTag[] {
  return POSTABLE[role];
}

/** May this role read (and answer) threads on this board? */
export function canAccess(role: Role, tag: AudienceTag): boolean {
  return VISIBLE[role].includes(tag);
}

/** May this role start a new thread on this board? */
export function canPostThread(role: Role, tag: AudienceTag): boolean {
  return POSTABLE[role].includes(tag);
}

/** Display names for the boards. */
export const BOARD_LABELS: Record<AudienceTag, string> = {
  all: 'Everyone',
  students: 'Students',
  teachers: 'Teachers',
};

interface Actor {
  id: string;
  role: Role;
}

/**
 * May this user delete this question? Admins always. The author only while it has no answers,
 * so other members' answers never disappear with it.
 */
export function canDeleteThread(
  user: Actor,
  thread: { authorId: string; answerCount: number },
): boolean {
  if (user.role === 'admin') return true;
  return thread.authorId === user.id && thread.answerCount === 0;
}

/** May this user delete this answer? Admins always; the author any time. */
export function canDeleteAnswer(user: Actor, answer: { authorId: string }): boolean {
  return user.role === 'admin' || answer.authorId === user.id;
}
