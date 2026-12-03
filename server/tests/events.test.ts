import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { Event, EventRegistration, Sponsor } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await EventRegistration.syncIndexes(); // one registration per user per event
});

const app = makeApp();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

const get = (auth: string, path: string) => request(app).get(path).set('Authorization', auth);
const post = (auth: string, path: string, body: object = {}) =>
  request(app).post(path).set('Authorization', auth).send(body);
const del = (auth: string, path: string) => request(app).delete(path).set('Authorization', auth);
const put = (auth: string, path: string, body: object) =>
  request(app).put(path).set('Authorization', auth).send(body);

/** Creates an event through the API as an admin. Window is relative to now. */
async function makeEvent(
  admin: { auth: string },
  startOffset: number,
  endOffset: number,
  title = 'Hackathon 2027',
) {
  const res = await post(admin.auth, '/api/events', {
    title,
    description: '24-hour hackathon in the ISE seminar hall.',
    startDate: at(startOffset),
    endDate: at(endOffset),
    happensAt: at(Math.max(startOffset, endOffset) + DAY),
    venue: 'ISE seminar hall',
  }).expect(201);
  return res.body.id as string;
}

describe('events', () => {
  it('only admins can create events, and dates are validated', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const teacher = await createUser('teacher');
    const body = {
      title: 'Fest',
      description: 'Annual cultural fest.',
      startDate: at(0),
      endDate: at(DAY),
      happensAt: at(2 * DAY),
      venue: 'Main auditorium',
    };

    await post(student.auth, '/api/events', body).expect(403);
    await post(teacher.auth, '/api/events', body).expect(403);
    const created = await post(admin.auth, '/api/events', body).expect(201);
    expect(created.body).toMatchObject({
      title: 'Fest',
      status: 'open',
      registrationCount: 0,
      registered: false,
      venue: 'Main auditorium',
      happensAt: body.happensAt,
    });

    const backwards = await post(admin.auth, '/api/events', {
      ...body,
      startDate: at(DAY),
      endDate: at(0),
    }).expect(400);
    expect(backwards.body.error.code).toBe('VALIDATION_ERROR');
    await post(admin.auth, '/api/events', { ...body, startDate: 'not a date' }).expect(400);
    // The event itself can't be before registration opens, and needs a venue.
    const early = await post(admin.auth, '/api/events', { ...body, happensAt: at(-DAY) });
    expect(early.status).toBe(400);
    expect(JSON.stringify(early.body)).toMatch(/before registration opens/);
    await post(admin.auth, '/api/events', { ...body, venue: '' }).expect(400);
    await post(admin.auth, '/api/events', { ...body, happensAt: undefined }).expect(400);
    await request(app).get('/api/events').expect(401);
  });

  it('registers with one click only while registration is open', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const open = await makeEvent(admin, -HOUR, DAY);
    const upcoming = await makeEvent(admin, DAY, 2 * DAY);
    const closed = await makeEvent(admin, -2 * DAY, -DAY);

    const ok = await post(student.auth, `/api/events/${open}/register`).expect(201);
    expect(ok.body).toMatchObject({ status: 'open', registered: true, registrationCount: 1 });

    const early = await post(student.auth, `/api/events/${upcoming}/register`).expect(409);
    expect(early.body.error).toMatchObject({
      code: 'REGISTRATION_CLOSED',
      message: 'Registration has not opened yet',
    });
    const late = await post(student.auth, `/api/events/${closed}/register`).expect(409);
    expect(late.body.error).toMatchObject({
      code: 'REGISTRATION_CLOSED',
      message: 'Registration has closed',
    });
    expect(await EventRegistration.countDocuments()).toBe(1);
  });

  it('does not register the same user twice, even with simultaneous clicks', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = await makeEvent(admin, -HOUR, DAY);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => post(student.auth, `/api/events/${id}/register`)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await EventRegistration.countDocuments({ event: id })).toBe(1);
  });

  it('cancels a registration while open, but not after it closes', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = await makeEvent(admin, -HOUR, DAY);
    await post(student.auth, `/api/events/${id}/register`).expect(201);

    const cancelled = await del(student.auth, `/api/events/${id}/register`).expect(200);
    expect(cancelled.body).toMatchObject({ registered: false, registrationCount: 0 });

    await post(student.auth, `/api/events/${id}/register`).expect(201);
    await Event.updateOne({ _id: id }, { endDate: new Date(Date.now() - HOUR) });
    await del(student.auth, `/api/events/${id}/register`).expect(409);
    expect(await EventRegistration.countDocuments()).toBe(1);
  });

  it("lists events open first, with counts and the user's own registration", async () => {
    const admin = await createUser('admin');
    const a = await createUser('student');
    const b = await createUser('teacher');
    await makeEvent(admin, -2 * DAY, -DAY, 'Past talk');
    const open = await makeEvent(admin, -HOUR, DAY, 'Open workshop');
    await makeEvent(admin, DAY, 2 * DAY, 'Future fest');
    await post(a.auth, `/api/events/${open}/register`).expect(201);
    await post(b.auth, `/api/events/${open}/register`).expect(201);

    const all = await get(a.auth, '/api/events').expect(200);
    expect(all.body.items.map((e: { title: string }) => e.title)).toEqual([
      'Open workshop',
      'Future fest',
      'Past talk',
    ]);
    expect(all.body.items[0]).toMatchObject({ registrationCount: 2, registered: true });

    const forAdmin = await get(admin.auth, '/api/events').expect(200);
    expect(forAdmin.body.items[0]).toMatchObject({ registrationCount: 2, registered: false });

    for (const status of ['open', 'upcoming', 'closed']) {
      const res = await get(a.auth, `/api/events?status=${status}`).expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].status).toBe(status);
    }
    await get(a.auth, '/api/events?status=soon').expect(400);
    await get(a.auth, `/api/events/${open}`).expect(200);
    await get(a.auth, '/api/events/nope').expect(404);
    await get(a.auth, '/api/events/0123456789abcdef01234567').expect(404);
  });

  it('blocks registration during a timeout or restriction', async () => {
    const admin = await createUser('admin');
    const id = await makeEvent(admin, -HOUR, DAY);
    const timedOut = await createUser('student', 'active', {
      timeoutUntil: new Date(Date.now() + 60_000),
    });
    const restricted = await createUser('student', 'active', {
      restrictedUntil: new Date(Date.now() + DAY),
    });
    await post(timedOut.auth, `/api/events/${id}/register`).expect(429);
    await post(restricted.auth, `/api/events/${id}/register`).expect(403);
  });
});

