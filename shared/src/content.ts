import { z } from 'zod';
import { AUDIENCE_TAGS, type AudienceTag, type Role } from './constants.js';
import type { PublicUser } from './types.js';

// Part B: threads, answers, votes, events, sponsor strip.

export const VOTE_TARGETS = ['thread', 'answer'] as const;
export type VoteTarget = (typeof VOTE_TARGETS)[number];
export type VoteValue = 1 | -1;

/** POST /api/votes. value 0 removes the user's vote. */
export const castVoteSchema = z.object({
  targetType: z.enum(VOTE_TARGETS),
  targetId: z.string().regex(/^[a-f0-9]{24}$/i, { message: 'Invalid post id' }),
  value: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
});
export type CastVoteInput = z.infer<typeof castVoteSchema>;

/** Response of POST /api/votes: the post's new total and the user's own vote. */
export interface VoteResult {
  targetType: VoteTarget;
  targetId: string;
  score: number;
  myVote: VoteValue | 0;
}

export const CONTENT_LIMITS = {
  THREAD_TITLE_MIN: 5,
  THREAD_TITLE_MAX: 150,
  THREAD_BODY_MIN: 10,
  THREAD_BODY_MAX: 5000,
  ANSWER_BODY_MIN: 2,
  ANSWER_BODY_MAX: 5000,
  PAGE_SIZE: 20,
} as const;

export const createThreadSchema = z.object({
  title: z
    .string()
    .trim()
    .min(CONTENT_LIMITS.THREAD_TITLE_MIN)
    .max(CONTENT_LIMITS.THREAD_TITLE_MAX),
  body: z.string().trim().min(CONTENT_LIMITS.THREAD_BODY_MIN).max(CONTENT_LIMITS.THREAD_BODY_MAX),
  tag: z.enum(AUDIENCE_TAGS).default('all'),
});
export type CreateThreadInput = z.infer<typeof createThreadSchema>;

export const createAnswerSchema = z.object({
  body: z.string().trim().min(CONTENT_LIMITS.ANSWER_BODY_MIN).max(CONTENT_LIMITS.ANSWER_BODY_MAX),
});
export type CreateAnswerInput = z.infer<typeof createAnswerSchema>;

export interface ThreadSummary {
  id: string;
  title: string;
  tag: AudienceTag;
  score: number;
  answerCount: number;
  author: PublicUser;
  createdAt: string;
  /** The asker marked an answer as the one that solved it. */
  solved: boolean;
}

export interface ThreadDetail extends ThreadSummary {
  body: string;
  /** The signed-in user's own vote on this thread; 0 if none. */
  myVote: VoteValue | 0;
  /** The answer the asker accepted, or null. It is listed first. */
  acceptedAnswerId: string | null;
  /** The signed-in user saved this question. */
  bookmarked: boolean;
}

export interface AnswerView {
  id: string;
  body: string;
  score: number;
  author: PublicUser;
  createdAt: string;
  myVote: VoteValue | 0;
}

export interface ThreadWithAnswers {
  thread: ThreadDetail;
  answers: AnswerView[];
}

// ---------------------------------------------------------------------------
// Events: registration is open only between startDate and endDate (inclusive).
// ---------------------------------------------------------------------------

export const EVENT_LIMITS = {
  TITLE_MIN: 3,
  TITLE_MAX: 150,
  DESCRIPTION_MIN: 10,
  DESCRIPTION_MAX: 5000,
  SPONSOR_NAME_MAX: 80,
  VENUE_MIN: 2,
  VENUE_MAX: 120,
} as const;

/** At most this many events that haven't closed yet can be sponsored at once. */
export const SPONSORED_EVENTS_MAX = 2;

/** Who sponsors an event; blank or null means not sponsored. */
const sponsorNameField = z
  .string()
  .trim()
  .max(EVENT_LIMITS.SPONSOR_NAME_MAX)
  .nullish()
  .transform((v) => v || null);

/** POST /api/events (admin). Dates are ISO strings; endDate must be after startDate. */
const eventFields = z.object({
  title: z.string().trim().min(EVENT_LIMITS.TITLE_MIN).max(EVENT_LIMITS.TITLE_MAX),
  description: z
    .string()
    .trim()
    .min(EVENT_LIMITS.DESCRIPTION_MIN)
    .max(EVENT_LIMITS.DESCRIPTION_MAX),
  /** Registration window. */
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  /** When the event itself takes place. */
  happensAt: z.coerce.date(),
  venue: z
    .string()
    .trim()
    .min(EVENT_LIMITS.VENUE_MIN, { message: 'Say where it happens' })
    .max(EVENT_LIMITS.VENUE_MAX),
});

