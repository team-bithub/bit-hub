import type { RequestHandler } from 'express';
import type { Role } from '@bithub/shared';
import { forbidden, unauthorized } from '../lib/http';
import { User } from '../models/User';
import { verifyToken } from '../services/tokens';

export interface AuthUser {
  id: string;
  role: Role;
  displayName: string;
  // Read by checkRestriction.
  timeoutUntil: Date | null;
  restrictedUntil: Date | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// Owned by Part A. Requires `Authorization: Bearer <token>` from POST /api/auth/login.
// The user is reloaded on every request, so a rejected account or a role change takes effect
// immediately rather than when the token expires. Only public fields are loaded (PII is select:false).
export const verifyJwt: RequestHandler = async (req, _res, next) => {
  const [scheme, token] = (req.header('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  const userId = verifyToken(token);
  const user = userId
    ? await User.findById(userId, 'role displayName status timeoutUntil restrictedUntil').lean()
    : null;
  if (!user || user.status !== 'active') throw unauthorized('Your session has ended; sign in again');
  req.user = {
    id: String(user._id),
    role: user.role,
    displayName: user.displayName,
    timeoutUntil: user.timeoutUntil ?? null,
    restrictedUntil: user.restrictedUntil ?? null,
  };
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
