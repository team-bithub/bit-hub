import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { createUser, fakeAi, makeApp, register, studentForm, useTestDb } from './helpers.js';

useTestDb();

const PII_KEYS = ['realName', 'usn', 'phone', 'email', 'passwordHash', 'idCardRef', 'aiScore'];
function expectNoPii(obj: Record<string, unknown>) {
  for (const k of PII_KEYS) expect(obj).not.toHaveProperty(k);
}

describe('POST /api/auth/register', () => {
  it('creates a pending account and returns no PII', async () => {
    const app = makeApp();
    fakeAi.next = 12;
    const res = await register(app, studentForm());
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      displayName: 'atul_k',
      role: 'student',
      status: 'pending',
    });
    expectNoPii(res.body.user);

    const saved = await User.findOne({ email: '1bi24is029@bit-bangalore.edu.in' });
    expect(saved?.aiScore).toBe(12);
    expect(saved?.idCardRef).toBeTruthy();
  });

  it('rejects the wrong e-mail domain for each role', async () => {
    const app = makeApp();
    const student = await register(app, studentForm({ email: '1bi24is029@gmail.com' }));
    expect(student.status).toBe(400);
    expect(student.body.error.code).toBe('EMAIL_RULE');

    const teacher = await register(
      app,
      studentForm({ role: 'teacher', usn: '', email: 'prof@gmail.com' }),
    );
    expect(teacher.status).toBe(400);
    expect(teacher.body.error.code).toBe('EMAIL_RULE');
  });

  it('accepts teachers on the staff domain and alumni on any e-mail', async () => {
    const app = makeApp();
    const teacher = await register(
      app,
      studentForm({
        role: 'teacher',
        usn: '',
        email: 'prof@staff.bit-bangalore.edu.in',
        displayName: 'prof_x',
      }),
    );
    expect(teacher.status).toBe(201);
    const alumni = await register(
      app,
      studentForm({
        role: 'alumni',
        usn: '1BI18IS001',
        email: 'old@gmail.com',
        displayName: 'old_grad',
      }),
    );
    expect(alumni.status).toBe(201);
    expect(alumni.body.user.status).toBe('pending');
  });

  it('rejects an ID card scored over 90% AI-likely and stores nothing', async () => {
    const app = makeApp();
    fakeAi.next = 91;
    const res = await register(app, studentForm());
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('AI_GENERATED_ID');
    expect(await User.countDocuments()).toBe(0);
  });

  it('accepts exactly 90% and lets the admin decide when the AI check is unavailable', async () => {
    const app = makeApp();
    fakeAi.next = 90;
    expect((await register(app, studentForm())).status).toBe(201);
    fakeAi.next = null;
    const res = await register(
      app,
      studentForm({
        usn: '1BI24IS028',
        email: '1bi24is028@bit-bangalore.edu.in',
        displayName: 'aryan',
      }),
    );
    expect(res.status).toBe(201);
    expect((await User.findOne({ usn: '1BI24IS028' }))?.aiScore).toBeNull();
  });

  it('requires a real image file', async () => {
    const app = makeApp();
    expect((await register(app, studentForm(), null)).body.error.code).toBe('ID_CARD_INVALID');
    const fake = Buffer.from('not really a png');
    expect((await register(app, studentForm(), fake)).body.error.code).toBe('ID_CARD_INVALID');
  });

  it('rejects duplicate e-mail, USN or display name (case-insensitive)', async () => {
    const app = makeApp();
    expect((await register(app, studentForm())).status).toBe(201);
    const dup = await register(
      app,
      studentForm({
        usn: '1BI24IS028',
        email: '1bi24is028@bit-bangalore.edu.in',
        displayName: 'ATUL_K',
      }),
    );
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.fields).toEqual(['display name']);
  });

  it('says the account already exists when the USN is used again', async () => {
    const app = makeApp();
    expect((await register(app, studentForm())).status).toBe(201); // still pending
    const again = await register(app, studentForm({ displayName: 'someone_else' }));
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe(
      'An account with this USN already exists. Sign in instead.',
    );
    expect(again.body.error.details).toEqual({ fields: ['USN', 'e-mail'], accountExists: true });
    expect(await User.countDocuments()).toBe(1);
  });

  describe('POST /auth/register/check (before the ID card step)', () => {
    const check = (app: ReturnType<typeof makeApp>, body: object) =>
      request(app).post('/api/auth/register/check').send(body);
    const fresh = {
      email: '1bi24is050@bit-bangalore.edu.in',
      usn: '1bi24is050',
      displayName: 'new_person',
    };

    it('answers 204 when everything is free, and changes nothing', async () => {
      const app = makeApp();
      expect((await check(app, fresh)).status).toBe(204);
      expect(await User.countDocuments()).toBe(0);
    });

    it('answers the same 409 as sign-up for an existing USN (any case)', async () => {
      const app = makeApp();
      await register(app, studentForm());
      const res = await check(app, { ...fresh, usn: '1bi24is029' });
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(
        'An account with this USN already exists. Sign in instead.',
      );
      expect(res.body.error.details.accountExists).toBe(true);
    });

    it('treats a taken display name alone as a name to change, not an existing account', async () => {
      const app = makeApp();
      await register(app, studentForm());
      const res = await check(app, { ...fresh, displayName: 'Atul_K' });
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe('That display name is taken. Choose another.');
      expect(res.body.error.details).toEqual({ fields: ['display name'], accountExists: false });
    });

    it("doesn't count a rejected sign-up", async () => {
      const app = makeApp();
      await register(app, studentForm());
      await User.updateOne({ usn: '1BI24IS029' }, { status: 'rejected' });
      expect((await check(app, { ...fresh, usn: '1BI24IS029' })).status).toBe(204);
    });

    it('validates its input', async () => {
      const res = await check(makeApp(), { email: 'nope', displayName: 'x' });
      expect(res.status).toBe(400);
    });
  });

  it('lets a rejected applicant register again', async () => {
    const app = makeApp();
    await register(app, studentForm());
    await User.updateOne({ usn: '1BI24IS029' }, { status: 'rejected' });
    const again = await register(app, studentForm());
    expect(again.status).toBe(201);
    expect(await User.countDocuments()).toBe(1);
  });
});

describe('POST /api/auth/login and GET /api/auth/me', () => {
  it('a pending user cannot log in', async () => {
    const app = makeApp();
    await register(app, studentForm());
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: '1bi24is029@bit-bangalore.edu.in', password: 'Secret123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('an active user gets a token, and /me returns no PII', async () => {
    const app = makeApp();
    await register(app, studentForm());
    await User.updateOne({ usn: '1BI24IS029' }, { status: 'active' });

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: '1BI24IS029@bit-bangalore.edu.in', password: 'Secret123' });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTypeOf('string');
    expectNoPii(login.body.user);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.displayName).toBe('atul_k');
    expectNoPii(me.body.user);
  });

  it('wrong password and unknown e-mail give the same error', async () => {
    const app = makeApp();
    const { user } = await createUser();
    const a = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Wrong1234' });
    const b = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@x.com', password: 'Wrong1234' });
    expect(a.status).toBe(401);
    expect(b.body).toEqual(a.body);
  });

  it('a token stops working once the account is no longer active', async () => {
    const app = makeApp();
    const { user, auth } = await createUser();
    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(200);
    await User.updateOne({ _id: user._id }, { status: 'rejected' });
    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(401);
  });

  it('rejects missing and tampered tokens', async () => {
    const app = makeApp();
    const { token } = await createUser();
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tampered}`)).status,
    ).toBe(401);
  });
});
