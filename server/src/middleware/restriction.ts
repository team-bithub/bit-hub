import type { RequestHandler } from 'express';
import { HttpError, unauthorized } from '../lib/http';

// Owned by Part A. Use after verifyJwt on routes that create content (ask, answer, vote,
// register for events). Blocks users whose timeoutUntil or restrictedUntil is in the future
// with HTTP 403; `details` says which and when it ends, e.g. { code: 'TIMEOUT', until }.
export const checkRestriction: RequestHandler = (req, _res, next) => {
  const user = req.user;
  if (!user) throw unauthorized();
  const now = Date.now();
  if (user.restrictedUntil && user.restrictedUntil.getTime() > now) {
    throw new HttpError(403, 'You are restricted from posting for now', {
      code: 'RESTRICTED',
      until: user.restrictedUntil.toISOString(),
    });
  }
  if (user.timeoutUntil && user.timeoutUntil.getTime() > now) {
    throw new HttpError(403, 'You are in a short timeout; try again in a minute', {
      code: 'TIMEOUT',
      until: user.timeoutUntil.toISOString(),
    });
  }
  next();
};
