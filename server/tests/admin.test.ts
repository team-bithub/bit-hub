import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { recordOffence } from '../src/services/moderation.js';
import { createUser, makeApp, PNG, register, studentForm, useTestDb } from './helpers.js';

useTestDb();

async function pendingStudent(app: ReturnType<typeof makeApp>) {
  await register(app, studentForm());
  return (await User.findOne({ usn: '1BI24IS029' }))!;
}

describe('admin routes', () => {
  it('are closed to non-admins', async () => {
    const app = makeApp();
    for (const role of ['student', 'teacher', 'alumni'] as const) {
      const { auth } = await createUser(role);
      const res = await request(app).get('/api/admin/users').set('Authorization', auth);
      expect(res.status, role).toBe(403);
    }
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
  });

  it('approval queue lists pending users without PII; PII is a separate call', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const pending = await pendingStudent(app);

    const list = await request(app)
      .get('/api/admin/users?status=pending')
      .set('Authorization', auth);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({
      displayName: 'atul_k',
      status: 'pending',
      hasIdCard: true,
    });
    expect(list.body.items[0]).not.toHaveProperty('phone');

    const pii = await request(app)
      .get(`/api/admin/users/${pending.id}/pii`)
      .set('Authorization', auth);
    expect(pii.body.user).toMatchObject({
      realName: 'Atul Krishna',
      usn: '1BI24IS029',
      phone: '9876543210',
    });
  });

  it('streams the ID card image to admins', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const pending = await pendingStudent(app);
    const res = await request(app)
      .get(`/api/admin/users/${pending.id}/id-card`)
      .set('Authorization', auth)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(res.body as Buffer, PNG)).toBe(0);
  });

  it('approve lets the user log in; the role can be set while approving', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const pending = await pendingStudent(app);

    const ok = await request(app)
      .post(`/api/admin/users/${pending.id}/approve`)
      .set('Authorization', auth)
      .send({ role: 'alumni' });
    expect(ok.body.user).toMatchObject({ status: 'active', role: 'alumni' });

    const again = await request(app)
      .post(`/api/admin/users/${pending.id}/approve`)
      .set('Authorization', auth)
      .send({});
    expect(again.status).toBe(409);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: '1bi24is029@bit-bangalore.edu.in', password: 'Secret123' });
    expect(login.status).toBe(200);
  });

  it('reject deletes the ID card and blocks login with the reason', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const pending = await pendingStudent(app);

    await request(app)
      .post(`/api/admin/users/${pending.id}/reject`)
      .set('Authorization', auth)
      .send({ reason: 'ID card unreadable' });
    const after = await User.findById(pending.id);
    expect(after?.status).toBe('rejected');
    expect(after?.idCardRef).toBeUndefined();

    const card = await request(app)
      .get(`/api/admin/users/${pending.id}/id-card`)
      .set('Authorization', auth);
    expect(card.status).toBe(404);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: '1bi24is029@bit-bangalore.edu.in', password: 'Secret123' });
    expect(login.body.error).toMatchObject({
      code: 'ACCOUNT_REJECTED',
      details: { reason: 'ID card unreadable' },
    });
  });

  it('lift and extend restrictions', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const until = new Date(Date.now() + 24 * 3600_000);
    const { user } = await createUser('student', 'active', {
      restrictedUntil: until,
      timeoutUntil: new Date(Date.now() + 60_000),
    });

    const ext = await request(app)
      .post(`/api/admin/users/${user.id}/restriction`)
      .set('Authorization', auth)
      .send({ action: 'extend', days: 2 });
    expect(new Date(ext.body.user.restrictedUntil).getTime()).toBe(
      until.getTime() + 2 * 24 * 3600_000,
    );

    const restricted = await request(app)
      .get('/api/admin/users?restricted=true')
      .set('Authorization', auth);
    expect(restricted.body.total).toBe(1);

    const lift = await request(app)
      .post(`/api/admin/users/${user.id}/restriction`)
      .set('Authorization', auth)
      .send({ action: 'lift' });
    expect(lift.body.user).toMatchObject({ restrictedUntil: null, timeoutUntil: null });

    const bad = await request(app)
      .post(`/api/admin/users/${user.id}/restriction`)
      .set('Authorization', auth)
      .send({ action: 'extend', days: 0 });
    expect(bad.status).toBe(400);
  });

  it('admins cannot change their own account, and bad ids are 404', async () => {
    const app = makeApp();
    const { user, auth } = await createUser('admin');
    const self = await request(app)
      .post(`/api/admin/users/${user.id}/role`)
      .set('Authorization', auth)
      .send({ role: 'student' });
    expect(self.status).toBe(403);
    expect(
      (await request(app).get('/api/admin/users/not-an-id/pii').set('Authorization', auth)).status,
    ).toBe(404);
  });

  it('lists warnings newest first with only the author public identity', async () => {
    const app = makeApp();
    const { auth } = await createUser('admin');
    const { user } = await createUser('student');
    await recordOffence(user._id, 'first bad post', new Date('2026-12-01T10:00:00Z'));
    await recordOffence(user._id, 'second bad post', new Date('2026-12-01T11:00:00Z'));

    const res = await request(app).get('/api/admin/warnings').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.items.map((w: { postSnippet: string }) => w.postSnippet)).toEqual([
      'second bad post',
      'first bad post',
    ]);
    expect(res.body.items[0]).toMatchObject({
      userId: user.id,
      user: { id: user.id, displayName: user.displayName, role: 'student' },
      action: 'restrict',
      strikesAfter: 2,
    });
    expect(Object.keys(res.body.items[0].user).sort()).toEqual(['displayName', 'id', 'role']);

    const one = await request(app)
      .get(`/api/admin/warnings?userId=${user.id}&limit=1`)
      .set('Authorization', auth);
    expect(one.body.items).toHaveLength(1);
  });
});
