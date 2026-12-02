import { Router } from 'express';
import type { Types } from 'mongoose';
import {
  ROLES,
  sponsorSchema,
  type EventStats,
  type Role,
  type SponsorInput,
  type SponsorView,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { requireRole, validateBody, verifyJwt } from '../middleware/index.js';
import { Event, EventRegistration, Sponsor } from '../models/index.js';
import { eventStatus, findEvent } from './events.js';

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