describe('events list at scale', () => {
  it('never drops new open or upcoming events once there are more than 100 events', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    // 105 past events, created first, so they are the oldest by startDate.
    await Event.insertMany(
      Array.from({ length: 105 }, (_, i) => ({
        title: `Past event ${i}`,
        description: 'An event that has already happened.',
        startDate: new Date(Date.now() - (300 - i) * DAY),
        endDate: new Date(Date.now() - (299 - i) * DAY),
        createdBy: admin.user._id,
      })),
    );
    const openId = await makeEvent(admin, -HOUR, DAY, 'Open now');
    const upcomingId = await makeEvent(admin, 2 * DAY, 3 * DAY, 'Coming soon');

    const res = await get(student.auth, '/api/events').expect(200);
    const items = res.body.items as { id: string; status: string; endDate: string }[];
    expect(items.map((e) => e.id)).toEqual(expect.arrayContaining([openId, upcomingId]));
    expect(items[0]!.id).toBe(openId);
    expect(items[1]!.id).toBe(upcomingId);

    // Past events: most recent first.
    const past = items.filter((e) => e.status === 'closed');
    expect(past.length).toBeGreaterThan(0);
    const ends = past.map((e) => new Date(e.endDate).getTime());
    expect(ends).toEqual([...ends].sort((x, y) => y - x));
    expect(past).toHaveLength(30);
    expect(res.body.hasMore).toBe(true);
  });

  it('pages through every past event, newest first, with no gaps or repeats', async () => {
    const admin = await createUser('admin');
    await Event.insertMany(
      Array.from({ length: 65 }, (_, i) => ({
        title: `Past event ${i}`,
        description: 'An event that has already happened.',
        startDate: new Date(Date.now() - (300 - i) * DAY),
        endDate: new Date(Date.now() - (299 - i) * DAY),
        createdBy: admin.user._id,
      })),
    );
    const titles: string[] = [];
    const more: boolean[] = [];
    for (const page of [1, 2, 3]) {
      const res = await get(admin.auth, `/api/events?status=closed&page=${page}`).expect(200);
      titles.push(...res.body.items.map((e: { title: string }) => e.title));
      more.push(res.body.hasMore);
    }
    expect(more).toEqual([true, true, false]);
    expect(titles).toHaveLength(65);
    expect(new Set(titles).size).toBe(65);
    expect(titles[0]).toBe('Past event 64');
    expect(titles[64]).toBe('Past event 0');
    expect((await get(admin.auth, '/api/events?status=closed&page=0')).status).toBe(400);
  });
});

