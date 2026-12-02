import type { Request, RequestHandler } from 'express';
import type { Role } from '@bithub/shared';
import type { AppConfig } from '../config/env.js';
import { User, type UserDoc } from '../models/User.js';
import { verifyToken } from '../services/tokens.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * Requires `Authorization: Bearer <jwt>`. Loads the user fresh from the DB on every request, so a
 * rejected account or a role change takes effect immediately rather than when the token expires.
 * Sets `req.user`.
 */
export function verifyJwt(cfg: AppConfig): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
    }
    const userId = verifyToken(token, cfg);
    const user = userId ? await User.findById(userId) : null;
    if (!user || user.status !== 'active') {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Your session is no longer valid; sign in again');
    }
    req.user = user;
    next();
  };
}

/** Use after verifyJwt. Example: `requireRole('admin')`, `requireRole('teacher', 'admin')`. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    const user = currentUser(req);
    if (!roles.includes(user.role as Role)) {
      throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to do this');
    }
    next();
  };
}

/**
 * Use after verifyJwt on routes that create content (ask, answer, vote, register for events).
 * 429 TIMEOUT during the 1-minute timeout; 403 RESTRICTED during a restriction.
 */
export const checkRestriction: RequestHandler = (req, _res, next) => {
  const user = currentUser(req);
  const now = Date.now();
  if (user.restrictedUntil && user.restrictedUntil.getTime() > now) {
    throw new HttpError(403, 'RESTRICTED', 'You are restricted from posting', {
      until: user.restrictedUntil.toISOString(),
    });
  }
  if (user.timeoutUntil && user.timeoutUntil.getTime() > now) {
    throw new HttpError(429, 'TIMEOUT', 'You are in a short timeout; try again shortly', {
      until: user.timeoutUntil.toISOString(),
    });
  }
  next();
};

/** The signed-in user inside a handler behind verifyJwt. Throws 401 if verifyJwt was skipped. */
export function currentUser(req: Request): UserDoc {
  if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  return req.user;
}
