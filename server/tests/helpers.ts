import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import type { Role, UserStatus } from '@bithub/shared';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import type { AiImageChecker } from '../src/services/aiImageCheck.js';
import { gridFsIdCardStore } from '../src/services/idCardStore.js';
import { signToken } from '../src/services/tokens.js';
import { User } from '../src/models/User.js';

export const config: AppConfig = {
  nodeEnv: 'test',
  jwtSecret: 'test-secret-that-is-definitely-longer-than-32-chars',
  jwtExpiresIn: '1h',
  clientOrigin: 'http://localhost:5173',
  studentEmailDomain: 'bit-bangalore.edu.in',
  staffEmailDomain: 'staff.bit-bangalore.edu.in',
  rateLimit: false,
};

/** Starts an in-memory MongoDB for the test file and wipes it between tests. */
export function useTestDb() {
  let mongod: MongoMemoryServer;
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await User.syncIndexes();
  });
  afterEach(async () => {
    const db = mongoose.connection.db!;
    for (const c of await db.collections()) await c.deleteMany({});
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongod?.stop();
  });
}

/** AI checker whose score each test can set. */
export const fakeAi = { next: 0 as number | null };
const aiChecker: AiImageChecker = { score: async () => fakeAi.next };

export function makeApp() {
  fakeAi.next = 0;
  return createApp({ config, aiChecker, idCards: gridFsIdCardStore() });
}

/** Smallest valid PNG (1x1), so the signature check passes. */
export const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000' +
    '1f15c4890000000d49444154789c6360000002000005d4a6e4660000000049454e44ae426082',
  'hex',
);

export const studentForm = (overrides: Record<string, string> = {}) => ({
  role: 'student',
  realName: 'Atul Krishna',
  usn: '1BI24IS029',
  phone: '9876543210',
  email: '1bi24is029@bit-bangalore.edu.in',
  displayName: 'atul_k',
  password: 'Secret123',
  ...overrides,
});

export function register(
  app: ReturnType<typeof makeApp>,
  fields: Record<string, string>,
  file: Buffer | null = PNG,
) {
  const req = request(app).post('/api/auth/register');
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  if (file) req.attach('idCard', file, { filename: 'id.png', contentType: 'image/png' });
  return req;
}

let counter = 0;
/** Inserts a user directly and returns it with a valid token. */
export async function createUser(
  role: Role = 'student',
  status: UserStatus = 'active',
  extra: Record<string, unknown> = {},
) {
  counter += 1;
  const n = String(counter).padStart(3, '0');
  const user = await User.create({
    realName: `Test User ${n}`,
    usn: role === 'teacher' || role === 'admin' ? undefined : `1BI24IS${n}`,
    phone: '9876543210',
    email: `user${n}@example.com`,
    passwordHash: await bcrypt.hash('Secret123', 4),
    displayName: `user_${n}`,
    displayNameLower: `user_${n}`,
    role,
    status,
    ...extra,
  });
  return { user, token: signToken(user.id, config), auth: `Bearer ${signToken(user.id, config)}` };
}
