import { MODERATION, type ModerationAction } from '@bithub/shared';
import { User } from '../models/User';
import { Warning } from '../models/Warning';
import { findProfanity } from './profanity';

// Owned by Part A. Part B's posting routes call these two through services/moderatePost.ts;
// the signatures are the contract agreed in PLAN.md, so keep them stable.

// True if the text contains a banned word (allowlist: crazy, mad, idiot). See services/profanity.ts.
export function containsProfanity(text: string): boolean {
  return findProfanity(text).length > 0;
}

// Records an offence for a post that has already been blocked (it is never saved) and returns
// what happened to the author:
// - strikes reset to 0 first if the last strike was more than 30 days ago
// - 1st strike: 1-minute timeout ('timeout')
// - 2nd+ strike: 1-day restriction ('restrict'), never shortening a longer one an admin set
// It is one atomic update, so two offences racing each other both count.
export async function recordOffence(
  userId: string,
  snippet: string,
  now: Date = new Date(),
): Promise<ModerationAction> {
  const resetCutoff = new Date(now.getTime() - MODERATION.strikeResetMs);
  const timeoutEnd = new Date(now.getTime() + MODERATION.timeoutMs);
  const restrictEnd = new Date(now.getTime() + MODERATION.restrictionMs);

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
    { returnDocument: 'after', updatePipeline: true, projection: { strikes: 1 } },
  ).lean();
  if (!user) throw new Error(`recordOffence: user ${userId} not found`);

  const action: ModerationAction = user.strikes >= 2 ? 'restrict' : 'timeout';
  await Warning.create({
    user: userId,
    postSnippet: snippet.slice(0, 300),
    action,
    strikesAfter: user.strikes,
  });
  return action;
}
