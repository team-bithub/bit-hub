import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Answer, Thread, Vote } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await Vote.syncIndexes(); // the one-vote-per-user-per-post unique index
});

const app = makeApp();
const question = {
  title: 'Is the OS lab record due Monday?',
  body: 'Asking for the whole section.',
};

const post = (auth: string, path: string, body: object) =>
  request(app).post(path).set('Authorization', auth).send(body);
const vote = (auth: string, targetType: string, targetId: string, value: number) =>
  post(auth, '/api/votes', { targetType, targetId, value });

async function setup(tag = 'all') {
  const author = await createUser('student');
  const voter = await createUser('student');
  const t = await post(author.auth, '/api/threads', { ...question, tag }).expect(201);
  return { author, voter, threadId: t.body.id as string };
}

describe('votes', () => {
  it('upvotes a thread and shows the vote back only to the voter', async () => {
    const { author, voter, threadId } = await setup();
    const res = await vote(voter.auth, 'thread', threadId, 1).expect(200);
    expect(res.body).toEqual({ targetType: 'thread', targetId: threadId, score: 1, myVote: 1 });

    const asVoter = await request(app)
      .get(`/api/threads/${threadId}`)
      .set('Authorization', voter.auth);
    expect(asVoter.body.thread).toMatchObject({ score: 1, myVote: 1 });
    const asAuthor = await request(app)
      .get(`/api/threads/${threadId}`)
      .set('Authorization', author.auth);
    expect(asAuthor.body.thread).toMatchObject({ score: 1, myVote: 0 });
    expect(JSON.stringify(asAuthor.body)).not.toContain(voter.user.displayName);
  });

  it('does not double count a repeated vote', async () => {
    const { voter, threadId } = await setup();
    await vote(voter.auth, 'thread', threadId, 1).expect(200);
    const again = await vote(voter.auth, 'thread', threadId, 1).expect(200);
    expect(again.body.score).toBe(1);
    expect(await Vote.countDocuments()).toBe(1);
  });

  it('changing +1 to -1 moves the score by 2, and 0 removes the vote', async () => {
    const { voter, threadId } = await setup();
    await vote(voter.auth, 'thread', threadId, 1).expect(200);
    expect((await vote(voter.auth, 'thread', threadId, -1)).body.score).toBe(-1);
    const removed = await vote(voter.auth, 'thread', threadId, 0).expect(200);
    expect(removed.body).toMatchObject({ score: 0, myVote: 0 });
    expect(await Vote.countDocuments()).toBe(0);
    // Removing a vote that does not exist changes nothing.
    expect((await vote(voter.auth, 'thread', threadId, 0)).body.score).toBe(0);
  });

  it('sums votes from different users', async () => {
    const { threadId } = await setup();
    const voters = await Promise.all([createUser(), createUser(), createUser()]);
    await vote(voters[0]!.auth, 'thread', threadId, 1).expect(200);
    await vote(voters[1]!.auth, 'thread', threadId, 1).expect(200);
    const last = await vote(voters[2]!.auth, 'thread', threadId, -1).expect(200);
    expect(last.body.score).toBe(1);
    expect((await Thread.findById(threadId))!.score).toBe(1);
  });

  it('keeps the score right when the same user clicks many times at once', async () => {
    const { voter, threadId } = await setup();
    const values = [1, -1, 1, 1, -1, 0, 1, -1, 1, 1];
    await Promise.all(values.map((v) => vote(voter.auth, 'thread', threadId, v)));
    const stored = await Vote.findOne({ targetId: threadId });
    const score = (await Thread.findById(threadId))!.score;
    expect(score).toBe(stored?.value ?? 0);
    expect(await Vote.countDocuments()).toBeLessThanOrEqual(1);
  });

  it('votes on answers and sorts the best answer first', async () => {
    const { author, voter, threadId } = await setup();
    const alumnus = await createUser('alumni');
    const a1 = await post(author.auth, `/api/threads/${threadId}/answers`, {
      body: 'First answer',
    }).expect(201);
    const a2 = await post(alumnus.auth, `/api/threads/${threadId}/answers`, {
      body: 'Better answer',
    }).expect(201);

    expect((await vote(voter.auth, 'answer', a2.body.id, 1)).body.score).toBe(1);
    await vote(voter.auth, 'answer', a1.body.id, -1).expect(200);

    const detail = await request(app)
      .get(`/api/threads/${threadId}`)
      .set('Authorization', voter.auth);
    expect(detail.body.answers.map((a: { id: string }) => a.id)).toEqual([a2.body.id, a1.body.id]);
    expect(detail.body.answers[0].myVote).toBe(1);
    expect((await Answer.findById(a1.body.id))!.score).toBe(-1);
  });

  it('refuses votes on your own post', async () => {
    const { author, threadId } = await setup();
    const res = await vote(author.auth, 'thread', threadId, 1).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('hides posts on boards the voter cannot see', async () => {
    const teacher = await createUser('teacher');
    const otherTeacher = await createUser('teacher');
    const student = await createUser('student');
    const t = await post(teacher.auth, '/api/threads', { ...question, tag: 'teachers' }).expect(
      201,
    );
    const a = await post(otherTeacher.auth, `/api/threads/${t.body.id}/answers`, {
      body: 'Noted.',
    }).expect(201);

    await vote(student.auth, 'thread', t.body.id, 1).expect(404);
    await vote(student.auth, 'answer', a.body.id, 1).expect(404);
    await vote(otherTeacher.auth, 'thread', t.body.id, 1).expect(200);
  });

  it('validates input and unknown posts', async () => {
    const { voter, threadId } = await setup();
    await vote(voter.auth, 'thread', threadId, 2).expect(400);
    await vote(voter.auth, 'comment', threadId, 1).expect(400);
    await vote(voter.auth, 'thread', 'nope', 1).expect(400);
    await vote(voter.auth, 'answer', threadId, 1).expect(404); // a thread id is not an answer
    await vote(voter.auth, 'thread', '0123456789abcdef01234567', 1).expect(404);
    await request(app)
      .post('/api/votes')
      .send({ targetType: 'thread', targetId: threadId, value: 1 })
      .expect(401);
  });

  it('blocks voting during a timeout or restriction', async () => {
    const { threadId } = await setup();
    const timedOut = await createUser('student', 'active', {
      timeoutUntil: new Date(Date.now() + 60_000),
    });
    const restricted = await createUser('student', 'active', {
      restrictedUntil: new Date(Date.now() + 86_400_000),
    });
    await vote(timedOut.auth, 'thread', threadId, 1).expect(429);
    await vote(restricted.auth, 'thread', threadId, 1).expect(403);
  });
});
