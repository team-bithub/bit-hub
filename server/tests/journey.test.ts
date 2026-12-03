import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Answer } from '../src/models/index.js';
import { User } from '../src/models/User.js';
import { createUser, fakeAi, makeApp, register, studentForm, useTestDb } from './helpers.js';

useTestDb();

const DAY = 24 * 60 * 60_000;
/** Real name, USN, phone and e-mail from studentForm(): none may appear in a member's view. */
const PII = ['Atul Krishna', '1BI24IS029', '9876543210', '1bi24is029@'];

/**
 * The final walkthrough from PLAN.md ("Verification"), as one test through the real HTTP API:
 * register → admin approves → post → vote → profanity strike → restriction → event registration.
 * Each rule also has its own focused test; this one proves the pieces work together.
 */
describe('end-to-end journey', () => {
  it('runs a member from sign-up to event registration', async () => {
    const app = makeApp();
    const api = (auth?: string) => ({
      get: (url: string) =>
        request(app)
          .get(url)
          .set('Authorization', auth ?? ''),
      post: (url: string, body?: object) =>
        request(app)
          .post(url)
          .set('Authorization', auth ?? '')
          .send(body),
    });
    const admin = await createUser('admin');
    const teacher = await createUser('teacher');
    const alumni = await createUser('alumni');

    // 1. Sign up: account starts pending, the AI score is stored, and it cannot sign in yet.
    fakeAi.next = 8;
    const signup = await register(app, studentForm());
    expect(signup.status).toBe(201);
    expect(signup.body.user.status).toBe('pending');
    const credentials = { email: '1bi24is029@bit-bangalore.edu.in', password: 'Secret123' };
    const early = await api().post('/api/auth/login', credentials);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('ACCOUNT_PENDING');

    // 2. Admin finds the sign-up in the queue (with PII, admins only) and approves it.
    const queue = await api(admin.auth).get('/api/admin/users?status=pending');
    const pending = queue.body.items.find(
      (u: { displayName: string }) => u.displayName === 'atul_k',
    );
    expect(pending).toBeTruthy();
    const pii = await api(admin.auth).get(`/api/admin/users/${pending.id}/pii`);
    expect(pii.body.user.realName).toBe('Atul Krishna');
    expect((await api(admin.auth).post(`/api/admin/users/${pending.id}/approve`, {})).status).toBe(
      200,
    );

    // 3. Now the student can sign in.
    const login = await api().post('/api/auth/login', credentials);
    expect(login.status).toBe(200);
    const student = `Bearer ${login.body.token}`;
    expect((await api(student).get('/api/auth/me')).body.user.status).toBe('active');

    // 4. Boards: a teachers-only thread is invisible to the student, even by id.
    const staffThread = await api(teacher.auth).post('/api/threads', {
      title: 'Internal: exam duty roster',
      body: 'Please check your invigilation slots for next week.',
      tag: 'teachers',
    });
    expect(staffThread.status).toBe(201);
    const list = await api(student).get('/api/threads');
    expect(list.body.items.map((t: { id: string }) => t.id)).not.toContain(staffThread.body.id);
    expect((await api(student).get(`/api/threads/${staffThread.body.id}`)).status).toBe(404);

    // 5. The student asks on the students board; alumni answer; teachers cannot see it.
    const ask = await api(student).post('/api/threads', {
      title: 'How do I apply for the hostel?',
      body: 'Where is the form, and what is the deadline?',
      tag: 'students',
    });
    expect(ask.status).toBe(201);
    const threadId = ask.body.id as string;
    const answer = await api(alumni.auth).post(`/api/threads/${threadId}/answers`, {
      body: 'Hostel office near Gate 2. Deadline is the 15th.',
    });
    expect(answer.status).toBe(201);
    expect((await api(teacher.auth).get(`/api/threads/${threadId}`)).status).toBe(404);

    // 6. Voting: one vote per member, a changed vote moves the score by the difference,
    //    and nobody can vote on their own post.
    const vote = (auth: string, value: number) =>
      api(auth).post('/api/votes', { targetType: 'thread', targetId: threadId, value });
    expect((await vote(alumni.auth, 1)).body.score).toBe(1);
    expect((await vote(alumni.auth, 1)).body.score).toBe(1);
    expect((await vote(alumni.auth, -1)).body.score).toBe(-1);
    expect((await vote(admin.auth, 1)).body.score).toBe(0);
    expect((await vote(student, 1)).status).toBe(403);

    // 7. No PII anywhere a member can read.
    const view = await api(alumni.auth).get(`/api/threads/${threadId}`);
    const text = JSON.stringify([view.body, (await api(alumni.auth).get('/api/threads')).body]);
    for (const value of PII) expect(text).not.toContain(value);
    expect(view.body.thread.author).toEqual({
      id: pending.id,
      displayName: 'atul_k',
      role: 'student',
      avatar: null,
    });

    // 8. Profanity, 1st offence: blocked, never saved, 1-minute timeout.
    const rude = { body: 'this hostel is shit honestly' };
    const first = await api(student).post(`/api/threads/${threadId}/answers`, rude);
    expect(first.status).toBe(422);
    expect(first.body.error.code).toBe('PROFANITY_BLOCKED');
    expect(await Answer.countDocuments({ thread: threadId })).toBe(1);
    const timedOut = await api(student).post(`/api/threads/${threadId}/answers`, {
      body: 'Sorry about that.',
    });
    expect(timedOut.status).toBe(429);
    expect(timedOut.body.error.code).toBe('TIMEOUT');

    // 9. After the timeout, a 2nd offence restricts posting (and voting, registering) for a day.
    await User.updateOne({ _id: pending.id }, { timeoutUntil: new Date(Date.now() - 1000) });
    const second = await api(student).post(`/api/threads/${threadId}/answers`, rude);
    expect(second.body.error.code).toBe('PROFANITY_BLOCKED');
    const restricted = await User.findById(pending.id);
    expect(restricted!.restrictedUntil!.getTime()).toBeGreaterThan(Date.now() + DAY - 60_000);
    const asking = await api(student).post('/api/threads', {
      title: 'Another question',
      body: 'Trying to post while restricted.',
      tag: 'students',
    });
    expect(asking.body.error.code).toBe('RESTRICTED');
    const warnings = await api(admin.auth).get('/api/admin/warnings');
    expect(warnings.body.items).toHaveLength(2);

    // 10. Events: registration is refused while restricted, then works once the admin lifts it.
    const now = Date.now();
    const event = await api(admin.auth).post('/api/events', {
      title: 'Hackathon 2026',
      description: '24-hour hackathon in the ISE block.',
      startDate: new Date(now - DAY).toISOString(),
      endDate: new Date(now + 2 * DAY).toISOString(),
      happensAt: new Date(now + 3 * DAY).toISOString(),
      venue: 'ISE block',
    });
    const upcoming = await api(admin.auth).post('/api/events', {
      title: 'Placement talk',
      description: 'Alumni on interview preparation.',
      startDate: new Date(now + 2 * DAY).toISOString(),
      endDate: new Date(now + 4 * DAY).toISOString(),
      happensAt: new Date(now + 5 * DAY).toISOString(),
      venue: 'Main auditorium',
    });
    const registerFor = (id: string) => api(student).post(`/api/events/${id}/register`);
    expect((await registerFor(event.body.id)).body.error.code).toBe('RESTRICTED');

    const lift = await api(admin.auth).post(`/api/admin/users/${pending.id}/restriction`, {
      action: 'lift',
    });
    expect(lift.status).toBe(200);
    const joined = await registerFor(event.body.id);
    expect(joined.status).toBe(201);
    expect(joined.body).toMatchObject({ registered: true, registrationCount: 1 });
    expect((await registerFor(event.body.id)).status).toBe(409);
    expect((await registerFor(upcoming.body.id)).body.error.code).toBe('REGISTRATION_CLOSED');

    // 11. The admin sees the registration live.
    const stats = await api(admin.auth).get(`/api/admin/events/${event.body.id}/stats`);
    expect(stats.body).toMatchObject({ total: 1, byRole: { student: 1 } });
    expect(stats.body.recent[0].user.displayName).toBe('atul_k');
  });
});
