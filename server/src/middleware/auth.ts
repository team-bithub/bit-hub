import type { RequestHandler } from 'express';
import { isValidObjectId } from 'mongoose';
import type { Role } from '@bithub/shared';
import { isProduction } from '../config/env';
import { forbidden, unauthorized } from '../lib/http';
import { User } from '../models/User';

export interface AuthUser {
  id: string;
  role: Role;
  displayName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// ---------------------------------------------------------------------------
// PLACEHOLDER, owned by Part A. Replace with the real JWT check (by day 2-3).
// Until then this dev stub reads the user id from the `x-dev-user-id` header
// and loads that user from the database. It refuses every request in
// production, so it can never be deployed by accident.
// ---------------------------------------------------------------------------
export const verifyJwt: RequestHandler = async (req, _res, next) => {
  if (isProduction) throw unauthorized('Authentication is not configured');
  const id = req.header('x-dev-user-id');
  if (!id || !isValidObjectId(id)) throw unauthorized();
  const user = await User.findById(id).lean();
  if (!user || user.status !== 'active') throw unauthorized();
  req.user = { id: String(user._id), role: user.role, displayName: user.displayName };
  next();
};

// Use after verifyJwt: requireRole('admin') or requireRole('teacher', 'admin').
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}
