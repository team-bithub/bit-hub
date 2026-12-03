import { Router } from 'express';
import { Types } from 'mongoose';
import {
  addAttendeeSchema,
  eventSponsorSchema,
  updateEventSchema,
  type UpdateEventInput,
  ROLES,
  sponsorSchema,
  type EventAttendee,
  type EventSponsorInput,
  type EventStats,
  type Role,
  type SponsorInput,
  type SponsorView,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { currentUser, requireRole, validateBody, verifyJwt } from '../middleware/index.js';
import { Event, EventRegistration, Sponsor, User } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { assertSponsorSlot, eventStatus, findEvent, toViews, type EventRow } from './events.js';

const TIMEZONE = 'Asia/Kolkata';
const RECENT_LIMIT = 10;

interface SponsorRow {
  text: string;
  link?: string | null;
  active: boolean;
  updatedAt: Date;
}

function toSponsorView(s: SponsorRow): SponsorView {
  return {
    text: s.text,
    link: s.link ?? null,
    active: s.active,
    updatedAt: s.updatedAt.toISOString(),
  };
}

interface AttendeeUser {
  _id: Types.ObjectId;
  displayName: string;
  role: Role;
  realName: string;
  email: string;
}

function toAttendee(u: AttendeeUser, registeredAt: Date, addedByAdmin: boolean): EventAttendee {
  return {
    user: { id: u._id.toString(), displayName: u.displayName, role: u.role },
    realName: u.realName,
    email: u.email,
    registeredAt: registeredAt.toISOString(),
    addedByAdmin,
  };
}

/** GET /api/sponsor: the active strip, or null. Public, so it can show on any page. */
export function sponsorRouter(): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const s = await Sponsor.findOne({ active: true }).lean<SponsorRow>();
    res.json({ sponsor: s ? toSponsorView(s) : null });
  });
  return router;
}

