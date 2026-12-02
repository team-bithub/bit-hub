import type { RequestHandler } from 'express';
import multer from 'multer';
import { AI_REJECT_THRESHOLD, ID_CARD, type RegisterInput } from '@bithub/shared';
import { env } from '../config/env';
import { HttpError } from '../lib/http';
import { DISPLAY_NAME_COLLATION, User, type UserDoc } from '../models/User';
import type { AiImageChecker } from '../services/aiImageCheck';
import { checkEmailRule } from '../services/emailRules';

// Owned by Part A. Sign-up chain (PLAN.md):
// uploadIdCard → requireIdCard → validateBody → emailRule → checkDuplicates → aiCheck → controller

// Multer, in memory only: the file goes to the ID card store after every check has passed.
export const uploadIdCard: RequestHandler = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ID_CARD.maxBytes, files: 1, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if ((ID_CARD.mimeTypes as readonly string[]).includes(file.mimetype)) cb(null, true);
    else
      cb(
        new HttpError(400, 'ID card must be a JPEG, PNG or WebP image', { code: 'ID_CARD_INVALID' }),
      );
  },
}).single(ID_CARD.field);

// The browser-supplied MIME type can lie; check the file's actual signature.
function looksLikeImage(buf: Buffer, mime: string): boolean {
  if (mime === 'image/jpeg') return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png') {
    return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mime === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export const requireIdCard: RequestHandler = (req, _res, next) => {
  const file = req.file;
  if (!file) {
    throw new HttpError(400, 'Upload a photo of your college ID card', { code: 'ID_CARD_INVALID' });
  }
  if (!looksLikeImage(file.buffer, file.mimetype)) {
    throw new HttpError(400, 'The uploaded file is not a valid image', { code: 'ID_CARD_INVALID' });
  }
  next();
};

export const emailRule: RequestHandler = (req, _res, next) => {
  const input = req.body as RegisterInput;
  const problem = checkEmailRule(input.role, input.email, input.usn, {
    studentEmailDomain: env.STUDENT_EMAIL_DOMAIN,
    staffEmailDomain: env.STAFF_EMAIL_DOMAIN,
  });
  if (problem) throw new HttpError(400, problem, { code: 'EMAIL_RULE' });
  next();
};

// Runs before the (paid, slow) AI check: e-mail, USN and display name must be unused.
// A previously rejected account does not block a fresh attempt; the controller replaces it.
export const checkDuplicates: RequestHandler = async (req, res, next) => {
  const input = req.body as RegisterInput;
  const or: Record<string, string>[] = [{ email: input.email }, { displayName: input.displayName }];
  if (input.usn) or.push({ usn: input.usn });

  const existing = await User.find({ $or: or })
    .select('+email +usn +idCardRef displayName status')
    .collation(DISPLAY_NAME_COLLATION);
  const blocking = existing.filter((u) => u.status !== 'rejected');
  if (blocking.length > 0) {
    const taken = new Set<string>();
    for (const u of blocking) {
      if (u.email === input.email) taken.add('e-mail');
      if (input.usn && u.usn === input.usn) taken.add('USN');
      if (u.displayName.toLowerCase() === input.displayName.toLowerCase()) taken.add('display name');
    }
    throw new HttpError(409, `That ${[...taken].join(' and ')} is already registered`, {
      code: 'DUPLICATE',
      fields: [...taken],
    });
  }
  res.locals.replaceRejected = existing satisfies UserDoc[];
  next();
};

export function aiCheck(checker: AiImageChecker): RequestHandler {
  return async (req, res, next) => {
    const file = req.file!;
    const score = await checker.score(file.buffer, file.mimetype);
    if (score !== null && score > AI_REJECT_THRESHOLD) {
      throw new HttpError(
        400,
        'Your ID card image looks AI-generated or edited. Upload a clear photo of your real ID card.',
        { code: 'AI_GENERATED_ID', score },
      );
    }
    res.locals.aiScore = score;
    next();
  };
}