type EventDates = Pick<z.infer<typeof eventFields>, 'startDate' | 'endDate' | 'happensAt'>;
const datesInOrder = <T extends z.ZodType<EventDates>>(schema: T) =>
  schema
    .refine((e) => e.endDate > e.startDate, {
      message: 'Registration must close after it opens',
      path: ['endDate'],
    })
    .refine((e) => e.happensAt >= e.startDate, {
      message: "The event can't happen before registration opens",
      path: ['happensAt'],
    });

export const createEventSchema = datesInOrder(
  eventFields.extend({ sponsorName: sponsorNameField }),
);
export type CreateEventInput = z.infer<typeof createEventSchema>;

/** PUT /api/admin/events/:id: edit the details; the sponsor has its own endpoint. */
export const updateEventSchema = datesInOrder(eventFields);
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

/** PUT /api/admin/events/:id/sponsor. null removes the sponsor. */
export const eventSponsorSchema = z.object({ sponsorName: sponsorNameField });
export type EventSponsorInput = z.infer<typeof eventSponsorSchema>;

/** POST /api/admin/events/:id/attendees: an admin registers a member, whatever the window. */
export const addAttendeeSchema = z.object({ userId: z.string().regex(/^[0-9a-f]{24}$/i) });

/** upcoming: registration not open yet; open: register now; closed: registration over. */
export type EventStatus = 'upcoming' | 'open' | 'closed';

/**
 * Registration is open from startDate to endDate, both inclusive. Shared so the server enforces,
 * and the events page shows, the same rule.
 */
export function eventStatusAt(
  startDate: Date | string,
  endDate: Date | string,
  now: number = Date.now(),
): EventStatus {
  if (now < new Date(startDate).getTime()) return 'upcoming';
  if (now > new Date(endDate).getTime()) return 'closed';
  return 'open';
}

export interface EventView {
  id: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  status: EventStatus;
  registrationCount: number;
  /** Whether the signed-in user is registered. */
  registered: boolean;
  /** Set on a sponsored event; sponsored events are listed first. */
  sponsorName: string | null;
  /** When and where the event takes place; null on events created before these existed. */
  happensAt: string | null;
  venue: string | null;
}

/** GET /api/admin/events/:id/attendees: who registered, with their account name and e-mail. */
export interface EventAttendee {
  user: PublicUser;
  realName: string;
  email: string;
  registeredAt: string;
  /** An admin registered them, rather than the member themselves. */
  addedByAdmin: boolean;
}

/** Page sizes for GET /api/events: open and upcoming events per page, and past events per page. */
export const EVENT_PAGE = { CURRENT: 100, PAST: 30 } as const;

/**
 * GET /api/events. Unfiltered: open, then upcoming, then the most recent past events, and
 * hasMore says older past events exist (fetch ?status=closed&page=2 onwards). With ?status=:
 * one page of that status, and hasMore says another page exists.
 */
export interface EventList {
  items: EventView[];
  hasMore: boolean;
}

/** GET /api/admin/events/:id/stats: live registration numbers for admins. */
export interface EventStats {
  eventId: string;
  title: string;
  status: EventStatus;
  total: number;
  byRole: Record<Role, number>;
  /** Registrations per day (YYYY-MM-DD, Asia/Kolkata), oldest first. */
  byDay: { date: string; count: number }[];
  /** Most recent registrants, newest first (public fields only). */
  recent: { user: PublicUser; registeredAt: string }[];
}

// ---------------------------------------------------------------------------
// Sponsored strip: one banner at the top of the boards, managed by admins.
// ---------------------------------------------------------------------------

export const SPONSOR_TEXT_MAX = 200;

/** PUT /api/admin/sponsor. The link must be http(s), so no javascript: URLs reach the page. */
export const sponsorSchema = z.object({
  text: z.string().trim().min(1).max(SPONSOR_TEXT_MAX),
  link: z
    .url({ protocol: /^https?$/, message: 'Link must start with http:// or https://' })
    .max(500)
    .nullish()
    .transform((v) => v ?? null),
  active: z.boolean().default(true),
});
export type SponsorInput = z.infer<typeof sponsorSchema>;

export interface SponsorView {
  text: string;
  link: string | null;
  active: boolean;
  updatedAt: string;
}