/** Part B admin tabs: /api/admin/events and /api/admin/sponsor (admins only). */
export function adminContentRouter({ config }: AppDeps): Router {
  const router = Router();
  // Scoped to this router's own paths, so /api/admin/users requests pass straight through to
  // Part A's router (mounted after this one) without being authenticated twice.
  router.use(['/events', '/sponsor'], verifyJwt(config), requireRole('admin'));

  // GET /api/admin/events/:id/stats  live registration numbers
  router.get('/events/:id/stats', async (req, res) => {
    const event = await findEvent(req.params.id);
    const [byRoleRows, byDayRows, recentRows] = await Promise.all([
      EventRegistration.aggregate<{ _id: Role; n: number }>([
        { $match: { event: event._id } },
        { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u' } },
        { $unwind: '$u' },
        { $group: { _id: '$u.role', n: { $sum: 1 } } },
      ]),
      EventRegistration.aggregate<{ _id: string; n: number }>([
        { $match: { event: event._id } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TIMEZONE } },
            n: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      EventRegistration.find({ event: event._id })
        .sort({ createdAt: -1 })
        .limit(RECENT_LIMIT)
        .populate<{ user: { _id: Types.ObjectId; displayName: string; role: Role } | null }>(
          'user',
          'displayName role',
        )
        .lean(),
    ]);

    const byRole = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Role, number>;
    for (const row of byRoleRows) byRole[row._id] = row.n;

    const body: EventStats = {
      eventId: event._id.toString(),
      title: event.title,
      status: eventStatus(event),
      total: await EventRegistration.countDocuments({ event: event._id }),
      byRole,
      byDay: byDayRows.map((d) => ({ date: d._id, count: d.n })),
      recent: recentRows.map((r) => ({
        user: r.user
          ? { id: r.user._id.toString(), displayName: r.user.displayName, role: r.user.role }
          : { id: '', displayName: 'Deleted user', role: 'student' },
        registeredAt: r.createdAt.toISOString(),
      })),
    };
    res.json(body);
  });

  // PUT /api/admin/events/:id/sponsor  { sponsorName | null }  mark or unmark as sponsored
  router.put('/events/:id/sponsor', validateBody(eventSponsorSchema), async (req, res) => {
    const event = await findEvent(req.params.id);
    const { sponsorName } = req.body as EventSponsorInput;
    if (sponsorName && !event.sponsorName) await assertSponsorSlot(event.endDate, event._id);
    await Event.updateOne({ _id: event._id }, { sponsorName });
    res.json({ id: event._id.toString(), sponsorName });
  });

  // GET /api/admin/events/:id/attendees  everyone registered, with account name and e-mail
  router.get('/events/:id/attendees', async (req, res) => {
    const event = await findEvent(req.params.id);
    const rows = await EventRegistration.find({ event: event._id })
      .sort({ createdAt: 1 })
      .populate<{ user: AttendeeUser | null }>('user', 'displayName role realName email')
      .lean();
    const items: EventAttendee[] = rows
      .filter((r): r is typeof r & { user: AttendeeUser } => r.user !== null)
      .map((r) => toAttendee(r.user, r.createdAt, Boolean(r.addedBy)));
    res.json({ items });
  });

  // POST /api/admin/events/:id/attendees  { userId }  register a member, open window or not
  router.post('/events/:id/attendees', validateBody(addAttendeeSchema), async (req, res) => {
    const event = await findEvent(req.params.id);
    const user = await User.findById(
      (req.body as { userId: string }).userId,
      'displayName role realName email status',
    ).lean<AttendeeUser & { status: string }>();
    if (!user) throw new HttpError(404, 'NOT_FOUND', 'Member not found');
    if (user.status !== 'active') {
      throw new HttpError(409, 'CONFLICT', 'Only active members can be registered');
    }
    try {
      const reg = await EventRegistration.create({
        event: event._id,
        user: user._id,
        addedBy: currentUser(req)._id,
      });
      res.status(201).json(toAttendee(user, reg.createdAt, true));
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      throw new HttpError(409, 'CONFLICT', `${user.displayName} is already registered`);
    }
  });

  // DELETE /api/admin/events/:id/attendees/:userId  unregister a member, open window or not
  router.delete('/events/:id/attendees/:userId', async (req, res) => {
    const event = await findEvent(req.params.id);
    const userId = req.params.userId;
    if (!Types.ObjectId.isValid(userId)) throw new HttpError(404, 'NOT_FOUND', 'Not registered');
    const { deletedCount } = await EventRegistration.deleteOne({ event: event._id, user: userId });
    if (deletedCount === 0) throw new HttpError(404, 'NOT_FOUND', 'Not registered');
    res.status(204).end();
  });

  // PUT /api/admin/events/:id  edit title, description, dates and venue (registrations stay)
  router.put('/events/:id', validateBody(updateEventSchema), async (req, res) => {
    const event = await findEvent(req.params.id);
    const input = req.body as UpdateEventInput;
    const updated = await Event.findByIdAndUpdate(event._id, input, { new: true }).lean<EventRow>();
    const [view] = await toViews([updated!], currentUser(req)._id);
    res.json(view);
  });

  // DELETE /api/admin/events/:id  removes the event and its registrations
  router.delete('/events/:id', async (req, res) => {
    const event = await findEvent(req.params.id);
    await EventRegistration.deleteMany({ event: event._id });
    await Event.deleteOne({ _id: event._id });
    res.status(204).end();
  });

  // GET /api/admin/sponsor  the strip, including when it is switched off
  router.get('/sponsor', async (_req, res) => {
    const s = await Sponsor.findOne().lean<SponsorRow>();
    res.json({ sponsor: s ? toSponsorView(s) : null });
  });

  // PUT /api/admin/sponsor  { text, link?, active? }  there is only ever one strip
  router.put('/sponsor', validateBody(sponsorSchema), async (req, res) => {
    const input = req.body as SponsorInput;
    const s = await Sponsor.findOneAndUpdate(
      {},
      { $set: input },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
      },
    ).lean<SponsorRow>();
    res.json({ sponsor: toSponsorView(s!) });
  });

  return router;
}
