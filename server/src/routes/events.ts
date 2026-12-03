import { Router } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { z } from 'zod';
import {
  createEventSchema,
  eventStatusAt,
  EVENT_PAGE,
  SPONSORED_EVENTS_MAX,
  type CreateEventInput,
  type EventList,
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
  sponsorName?: string | null;
  happensAt?: Date | null;
  venue?: string | null;
}

const EVENT_FIELDS = 'title description startDate endDate sponsorName happensAt venue';

/** Registration is open from startDate to endDate, both inclusive. */
export function eventStatus(
  e: Pick<EventRow, 'startDate' | 'endDate'>,
  now = Date.now(),
): EventStatus {
  return eventStatusAt(e.startDate, e.endDate, now);
}

export async function findEvent(id: unknown): Promise<EventRow> {
  if (typeof id !== 'string' || !isValidObjectId(id)) throw notFound('Event');
  const event = await Event.findById(id, EVENT_FIELDS).lean<EventRow>();
  if (!event) throw notFound('Event');
  return event;
}

/**
 * Refuses a new sponsor when SPONSORED_EVENTS_MAX events that haven't closed are already
 * sponsored. Past events don't hold a slot. `except` is the event being changed.
 */
export async function assertSponsorSlot(endDate: Date, except?: Types.ObjectId) {
  if (endDate.getTime() < Date.now()) {
    throw new HttpError(409, 'CONFLICT', 'This event is over, so it can no longer be sponsored');
  }
  const taken = await Event.countDocuments({
    sponsorName: { $nin: [null, ''] },
    endDate: { $gte: new Date() },
    ...(except ? { _id: { $ne: except } } : {}),
  });
  if (taken >= SPONSORED_EVENTS_MAX) {
    throw new HttpError(
      409,
      'CONFLICT',
      `${SPONSORED_EVENTS_MAX} events are already sponsored. Remove the sponsor from one of them first.`,
    );
  }
}

/** Adds registration counts and the user's own registration to a batch of events (2 queries). */
export async function toViews(events: EventRow[], userId: Types.ObjectId): Promise<EventView[]> {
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
    sponsorName: e.sponsorName ?? null,
    happensAt: e.happensAt ? e.happensAt.toISOString() : null,
    venue: e.venue ?? null,
  }));
}

const listQuery = z.object({
  status: z.enum(['upcoming', 'open', 'closed']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** How many events of one status a page holds. Past events page in smaller steps. */
const pageSize = (s: EventStatus) => (s === 'closed' ? EVENT_PAGE.PAST : EVENT_PAGE.CURRENT);

/** Part B events: /api/events. Any signed-in member can browse and register. */
export function eventsRouter({ config }: AppDeps): Router {
  const router = Router();
  router.use(verifyJwt(config));

  // GET /api/events?status=upcoming|open|closed
  // Open and upcoming events soonest first; closed events most recent first.
  router.get('/', async (req, res) => {
    const { status, page } = listQuery.parse(req.query);
    const now = new Date();
    // One extra row tells us whether another page exists.
    const query = async (s: EventStatus, pageNo: number) => {
      const filter =
        s === 'upcoming'
          ? { startDate: { $gt: now } }
          : s === 'open'
            ? { startDate: { $lte: now }, endDate: { $gte: now } }
            : { endDate: { $lt: now } };
      const sort: Record<string, 1 | -1> =
        s === 'closed' ? { endDate: -1, _id: -1 } : { startDate: 1, _id: 1 };
      const size = pageSize(s);
      const rows = await Event.find(filter, EVENT_FIELDS)
        .sort(sort)
        .skip((pageNo - 1) * size)
        .limit(size + 1)
        .lean<EventRow[]>();
      const kept = rows.slice(0, size);
      // Sponsored events go first among open and upcoming ones (a stable sort keeps the rest).
      if (s !== 'closed') kept.sort((a, b) => Number(!a.sponsorName) - Number(!b.sponsorName));
      return { rows: kept, hasMore: rows.length > size };
    };

    let events: EventRow[];
    let hasMore: boolean;
    if (status) {
      ({ rows: events, hasMore } = await query(status, page));
    } else {
      // Unfiltered: each status gets its own query, open first, then upcoming, then the most
      // recent past events. hasMore says older past events exist (?status=closed&page=2).
      // (One query sorted by startDate and cut at 100 dropped the newest events.)
      const [open, upcoming, closed] = await Promise.all([
        query('open', 1),
        query('upcoming', 1),
        query('closed', 1),
      ]);
      events = [...open.rows, ...upcoming.rows, ...closed.rows];
      hasMore = closed.hasMore;
    }
    const body: EventList = { items: await toViews(events, currentUser(req)._id), hasMore };
    res.json(body);
  });

  // GET /api/events/:id
  router.get('/:id', async (req, res) => {
    const [view] = await toViews([await findEvent(req.params.id)], currentUser(req)._id);
    res.json(view);
  });

  // POST /api/events  (admin) create an event
  router.post('/', requireRole('admin'), validateBody(createEventSchema), async (req, res) => {
    const input = req.body as CreateEventInput;
    if (input.sponsorName) await assertSponsorSlot(input.endDate);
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
