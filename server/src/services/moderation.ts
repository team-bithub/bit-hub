import { Types } from 'mongoose';
import { MODERATION, type OffenceResult } from '@bithub/shared';
import { User } from '../models/User.js';
import { Warning } from '../models/Warning.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * Record a profanity offence (the PLAN.md hand-off between Part A and Part B).
 *
 * The post is always blocked and never saved. This function only updates the author:
 * - strikes reset to 0 first if the last strike was more than 30 days ago
 * - 1st strike: 1-minute timeout (`timeoutUntil`)
 * - 2nd+ strike: 1-day restriction (`restrictedUntil`), never shortening a longer
 *   restriction an admin already set
 *
 * The update is a single atomic pipeline so two offences racing each other both count.
 */
export async function recordOffence(
  userId: Types.ObjectId | string,
  snippet: string,
  now: Date = new Date(),
): Promise<OffenceResult> {
  const resetCutoff = new Date(now.getTime() - MODERATION.STRIKE_RESET_MS);
  const timeoutEnd = new Date(now.getTime() + MODERATION.TIMEOUT_MS);
  const restrictEnd = new Date(now.getTime() + MODERATION.RESTRICTION_MS);

  const user = await User.findOneAndUpdate(
    { _id: userId },
    [
      {
        $set: {
          strikes: {
            $cond: [
              { $lt: [{ $ifNull: ['$lastStrikeAt', new Date(0)] }, resetCutoff] },
              1,
              { $add: [{ $ifNull: ['$strikes', 0] }, 1] },
            ],
          },
          lastStrikeAt: now,
        },
      },
      {
        $set: {
          timeoutUntil: { $cond: [{ $eq: ['$strikes', 1] }, timeoutEnd, '$timeoutUntil'] },
          restrictedUntil: {
            $cond: [
              { $gte: ['$strikes', 2] },
              { $max: [{ $ifNull: ['$restrictedUntil', new Date(0)] }, restrictEnd] },
              '$restrictedUntil',
            ],
          },
        },
      },
    ],
    // Mongoose 9 rejects update pipelines unless explicitly allowed (it does not cast them).
    { returnDocument: 'after', updatePipeline: true },
  );
  if (!user) throw new HttpError(404, 'NOT_FOUND', 'User not found');

  const action = user.strikes >= 2 ? 'restrict' : 'timeout';
  const until = (action === 'restrict' ? user.restrictedUntil : user.timeoutUntil) as Date;

  await Warning.create({
    user: user._id,
    postSnippet: snippet.slice(0, 200),
    action,
    strikesAfter: user.strikes,
  });

  return { blocked: true, action, strikes: user.strikes, until: until.toISOString() };
}
