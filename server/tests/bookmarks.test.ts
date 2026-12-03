import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Bookmark } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await Bookmark.syncIndexes();
});
const app = makeApp();

const as = (auth: string) => ({
  get: (path: string) => request(app).get(path).set('Authorization', auth),
  post: (path: string, body: object) =>
    request(app).post(path).set('Authorization', auth).send(body),
  put: (path: string) => request(app).put(path).set('Authorization', auth),
  del: (path: string) => request(app).delete(path).set('Authorization', auth),
});

async function ask(auth: string, title: string, tag = 'all') {
  const res = await as(auth)
    .post('/api/threads', { title, body: 'Some details about the question.', tag })
    .expect(201);
  return res.body.id as string;
}

describe('bookmarks', () => {
  it('saves and unsaves questions, newest saved first', async () => {
    const asker = await createUser('teacher');
    const me = await createUser('student');
    const first = await ask(asker.auth, 'Where is the placement cell?');
    const second = await ask(asker.auth, 'When are the mid-term exams?');

    await as(me.auth).put(`/api/threads/${first}/bookmark`).expect(200);
    await as(me.auth).put(`/api/threads/${second}/bookmark`).expect(200);
    await as(me.auth).put(`/api/threads/${second}/bookmark`).expect(200); // saving twice is fine
    expect(await Bookmark.countDocuments()).toBe(2);

    const list = await as(me.auth).get('/api/threads/bookmarks').expect(200);
    expect(list.body.items.map((t: { id: string }) => t.id)).toEqual([second, first]);
    const view = await as(me.auth).get(`/api/threads/${first}`).expect(200);
    expect(view.body.thread.bookmarked).toBe(true);
    // Bookmarks are personal.
    const theirs = await as(asker.auth).get(`/api/threads/${first}`).expect(200);
    expect(theirs.body.thread.bookmarked).toBe(false);
    expect((await as(asker.auth).get('/api/threads/bookmarks')).body.items).toEqual([]);

    const off = await as(me.auth).del(`/api/threads/${first}/bookmark`).expect(200);
    expect(off.body).toEqual({ bookmarked: false });
    const after = await as(me.auth).get('/api/threads/bookmarks');
    expect(after.body.items.map((t: { id: string }) => t.id)).toEqual([second]);
  });

  it("can't save a hidden question, and a deleted question leaves the list", async () => {
    const teacher = await createUser('teacher');
    const admin = await createUser('admin');
    const student = await createUser('student');
    const staff = await ask(teacher.auth, 'Staff meeting agenda items', 'teachers');
    await as(student.auth).put(`/api/threads/${staff}/bookmark`).expect(404);

    const open = await ask(teacher.auth, 'Library timings during exams?');
    await as(student.auth).put(`/api/threads/${open}/bookmark`).expect(200);
    await as(admin.auth).del(`/api/threads/${open}`).expect(204);
    expect(await Bookmark.countDocuments()).toBe(0);
    await request(app).get('/api/threads/bookmarks').expect(401);
  });
});
