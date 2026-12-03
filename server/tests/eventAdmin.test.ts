import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { EventRegistration } from '../src/models/index.js';
import { createUser, makeApp, useTestDb } from './helpers.js';

useTestDb();
beforeAll(async () => {
  await EventRegistration.syncIndexes(); // one registration per user per event
});

const app = makeApp();
const DAY = 24 * 3_600_000;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

const get = (auth: string, path: string) => request(app).get(path).set('Authorization', auth);
const post = (auth: string, path: string, body: object = {}) =>
  request(app).post(path).set('Authorization', auth).send(body);
const del = (auth: string, path: string) => request(app).delete(path).set('Authorization', auth);
const put = (auth: string, path: string, body: object) =>
  request(app).put(path).set('Authorization', auth).send(body);

async function makeEvent(
  auth: string,
  start: number,
  end: number,
  extra: Record<string, unknown> = {},
) {
  const res = await post(auth, '/api/events', {
    title: 'Hackathon 2027',
    description: '24-hour hackathon in the ISE seminar hall.',
    startDate: at(start),
    endDate: at(end),
    happensAt: at(Math.max(start, end) + DAY),
    venue: 'ISE seminar hall',
    ...extra,
  });
  return res;
}

describe('attendees (admin)', () => {
  it('lists who registered with their account name and e-mail; members cannot see it', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = (await makeEvent(admin.auth, -DAY, DAY)).body.id as string;
    await post(student.auth, `/api/events/${id}/register`).expect(201);

    const res = await get(admin.auth, `/api/admin/events/${id}/attendees`).expect(200);
    expect(res.body.items).toEqual([
      {
        user: { id: student.user.id, displayName: student.user.displayName, role: 'student' },
        realName: student.user.realName,
        email: student.user.email,
        registeredAt: expect.any(String),
        addedByAdmin: false,
      },
    ]);
    await get(student.auth, `/api/admin/events/${id}/attendees`).expect(403);
  });

  it('lets an admin register and unregister a member even after registration has closed', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = (await makeEvent(admin.auth, -3 * DAY, -DAY)).body.id as string;
    // The member can't, because the window has closed.
    await post(student.auth, `/api/events/${id}/register`).expect(409);

    const added = await post(admin.auth, `/api/admin/events/${id}/attendees`, {
      userId: student.user.id,
    }).expect(201);
    expect(added.body).toMatchObject({ email: student.user.email, addedByAdmin: true });
    const view = await get(student.auth, `/api/events/${id}`).expect(200);
    expect(view.body).toMatchObject({ registered: true, registrationCount: 1 });

    await post(admin.auth, `/api/admin/events/${id}/attendees`, { userId: student.user.id }).expect(
      409,
    );
    await del(admin.auth, `/api/admin/events/${id}/attendees/${student.user.id}`).expect(204);
    await del(admin.auth, `/api/admin/events/${id}/attendees/${student.user.id}`).expect(404);
    expect(await EventRegistration.countDocuments()).toBe(0);
  });

  it('only registers active members, and 404s unknown members or events', async () => {
    const admin = await createUser('admin');
    const pending = await createUser('student', 'pending');
    const id = (await makeEvent(admin.auth, -DAY, DAY)).body.id as string;
    await post(admin.auth, `/api/admin/events/${id}/attendees`, { userId: pending.user.id }).expect(
      409,
    );
    await post(admin.auth, `/api/admin/events/${id}/attendees`, {
      userId: 'a'.repeat(24),
    }).expect(404);
    await post(admin.auth, `/api/admin/events/${id}/attendees`, { userId: 'nope' }).expect(400);
    await get(admin.auth, `/api/admin/events/${'b'.repeat(24)}/attendees`).expect(404);
  });
});

