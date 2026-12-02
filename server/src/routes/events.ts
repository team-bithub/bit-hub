import { Router } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { z } from 'zod';
import {
  createEventSchema,
  type CreateEventInput,
  type EventStatus,
  type EventView,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import {
  checkRestriction,
  currentUser,
  requireRole,
  validateBody,
  verifyJwt,
} from '../middleware/index.js';
import { Event, EventRegistration } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';

export interface EventRow {
  _id: Types.ObjectId;
  title: string;
  description: string;
  startDate: Date;
  endDate: Date;
}

/** Registration is open from startDate to endDate, both inclusive. */
export function eventStatus(
  e: Pick<EventRow, 'startDate' | 'endDate'>,
  now = Date.now(),
): EventStatus {
  if (now < e.startDate.getTime()) return 'upcoming';
  if (now > e.endDate.getTime()) return 'closed';
  return 'open';
}

export async function findEvent(id: unknown): Promise<EventRow> {
  if (typeof id !== 'string' || !isValidObjectId(id)) throw notFound('Event');
  const event = await Event.findById(id, 'title description startDate endDate').lean<EventRow>();
  if (!event) throw notFound('Event');
  return event;
}

/** Adds registration counts and the user's own registration to a batch of events (2 queries). */
async function toViews(events: EventRow[], userId: Types.ObjectId): Promise<EventView[]> {
  const ids = events.map((e) => e._id);
  const [counts, mine] = await Promise.all([
    EventRegistration.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { event: { $in: ids } } },
      { $group: { _id: '$event', n: { $sum: 1 } } },
    ]),
    EventRegistration.find({ event: { $in: ids }, user: userId }, 'event').lean(),
  ]);
  const countOf = new Map(counts.map((c) => [c._id.toString(), c.n]));
  const registered = new Set(mine.map((r) => r.event.toString()));
  const now = Date.now();
  return events.map((e) => ({
    id: e._id.toString(),
    title: e.title,
    description: e.description,
    startDate: e.startDate.toISOString(),
    endDate: e.endDate.toISOString(),
    status: eventStatus(e, now),
    registrationCount: countOf.get(e._id.toString()) ?? 0,
    registered: registered.has(e._id.toString()),
  }));
}

const listQuery = z.object({
  status: z.enum(['upcoming', 'open', 'closed']).optional(),
});

/** Part B events: /api/events. Any signed-in member can browse and register. */
export function eventsRouter({ config }: AppDeps): Router {
  const router = Router();
  router.use(verifyJwt(config));

  // GET /api/events?status=upcoming|open|closed
  // Open and upcoming events soonest first; closed events most recent first.
  router.get('/', async (req, res) => {
    const { status } = listQuery.parse(req.query);
    const now = new Date();
    const query = (s: EventStatus, limit: number) => {
      const filter =
        s === 'upcoming'
          ? { startDate: { $gt: now } }
          : s === 'open'
            ? { startDate: { $lte: now }, endDate: { $gte: now } }
            : { endDate: { $lt: now } };
      const sort: Record<string, 1 | -1> = s === 'closed' ? { endDate: -1 } : { startDate: 1 };
      return Event.find(filter, 'title description startDate endDate')
        .sort(sort)
        .limit(limit)
        .lean<EventRow[]>();
    };

    // Unfiltered: each status gets its own query and limit, open first, then upcoming, then the
    // most recent past events. (One query sorted by startDate and cut at 100 dropped the newest
    // events once there were more than 100.)
    const events = status
      ? await query(status, 100)
      : (
          await Promise.all([query('open', 100), query('upcoming', 100), query('closed', 30)])
        ).flat();
    const views = await toViews(events, currentUser(req)._id);
    res.json({ items: views });
  });

  // GET /api/events/:id
  router.get('/:id', async (req, res) => {
    const [view] = await toViews([await findEvent(req.params.id)], currentUser(req)._id);
    res.json(view);
  });

  // POST /api/events  (admin) create an event
  router.post('/', requireRole('admin'), validateBody(createEventSchema), async (req, res) => {
    const input = req.body as CreateEventInput;
    const event = await Event.create({ ...input, createdBy: currentUser(req)._id });
    const [view] = await toViews([event.toObject() as unknown as EventRow], currentUser(req)._id);
    res.status(201).json(view);
  });

  // POST /api/events/:id/register  one click, only while registration is open
  router.post('/:id/register', checkRestriction, async (req, res) => {
    const event = await findEvent(req.params.id);
    const status = eventStatus(event);
    if (status !== 'open') {
      throw new HttpError(
        409,
        'REGISTRATION_CLOSED',
        status === 'upcoming' ? 'Registration has not opened yet' : 'Registration has closed',
        { status, startDate: event.startDate.toISOString(), endDate: event.endDate.toISOString() },
      );
    }
    const user = currentUser(req);
    try {
      await EventRegistration.create({ event: event._id, user: user._id });
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      throw new HttpError(409, 'CONFLICT', 'You are already registered for this event');
    }
    const [view] = await toViews([event], user._id);
    res.status(201).json(view);
  });

  // DELETE /api/events/:id/register  cancel, also only while registration is open
  router.delete('/:id/register', async (req, res) => {
    const event = await findEvent(req.params.id);
    if (eventStatus(event) !== 'open') {
      throw new HttpError(
        409,
        'REGISTRATION_CLOSED',
        'Registration is not open, so it cannot be changed',
      );
    }
    const user = currentUser(req);
    await EventRegistration.deleteOne({ event: event._id, user: user._id });
    const [view] = await toViews([event], user._id);
    res.json(view);
  });

  return router;
}
