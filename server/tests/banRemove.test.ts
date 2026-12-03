import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Answer } from '../src/models/Answer.js';
import { EventRegistration } from '../src/models/EventRegistration.js';
import { Thread } from '../src/models/Thread.js';
import { User } from '../src/models/User.js';
import { Vote } from '../src/models/Vote.js';
import { createUser, makeApp, register, studentForm, useTestDb } from './helpers.js';

useTestDb();

const signIn = (app: ReturnType<typeof makeApp>, email: string) =>
  request(app).post('/api/auth/login').send({ email, password: 'Secret123' });

describe('ban / unban', () => {
  it('signs the member out, refuses sign-in with the reason, and unban restores them', async () => {
    const app = makeApp();
    const { auth: admin } = await createUser('admin');
    const { user, auth } = await createUser('student');
    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(200);

    const ban = await request(app)
      .post(`/api/admin/users/${user.id}/ban`)
      .set('Authorization', admin)
      .send({ reason: 'Repeated spam' });
    expect(ban.status).toBe(200);
    expect(ban.body.user).toMatchObject({ status: 'banned', banReason: 'Repeated spam' });

    // Their existing session stops working straight away.
    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(401);
    const login = await signIn(app, user.email);
    expect(login.status).toBe(403);
    expect(login.body.error).toMatchObject({
      code: 'ACCOUNT_BANNED',
      details: { reason: 'Repeated spam' },
    });

    const unban = await request(app)
      .post(`/api/admin/users/${user.id}/unban`)
      .set('Authorization', admin);
    expect(unban.body.user).toMatchObject({ status: 'active', banReason: null });
    expect((await signIn(app, user.email)).status).toBe(200);
  });

  it('keeps a banned member from signing up again with the same USN', async () => {
    const app = makeApp();
    const { auth: admin } = await createUser('admin');
    await register(app, studentForm());
    const u = (await User.findOne({ usn: '1BI24IS029' }))!;
    await User.updateOne({ _id: u._id }, { status: 'active' });
    await request(app).post(`/api/admin/users/${u.id}/ban`).set('Authorization', admin).send({});
    const again = await register(app, studentForm({ displayName: 'new_name' }));
    expect(again.status).toBe(409);
  });

  it('refuses yourself, other admins, and accounts that are not active', async () => {
    const app = makeApp();
    const { user: me, auth: admin } = await createUser('admin');
    const { user: other } = await createUser('admin');
    const { user: pending } = await createUser('student', 'pending');
    const ban = (id: string) =>
      request(app).post(`/api/admin/users/${id}/ban`).set('Authorization', admin).send({});
    expect((await ban(me.id)).status).toBe(403);
    expect((await ban(other.id)).body.error.message).toBe('Change their role from admin first');
    expect((await ban(pending.id)).status).toBe(409);
    const { user: active } = await createUser('student');
    expect(
      (await request(app).post(`/api/admin/users/${active.id}/unban`).set('Authorization', admin))
        .status,
    ).toBe(409);
  });

  it('is admin-only', async () => {
    const app = makeApp();
    const { auth } = await createUser('teacher');
    const { user } = await createUser('student');
    const res = await request(app)
      .post(`/api/admin/users/${user.id}/ban`)
      .set('Authorization', auth)
      .send({});
    expect(res.status).toBe(403);
  });
});

describe('remove', () => {
  it('deletes the account and sign-ups but keeps posts and votes, shown as Deleted user', async () => {
    const app = makeApp();
    const { auth: admin } = await createUser('admin');
    const { user, auth } = await createUser('student');
    const { auth: reader } = await createUser('alumni');

    const asked = await request(app)
      .post('/api/threads')
      .set('Authorization', auth)
      .send({ title: 'Where is the library?', body: 'Which block and floor is it in?' });
    const threadId = asked.body.id as string;
    await request(app)
      .post(`/api/threads/${threadId}/answers`)
      .set('Authorization', auth)
      .send({ body: 'Found it myself: third floor.' });
    await EventRegistration.create({ event: new mongoose.Types.ObjectId(), user: user._id });
    const { auth: voter } = await createUser('student');
    await request(app)
      .post('/api/votes')
      .set('Authorization', voter)
      .send({ targetType: 'thread', targetId: threadId, value: 1 });

    const res = await request(app)
      .delete(`/api/admin/users/${user.id}`)
      .set('Authorization', admin);
    expect(res.status).toBe(204);
    expect(await User.findById(user._id)).toBeNull();
    expect(await EventRegistration.countDocuments({ user: user._id })).toBe(0);
    expect(await Thread.countDocuments()).toBe(1);
    expect(await Answer.countDocuments()).toBe(1);
    expect(await Vote.countDocuments()).toBe(1);

    const view = await request(app).get(`/api/threads/${threadId}`).set('Authorization', reader);
    expect(view.status).toBe(200);
    expect(view.body.thread.author).toEqual({
      id: '',
      displayName: 'Deleted user',
      role: 'student',
      avatar: null,
    });
    expect(view.body.thread.score).toBe(1);
    expect(view.body.answers[0].author.displayName).toBe('Deleted user');

    expect((await signIn(app, user.email)).status).toBe(401);
  });

  it('frees the USN so the person could sign up again', async () => {
    const app = makeApp();
    const { auth: admin } = await createUser('admin');
    await register(app, studentForm());
    const u = (await User.findOne({ usn: '1BI24IS029' }))!;
    await request(app).delete(`/api/admin/users/${u.id}`).set('Authorization', admin);
    expect((await register(app, studentForm())).status).toBe(201);
  });

  it('refuses yourself and other admins, and 404s an unknown id', async () => {
    const app = makeApp();
    const { user: me, auth: admin } = await createUser('admin');
    const { user: other } = await createUser('admin');
    const del = (id: string) =>
      request(app).delete(`/api/admin/users/${id}`).set('Authorization', admin);
    expect((await del(me.id)).status).toBe(403);
    expect((await del(other.id)).status).toBe(409);
    expect((await del(new mongoose.Types.ObjectId().toString())).status).toBe(404);
    expect(await User.countDocuments()).toBe(2);
  });
});

describe('unfreezing', () => {
  it('lists timed-out members as well as restricted ones, and lifting clears both', async () => {
    const app = makeApp();
    const { auth: admin } = await createUser('admin');
    const soon = new Date(Date.now() + 60_000);
    const { user: timedOut } = await createUser('student', 'active', { timeoutUntil: soon });
    await createUser('student', 'active', { restrictedUntil: new Date(Date.now() + 86_400_000) });
    await createUser('student', 'active', { timeoutUntil: new Date(Date.now() - 1000) });

    const list = await request(app)
      .get('/api/admin/users?restricted=true')
      .set('Authorization', admin);
    expect(list.body.total).toBe(2);

    await request(app)
      .post(`/api/admin/users/${timedOut.id}/restriction`)
      .set('Authorization', admin)
      .send({ action: 'lift' });
    expect((await User.findById(timedOut._id))!.timeoutUntil).toBeNull();
  });
});