describe('edit event (admin)', () => {
  it('changes the details, date and venue, keeping registrations', async () => {
    const admin = await createUser('admin');
    const student = await createUser('student');
    const id = (await makeEvent(admin.auth, -DAY, DAY)).body.id as string;
    await post(student.auth, `/api/events/${id}/register`).expect(201);
    const body = {
      title: 'Hackathon 2027 (new hall)',
      description: '24-hour hackathon, moved to the main auditorium.',
      startDate: at(-DAY),
      endDate: at(2 * DAY),
      happensAt: at(3 * DAY),
      venue: 'Main auditorium',
    };
    await put(student.auth, `/api/admin/events/${id}`, body).expect(403);
    const res = await put(admin.auth, `/api/admin/events/${id}`, body).expect(200);
    expect(res.body).toMatchObject({
      title: body.title,
      venue: 'Main auditorium',
      happensAt: body.happensAt,
      registrationCount: 1,
    });
    await put(admin.auth, `/api/admin/events/${id}`, { ...body, happensAt: at(-2 * DAY) }).expect(
      400,
    );
  });
});

describe('sponsored events', () => {
  it('shows the sponsor and lists sponsored events first', async () => {
    const admin = await createUser('admin');
    await makeEvent(admin.auth, -DAY, DAY, { title: 'Plain open event' });
    await makeEvent(admin.auth, -DAY, 2 * DAY, { title: 'Sponsored one', sponsorName: 'IEEE BIT' });
    const list = await get(admin.auth, '/api/events').expect(200);
    expect(list.body.items.map((e: { title: string }) => e.title)).toEqual([
      'Sponsored one',
      'Plain open event',
    ]);
    expect(list.body.items[0].sponsorName).toBe('IEEE BIT');
    expect(list.body.items[1].sponsorName).toBeNull();
  });

  it('allows at most two sponsored events that have not closed', async () => {
    const admin = await createUser('admin');
    // A past sponsored event doesn't hold a slot (inserted directly: it can't be created closed).
    const past = (await makeEvent(admin.auth, -3 * DAY, 3 * DAY)).body.id as string;
    await put(admin.auth, `/api/admin/events/${past}/sponsor`, { sponsorName: 'Old sponsor' });
    const { Event } = await import('../src/models/index.js');
    await Event.updateOne({ _id: past }, { endDate: new Date(Date.now() - DAY) });

    await makeEvent(admin.auth, -DAY, DAY, { sponsorName: 'A' }).then((r) =>
      expect(r.status).toBe(201),
    );
    const second = (await makeEvent(admin.auth, DAY, 3 * DAY)).body.id as string;
    await put(admin.auth, `/api/admin/events/${second}/sponsor`, { sponsorName: 'B' }).expect(200);

    const third = await makeEvent(admin.auth, -DAY, DAY, { sponsorName: 'C' });
    expect(third.status).toBe(409);
    expect(third.body.error.message).toMatch(/2 events are already sponsored/);
    const plain = (await makeEvent(admin.auth, -DAY, DAY)).body.id as string;
    await put(admin.auth, `/api/admin/events/${plain}/sponsor`, { sponsorName: 'C' }).expect(409);

    // Renaming an existing sponsor is fine; removing one frees a slot.
    await put(admin.auth, `/api/admin/events/${second}/sponsor`, { sponsorName: 'B2' }).expect(200);
    await put(admin.auth, `/api/admin/events/${second}/sponsor`, { sponsorName: null }).expect(200);
    await put(admin.auth, `/api/admin/events/${plain}/sponsor`, { sponsorName: 'C' }).expect(200);
  });

  it('refuses to sponsor an event that is over', async () => {
    const admin = await createUser('admin');
    const id = (await makeEvent(admin.auth, -3 * DAY, 3 * DAY)).body.id as string;
    const { Event } = await import('../src/models/index.js');
    await Event.updateOne({ _id: id }, { endDate: new Date(Date.now() - DAY) });
    const res = await put(admin.auth, `/api/admin/events/${id}/sponsor`, { sponsorName: 'X' });
    expect(res.status).toBe(409);
  });
});
