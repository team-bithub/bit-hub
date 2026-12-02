import type { Role, UserStatus } from '@bithub/shared';
import { User } from '../src/models/User';

let n = 0;

// Creates a user straight in the database and returns the header the dev auth stub reads.
export async function makeUser(role: Role, status: UserStatus = 'active') {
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
  });
  return { id: String(user._id), auth: { 'x-dev-user-id': String(user._id) } };
}
