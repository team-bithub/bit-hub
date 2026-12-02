import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { upsertAdmin } from '../src/services/adminAccount.js';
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
