import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User';
import { makeAuthApp, makeUser, PNG, register, studentForm } from './helpers';

async function pendingStudent(app: ReturnType<typeof makeAuthApp>) {
  await register(app, studentForm()).expect(201);
  return String((await User.findOne({ usn: '1BI24IS029' }))!._id);
}

const login = (app: ReturnType<typeof makeAuthApp>) =>
  request(app).post('/api/auth/login').send({ email: '1bi24is029@bit-bangalore.edu.in', password: 'Secret123' });

describe('admin user routes', () => {
  it('are closed to everyone but admins', async () => {
    const app = makeAuthApp();
    for (const role of ['student', 'teacher', 'alumni'] as const) {
      const { auth } = await makeUser(role);
      await request(app).get('/api/admin/users').set(auth).expect(403);
    }
    await request(app).get('/api/admin/users').expect(401);
  });

  it('the approval queue has no PII; PII is a separate call', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const id = await pendingStudent(app);

    const list = await request(app).get('/api/admin/users?status=pending').set(admin.auth).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ displayName: 'atul_k', status: 'pending', hasIdCard: true, aiScore: 0 });
    expect(JSON.stringify(list.body)).not.toMatch(/Atul Krishna|1BI24IS029|9876543210/);

    const pii = await request(app).get(`/api/admin/users/${id}/pii`).set(admin.auth).expect(200);
    expect(pii.body.user).toMatchObject({
      realName: 'Atul Krishna',
      usn: '1BI24IS029',
      phone: '9876543210',
      email: '1bi24is029@bit-bangalore.edu.in',
    });
  });

  it('streams the ID card image to admins', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const id = await pendingStudent(app);
    const res = await request(app)
      .get(`/api/admin/users/${id}/id-card`)
      .set(admin.auth)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(res.body as Buffer, PNG)).toBe(0);
  });

  it('approve lets the user log in, and can set the role (alumni badge)', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const id = await pendingStudent(app);

    const ok = await request(app).post(`/api/admin/users/${id}/approve`).set(admin.auth).send({ role: 'alumni' }).expect(200);
    expect(ok.body.user).toMatchObject({ status: 'active', role: 'alumni' });
    await request(app).post(`/api/admin/users/${id}/approve`).set(admin.auth).send({}).expect(409);
    await login(app).expect(200);
  });

  it('reject deletes the ID card and login shows the reason', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const id = await pendingStudent(app);

    await request(app).post(`/api/admin/users/${id}/reject`).set(admin.auth).send({ reason: 'ID card unreadable' }).expect(200);
    const after = await User.findById(id).select('+idCardRef');
    expect(after?.status).toBe('rejected');
    expect(after?.idCardRef).toBeUndefined();
    await request(app).get(`/api/admin/users/${id}/id-card`).set(admin.auth).expect(404);

    const res = await login(app).expect(403);
    expect(res.body.details).toEqual({ code: 'ACCOUNT_REJECTED', reason: 'ID card unreadable' });
  });

  it('changing a role takes effect on the next request', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const student = await makeUser('student');
    await request(app).post(`/api/admin/users/${student.id}/role`).set(admin.auth).send({ role: 'admin' }).expect(200);
    await request(app).get('/api/admin/users').set(student.auth).expect(200);
  });

  it('extends and lifts restrictions', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const until = new Date(Date.now() + 24 * 3600_000);
    const student = await makeUser('student', 'active', {
      restrictedUntil: until,
      timeoutUntil: new Date(Date.now() + 60_000),
    });
    const url = `/api/admin/users/${student.id}/restriction`;

    const ext = await request(app).post(url).set(admin.auth).send({ action: 'extend', days: 2 }).expect(200);
    expect(new Date(ext.body.user.restrictedUntil).getTime()).toBe(until.getTime() + 2 * 24 * 3600_000);
    expect((await request(app).get('/api/admin/users?restricted=true').set(admin.auth)).body.total).toBe(1);

    const lift = await request(app).post(url).set(admin.auth).send({ action: 'lift' }).expect(200);
    expect(lift.body.user).toMatchObject({ restrictedUntil: null, timeoutUntil: null });
    await request(app)
      .post('/api/threads')
      .set(student.auth)
      .send({ title: 'Back to posting', body: 'Thanks for lifting it.' })
      .expect(201);

    await request(app).post(url).set(admin.auth).send({ action: 'extend', days: 0 }).expect(400);
  });

  it('lists warnings, and admins cannot change their own account', async () => {
    const app = makeAuthApp();
    const admin = await makeUser('admin');
    const student = await makeUser('student');
    await request(app).post('/api/threads').set(student.auth).send({ title: 'This is bullshit', body: 'Total bullshit lab' }).expect(422);

    const w = await request(app).get(`/api/admin/warnings?userId=${student.id}`).set(admin.auth).expect(200);
    expect(w.body.items).toHaveLength(1);
    expect(w.body.items[0]).toMatchObject({ userId: student.id, action: 'timeout', strikesAfter: 1 });

    await request(app).post(`/api/admin/users/${admin.id}/role`).set(admin.auth).send({ role: 'student' }).expect(403);
    await request(app).get('/api/admin/users/not-an-id/pii').set(admin.auth).expect(404);
  });
});
