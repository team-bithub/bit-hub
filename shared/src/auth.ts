// Part A: identity, admin and safety. Types, limits and sign-up validation shared by server and client.
import { z } from 'zod';
// Type-only import: index.ts re-exports this file, so a runtime import would be circular.
import type { PublicUser, Role, UserStatus } from './index';

// Same list as ROLES in index.ts; `satisfies` keeps the two in step at compile time.
const ALL_ROLES = ['student', 'teacher', 'alumni', 'admin'] as const satisfies readonly Role[];

export const SELF_REGISTER_ROLES = ['student', 'teacher', 'alumni'] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const MODERATION = {
  // First offence: post blocked + 1-minute timeout.
  timeoutMs: MINUTE,
  // Repeat offence: 1-day restriction from asking or answering.
  restrictionMs: DAY,
  // Strikes reset to 0 after this long with no offence.
  strikeResetMs: 30 * DAY,
  // Longest single extension an admin can apply.
  maxExtendDays: 365,
} as const;

// ID cards scored above this AI-likelihood (%) are rejected at sign-up.
export const AI_REJECT_THRESHOLD = 90;

export const ID_CARD = {
  maxBytes: 5 * 1024 * 1024,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  // Multipart field name the sign-up form must use.
  field: 'idCard',
} as const;

export const DEFAULT_STUDENT_EMAIL_DOMAIN = 'bit-bangalore.edu.in';

// BIT USN, e.g. 1BI24IS027.
export const USN_REGEX = /^1BI\d{2}[A-Z]{2}\d{3}$/;
// Indian mobile number, 10 digits.
export const PHONE_REGEX = /^[6-9]\d{9}$/;
// Public display name: 3-24 letters, digits, dot or underscore.
export const DISPLAY_NAME_REGEX = /^[A-Za-z0-9_.]{3,24}$/;

const password = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters' })
  // bcrypt only uses the first 72 bytes.
  .max(72, { message: 'Password must be at most 72 characters' })
  .regex(/[A-Za-z]/, { message: 'Password must contain a letter' })
  .regex(/\d/, { message: 'Password must contain a digit' });

// Sign-up fields, sent as multipart/form-data with the ID card file. The e-mail domain rule
// depends on server config, so the server checks it separately.
export const registerSchema = z
  .object({
    role: z.enum(SELF_REGISTER_ROLES),
    realName: z.string().trim().min(2).max(80),
    usn: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => (v === '' ? undefined : v))
      .refine((v) => v === undefined || USN_REGEX.test(v), {
        message: 'USN must look like 1BI24IS027',
      }),
    phone: z.string().trim().regex(PHONE_REGEX, { message: 'Enter a 10-digit mobile number' }),
    email: z.string().trim().toLowerCase().pipe(z.email()),
    displayName: z.string().trim().regex(DISPLAY_NAME_REGEX, {
      message: 'Display name: 3-24 letters, digits, dot or underscore',
    }),
    password,
  })
  .superRefine((val, ctx) => {
    if ((val.role === 'student' || val.role === 'alumni') && !val.usn) {
      ctx.addIssue({ code: 'custom', path: ['usn'], message: 'USN is required' });
    }
  })
  // Teachers have no USN; drop anything sent.
  .transform((val) => (val.role === 'teacher' ? { ...val, usn: undefined } : val));
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const approveSchema = z.object({
  // Optionally confirm or correct the role while approving (e.g. grant the alumni badge).
  role: z.enum(ALL_ROLES).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const setRoleSchema = z.object({
  role: z.enum(ALL_ROLES),
});

export const restrictionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('lift') }),
  z.object({
    action: z.literal('extend'),
    days: z.coerce.number().int().min(1).max(MODERATION.maxExtendDays),
  }),
]);
export type RestrictionInput = z.infer<typeof restrictionSchema>;

// The signed-in user's own view of themselves (still no PII).
export interface MeUser extends PublicUser {
  status: UserStatus;
  // ISO date; set while restricted from asking or answering.
  restrictedUntil: string | null;
  // ISO date; set during a short timeout.
  timeoutUntil: string | null;
}

export interface AuthResponse {
  token: string;
  user: MeUser;
}

export interface RegisterResponse {
  user: MeUser;
  message: string;
}

// Admin list row: moderation state, but no PII.
export interface AdminUserSummary extends MeUser {
  aiScore: number | null;
  strikes: number;
  hasIdCard: boolean;
  createdAt: string;
}

// Full record, only from GET /api/admin/users/:id/pii.
export interface AdminUserPii extends AdminUserSummary {
  realName: string;
  usn: string | null;
  phone: string;
  email: string;
  rejectionReason: string | null;
}

export interface WarningItem {
  id: string;
  userId: string;
  postSnippet: string;
  action: 'block' | 'timeout' | 'restrict';
  strikesAfter: number | null;
  createdAt: string;
}

// Machine-readable reason in `details.code` on Part A errors, so the client can branch on it.
export type AuthErrorCode =
  | 'ACCOUNT_PENDING'
  | 'ACCOUNT_REJECTED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_RULE'
  | 'ID_CARD_INVALID'
  | 'AI_GENERATED_ID'
  | 'DUPLICATE'
  | 'TIMEOUT'
  | 'RESTRICTED'
  | 'RATE_LIMITED';
