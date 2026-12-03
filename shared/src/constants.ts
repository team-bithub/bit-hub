/** Roles a user can hold. `admin` can only be granted by another admin or the seed script. */
export const ROLES = ['student', 'teacher', 'alumni', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Roles a person may pick on the sign-up form. */
export const SELF_REGISTER_ROLES = ['student', 'teacher', 'alumni'] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

/** `banned`: an admin blocked the account; it can't sign in until unbanned. */
export const USER_STATUSES = ['pending', 'active', 'rejected', 'banned'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Audience tag on a thread (Part B enforces reads/writes). */
export const AUDIENCE_TAGS = ['all', 'students', 'teachers'] as const;
export type AudienceTag = (typeof AUDIENCE_TAGS)[number];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const MODERATION = {
  /** First offence: post blocked + 1-minute timeout. */
  TIMEOUT_MS: MINUTE,
  /** Repeat offence: 1-day restriction from asking or answering. */
  RESTRICTION_MS: DAY,
  /** Strikes reset to 0 after this long with no offence. */
  STRIKE_RESET_MS: 30 * DAY,
  /** Longest single extension an admin can apply. */
  MAX_EXTEND_DAYS: 365,
} as const;

/** ID cards scored above this AI-likelihood (%) are rejected at sign-up. */
export const AI_REJECT_THRESHOLD = 90;

export const ID_CARD = {
  /** Vercel Functions refuse request bodies over 4.5 MB, so the photo stays under that. */
  MAX_BYTES: 4 * 1024 * 1024,
  MAX_MB: 4,
  MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'] as const,
  /** Multipart field name the client must use. */
  FIELD: 'idCard',
} as const;

export const DEFAULT_STUDENT_EMAIL_DOMAIN = 'bit-bangalore.edu.in';

/** BIT USN, e.g. 1BI24ISXXX. */
export const USN_REGEX = /^1BI\d{2}[A-Z]{2}\d{3}$/;
/** Indian mobile number, 10 digits. */
export const PHONE_REGEX = /^[6-9]\d{9}$/;
/** Public display name: 3-24 letters, digits, dot or underscore. */
/** Profile pictures. The browser shrinks them to AVATAR.SIZE px before upload. */
export const AVATAR = {
  MAX_BYTES: 2 * 1024 * 1024,
  MAX_MB: 2,
  SIZE: 256,
  MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  FIELD: 'avatar',
} as const;

export const DISPLAY_NAME_REGEX = /^[A-Za-z0-9_.]{3,24}$/;
