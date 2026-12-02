import request from 'supertest';
import type { Role, UserStatus } from '@bithub/shared';
import { createApp } from '../src/app';
import { User } from '../src/models/User';
import type { AiImageChecker } from '../src/services/aiImageCheck';
import { signToken } from '../src/services/tokens';

let n = 0;

// Creates a user straight in the database and returns a signed-in Authorization header.
export async function makeUser(role: Role, status: UserStatus = 'active', extra: Record<string, unknown> = {}) {
  n += 1;
  const user = await User.create({
    realName: `Real Name ${n}`,
    usn: role === 'student' || role === 'alumni' ? `1BI24IS${String(n).padStart(3, '0')}` : undefined,
    phone: `90000000${String(n).padStart(2, '0')}`,
    email: `user${n}@bit-bangalore.edu.in`,
    passwordHash: 'not-a-real-hash',
    displayName: `${role}_${n}`,
    role,
    status,
    ...extra,
  });
  const id = String(user._id);
  return { id, auth: { Authorization: `Bearer ${signToken(id)}` } };
}

// --- Part A: sign-up helpers ---

// AI checker whose score each test can set (null = the check could not run).
export const fakeAi: { next: number | null } = { next: 0 };
const aiChecker: AiImageChecker = { score: async () => fakeAi.next };

// An app wired to the fake AI checker (ID cards go to GridFS in the in-memory database).
export function makeAuthApp() {
  fakeAi.next = 0;
  return createApp({ aiChecker });
}

// Smallest valid PNG (1x1), so the file signature check passes.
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
  app: ReturnType<typeof createApp>,
  fields: Record<string, string>,
  file: Buffer | null = PNG,
) {
  const req = request(app).post('/api/auth/register');
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  if (file) req.attach('idCard', file, { filename: 'id.png', contentType: 'image/png' });
  return req;
}
