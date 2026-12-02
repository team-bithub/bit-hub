import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { MODERATION } from '@bithub/shared';
import {
  checkRestriction,
  currentUser,
  profanityFilter,
  verifyJwt,
} from '../src/middleware/index.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { recordOffence } from '../src/services/moderation.js';
import { User } from '../src/models/User.js';
import { Warning } from '../src/models/Warning.js';
import { config, createUser, useTestDb } from './helpers.js';

useTestDb();

/** A stand-in for Part B's posting route, wired exactly as PLAN.md describes. */
function postingApp() {
  const saved: string[] = [];
  const app = express();
  app.use(express.json());
  app.post(
    '/threads',
    verifyJwt(config),
    checkRestriction,
    profanityFilter(['title', 'body']),
    (req, res) => {
      saved.push(req.body.title);
      res.status(201).json({ author: currentUser(req).displayName });
    },
  );
  app.use(errorHandler);
  return { app, saved };
}

describe('recordOffence', () => {
  it('1st strike = 1-minute timeout, 2nd = 1-day restriction', async () => {
    const { user } = await createUser();
    const now = new Date('2026-12-01T10:00:00Z');

    const first = await recordOffence(user._id, 'bad words', now);
    expect(first).toMatchObject({ blocked: true, action: 'timeout', strikes: 1 });
    expect(new Date(first.until).getTime()).toBe(now.getTime() + MODERATION.TIMEOUT_MS);

    const later = new Date(now.getTime() + 5 * 60_000);
    const second = await recordOffence(user._id, 'more bad words', later);
    expect(second).toMatchObject({ action: 'restrict', strikes: 2 });
    expect(new Date(second.until).getTime()).toBe(later.getTime() + MODERATION.RESTRICTION_MS);

    expect(await Warning.countDocuments({ user: user._id })).toBe(2);
  });

  it('strikes reset after 30 days with no offence', async () => {
    const { user } = await createUser();
    const t0 = new Date('2026-10-01T10:00:00Z');
    await recordOffence(user._id, 'x', t0);
    const t1 = new Date(t0.getTime() + MODERATION.STRIKE_RESET_MS + 1000);
    const again = await recordOffence(user._id, 'y', t1);
    expect(again).toMatchObject({ action: 'timeout', strikes: 1 });
  });

  it('never shortens a longer restriction set by an admin', async () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const longer = new Date(now.getTime() + 10 * 24 * 3600_000);
    const { user } = await createUser('student', 'active', {
      strikes: 1,
      lastStrikeAt: now,
      restrictedUntil: longer,
    });
    const res = await recordOffence(user._id, 'z', now);
    expect(res.action).toBe('restrict');
    expect(res.until).toBe(longer.toISOString());
  });

  it('counts two simultaneous offences as two strikes', async () => {
    const { user } = await createUser();
    await Promise.all([recordOffence(user._id, 'a'), recordOffence(user._id, 'b')]);
    expect((await User.findById(user._id))?.strikes).toBe(2);
  });
});

describe('posting chain: verifyJwt → checkRestriction → profanityFilter', () => {
  it('a clean post goes through', async () => {
    const { app, saved } = postingApp();
    const { auth } = await createUser();
    const res = await request(app)
      .post('/threads')
      .set('Authorization', auth)
      .send({ title: 'DBMS lab doubt', body: 'This is crazy hard' });
    expect(res.status).toBe(201);
    expect(saved).toEqual(['DBMS lab doubt']);
  });

  it('a profane post is blocked and never saved, then the user is timed out', async () => {
    const { app, saved } = postingApp();
    const { auth } = await createUser();

    const blocked = await request(app)
      .post('/threads')
      .set('Authorization', auth)
      .send({ title: 'what the fuck', body: '' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error).toMatchObject({
      code: 'PROFANITY_BLOCKED',
      details: { action: 'timeout' },
    });
    expect(saved).toEqual([]);

    const clean = await request(app)
      .post('/threads')
      .set('Authorization', auth)
      .send({ title: 'sorry', body: 'ok' });
    expect(clean.status).toBe(429);
    expect(clean.body.error.code).toBe('TIMEOUT');
  });

  it('a second offence restricts the user for a day', async () => {
    const { app } = postingApp();
    const { user, auth } = await createUser('student', 'active', {
      strikes: 1,
      lastStrikeAt: new Date(),
    });
    const res = await request(app)
      .post('/threads')
      .set('Authorization', auth)
      .send({ title: 'hi', body: 'you bitch' });
    expect(res.body.error.details.action).toBe('restrict');

    const next = await request(app)
      .post('/threads')
      .set('Authorization', auth)
      .send({ title: 'hi', body: 'clean' });
    expect(next.status).toBe(403);
    expect(next.body.error.code).toBe('RESTRICTED');
    expect((await User.findById(user._id))?.restrictedUntil?.getTime()).toBeGreaterThan(
      Date.now() + 23 * 3600_000,
    );
  });
});
