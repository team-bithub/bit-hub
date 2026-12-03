import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { askNewPassword, upsertAdmin } from '../src/services/adminAccount.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();

const input = {
  email: 'Principal.Office@bit-bangalore.edu.in',
  realName: 'Office Admin',
  phone: '9876501234',
  displayName: 'bit_admin',
  password: 'Str0ngPassword',
};

describe('upsertAdmin (npm run create-admin)', () => {
  it('creates an active admin who can sign in straight away', async () => {
    expect(await upsertAdmin(input)).toEqual({ created: true });
    const login = await request(makeApp())
      .post('/api/auth/login')
      .send({ email: 'principal.office@bit-bangalore.edu.in', password: 'Str0ngPassword' });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ role: 'admin', status: 'active' });
  });

  it('promotes an existing account and sets its password', async () => {
    const { user } = await createUser('teacher', 'pending', {
      email: 'principal.office@bit-bangalore.edu.in',
    });
    expect(await upsertAdmin(input)).toEqual({ created: false });
    const after = await User.findById(user._id);
    expect(after).toMatchObject({ role: 'admin', status: 'active' });
    // The existing display name is kept; only role, status and password change.
    expect(after!.displayName).toBe(user.displayName);
  });

  it('refuses a weak password and a display name someone else has', async () => {
    await expect(upsertAdmin({ ...input, password: 'short' })).rejects.toThrow();
    await createUser('student', 'active', {
      displayName: 'bit_admin',
      displayNameLower: 'bit_admin',
    });
    await expect(upsertAdmin(input)).rejects.toThrow('already taken');
    expect(await User.countDocuments({ role: 'admin' })).toBe(0);
  });
});

describe('askNewPassword (create-admin prompt)', () => {
  /** Answers prompts from a list and records what was said. */
  function script(answers: string[]) {
    const asked: string[] = [];
    const said: string[] = [];
    const ask = async (q: string) => {
      asked.push(q);
      return answers.shift() ?? '';
    };
    return { ask, say: (m: string) => said.push(m), asked, said };
  }

  it('returns the password when both entries match', async () => {
    const s = script(['Secret123', 'Secret123']);
    await expect(askNewPassword(s.ask, s.say)).resolves.toBe('Secret123');
    expect(s.asked).toEqual(['Password (hidden): ', 'Confirm password (hidden): ']);
  });

  it('asks again from the start when the two entries differ', async () => {
    const s = script(['Secret123', 'Secret124', 'Better456', 'Better456']);
    await expect(askNewPassword(s.ask, s.say)).resolves.toBe('Better456');
    expect(s.said).toEqual(["The passwords don't match. Type them again."]);
  });

  it('explains a weak password without asking for confirmation', async () => {
    const s = script(['short', 'Secret123', 'Secret123']);
    await expect(askNewPassword(s.ask, s.say)).resolves.toBe('Secret123');
    expect(s.said).toHaveLength(1);
    expect(s.asked.filter((q) => q.startsWith('Confirm'))).toHaveLength(1);
  });

  it('gives up after three failed rounds', async () => {
    const s = script(['Secret123', 'x', 'Secret123', 'y', 'Secret123', 'z']);
    await expect(askNewPassword(s.ask, s.say)).rejects.toThrow('nothing was changed');
    expect(s.said).toHaveLength(3);
  });
});
