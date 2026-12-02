import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User';
import { fakeAi, makeAuthApp, makeUser, register, studentForm } from './helpers';

const PII_KEYS = ['realName', 'usn', 'phone', 'email', 'passwordHash', 'idCardRef', 'aiScore'];
function expectNoPii(obj: Record<string, unknown>) {
  for (const k of PII_KEYS) expect(obj).not.toHaveProperty(k);
}

const login = (app: ReturnType<typeof makeAuthApp>, email: string, password = 'Secret123') =>
  request(app).post('/api/auth/login').send({ email, password });

describe('POST /api/auth/register', () => {
  it('creates a pending account and returns no PII', async () => {
    const app = makeAuthApp();
    fakeAi.next = 12;
    const res = await register(app, studentForm()).expect(201);
    expect(res.body.user).toMatchObject({ displayName: 'atul_k', role: 'student', status: 'pending' });
    expectNoPii(res.body.user);

    const saved = await User.findOne({ usn: '1BI24IS029' }).select('+aiScore +idCardRef');
    expect(saved?.aiScore).toBe(12);
    expect(saved?.idCardRef).toBeTruthy();
  });

  it('rejects the wrong e-mail for students and teachers', async () => {
    const app = makeAuthApp();
    const student = await register(app, studentForm({ email: '1bi24is029@gmail.com' })).expect(400);
    expect(student.body.details.code).toBe('EMAIL_RULE');

    const teacher = await register(app, studentForm({ role: 'teacher', usn: '', email: 'prof@gmail.com' })).expect(400);
    expect(teacher.body.details.code).toBe('EMAIL_RULE');
  });

  it('accepts teachers on the staff domain and alumni on any e-mail', async () => {
    const app = makeAuthApp();
    await register(
      app,
      studentForm({ role: 'teacher', usn: '', email: 'deeksha.c@bit-bangalore.edu.in', displayName: 'prof_dc' }),
    ).expect(201);
    const alumni = await register(
      app,
      studentForm({ role: 'alumni', usn: '1BI18IS001', email: 'old@gmail.com', displayName: 'old_grad' }),
    ).expect(201);
    expect(alumni.body.user.status).toBe('pending');
  });

  it('rejects an ID card scored over 90% AI-likely and stores nothing', async () => {
    const app = makeAuthApp();
    fakeAi.next = 91;
    const res = await register(app, studentForm()).expect(400);
    expect(res.body.details).toMatchObject({ code: 'AI_GENERATED_ID', score: 91 });
    expect(await User.countDocuments()).toBe(0);
  });

  it('accepts exactly 90%, and leaves it to the admin when the AI check is unavailable', async () => {
    const app = makeAuthApp();
    fakeAi.next = 90;
    await register(app, studentForm()).expect(201);
    fakeAi.next = null;
    await register(
      app,
      studentForm({ usn: '1BI24IS028', email: '1bi24is028@bit-bangalore.edu.in', displayName: 'aryan' }),
    ).expect(201);
    expect((await User.findOne({ usn: '1BI24IS028' }).select('+aiScore'))?.aiScore).toBeNull();
  });

  it('requires a real image file', async () => {
    const app = makeAuthApp();
    expect((await register(app, studentForm(), null)).body.details.code).toBe('ID_CARD_INVALID');
    const notAnImage = Buffer.from('not really a png');
    expect((await register(app, studentForm(), notAnImage)).body.details.code).toBe('ID_CARD_INVALID');
  });

  it('validates the form fields', async () => {
    const app = makeAuthApp();
    const res = await register(app, studentForm({ password: 'short', phone: '123' })).expect(400);
    expect(res.body.details).toHaveProperty('password');
    expect(res.body.details).toHaveProperty('phone');
    await register(app, studentForm({ role: 'admin' })).expect(400);
  });

  it('rejects a duplicate display name regardless of case', async () => {
    const app = makeAuthApp();
    await register(app, studentForm()).expect(201);
    const dup = await register(
      app,
      studentForm({ usn: '1BI24IS028', email: '1bi24is028@bit-bangalore.edu.in', displayName: 'ATUL_K' }),
    ).expect(409);
    expect(dup.body.details).toEqual({ code: 'DUPLICATE', fields: ['display name'] });
  });

  it('lets a rejected applicant register again', async () => {
    const app = makeAuthApp();
    await register(app, studentForm()).expect(201);
    await User.updateOne({ usn: '1BI24IS029' }, { status: 'rejected' });
    await register(app, studentForm()).expect(201);
    expect(await User.countDocuments()).toBe(1);
  });
});

describe('POST /api/auth/login and GET /api/auth/me', () => {
  it('a pending user cannot log in', async () => {
    const app = makeAuthApp();
    await register(app, studentForm());
    const res = await login(app, '1bi24is029@bit-bangalore.edu.in').expect(403);
    expect(res.body.details.code).toBe('ACCOUNT_PENDING');
  });

  it('an active user gets a token that works with /me and the boards; no PII anywhere', async () => {
    const app = makeAuthApp();
    await register(app, studentForm());
    await User.updateOne({ usn: '1BI24IS029' }, { status: 'active' });

    const res = await login(app, '1BI24IS029@bit-bangalore.edu.in').expect(200);
    expect(res.body.token).toBeTypeOf('string');
    expectNoPii(res.body.user);

    const auth = { Authorization: `Bearer ${res.body.token}` };
    const me = await request(app).get('/api/auth/me').set(auth).expect(200);
    expect(me.body.user).toMatchObject({ displayName: 'atul_k', status: 'active' });
    expectNoPii(me.body.user);
    await request(app).get('/api/threads').set(auth).expect(200);
  });

  it('wrong password and unknown e-mail give the same answer', async () => {
    const app = makeAuthApp();
    await register(app, studentForm());
    await User.updateOne({ usn: '1BI24IS029' }, { status: 'active' });
    const a = await login(app, '1bi24is029@bit-bangalore.edu.in', 'Wrong1234').expect(401);
    const b = await login(app, 'nobody@bit-bangalore.edu.in', 'Wrong1234').expect(401);
    expect(b.body).toEqual(a.body);
  });

  it('a token stops working once the account is no longer active', async () => {
    const app = makeAuthApp();
    const { id, auth } = await makeUser('student');
    await request(app).get('/api/auth/me').set(auth).expect(200);
    await User.updateOne({ _id: id }, { status: 'rejected' });
    await request(app).get('/api/auth/me').set(auth).expect(401);
  });

  it('rejects missing, tampered and dev-stub credentials', async () => {
    const app = makeAuthApp();
    const { id, auth } = await makeUser('student');
    await request(app).get('/api/auth/me').expect(401);
    const tampered = auth.Authorization.slice(0, -2) + (auth.Authorization.endsWith('aa') ? 'bb' : 'aa');
    await request(app).get('/api/auth/me').set({ Authorization: tampered }).expect(401);
    // The old development header no longer signs anyone in.
    await request(app).get('/api/auth/me').set({ 'x-dev-user-id': id }).expect(401);
  });
});
