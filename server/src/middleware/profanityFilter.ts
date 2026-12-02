import type { RequestHandler } from 'express';
import { findProfanity } from '../services/profanity.js';
import { recordOffence } from '../services/moderation.js';
import { currentUser } from './auth.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * Posting chain: `verifyJwt → checkRestriction → validate → profanityFilter(...) → controller`.
 *
 * Checks the named body fields. If any contains profanity, the request stops here with
 * 422 PROFANITY_BLOCKED: the post is never saved, a strike is recorded and the user gets a
 * timeout or restriction. Clean requests continue untouched, so the controller needs no
 * moderation code of its own.
 */
export function profanityFilter(fields: string[] = ['title', 'body']): RequestHandler {
  return async (req, _res, next) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = fields
      .map((f) => body[f])
      .filter((v): v is string => typeof v === 'string')
      .join('\n');

    if (text && findProfanity(text).length > 0) {
      const result = await recordOffence(currentUser(req)._id, text);
      const message =
        result.action === 'restrict'
          ? 'Your post was blocked for offensive language. You are restricted from posting for 1 day.'
          : 'Your post was blocked for offensive language. You can post again in 1 minute.';
      throw new HttpError(422, 'PROFANITY_BLOCKED', message, {
        action: result.action,
        until: result.until,
      });
    }
    next();
  };
}
