import { useEffect, useState } from 'react';
import type { MeUser } from '@bithub/shared';
import { ApiRequestError, errorMessage } from './api';
import { formatRelative } from './format';

// Posting state shared by every page that lets members post, vote or register.

/**
 * Why the user cannot post right now, or null if they can. The server enforces this too; showing
 * it up front saves typing a post that would be refused.
 */
export function postingBlock(user: MeUser | null, now = Date.now()): string | null {
  if (!user) return null;
  if (user.restrictedUntil && new Date(user.restrictedUntil).getTime() > now) {
    return `You are restricted from posting. It ends ${formatRelative(user.restrictedUntil, now)}.`;
  }
  if (user.timeoutUntil && new Date(user.timeoutUntil).getTime() > now) {
    return `You are in a short timeout. You can post again ${formatRelative(user.timeoutUntil, now)}.`;
  }
  return null;
}

/**
 * postingBlock() for the current user that clears itself when the timeout or restriction ends,
 * so a 1-minute timeout does not need a page reload.
 */
export function usePostingBlock(user: MeUser | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  const block = postingBlock(user, now);
  const ends = [user?.timeoutUntil, user?.restrictedUntil]
    .map((d) => (d ? new Date(d).getTime() : 0))
    .filter((t) => t > now);
  const next = ends.length ? Math.min(...ends) : 0;

  useEffect(() => {
    if (!next) return;
    // setTimeout caps at ~24.8 days; re-check at least daily for long restrictions.
    const id = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now() + 500, 86_400_000));
    return () => clearTimeout(id);
    // `now` too: after a capped (daily) re-check `next` is unchanged, and the timer must re-arm.
  }, [next, now]);

  return block;
}

/**
 * A readable message for a failed post or vote. Timeouts and restrictions say when they end;
 * a blocked post keeps the server's explanation (strike, timeout or restriction).
 */
export function postErrorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    const until = (err.details as { until?: string } | undefined)?.until;
    if (err.code === 'TIMEOUT' && until) {
      return `You are in a short timeout. You can post again ${formatRelative(until)}.`;
    }
    if (err.code === 'RESTRICTED' && until) {
      return `You are restricted from posting. It ends ${formatRelative(until)}.`;
    }
  }
  return errorMessage(err);
}

/** Errors after which the user's own timeout/restriction may have changed. */
export function changesStanding(err: unknown): boolean {
  return (
    err instanceof ApiRequestError &&
    (err.code === 'PROFANITY_BLOCKED' || err.code === 'TIMEOUT' || err.code === 'RESTRICTED')
  );
}
