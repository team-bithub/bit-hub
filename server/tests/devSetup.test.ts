import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEV_JWT_SECRET, loadEnv } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { checkEmailRule } from '../src/services/emailRules.js';
import { seedDemoUsers } from '../src/services/demoUsers.js';
import { makeApp, useTestDb } from './helpers.js';

useTestDb();

describe('loadEnv', () => {
  it('runs a fresh clone with no .env: in-memory database, dev secret, BIT domains', () => {
    const env = loadEnv({ NODE_ENV: 'development' });
    expect(env.MONGODB_URI).toBeUndefined();
    expect(env.JWT_SECRET).toBe(DEV_JWT_SECRET);
    expect(env.STUDENT_EMAIL_DOMAIN).toBe('bit-bangalore.edu.in');
    expect(env.STAFF_EMAIL_DOMAIN).toBe('bit-bangalore.edu.in');
    expect(env.AI_CHECK_PROVIDER).toBe('mock');
  });

  it('refuses to start production without a database, a real secret and the real AI check', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /MONGODB_URI[\s\S]*JWT_SECRET[\s\S]*AI_CHECK_PROVIDER/,
    );
  });

  it('accepts a complete production configuration', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/bithub',
      JWT_SECRET: 'x'.repeat(48),
      AI_CHECK_PROVIDER: 'sightengine',
      SIGHTENGINE_API_USER: 'u',
      SIGHTENGINE_API_SECRET: 's',
    });
    expect(env.MONGODB_URI).toContain('cluster.example.net');
  });
});

describe('seedDemoUsers', () => {
  const env = {
    NODE_ENV: 'development' as const,
    STUDENT_EMAIL_DOMAIN: 'bit-bangalore.edu.in',
    STAFF_EMAIL_DOMAIN: 'bit-bangalore.edu.in',
  };

  it('creates one account per role plus a pending student, and is safe to re-run', async () => {
    await seedDemoUsers(env, 'Password123');
    await User.updateOne({ email: '1bi24is901@bit-bangalore.edu.in' }, { strikes: 3 });
    await seedDemoUsers(env, 'Password123');

    const users = await User.find().lean();
    expect(users).toHaveLength(5);
    expect(users.map((u) => `${u.role}:${u.status}`).sort()).toEqual([
      'admin:active',
      'alumni:active',
      'student:active',
      'student:pending',
      'teacher:active',
    ]);
    // Re-seeding resets moderation state.
    expect(users.every((u) => u.strikes === 0)).toBe(true);
  });

  it('seeds accounts that can actually sign in, and that pass the sign-up rules', async () => {
    const users = await seedDemoUsers(env, 'Password123');
    const app = makeApp();
    const admin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@bit-bangalore.edu.in', password: 'Password123' });
    expect(admin.status).toBe(200);
    expect(admin.body.user.role).toBe('admin');

    const teacher = users.find((u) => u.role === 'teacher')!;
    expect(
      checkEmailRule('teacher', teacher.email, undefined, {
        studentEmailDomain: env.STUDENT_EMAIL_DOMAIN,
        staffEmailDomain: env.STAFF_EMAIL_DOMAIN,
      }),
    ).toBeNull();
  });

  it('refuses to seed in production', async () => {
    await expect(seedDemoUsers({ ...env, NODE_ENV: 'production' }, 'x')).rejects.toThrow(
      /production/,
    );
    expect(await User.countDocuments()).toBe(0);
  });
});