describe('admin event stats', () => {
  it('shows live totals by role and by day, and recent registrants without PII', async () => {
    const admin = await createUser('admin');
    const id = await makeEvent(admin, -HOUR, DAY);
    const users = [
      await createUser('student'),
      await createUser('student'),
      await createUser('teacher'),
      await createUser('alumni'),
    ];
    for (const u of users) await post(u.auth, `/api/events/${id}/register`).expect(201);

    const stats = await get(admin.auth, `/api/admin/events/${id}/stats`).expect(200);
    expect(stats.body).toMatchObject({
      eventId: id,
      status: 'open',
      total: 4,
      byRole: { student: 2, teacher: 1, alumni: 1, admin: 0 },
    });
    expect(stats.body.byDay).toHaveLength(1);
    expect(stats.body.byDay[0].count).toBe(4);
    expect(stats.body.recent).toHaveLength(4);
    expect(stats.body.recent[0].user.displayName).toBe(users[3]!.user.displayName); // newest first
    expect(JSON.stringify(stats.body)).not.toMatch(/Test User|1BI24IS|9876543210|@example\.com/);

    // A new registration shows up immediately.
    const late = await createUser('student');
    await post(late.auth, `/api/events/${id}/register`).expect(201);
    expect((await get(admin.auth, `/api/admin/events/${id}/stats`)).body.total).toBe(5);
  });

  it('is for admins only', async () => {
    const admin = await createUser('admin');
    const teacher = await createUser('teacher');
    const id = await makeEvent(admin, -HOUR, DAY);
    await get(teacher.auth, `/api/admin/events/${id}/stats`).expect(403);
    await request(app).get(`/api/admin/events/${id}/stats`).expect(401);
    await get(admin.auth, '/api/admin/events/0123456789abcdef01234567/stats').expect(404);
  });

  it('deleting an event removes its registrations', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = await makeEvent(admin, -HOUR, DAY);
    await post(student.auth, `/api/events/${id}/register`).expect(201);

    await del(student.auth, `/api/admin/events/${id}`).expect(403);
    await del(admin.auth, `/api/admin/events/${id}`).expect(204);
    expect(await Event.countDocuments()).toBe(0);
    expect(await EventRegistration.countDocuments()).toBe(0);
    await get(student.auth, `/api/events/${id}`).expect(404);
  });

  it('does not get in the way of Part A admin routes', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    await get(admin.auth, '/api/admin/users').expect(200);
    await get(student.auth, '/api/admin/users').expect(403);
  });
});

describe('sponsored strip', () => {
  it('admins set it; anyone can read the active strip', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    expect((await request(app).get('/api/sponsor').expect(200)).body).toEqual({ sponsor: null });

    await put(student.auth, '/api/admin/sponsor', { text: 'Ad' }).expect(403);
    const set = await put(admin.auth, '/api/admin/sponsor', {
      text: 'Hackathon by ISE Dept: register now',
      link: 'https://bit-bangalore.edu.in/hackathon',
    }).expect(200);
    expect(set.body.sponsor).toMatchObject({
      active: true,
      link: 'https://bit-bangalore.edu.in/hackathon',
    });

    const pub = await request(app).get('/api/sponsor').expect(200);
    expect(pub.body.sponsor.text).toBe('Hackathon by ISE Dept: register now');
  });

  it('keeps a single strip, can be switched off, and rejects unsafe links', async () => {
    const admin = await createUser('admin');
    await put(admin.auth, '/api/admin/sponsor', { text: 'First' }).expect(200);
    await put(admin.auth, '/api/admin/sponsor', { text: 'Second', active: false }).expect(200);
    expect(await Sponsor.countDocuments()).toBe(1);

    expect((await request(app).get('/api/sponsor')).body.sponsor).toBeNull();
    const adminView = await get(admin.auth, '/api/admin/sponsor').expect(200);
    expect(adminView.body.sponsor).toMatchObject({ text: 'Second', active: false, link: null });

    await put(admin.auth, '/api/admin/sponsor', { text: 'x', link: 'javascript:alert(1)' }).expect(
      400,
    );
    await put(admin.auth, '/api/admin/sponsor', { text: 'x', link: 'ftp://files' }).expect(400);
    await put(admin.auth, '/api/admin/sponsor', { text: '' }).expect(400);
    await put(admin.auth, '/api/admin/sponsor', { text: 'y'.repeat(201) }).expect(400);
  });
});
