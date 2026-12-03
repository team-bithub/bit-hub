import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { User } from '../src/models/index.js';
import { createUser, makeApp, PNG, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await User.syncIndexes(); // unique display names
});

const app = makeApp();

const putAvatar = (auth: string, file: Buffer, type = 'image/png') =>
  request(app)
    .put('/api/me/avatar')
    .set('Authorization', auth)
    .attach('avatar', file, { filename: 'me.png', contentType: type });

describe('profile', () => {
  it('changes the display name, refusing taken, invalid and rude names', async () => {
    const me = await createUser('student');
    const other = await createUser('student');
    const patch = (displayName: string) =>
      request(app).patch('/api/me/profile').set('Authorization', me.auth).send({ displayName });

    const ok = await patch('riya.codes').expect(200);
    expect(ok.body.user).toMatchObject({ displayName: 'riya.codes', avatar: null });
    // Case-only change of your own name is fine.
    await patch('Riya.Codes').expect(200);

    const taken = await patch(other.user.displayName.toUpperCase()).expect(409);
    expect(taken.body.error.message).toMatch(/taken/);
    await patch('no spaces allowed').expect(400);
    await patch('ab').expect(400);
    await patch('shit_poster').expect(400);
    await request(app).patch('/api/me/profile').send({ displayName: 'anon_x' }).expect(401);

    // Sign-in uses the e-mail, so it still works; posts show the new name.
    const me2 = await request(app).get('/api/auth/me').set('Authorization', me.auth).expect(200);
    expect(me2.body.user.displayName).toBe('Riya.Codes');
  });

  it('uploads, serves, replaces and removes a profile picture', async () => {
    const me = await createUser('teacher');
    const up = await putAvatar(me.auth, PNG).expect(200);
    const v1 = up.body.user.avatar as string;
    expect(v1).toEqual(expect.any(String));

    // Served without a token (for <img>), as the stored type.
    const img = await request(app).get(`/api/users/${me.user.id}/avatar?v=${v1}`).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(Buffer.from(img.body).equals(PNG)).toBe(true);

    await new Promise((r) => setTimeout(r, 5));
    const up2 = await putAvatar(me.auth, PNG).expect(200);
    expect(up2.body.user.avatar).not.toBe(v1);
    const files = await User.db.collection('avatars.files').countDocuments();
    expect(files).toBe(1); // the old picture was deleted

    const del = await request(app)
      .delete('/api/me/avatar')
      .set('Authorization', me.auth)
      .expect(200);
    expect(del.body.user.avatar).toBeNull();
    await request(app).get(`/api/users/${me.user.id}/avatar`).expect(404);
    expect(await User.db.collection('avatars.files').countDocuments()).toBe(0);
  });

  it('rejects files that are not images', async () => {
    const me = await createUser('student');
    await putAvatar(me.auth, Buffer.from('not an image at all'), 'image/png').expect(400);
    await putAvatar(me.auth, Buffer.from('%PDF-1.4'), 'application/pdf').expect(400);
    await request(app).put('/api/me/avatar').set('Authorization', me.auth).expect(400);
  });

  it('refuses an oversized picture with a profile-picture message, not the ID card one', async () => {
    const me = await createUser('student');
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 1)]);
    const res = await putAvatar(me.auth, big).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/profile picture/i);
    expect(res.body.error.message).not.toMatch(/ID card/i);
  });

  it('counts answers and votes only on boards the viewer can see', async () => {
    const teacher = await createUser('teacher');
    const colleague = await createUser('teacher');
    const student = await createUser('student');
    // A teachers-only question with the teacher's own answer, both upvoted by a colleague.
    const t = await request(app)
      .post('/api/threads')
      .set('Authorization', teacher.auth)
      .send({ title: 'Staff room question', body: 'Only for teachers.', tag: 'teachers' })
      .expect(201);
    const a = await request(app)
      .post(`/api/threads/${t.body.id}/answers`)
      .set('Authorization', teacher.auth)
      .send({ body: 'An answer on the teachers board.' })
      .expect(201);
    for (const [targetType, targetId] of [
      ['thread', t.body.id],
      ['answer', a.body.id],
    ]) {
      await request(app)
        .post('/api/votes')
        .set('Authorization', colleague.auth)
        .send({ targetType, targetId, value: 1 })
        .expect(200);
    }

    const seenByStudent = await request(app)
      .get(`/api/users/${teacher.user.id}`)
      .set('Authorization', student.auth)
      .expect(200);
    expect(seenByStudent.body).toMatchObject({ questions: 0, answers: 0, score: 0, recent: [] });

    const seenByTeacher = await request(app)
      .get(`/api/users/${teacher.user.id}`)
      .set('Authorization', colleague.auth)
      .expect(200);
    expect(seenByTeacher.body).toMatchObject({ questions: 1, answers: 1, score: 2 });
  });

  it('shows a public profile with activity, and lets an admin remove a picture', async () => {
    const admin = await createUser('admin');
    const viewer = await createUser('student');
    const member = await createUser('alumni');
    await putAvatar(member.auth, PNG).expect(200);
    const t = await request(app)
      .post('/api/threads')
      .set('Authorization', member.auth)
      .send({ title: 'How do I prepare for placements?', body: 'Looking for a study plan.' })
      .expect(201);
    // A teachers-only question is not visible to a student viewer.
    await request(app).post('/api/threads').set('Authorization', member.auth).send({
      title: 'Teachers only question',
      body: 'Something for the staff room.',
      tag: 'teachers',
    });

    const res = await request(app)
      .get(`/api/users/${member.user.id}`)
      .set('Authorization', viewer.auth)
      .expect(200);
    expect(res.body).toMatchObject({
      user: { id: member.user.id, displayName: member.user.displayName, role: 'alumni' },
      questions: 1,
      answers: 0,
      score: 0,
      recent: [{ id: t.body.id, title: 'How do I prepare for placements?' }],
    });
    expect(res.body.user.avatar).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toMatch(/@example\.com|Test User|9876543210/); // no PII

    // Thread authors carry the picture version too.
    const list = await request(app).get('/api/threads').set('Authorization', viewer.auth);
    expect(list.body.items[0].author.avatar).toBe(res.body.user.avatar);

    await request(app)
      .delete(`/api/admin/users/${member.user.id}/avatar`)
      .set('Authorization', viewer.auth)
      .expect(403);
    await request(app)
      .delete(`/api/admin/users/${member.user.id}/avatar`)
      .set('Authorization', admin.auth)
      .expect(200);
    await request(app).get(`/api/users/${member.user.id}/avatar`).expect(404);

    await request(app).get('/api/users/nope').set('Authorization', viewer.auth).expect(404);
    const pending = await createUser('student', 'pending');
    await request(app)
      .get(`/api/users/${pending.user.id}`)
      .set('Authorization', viewer.auth)
      .expect(404);
  });
});

