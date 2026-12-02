import jwt, { type SignOptions } from 'jsonwebtoken';
import type { AppConfig } from '../config/env.js';

interface TokenPayload {
  sub: string;
}

export function signToken(userId: string, cfg: AppConfig): string {
  return jwt.sign({}, cfg.jwtSecret, {
    subject: userId,
    expiresIn: cfg.jwtExpiresIn as SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/** Returns the user id, or null for a missing, expired or tampered token. */
export function verifyToken(token: string, cfg: AppConfig): string | null {
  try {
    const payload = jwt.verify(token, cfg.jwtSecret, { algorithms: ['HS256'] }) as TokenPayload;
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}
