import bcrypt from 'bcryptjs';
import type { Role, UserStatus } from '@bithub/shared';
import type { Env } from '../config/env.js';
import { User } from '../models/User.js';

export interface DemoUser {
  displayName: string;
  realName: string;
  role: Role;
  status: UserStatus;
  email: string;
  usn?: string;
  phone: string;
}

/** One account per role, plus a pending student for the approval queue. */
export function demoUsers(
  env: Pick<Env, 'STUDENT_EMAIL_DOMAIN' | 'STAFF_EMAIL_DOMAIN'>,
): DemoUser[] {
  const student = env.STUDENT_EMAIL_DOMAIN;
  const staff = env.STAFF_EMAIL_DOMAIN;
  return [
    {
      displayName: 'admin',
      realName: 'Seed Admin',
      role: 'admin',
      status: 'active',
      email: `admin@${staff}`,
      phone: '9000000001',
    },
    {
      displayName: 'student_demo',
      realName: 'Seed Student',
      role: 'student',
      status: 'active',
      usn: '1BI24IS901',
      email: `1bi24is901@${student}`,
      phone: '9000000002',
    },
    {
      displayName: 'teacher_demo',
      realName: 'Seed Teacher',
      role: 'teacher',
      status: 'active',
      email: `teacher.demo@${staff}`,
      phone: '9000000003',
    },
    {
      displayName: 'alumni_demo',
      realName: 'Seed Alumni',
      role: 'alumni',
      status: 'active',
      usn: '1BI18IS902',
      email: 'alumni.demo@example.com',
      phone: '9000000004',
    },
    {
      displayName: 'pending_demo',
      realName: 'Seed Pending Student',
      role: 'student',
      status: 'pending',
      usn: '1BI24IS903',
      email: `1bi24is903@${student}`,
      phone: '9000000005',
    },
  ];
}

/**
 * Creates the demo accounts, or resets them to a clean state if they exist (same password,
 * no strikes or restrictions). Refuses to run in production.
 */
export async function seedDemoUsers(
  env: Pick<Env, 'NODE_ENV' | 'STUDENT_EMAIL_DOMAIN' | 'STAFF_EMAIL_DOMAIN'>,
  password: string,
): Promise<DemoUser[]> {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed demo users in production');
  const passwordHash = await bcrypt.hash(password, 12);
  const users = demoUsers(env);
  for (const u of users) {
    await User.findOneAndUpdate(
      { email: u.email },
      {
        $set: {
          ...u,
          passwordHash,
          displayNameLower: u.displayName.toLowerCase(),
          aiScore: null,
          strikes: 0,
          lastStrikeAt: null,
          timeoutUntil: null,
          restrictedUntil: null,
        },
      },
      { upsert: true, runValidators: true },
    );
  }
  return users;
}

export function printDemoUsers(users: DemoUser[], password: string): void {
  console.log(`Demo accounts (password for all: ${password})`);
  for (const u of users) {
    console.log(`  ${u.role.padEnd(8)} ${u.status.padEnd(8)} ${u.email}`);
  }
}
