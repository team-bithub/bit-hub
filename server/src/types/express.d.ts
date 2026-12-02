import type { UserDoc } from '../models/User.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyJwt: the signed-in, active user (fresh from the DB). */
      user?: UserDoc;
    }
  }
}

export {};
