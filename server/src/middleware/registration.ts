import type { RequestHandler } from 'express';
import multer from 'multer';
import {
  AI_REJECT_THRESHOLD,
  ID_CARD,
  type RegisterCheckInput,
  type RegisterInput,
} from '@bithub/shared';
import type { AppConfig } from '../config/env.js';
import { User } from '../models/User.js';
import type { AiImageChecker } from '../services/aiImageCheck.js';
import { checkEmailRule } from '../services/emailRules.js';
import { HttpError } from '../utils/HttpError.js';

// Register chain: uploadIdCard → requireIdCard → validate → emailRule → checkDuplicates → aiCheck → controller

/** Multer, in memory only: the file goes to the ID card store after every check passes. */
export const uploadIdCard: RequestHandler = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ID_CARD.MAX_BYTES, files: 1, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if ((ID_CARD.MIME_TYPES as readonly string[]).includes(file.mimetype)) cb(null, true);
    else cb(new HttpError(400, 'ID_CARD_INVALID', 'ID card must be a JPEG, PNG or WebP image'));
  },
}).single(ID_CARD.FIELD);

/** The browser-supplied MIME type can lie; check the file's actual signature. */
export function looksLikeImage(buf: Buffer, mime: string): boolean {
  if (mime === 'image/jpeg')
    return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png')
    return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp')
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  return false;
}

export const requireIdCard: RequestHandler = (req, _res, next) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'ID_CARD_INVALID', 'Upload a photo of your college ID card');
  if (!looksLikeImage(file.buffer, file.mimetype)) {
    throw new HttpError(400, 'ID_CARD_INVALID', 'The uploaded file is not a valid image');
  }
  next();
};

export function emailRule(cfg: AppConfig): RequestHandler {
  return (req, _res, next) => {
    const input = req.body as RegisterInput;
    const problem = checkEmailRule(input.role, input.email, input.usn, cfg);
    if (problem) throw new HttpError(400, 'EMAIL_RULE', problem);
    next();
  };
}

/**
 * Runs before the (paid, slow) AI check. E-mail, USN and display name must be unused.
 * A previously rejected account does not block a fresh attempt; it is replaced on success.
 */
export const checkDuplicates: RequestHandler = async (req, res, next) => {
  res.locals.replaceRejected = await assertAvailable(req.body as RegisterInput);
  next(); // the rejected ones are removed by the controller once the new account is saved
};

/**
 * Throws 409 CONFLICT if a pending, active or suspended account already uses this e-mail, USN or
 * display name; `details.fields` names which. Returns earlier rejected accounts that match,
 * since those don't block a new attempt.
 */
export async function assertAvailable(input: RegisterCheckInput) {
  const or: Record<string, string>[] = [
    { email: input.email },
    { displayNameLower: input.displayName.toLowerCase() },
  ];
  if (input.usn) or.push({ usn: input.usn });

  const existing = await User.find({ $or: or }).select(
    'email usn displayNameLower status idCardRef',
  );
  const blocking = existing.filter((u) => u.status !== 'rejected');
  if (blocking.length === 0) return existing;

  const taken = new Set<string>();
  for (const u of blocking) {
    if (input.usn && u.usn === input.usn) taken.add('USN');
    if (u.email === input.email) taken.add('e-mail');
    if (u.displayNameLower === input.displayName.toLowerCase()) taken.add('display name');
  }
  // The same USN or e-mail means this person already has an account; a display name alone is
  // most likely someone else's, so that only asks for another name.
  const account = taken.has('USN') ? 'USN' : taken.has('e-mail') ? 'e-mail' : null;
  throw new HttpError(
    409,
    'CONFLICT',
    account
      ? `An account with this ${account} already exists. Sign in instead.`
      : 'That display name is taken. Choose another.',
    { fields: [...taken], accountExists: account !== null },
  );
}

export function aiCheck(checker: AiImageChecker): RequestHandler {
  return async (req, res, next) => {
    const file = req.file!;
    const score = await checker.score(file.buffer, file.mimetype);
    if (score !== null && score > AI_REJECT_THRESHOLD) {
      throw new HttpError(
        400,
        'AI_GENERATED_ID',
        'Your ID card image looks AI-generated or edited. Upload a clear photo of your real ID card.',
        { score },
      );
    }
    res.locals.aiScore = score;
    next();
  };
}
