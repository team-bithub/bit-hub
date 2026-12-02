import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { Thread } from '../src/models';
import * as moderation from '../src/services/moderation';
import { makeUser } from './helpers';

const app = createApp();
const question = { title: 'How do I prepare for the DBMS lab?', body: 'Which experiments come up most in the exam?' };

describe('threads', () => {
  it('rejects requests without a signed-in user', async () => {
    await request(app).get('/api/threads').expect(401);
  });

  it('rejects users who are still pending approval', async () => {
    const pending = await makeUser('student', 'pending');
    await request(app).get('/api/threads').set(pending.auth).expect(401);
  });

  it('creates a thread and lists it with only public author fields', async () => {
    const student = await makeUser('student');
    const created = await request(app).post('/api/threads').set(student.auth).send(question).expect(201);
    expect(created.body).toMatchObject({ title: question.title, tag: 'all', score: 0, answerCount: 0, myVote: 0 });

    const list = await request(app).get('/api/threads').set(student.auth).expect(200);
    expect(list.body.total).toBe(1);
    expect(Object.keys(list.body.items[0].author).sort()).toEqual(['displayName', 'id', 'role']);
    expect(JSON.stringify(list.body)).not.toMatch(/Real Name|1BI24IS|9000000|@bit-bangalore/);
  });

  it('validates input', async () => {
    const student = await makeUser('student');
    const res = await request(app).post('/api/threads').set(student.auth).send({ title: 'Hi', body: '' }).expect(400);
    expect(res.body.details).toHaveProperty('title');
    await request(app).get('/api/threads/not-an-id').set(student.auth).expect(400);
  });

  it('hides teacher-only threads from students and alumni', async () => {
    const teacher = await makeUser('teacher');
    const student = await makeUser('student');
    const alumnus = await makeUser('alumni');
    const admin = await makeUser('admin');
    const t = await request(app)
      .post('/api/threads')
      .set(teacher.auth)
      .send({ ...question, tag: 'teachers' })
      .expect(201);

    expect((await request(app).get('/api/threads').set(student.auth)).body.total).toBe(0);
    expect((await request(app).get('/api/threads').set(alumnus.auth)).body.total).toBe(0);
    expect((await request(app).get('/api/threads').set(admin.auth)).body.total).toBe(1);
    await request(app).get(`/api/threads/${t.body.id}`).set(student.auth).expect(404);
    await request(app).get('/api/threads?tag=teachers').set(student.auth).expect(403);
    await request(app).post(`/api/threads/${t.body.id}/answers`).set(student.auth).send({ body: 'Me too' }).expect(404);
  });

  it('does not let a teacher post on the students-only board', async () => {
    const teacher = await makeUser('teacher');
    await request(app).post('/api/threads').set(teacher.auth).send({ ...question, tag: 'students' }).expect(403);
  });

  it('adds answers and counts them', async () => {
    const student = await makeUser('student');
    const alumnus = await makeUser('alumni');
    const t = await request(app).post('/api/threads').set(student.auth).send(question).expect(201);

    await request(app).post(`/api/threads/${t.body.id}/answers`).set(alumnus.auth).send({ body: 'Practise joins.' }).expect(201);
    const detail = await request(app).get(`/api/threads/${t.body.id}`).set(student.auth).expect(200);
    expect(detail.body.thread.answerCount).toBe(1);
    expect(detail.body.answers).toHaveLength(1);
    expect(detail.body.answers[0].author.role).toBe('alumni');
  });

  it('blocks a flagged post without saving it and reports the moderation action', async () => {
    const student = await makeUser('student');
    vi.spyOn(moderation, 'containsProfanity').mockReturnValue(true);
    vi.spyOn(moderation, 'recordOffence').mockResolvedValue('timeout');

    const res = await request(app).post('/api/threads').set(student.auth).send(question).expect(422);
    expect(res.body.details).toEqual({ action: 'timeout' });
    expect(await Thread.countDocuments()).toBe(0);
    vi.restoreAllMocks();
  });
});
