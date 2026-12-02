import { Router } from 'express';
import type { Types } from 'mongoose';
import {
  castVoteSchema,
  type CastVoteInput,
  type Role,
  type VoteResult,
  type VoteValue,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { checkRestriction, currentUser, validateBody, verifyJwt } from '../middleware/index.js';
import { Answer, Thread, Vote } from '../models/index.js';
import { canAccess } from '../services/audience.js';
import { HttpError, notFound } from '../utils/HttpError.js';

type Key = { user: Types.ObjectId; targetType: CastVoteInput['targetType']; targetId: string };

/**
 * Loads the post being voted on and checks the voter may see it (an answer inherits its thread's
 * audience tag). Hidden posts return 404 so their existence is not revealed. Returns the author.
 */
async function loadTarget(input: CastVoteInput, role: Role): Promise<Types.ObjectId> {
  if (input.targetType === 'thread') {
    const thread = await Thread.findById(input.targetId, 'author tag').lean();
    if (!thread || !canAccess(role, thread.tag)) throw notFound('Post');
    return thread.author;
  }
  const answer = await Answer.findById(input.targetId, 'author thread').lean();
  const thread = answer ? await Thread.findById(answer.thread, 'tag').lean() : null;
  if (!answer || !thread || !canAccess(role, thread.tag)) throw notFound('Post');
  return answer.author;
}

/**
 * Sets (or with 0 removes) the user's vote and returns the value it replaced (0 if none).
 * One Vote document per user per post, enforced by the unique index; findOneAndUpdate is atomic,
 * so two quick clicks each see the value the other left and the score stays correct.
 */
async function swapVote(key: Key, value: VoteValue | 0): Promise<VoteValue | 0> {
  if (value === 0) {
    const old = await Vote.findOneAndDelete(key).lean();
    return (old?.value as VoteValue | undefined) ?? 0;
  }
  const upsert = () =>
    Vote.findOneAndUpdate(
      key,
      { $set: { value } },
      { upsert: true, returnDocument: 'before' },
    ).lean();
  let old;
  try {
    old = await upsert();
  } catch (err) {
    // Two first-time votes raced and both tried to insert; the loser retries as an update.
    if ((err as { code?: number }).code !== 11000) throw err;
    old = await upsert();
  }
  return (old?.value as VoteValue | undefined) ?? 0;
}

/** Applies the change to the post's cached score with $inc (PLAN.md: newValue - oldValue). */
async function applyDelta(input: CastVoteInput, delta: number): Promise<number> {
  const update = delta === 0 ? {} : { $inc: { score: delta } };
  const opts = { returnDocument: 'after' as const, projection: { score: 1 } };
  const doc =
    input.targetType === 'thread'
      ? await Thread.findByIdAndUpdate(input.targetId, update, opts).lean()
      : await Answer.findByIdAndUpdate(input.targetId, update, opts).lean();
  return doc?.score ?? 0;
}

/** Part B voting: /api/votes. Votes are anonymous; only totals and your own vote are returned. */
export function votesRouter({ config }: AppDeps): Router {
  const router = Router();

  // POST /api/votes  { targetType, targetId, value: 1 | -1 | 0 }
  router.post(
    '/',
    verifyJwt(config),
    checkRestriction,
    validateBody(castVoteSchema),
    async (req, res) => {
      const user = currentUser(req);
      const input = req.body as CastVoteInput;

      const authorId = await loadTarget(input, user.role as Role);
      if (authorId.equals(user._id)) {
        throw new HttpError(403, 'FORBIDDEN', 'You cannot vote on your own post');
      }

      const key: Key = { user: user._id, targetType: input.targetType, targetId: input.targetId };
      const previous = await swapVote(key, input.value);
      const score = await applyDelta(input, input.value - previous);

      const body: VoteResult = {
        targetType: input.targetType,
        targetId: input.targetId,
        score,
        myVote: input.value,
      };
      res.json(body);
    },
  );

  return router;
}
