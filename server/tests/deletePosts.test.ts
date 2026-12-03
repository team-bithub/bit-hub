import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Answer, Thread, Vote } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
const app = makeApp();

const question = {
  title: 'How do I prepare for the DBMS lab?',
  body: 'Which experiments come up most in the exam?',
};
const post = (auth: string, path: string, body: object) =>
  request(app).post(path).set('Authorization', auth).send(body);
const del = (auth: string, path: string) => request(app).delete(path).set('Authorization', auth);

async function askedBy(auth: string, extra: object = {}) {
  const res = await post(auth, '/api/threads', { ...question, ...extra }).expect(201);
  return res.body.id as string;
}
async function answer(auth: string, threadId: string, body = 'Practise joins and views.') {
  const res = await post(auth, `/api/threads/${threadId}/answers`, { body }).expect(201);
  return res.body.id as string;
}

describe('deleting questions', () => {
  it('lets the author delete their question while it has no answers', async () => {
    const student = await createUser('student');
    const id = await askedBy(student.auth);
    await del(student.auth, `/api/threads/${id}`).expect(204);
    expect(await Thread.countDocuments()).toBe(0);
    await request(app).get(`/api/threads/${id}`).set('Authorization', student.auth).expect(404);
  });

  it('refuses the author once someone has answered (409), but an admin can', async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const admin = await createUser('admin');
    const id = await askedBy(student.auth);
    await answer(alumnus.auth, id);

    const res = await del(student.auth, `/api/threads/${id}`).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(await Thread.countDocuments()).toBe(1);

    await del(admin.auth, `/api/threads/${id}`).expect(204);
    expect(await Thread.countDocuments()).toBe(0);
  });

  it("refuses another member's question (403) and hides other boards' questions (404)", async () => {
    const student = await createUser('student');
    const other = await createUser('student');
    const teacher = await createUser('teacher');
    const id = await askedBy(student.auth);
    const res = await del(other.auth, `/api/threads/${id}`).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');

    const teachersOnly = await askedBy(teacher.auth, { tag: 'teachers' });
    await del(student.auth, `/api/threads/${teachersOnly}`).expect(404);
    await del(student.auth, '/api/threads/not-an-id').expect(404);
    expect(await Thread.countDocuments()).toBe(2);
  });

  it('removes the answers and every vote on the question and its answers', async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const admin = await createUser('admin');
    const keep = await askedBy(alumnus.auth, { title: 'A question that stays put' });
    const id = await askedBy(student.auth);
    const a = await answer(alumnus.auth, id);
    await post(alumnus.auth, '/api/votes', { targetType: 'thread', targetId: id, value: 1 });
    await post(student.auth, '/api/votes', { targetType: 'answer', targetId: a, value: 1 });
    await post(student.auth, '/api/votes', { targetType: 'thread', targetId: keep, value: 1 });
    expect(await Vote.countDocuments()).toBe(3);

    await del(admin.auth, `/api/threads/${id}`).expect(204);
    expect(await Answer.countDocuments()).toBe(0);
    expect(await Vote.countDocuments()).toBe(1); // only the vote on the other question
    expect(await Thread.countDocuments()).toBe(1);
  });

  it('requires sign-in', async () => {
    const student = await createUser('student');
    const id = await askedBy(student.auth);
    await request(app).delete(`/api/threads/${id}`).expect(401);
  });
});

describe('deleting answers', () => {
  it('lets the author delete their own answer any time, with its votes, and recounts', async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const id = await askedBy(student.auth);
    const a = await answer(alumnus.auth, id);
    await answer(student.auth, id, 'Thanks, that helped!');
    await post(student.auth, '/api/votes', { targetType: 'answer', targetId: a, value: 1 });

    await del(alumnus.auth, `/api/threads/${id}/answers/${a}`).expect(204);
    expect(await Answer.countDocuments()).toBe(1);
    expect(await Vote.countDocuments()).toBe(0);
    expect((await Thread.findById(id).lean())?.answerCount).toBe(1);
  });

  it("refuses another member's answer (403), but an admin can delete any", async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const admin = await createUser('admin');
    const id = await askedBy(student.auth);
    const a = await answer(alumnus.auth, id);

    // Even the question's author cannot delete someone else's answer.
    const res = await del(student.auth, `/api/threads/${id}/answers/${a}`).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await del(admin.auth, `/api/threads/${id}/answers/${a}`).expect(204);
    expect((await Thread.findById(id).lean())?.answerCount).toBe(0);
  });

  it('404s for an answer on another question or a bad id', async () => {
    const student = await createUser('student');
    const admin = await createUser('admin');
    const one = await askedBy(student.auth);
    const two = await askedBy(student.auth, { title: 'A second question here' });
    const a = await answer(student.auth, one);
    await del(admin.auth, `/api/threads/${two}/answers/${a}`).expect(404);
    await del(admin.auth, `/api/threads/${one}/answers/nope`).expect(404);
    expect(await Answer.countDocuments()).toBe(1);
  });

  it('lets the author delete the question again once its only answer is gone', async () => {
    const student = await createUser('student');
    const id = await askedBy(student.auth);
    const a = await answer(student.auth, id, 'Never mind, found it in the syllabus.');
    await del(student.auth, `/api/threads/${id}`).expect(409);
    await del(student.auth, `/api/threads/${id}/answers/${a}`).expect(204);
    await del(student.auth, `/api/threads/${id}`).expect(204);
  });
});
