import { z } from 'zod';
import {
  DISPLAY_NAME_REGEX,
  PHONE_REGEX,
  ROLES,
  SELF_REGISTER_ROLES,
  USN_REGEX,
  MODERATION,
} from './constants.js';

/** Password rule for every account (sign-up and the create-admin script). */
export const passwordSchema = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters' })
  // bcrypt only uses the first 72 bytes.
  .max(72, { message: 'Password must be at most 72 characters' })
  .regex(/[A-Za-z]/, { message: 'Password must contain a letter' })
  .regex(/\d/, { message: 'Password must contain a digit' });

/**
 * Indian mobile number. Spaces, dashes and a +91 / 91 / 0 prefix are removed first, so
 * "+91 98765 43210" is stored as "9876543210". The two messages say what is actually wrong.
 */
export const phoneSchema = z
  .string()
  .transform((v) => {
    const digits = v.replace(/[\s\-().]/g, '');
    const m = /^(?:\+?91|0)(\d{10})$/.exec(digits);
    return m ? m[1]! : digits;
  })
  .refine((v) => /^\d{10}$/.test(v), {
    message: 'Enter your 10-digit mobile number',
    abort: true,
  })
  .refine((v) => PHONE_REGEX.test(v), {
    message: 'Indian mobile numbers start with 6, 7, 8 or 9',
  });

/**
 * Sign-up fields (sent as multipart/form-data together with the ID card file).
 * The e-mail domain rule depends on server config, so the server checks it separately.
 */
export const displayNameSchema = z.string().trim().regex(DISPLAY_NAME_REGEX, {
  message: 'Display name: 3-24 letters, digits, dot or underscore',
});

export const PROFILE_LIMITS = {
  BIO_MAX: 280,
  BRANCH_MAX: 60,
  SKILLS_MAX: 8,
  SKILL_MAX: 24,
  BATCH_MIN: 1990,
  BATCH_MAX: 2040,
} as const;

/** Blank text means "not set". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

/** PATCH /api/me/profile: send only the fields to change. */
export const updateProfileSchema = z.object({
  displayName: displayNameSchema.optional(),
  bio: optionalText(PROFILE_LIMITS.BIO_MAX).optional(),
  /** e.g. "Information Science". */
  branch: optionalText(PROFILE_LIMITS.BRANCH_MAX).optional(),
  /** Graduating year ("Class of 2028"), for students and alumni. */
  batch: z
    .number()
    .int()
    .min(PROFILE_LIMITS.BATCH_MIN)
    .max(PROFILE_LIMITS.BATCH_MAX)
    .nullable()
    .optional(),
  skills: z
    .array(z.string().trim().min(1).max(PROFILE_LIMITS.SKILL_MAX))
    .max(PROFILE_LIMITS.SKILLS_MAX, { message: `At most ${PROFILE_LIMITS.SKILLS_MAX} skills` })
    // Same skill twice (any case) is kept once.
    .transform((list) =>
      list.filter((s, i) => list.findIndex((o) => o.toLowerCase() === s.toLowerCase()) === i),
    )
    .optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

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
        message: 'USN must look like 1BI24ISXXX',
      }),
    phone: phoneSchema,
    email: z.string().trim().toLowerCase().pipe(z.email()),
    displayName: displayNameSchema,
    password: passwordSchema,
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
  /** Optionally confirm or correct the role while approving (e.g. grant the alumni badge). */
  role: z.enum(ROLES).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

/** POST /admin/users/:id/ban. The reason is shown to the member when they try to sign in. */
export const banSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const setRoleSchema = z.object({
  role: z.enum(ROLES),
});

export const restrictionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('lift') }),
  z.object({
    action: z.literal('extend'),
    days: z.coerce.number().int().min(1).max(MODERATION.MAX_EXTEND_DAYS),
  }),
]);
export type RestrictionInput = z.infer<typeof restrictionSchema>;

/**
 * POST /auth/register/check: is this e-mail, USN or display name already used? Asked when
 * leaving the details step, so a duplicate is caught before the ID card is uploaded.
 */
export const registerCheckSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  usn: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
  displayName: z.string().trim().min(1).max(24),
});
export type RegisterCheckInput = z.infer<typeof registerCheckSchema>;
