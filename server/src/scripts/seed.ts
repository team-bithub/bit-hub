/**
 * Creates one test account per role, plus a pending one for the approval queue.
 * Safe to re-run: existing seed accounts are reset. Refuses to run in production.
 *
 *   npm run seed            (from the repo root)
 */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import type { Role, UserStatus } from '@bithub/shared';
import { loadEnv } from '../config/env.js';
import { User } from '../models/User.js';

interface SeedUser {
  displayName: string;
  realName: string;
  role: Role;
  status: UserStatus;
  email: (env: ReturnType<typeof loadEnv>) => string;
  usn?: string;
  phone: string;
}

const SEED_USERS: SeedUser[] = [
  {
    displayName: 'admin',
    realName: 'Seed Admin',
    role: 'admin',
    status: 'active',
    email: (e) => `admin@${e.STAFF_EMAIL_DOMAIN}`,
    phone: '9000000001',
  },
  {
    displayName: 'student_demo',
    realName: 'Seed Student',
    role: 'student',
    status: 'active',
    usn: '1BI24IS901',
    email: (e) => `1bi24is901@${e.STUDENT_EMAIL_DOMAIN}`,
    phone: '9000000002',
  },
  {
    displayName: 'teacher_demo',
    realName: 'Seed Teacher',
    role: 'teacher',
    status: 'active',
    email: (e) => `teacher.demo@${e.STAFF_EMAIL_DOMAIN}`,
    phone: '9000000003',
  },
  {
    displayName: 'alumni_demo',
    realName: 'Seed Alumni',
    role: 'alumni',
    status: 'active',
    usn: '1BI18IS902',
    email: () => 'alumni.demo@example.com',
    phone: '9000000004',
  },
  {
    displayName: 'pending_demo',
    realName: 'Seed Pending Student',
    role: 'student',
    status: 'pending',
    usn: '1BI24IS903',
    email: (e) => `1bi24is903@${e.STUDENT_EMAIL_DOMAIN}`,
    phone: '9000000005',
  },
];

async function main() {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');
  const password = process.env.SEED_PASSWORD || 'Password123';

  await mongoose.connect(env.MONGODB_URI);
  const passwordHash = await bcrypt.hash(password, 12);

  console.log('Seed accounts (password for all: %s)', password);
  for (const s of SEED_USERS) {
    const email = s.email(env);
    await User.findOneAndUpdate(
      { email },
      {
        $set: {
          realName: s.realName,
          usn: s.usn,
          phone: s.phone,
          email,
          passwordHash,
          displayName: s.displayName,
          displayNameLower: s.displayName.toLowerCase(),
          role: s.role,
          status: s.status,
          aiScore: null,
          strikes: 0,
          lastStrikeAt: null,
          timeoutUntil: null,
          restrictedUntil: null,
        },
      },
      { upsert: true, runValidators: true },
    );
    console.log(`  ${s.role.padEnd(8)} ${s.status.padEnd(8)} ${email}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await mongoose.disconnect();
  process.exit(1);
});
