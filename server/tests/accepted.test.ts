import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
const app = makeApp();

const as = (auth: string) => ({
  get: (path: string) => request(app).get(path).set('Authorization', auth),
  post: (path: string, body: object) =>
    request(app).post(path).set('Authorization', auth).send(body),
  put: (path: string, body: object) => request(app).put(path).set('Authorization', auth).send(body),
  del: (path: string) => request(app).delete(path).set('Authorization', auth),
});

async function setup() {
  const asker = await createUser('student');
  const helper = await createUser('alumni');
  const other = await createUser('teacher');
  const t = await as(asker.auth)
    .post('/api/threads', { title: 'How do I start with DSA?', body: 'Which topics come first?' })
    .expect(201);
  const threadId = t.body.id as string;
  expect(t.body).toMatchObject({ solved: false, acceptedAnswerId: null });
  const answer = async (who: { auth: string }, body: string) =>
    (await as(who.auth).post(`/api/threads/${threadId}/answers`, { body }).expect(201)).body
      .id as string;
  const top = await answer(other, 'Arrays and strings, then recursion.');
  const good = await answer(helper, 'Start with arrays; do 2 problems a day.');
  // Upvote the first so it would normally be listed first.
  await as(helper.auth).post('/api/votes', { targetType: 'answer', targetId: top, value: 1 });
  return { asker, helper, other, threadId, top, good };
}

describe('accepted answer', () => {
  it('lets the asker accept an answer, which is listed first and marks the question solved', async () => {
    const { asker, other, threadId, top, good } = await setup();
    const url = `/api/threads/${threadId}/accepted`;

    await as(other.auth).put(url, { answerId: good }).expect(403);
    const res = await as(asker.auth).put(url, { answerId: good }).expect(200);
    expect(res.body).toEqual({ acceptedAnswerId: good });

    const view = await as(other.auth).get(`/api/threads/${threadId}`).expect(200);
    expect(view.body.thread).toMatchObject({ acceptedAnswerId: good, solved: true });
    expect(view.body.answers.map((a: { id: string }) => a.id)).toEqual([good, top]);
    const list = await as(other.auth).get('/api/threads').expect(200);
    expect(list.body.items[0].solved).toBe(true);

    // Moving the mark and clearing it.
    await as(asker.auth).put(url, { answerId: top }).expect(200);
    await as(asker.auth).put(url, { answerId: null }).expect(200);
    const after = await as(other.auth).get(`/api/threads/${threadId}`);
    expect(after.body.thread).toMatchObject({ acceptedAnswerId: null, solved: false });
    expect(after.body.answers.map((a: { id: string }) => a.id)).toEqual([top, good]);
  });

  it('refuses answers from another question, and clears the mark when the answer is deleted', async () => {
    const { asker, helper, threadId, good } = await setup();
    const t2 = await as(asker.auth)
      .post('/api/threads', { title: 'Second question here', body: 'Something else entirely.' })
      .expect(201);
    const foreign = (
      await as(helper.auth)
        .post(`/api/threads/${t2.body.id}/answers`, { body: 'An answer elsewhere.' })
        .expect(201)
    ).body.id as string;
    const url = `/api/threads/${threadId}/accepted`;
    await as(asker.auth).put(url, { answerId: foreign }).expect(404);
    await as(asker.auth).put(url, { answerId: 'nope' }).expect(400);

    await as(asker.auth).put(url, { answerId: good }).expect(200);
    await as(helper.auth).del(`/api/threads/${threadId}/answers/${good}`).expect(204);
    const view = await as(asker.auth).get(`/api/threads/${threadId}`);
    expect(view.body.thread).toMatchObject({ acceptedAnswerId: null, solved: false });
  });
});
