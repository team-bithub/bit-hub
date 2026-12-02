import type { RequestHandler } from 'express';

// ---------------------------------------------------------------------------
// PLACEHOLDER, owned by Part A. The real version blocks users whose
// timeoutUntil or restrictedUntil is in the future (HTTP 403 with the
// time it ends). For now it lets every signed-in user through.
// ---------------------------------------------------------------------------
export const checkRestriction: RequestHandler = (_req, _res, next) => {
  next();
};
