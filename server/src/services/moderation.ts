import type { ModerationAction } from '@bithub/shared';

// ---------------------------------------------------------------------------
// PLACEHOLDER, owned by Part A. Keep these two signatures: Part B's posting
// routes call them through services/moderatePost.ts.
// ---------------------------------------------------------------------------

// True if the text contains a banned word (allowlist: crazy, mad, idiot).
export function containsProfanity(_text: string): boolean {
  return false;
}

// Logs a Warning, updates the user's strikes and timeout/restriction,
// and returns what happened ('block', 'timeout' or 'restrict').
export async function recordOffence(_userId: string, _snippet: string): Promise<ModerationAction> {
  return 'block';
}
