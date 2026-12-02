import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import {
  loginSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
  type RegisterResponse,
} from '@bithub/shared';
import { env } from '../config/env';
import { HttpError, unauthorized } from '../lib/http';
import { toMeUser } from '../lib/adminUser';
import { verifyJwt } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  aiCheck,
  checkDuplicates,
  emailRule,
  requireIdCard,
  uploadIdCard,
} from '../middleware/registration';
import { User, type UserDoc } from '../models/User';
import type { AiImageChecker } from '../services/aiImageCheck';
import type { IdCardStore } from '../services/idCardStore';
import { signToken } from '../services/tokens';

const BCRYPT_ROUNDS = 12;
// Compared against when the e-mail is unknown, so response time does not reveal which e-mails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

// Owned by Part A: POST /register, POST /login, GET /me
export function authRouter(deps: { aiChecker: AiImageChecker; idCards: IdCardStore }) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) =>
      res.status(429).json({
        error: 'Too many attempts; try again in a few minutes',
        details: { code: 'RATE_LIMITED' },
      }),
  });

  router.post(
    '/register',
    limiter,
    uploadIdCard,
    requireIdCard,
    validateBody(registerSchema),
    emailRule,
    checkDuplicates,
    aiCheck(deps.aiChecker),
    async (req, res) => {
      const input = req.body as RegisterInput;
      const file = req.file!;

      // Replace any earlier rejected attempt that used the same e-mail, USN or display name.
      for (const old of (res.locals.replaceRejected ?? []) as UserDoc[]) {
        if (old.idCardRef) await deps.idCards.remove(old.idCardRef);
        await old.deleteOne();
      }

      const idCardRef = await deps.idCards.save(file.buffer, file.mimetype, `id-${Date.now()}`);
      try {
        const user = await User.create({
          realName: input.realName,
          usn: input.usn,
          phone: input.phone,
          email: input.email,
          passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
          displayName: input.displayName,
          role: input.role,
          status: 'pending',
          idCardRef,
          aiScore: res.locals.aiScore ?? null,
        });
        const body: RegisterResponse = {
          user: toMeUser(user),
          message: 'Registration received. An administrator will review your ID card shortly.',
        };
        res.status(201).json(body);
      } catch (err) {
        await deps.idCards.remove(idCardRef); // don't keep an orphaned ID card image
        throw err;
      }
    },
  );

  router.post('/login', limiter, validateBody(loginSchema), async (req, res) => {
    const { email, password } = req.body as LoginInput;
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      throw new HttpError(401, 'Incorrect e-mail or password', { code: 'INVALID_CREDENTIALS' });
    }
    if (user.status === 'pending') {
      throw new HttpError(403, 'Your account is waiting for admin approval', { code: 'ACCOUNT_PENDING' });
    }
    if (user.status === 'rejected') {
      throw new HttpError(403, 'Your registration was rejected', {
        code: 'ACCOUNT_REJECTED',
        reason: user.rejectionReason ?? null,
      });
    }
    const body: AuthResponse = { token: signToken(user.id), user: toMeUser(user) };
    res.json(body);
  });

  router.get('/me', verifyJwt, async (req, res) => {
    const user = await User.findById(req.user!.id);
    if (!user) throw unauthorized();
    res.json({ user: toMeUser(user) });
  });

  return router;
}
