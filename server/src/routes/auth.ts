import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import {
  loginSchema,
  registerCheckSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterCheckInput,
  type RegisterInput,
  type RegisterResponse,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { User, type UserDoc } from '../models/User.js';
import { verifyJwt, currentUser } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  aiCheck,
  assertAvailable,
  checkDuplicates,
  emailRule,
  requireIdCard,
  uploadIdCard,
} from '../middleware/registration.js';
import { signToken } from '../services/tokens.js';
import { HttpError } from '../utils/HttpError.js';
import { toMeUser } from '../utils/serialize.js';

const BCRYPT_ROUNDS = 12;
// Compared against when the e-mail is unknown, so response time does not reveal which e-mails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export function authRouter({ config, aiChecker, idCards }: AppDeps): Router {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => !config.rateLimit,
    handler: (_req, res) =>
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many attempts; try again in a few minutes' },
      }),
  });

  // Looser than sign-in: it is asked each time someone leaves the details step.
  const checkLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => !config.rateLimit,
    handler: (_req, res) =>
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many attempts; try again in a few minutes' },
      }),
  });

  // 204 if the e-mail, USN and display name are free; otherwise the same 409 as /register.
  router.post(
    '/register/check',
    checkLimiter,
    validateBody(registerCheckSchema),
    async (req, res) => {
      await assertAvailable(req.body as RegisterCheckInput);
      res.status(204).end();
    },
  );

  router.post(
    '/register',
    limiter,
    uploadIdCard,
    requireIdCard,
    validateBody(registerSchema),
    emailRule(config),
    checkDuplicates,
    aiCheck(aiChecker),
    async (req, res) => {
      const input = req.body as RegisterInput;
      const file = req.file!;

      // Replace any earlier rejected attempt that used the same e-mail, USN or display name.
      const rejected = (res.locals.replaceRejected ?? []) as UserDoc[];
      for (const old of rejected) {
        if (old.idCardRef) await idCards.remove(old.idCardRef);
        await old.deleteOne();
      }

      const idCardRef = await idCards.save(file.buffer, file.mimetype, `${input.email}-id`);
      try {
        const user = await User.create({
          realName: input.realName,
          usn: input.usn,
          phone: input.phone,
          email: input.email,
          passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
          displayName: input.displayName,
          displayNameLower: input.displayName.toLowerCase(),
          role: input.role,
          status: 'pending',
          idCardRef,
          idCardMime: file.mimetype,
          aiScore: res.locals.aiScore ?? null,
        });
        const body: RegisterResponse = {
          user: toMeUser(user),
          message: 'Registration received. An administrator will review your ID card shortly.',
        };
        res.status(201).json(body);
      } catch (err) {
        await idCards.remove(idCardRef); // don't keep an orphaned ID card image
        throw err;
      }
    },
  );

  router.post('/login', limiter, validateBody(loginSchema), async (req, res) => {
    const { email, password } = req.body as LoginInput;
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect e-mail or password');
    }
    if (user.status === 'pending') {
      throw new HttpError(403, 'ACCOUNT_PENDING', 'Your account is waiting for admin approval');
    }
    if (user.status === 'banned') {
      throw new HttpError(403, 'ACCOUNT_BANNED', 'This account has been banned', {
        reason: user.banReason ?? null,
      });
    }
    if (user.status === 'rejected') {
      throw new HttpError(403, 'ACCOUNT_REJECTED', 'Your registration was rejected', {
        reason: user.rejectionReason ?? null,
      });
    }
    const body: AuthResponse = { token: signToken(user.id, config), user: toMeUser(user) };
    res.json(body);
  });

  router.get('/me', verifyJwt(config), (req, res) => {
    res.json({ user: toMeUser(currentUser(req)) });
  });

  return router;
}
