import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { MODERATION } from '@bithub/shared';
import { createApp } from '../src/app';
import { Thread, User, Warning } from '../src/models';
import { recordOffence } from '../src/services/moderation';
import { makeUser } from './helpers';

const app = createApp();
const clean = { title: 'How do I prepare for the DBMS lab?', body: 'This lab is crazy hard, any tips?' };

describe('recordOffence', () => {
  it('1st strike = 1-minute timeout, 2nd = 1-day restriction', async () => {
    const { id } = await makeUser('student');
    const now = new Date('2026-12-01T10:00:00Z');

    expect(await recordOffence(id, 'bad words', now)).toBe('timeout');
    let user = await User.findById(id).lean();
    expect(user?.strikes).toBe(1);
    expect(user?.timeoutUntil?.getTime()).toBe(now.getTime() + MODERATION.timeoutMs);

    const later = new Date(now.getTime() + 5 * 60_000);
    expect(await recordOffence(id, 'more bad words', later)).toBe('restrict');
    user = await User.findById(id).lean();
    expect(user?.strikes).toBe(2);
    expect(user?.restrictedUntil?.getTime()).toBe(later.getTime() + MODERATION.restrictionMs);

    const warnings = await Warning.find({ user: id }).sort({ createdAt: 1 }).lean();
    expect(warnings.map((w) => [w.action, w.strikesAfter])).toEqual([
      ['timeout', 1],
      ['restrict', 2],
    ]);
  });

  it('strikes reset after 30 days with no offence', async () => {
    const { id } = await makeUser('student');
    const t0 = new Date('2026-10-01T10:00:00Z');
    await recordOffence(id, 'x', t0);
    const t1 = new Date(t0.getTime() + MODERATION.strikeResetMs + 1000);
    expect(await recordOffence(id, 'y', t1)).toBe('timeout');
    expect((await User.findById(id).lean())?.strikes).toBe(1);
  });

  it('never shortens a longer restriction set by an admin', async () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const longer = new Date(now.getTime() + 10 * 24 * 3600_000);
    const { id } = await makeUser('student', 'active', { strikes: 1, lastStrikeAt: now, restrictedUntil: longer });
    expect(await recordOffence(id, 'z', now)).toBe('restrict');
    expect((await User.findById(id).lean())?.restrictedUntil?.getTime()).toBe(longer.getTime());
  });

  it('counts two simultaneous offences as two strikes', async () => {
    const { id } = await makeUser('student');
    await Promise.all([recordOffence(id, 'a'), recordOffence(id, 'b')]);
    expect((await User.findById(id).lean())?.strikes).toBe(2);
  });
});

// End to end through Part B's real thread routes: the PLAN.md posting chain with Part A's pieces.
describe('posting with real moderation', () => {
  it('a clean post (with allowed words like "crazy") goes through', async () => {
    const student = await makeUser('student');
    await request(app).post('/api/threads').set(student.auth).send(clean).expect(201);
  });

  it('a profane post is blocked and never saved, then the author is timed out', async () => {
    const student = await makeUser('student');
    const res = await request(app)
      .post('/api/threads')
      .set(student.auth)
      .send({ title: 'What the f u c k is this lab', body: 'Seriously, help me out here' })
      .expect(422);
    expect(res.body.details).toEqual({ action: 'timeout' });
    expect(await Thread.countDocuments()).toBe(0);

    const next = await request(app).post('/api/threads').set(student.auth).send(clean).expect(403);
    expect(next.body.details.code).toBe('TIMEOUT');
  });

  it('a second offence restricts the author for a day, including from answering', async () => {
    const author = await makeUser('student');
    const thread = await request(app).post('/api/threads').set(author.auth).send(clean).expect(201);

    const student = await makeUser('student', 'active', { strikes: 1, lastStrikeAt: new Date() });
    const res = await request(app)
      .post(`/api/threads/${thread.body.id}/answers`)
      .set(student.auth)
      .send({ body: 'you are a chutiya' })
      .expect(422);
    expect(res.body.details).toEqual({ action: 'restrict' });

    const next = await request(app)
      .post(`/api/threads/${thread.body.id}/answers`)
      .set(student.auth)
      .send({ body: 'sorry, practise joins' })
      .expect(403);
    expect(next.body.details.code).toBe('RESTRICTED');
    // Reading is still allowed while restricted.
    await request(app).get(`/api/threads/${thread.body.id}`).set(student.auth).expect(200);
  });
});