describe('profile details and top contributors', () => {
  const as = (auth: string) => ({
    get: (path: string) => request(app).get(path).set('Authorization', auth),
    post: (path: string, body: object) =>
      request(app).post(path).set('Authorization', auth).send(body),
    put: (path: string, body: object) =>
      request(app).put(path).set('Authorization', auth).send(body),
    patch: (body: object) =>
      request(app).patch('/api/me/profile').set('Authorization', auth).send(body),
  });

  it('saves bio, branch, batch and skills, changing only the fields sent', async () => {
    const me = await createUser('student');
    await as(me.auth)
      .patch({
        bio: 'Third-year ISE, into web dev.',
        branch: 'Information Science',
        batch: 2028,
        skills: ['React', 'DSA', 'react', '  Node  '],
      })
      .expect(200);
    await as(me.auth).patch({ displayName: 'arnav.m' }).expect(200);

    const view = await as(me.auth).get(`/api/users/${me.user.id}`).expect(200);
    expect(view.body).toMatchObject({
      user: { displayName: 'arnav.m' },
      bio: 'Third-year ISE, into web dev.',
      branch: 'Information Science',
      batch: 2028,
      skills: ['React', 'DSA', 'Node'],
      acceptedAnswers: 0,
      recentAnswers: [],
    });

    // Blank clears a field; limits and bad language are refused.
    await as(me.auth).patch({ bio: '   ', batch: null }).expect(200);
    const cleared = await as(me.auth).get(`/api/users/${me.user.id}`);
    expect(cleared.body).toMatchObject({ bio: null, batch: null, branch: 'Information Science' });
    await as(me.auth).patch({ batch: 1850 }).expect(400);
    await as(me.auth)
      .patch({ skills: Array.from({ length: 9 }, (_, i) => `s${i}`) })
      .expect(400);
    await as(me.auth)
      .patch({ bio: 'x'.repeat(281) })
      .expect(400);
    const rude = await as(me.auth).patch({ bio: 'what the fuck' }).expect(400);
    expect(rude.body.error.details[0].path).toBe('bio');
  });

  it("lists a member's answers and accepted count, hiding boards the viewer can't see", async () => {
    const asker = await createUser('teacher');
    const helper = await createUser('alumni');
    const student = await createUser('student');
    const open = await as(asker.auth)
      .post('/api/threads', { title: 'Good intro book for OS?', body: 'For the 4th sem course.' })
      .expect(201);
    const staff = await as(asker.auth)
      .post('/api/threads', {
        title: 'Lab schedule for next week',
        body: 'Staff only planning.',
        tag: 'teachers',
      })
      .expect(201);
    const a1 = await as(helper.auth)
      .post(`/api/threads/${open.body.id}/answers`, { body: 'Galvin, the dinosaur book.' })
      .expect(201);
    await as(asker.auth).put(`/api/threads/${open.body.id}/accepted`, { answerId: a1.body.id });
    await as(asker.auth).post('/api/votes', {
      targetType: 'answer',
      targetId: a1.body.id,
      value: 1,
    });
    // Alumni can't answer on the teachers board, so put a hidden answer in directly.
    const { Answer } = await import('../src/models/index.js');
    await Answer.create({ thread: staff.body.id, author: helper.user._id, body: 'Hidden one' });

    const seen = await as(student.auth).get(`/api/users/${helper.user.id}`).expect(200);
    expect(seen.body).toMatchObject({ answers: 1, acceptedAnswers: 1, score: 1 });
    expect(seen.body.recentAnswers).toEqual([
      expect.objectContaining({
        threadId: open.body.id,
        threadTitle: 'Good intro book for OS?',
        accepted: true,
        score: 1,
      }),
    ]);
    const byTeacher = await as(asker.auth).get(`/api/users/${helper.user.id}`).expect(200);
    expect(byTeacher.body.answers).toBe(2);

    const top = await as(student.auth).get('/api/users/top').expect(200);
    expect(top.body.items).toEqual([
      {
        user: expect.objectContaining({ id: helper.user.id }),
        votes: 1,
        answers: 1,
        accepted: 1,
      },
    ]);
    const allTime = await as(student.auth).get('/api/users/top?period=all').expect(200);
    expect(allTime.body.items).toHaveLength(1);
    await request(app).get('/api/users/top').expect(401);
  });
});
