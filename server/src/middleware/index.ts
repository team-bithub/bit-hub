/**
 * Public middleware for Part B. Typical posting route:
 *
 *   const auth = verifyJwt(config);
 *   router.post('/threads', auth, checkRestriction, validateBody(threadSchema),
 *     profanityFilter(['title', 'body']), createThread);
 *
 * Inside a handler, `currentUser(req)` returns the signed-in user. Send only
 * `toPublicUser(user)` (utils/serialize.ts) in responses, never the user document itself.
 */
export { verifyJwt, requireRole, checkRestriction, currentUser } from './auth.js';
export { profanityFilter } from './profanityFilter.js';
export { validateBody } from './validate.js';
