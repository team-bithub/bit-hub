import bcrypt from 'bcryptjs';
import type { Role, UserStatus } from '@bithub/shared';
import { env } from '../config/env';
import { User } from '../models/User';

// One account per role plus a pending one for the approval queue. Used by `npm run seed` and,
// automatically, by the in-memory development database (otherwise nobody could sign in to approve).

export const DEMO_PASSWORD = process.env.SEED_PASSWORD || 'Password123';

interface DemoUser {
  displayName: string;
  realName: string;
  role: Role;
  status: UserStatus;
  email: string;
  usn?: string;
  phone: string;
}

function demoUsers(): DemoUser[] {
  const student = env.STUDENT_EMAIL_DOMAIN;
  const staff = env.STAFF_EMAIL_DOMAIN;
  return [
    { displayName: 'admin', realName: 'Demo Admin', role: 'admin', status: 'active', email: `admin.demo@${staff}`, phone: '9000000001' },
    { displayName: 'student_demo', realName: 'Demo Student', role: 'student', status: 'active', usn: '1BI24IS901', email: `1bi24is901@${student}`, phone: '9000000002' },
    { displayName: 'teacher_demo', realName: 'Demo Teacher', role: 'teacher', status: 'active', email: `teacher.demo@${staff}`, phone: '9000000003' },
    { displayName: 'alumni_demo', realName: 'Demo Alumni', role: 'alumni', status: 'active', usn: '1BI18IS902', email: 'alumni.demo@example.com', phone: '9000000004' },
    { displayName: 'pending_demo', realName: 'Demo Pending Student', role: 'student', status: 'pending', usn: '1BI24IS903', email: `1bi24is903@${student}`, phone: '9000000005' },
  ];
}

// Creates or resets the demo accounts. Refuses to run in production.
export async function seedDemoUsers(): Promise<DemoUser[]> {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed demo users in production');
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = demoUsers();
  for (const u of users) {
    await User.findOneAndUpdate(
      { email: u.email },
      {
        $set: { ...u, passwordHash, strikes: 0 },
        $unset: { lastStrikeAt: 1, timeoutUntil: 1, restrictedUntil: 1 },
      },
      { upsert: true, runValidators: true },
    );
  }
  return users;
}

export function printDemoUsers(users: DemoUser[]) {
  console.log(`Demo accounts (password: ${DEMO_PASSWORD})`);
  for (const u of users) console.log(`  ${u.role.padEnd(8)} ${u.status.padEnd(8)} ${u.email}`);
}
