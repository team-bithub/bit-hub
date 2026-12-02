import { HttpError } from '../lib/http';
import { containsProfanity, recordOffence } from './moderation';

// Called by posting routes before anything is saved. A flagged post is blocked and never stored
// (PLAN.md, requirement 5); Part A's recordOffence decides the timeout or restriction.
export async function moderatePost(userId: string, ...texts: string[]): Promise<void> {
  const text = texts.join('\n');
  if (!containsProfanity(text)) return;
  const action = await recordOffence(userId, text.slice(0, 300));
  throw new HttpError(422, 'Your post contains language that is not allowed', { action });
}
