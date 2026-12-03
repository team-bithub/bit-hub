import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Answer, Thread, Warning } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await Thread.syncIndexes();
});

const app = makeApp();
const question = {
  title: 'How do I prepare for the DBMS lab?',
  body: 'Which experiments come up most in the exam?',
};

const post = (auth: string, path: string, body: object) =>
  request(app).post(path).set('Authorization', auth).send(body);
const get = (auth: string, path: string) => request(app).get(path).set('Authorization', auth);

describe('threads', () => {
  it('rejects requests without a signed-in user, and pending users', async () => {
    await request(app).get('/api/threads').expect(401);
    const pending = await createUser('student', 'pending');
    await get(pending.auth, '/api/threads').expect(401);
  });

  it('creates a thread and lists it with only public author fields', async () => {
    const student = await createUser('student');
    const created = await post(student.auth, '/api/threads', question).expect(201);
    expect(created.body).toMatchObject({
      title: question.title,
      tag: 'all',
      score: 0,
      answerCount: 0,
      myVote: 0,
    });
    expect(created.body.author.displayName).toBe(student.user.displayName);

    const list = await get(student.auth, '/api/threads').expect(200);
    expect(list.body).toMatchObject({ total: 1, page: 1, limit: 20 });
    expect(Object.keys(list.body.items[0].author).sort()).toEqual([
      'avatar',
      'displayName',
      'id',
      'role',
    ]);
    expect(JSON.stringify(list.body)).not.toMatch(/Test User|1BI24IS|9876543210|@example\.com/);
  });

  it('validates input and ids', async () => {
    const student = await createUser('student');
    const res = await post(student.auth, '/api/threads', { title: 'Hi', body: '' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await get(student.auth, '/api/threads/not-an-id').expect(404);
    await get(student.auth, '/api/threads?page=0').expect(400);
  });

  it('hides teacher-only threads from students and alumni', async () => {
    const teacher = await createUser('teacher');
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const admin = await createUser('admin');
    const t = await post(teacher.auth, '/api/threads', { ...question, tag: 'teachers' }).expect(
      201,
    );

    expect((await get(student.auth, '/api/threads')).body.total).toBe(0);
    expect((await get(alumnus.auth, '/api/threads')).body.total).toBe(0);
    expect((await get(admin.auth, '/api/threads')).body.total).toBe(1);
    await get(student.auth, `/api/threads/${t.body.id}`).expect(404);
    await get(student.auth, '/api/threads?tag=teachers').expect(403);
    await post(student.auth, `/api/threads/${t.body.id}/answers`, { body: 'Me too' }).expect(404);
  });

  it('does not let a teacher post on the students-only board', async () => {
    const teacher = await createUser('teacher');
    await post(teacher.auth, '/api/threads', { ...question, tag: 'students' }).expect(403);
  });

  it('lets alumni read and answer students-only threads, but not start them', async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const teacher = await createUser('teacher');
    const placement = {
      title: 'Placement prep for Infosys?',
      body: 'What did the interview cover?',
    };
    const t = await post(student.auth, '/api/threads', { ...placement, tag: 'students' }).expect(
      201,
    );

    const list = await get(alumnus.auth, '/api/threads?tag=students').expect(200);
    expect(list.body.total).toBe(1);
    await get(alumnus.auth, `/api/threads/${t.body.id}`).expect(200);
    await post(alumnus.auth, `/api/threads/${t.body.id}/answers`, {
      body: 'Aptitude, then a DSA round.',
    }).expect(201);

    await post(alumnus.auth, '/api/threads', { ...placement, tag: 'students' }).expect(403);
    // The students board is still hidden from teachers.
    await get(teacher.auth, `/api/threads/${t.body.id}`).expect(404);
  });

  it('adds answers and keeps answerCount in step', async () => {
    const student = await createUser('student');
    const alumnus = await createUser('alumni');
    const t = await post(student.auth, '/api/threads', question).expect(201);

    await post(alumnus.auth, `/api/threads/${t.body.id}/answers`, {
      body: 'Practise joins.',
    }).expect(201);
    await post(student.auth, `/api/threads/${t.body.id}/answers`, { body: 'Thanks!' }).expect(201);
    const detail = await get(student.auth, `/api/threads/${t.body.id}`).expect(200);
    expect(detail.body.thread.answerCount).toBe(2);
    expect(detail.body.answers).toHaveLength(2);
    expect(detail.body.answers[0].author.role).toBe('alumni');
  });

  it('finds threads by text search', async () => {
    const student = await createUser('student');
    await post(student.auth, '/api/threads', {
      title: 'Best book for DAA?',
      body: 'Looking for a good DAA textbook.',
    }).expect(201);
    await post(student.auth, '/api/threads', question).expect(201);
    const res = await get(student.auth, '/api/threads?q=DAA').expect(200);
    expect(res.body.total).toBe(1);
  });

  it('matches partial words while typing: every word, any case, in title or details', async () => {
    const student = await createUser('student');
    await post(student.auth, '/api/threads', {
      title: 'How do I apply for the hostel?',
      body: 'Where is the form and what is the deadline?',
    }).expect(201);
    await post(student.auth, '/api/threads', {
      title: 'Library hours during exams',
      body: 'Is it open on Saturdays?',
    }).expect(201);
    const count = async (q: string) =>
      (await get(student.auth, `/api/threads?q=${encodeURIComponent(q)}`).expect(200)).body.total;

    expect(await count('hos')).toBe(1); // part of "hostel"
    expect(await count('HOSTEL')).toBe(1);
    expect(await count('dead')).toBe(1); // in the details only
    expect(await count('hostel form')).toBe(1); // both words, one in each field
    expect(await count('hostel saturdays')).toBe(0); // not both in one question
    expect(await count('  ')).toBe(2); // blank means no filter
    expect(await count('c++ (')).toBe(0); // regex characters are literal, not an error
  });

  it('blocks a profane thread or answer without saving it, then times the user out', async () => {
    const student = await createUser('student');
    const blocked = await post(student.auth, '/api/threads', {
      ...question,
      body: 'this lab is shit honestly',
    }).expect(422);
    expect(blocked.body.error).toMatchObject({
      code: 'PROFANITY_BLOCKED',
      details: { action: 'timeout' },
    });
    expect(await Thread.countDocuments()).toBe(0);
    expect(await Warning.countDocuments()).toBe(1);

    // During the 1-minute timeout the user cannot post at all.
    const timedOut = await post(student.auth, '/api/threads', question).expect(429);
    expect(timedOut.body.error.code).toBe('TIMEOUT');
  });

  it('checks board access before moderation, so no strike for a post that was never allowed', async () => {
    const teacher = await createUser('teacher');
    const student = await createUser('student');
    const profane = { ...question, body: 'this lab is shit honestly' };

    // Wrong board: a plain 403, not a profanity strike.
    await post(teacher.auth, '/api/threads', { ...profane, tag: 'students' }).expect(403);
    // Hidden or missing thread: a plain 404, not a profanity strike.
    const hidden = await post(teacher.auth, '/api/threads', {
      ...question,
      tag: 'teachers',
    }).expect(201);
    await post(student.auth, `/api/threads/${hidden.body.id}/answers`, {
      body: 'total shit',
    }).expect(404);
    await post(student.auth, '/api/threads/0123456789abcdef01234567/answers', {
      body: 'total shit',
    }).expect(404);

    expect(await Warning.countDocuments()).toBe(0);
    // Neither user was timed out, so both can still post.
    await post(teacher.auth, '/api/threads', { ...question, tag: 'teachers' }).expect(201);
    await post(student.auth, '/api/threads', question).expect(201);
  });

  it('allows mild words like crazy and idiot', async () => {
    const student = await createUser('student');
    const t = await post(student.auth, '/api/threads', {
      ...question,
      body: 'This syllabus is crazy, I feel like an idiot.',
    }).expect(201);
    await post(student.auth, `/api/threads/${t.body.id}/answers`, {
      body: 'Same, it is mad.',
    }).expect(201);
    expect(await Answer.countDocuments()).toBe(1);
  });
});
