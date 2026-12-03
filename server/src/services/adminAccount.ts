import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { DISPLAY_NAME_REGEX, PHONE_REGEX, passwordSchema } from '@bithub/shared';
import { User } from '../models/User.js';

/** Details for an admin account created from the command line (npm run create-admin). */
export const adminAccountSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  realName: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(PHONE_REGEX, { message: 'Enter a 10-digit mobile number' }),
  displayName: z.string().trim().regex(DISPLAY_NAME_REGEX, {
    message: 'Display name: 3-24 letters, digits, dot or underscore',
  }),
  password: passwordSchema,
});
export type AdminAccountInput = z.infer<typeof adminAccountSchema>;

/**
 * Creates an active admin, or promotes the existing account with that e-mail to an active admin
 * and sets its password. This is how the first admin exists in production: sign-ups need an
 * admin to approve them, and the demo seed refuses to run there.
 */
export async function upsertAdmin(input: AdminAccountInput): Promise<{ created: boolean }> {
  const data = adminAccountSchema.parse(input);
  const passwordHash = await bcrypt.hash(data.password, 12);
  const existing = await User.findOne({ email: data.email });

  const taken = await User.findOne({
    displayNameLower: data.displayName.toLowerCase(),
    email: { $ne: data.email },
  });
  if (taken) throw new Error(`The display name "${data.displayName}" is already taken`);

  if (existing) {
    existing.set({
      role: 'admin',
      status: 'active',
      passwordHash,
      timeoutUntil: null,
      restrictedUntil: null,
    });
    await existing.save();
    return { created: false };
  }
  await User.create({
    realName: data.realName,
    phone: data.phone,
    email: data.email,
    passwordHash,
    displayName: data.displayName,
    displayNameLower: data.displayName.toLowerCase(),
    role: 'admin',
    status: 'active',
  });
  return { created: true };
}

/**
 * Asks for a new password twice (for `npm run create-admin`). A weak password, or a confirmation
 * that differs, is explained and asked for again; after `tries` failed rounds it gives up, so a
 * mistyped password is never saved.
 */
export async function askNewPassword(
  ask: (question: string) => Promise<string>,
  say: (message: string) => void,
  tries = 3,
): Promise<string> {
  for (let round = 1; round <= tries; round += 1) {
    const password = await ask('Password (hidden): ');
    const strength = passwordSchema.safeParse(password);
    if (!strength.success) {
      say(strength.error.issues[0]?.message ?? 'That password is too weak.');
      continue;
    }
    if ((await ask('Confirm password (hidden): ')) === password) return password;
    say("The passwords don't match. Type them again.");
  }
  throw new Error(`No matching password after ${tries} tries; nothing was changed.`);
}
