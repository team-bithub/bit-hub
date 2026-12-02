import { z } from 'zod';
import { AUDIENCE_TAGS, type AudienceTag } from './constants.js';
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
}

export interface ThreadDetail extends ThreadSummary {
  body: string;
  /** The signed-in user's own vote on this thread; 0 if none. */
  myVote: VoteValue | 0;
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
