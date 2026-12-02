import { Router, type Request } from 'express';
import { Types, isValidObjectId, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import {
  approveSchema,
  rejectSchema,
  restrictionSchema,
  setRoleSchema,
  LIMITS,
  ROLES,
  USER_STATUSES,
  type AdminUserSummary,
  type Paginated,
  type RestrictionInput,
} from '@bithub/shared';
import { HttpError, forbidden, notFound } from '../lib/http';
import { toAdminPii, toAdminSummary, toWarningItem } from '../lib/adminUser';
import { requireRole, verifyJwt } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { PII_FIELDS, User, type UserDoc, type UserFields } from '../models/User';
import { Warning } from '../models/Warning';
import type { IdCardStore } from '../services/idCardStore';

const listQuery = z.object({
  status: z.enum(USER_STATUSES).optional(),
  role: z.enum(ROLES).optional(),
  restricted: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

const warningsQuery = z.object({
  userId: z.string().refine(isValidObjectId, { message: 'Invalid user id' }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findUser(req: Request, select = ''): Promise<UserDoc> {
  const id = req.params.id;
  const user = typeof id === 'string' && isValidObjectId(id) ? await User.findById(id).select(select) : null;
  if (!user) throw notFound('User not found');
  return user;
}

// Admins cannot approve, demote or restrict themselves.
function assertNotSelf(req: Request, target: UserDoc) {
  if (req.user!.id === String(target._id)) throw forbidden('You cannot change your own account here');
}

// Owned by Part A: the Users / Approvals / Restrictions tabs, mounted at /api/admin.
// Part B mounts its own admin routes (events, sponsor) separately.
export function adminUsersRouter(deps: { idCards: IdCardStore }) {
  const router = Router();
  router.use(verifyJwt, requireRole('admin'));

  // GET /users?status=&role=&restricted=true&q=&page=  (no PII)
  router.get('/users', validateQuery(listQuery), async (_req, res) => {
    const q = res.locals.query as z.infer<typeof listQuery>;
    const filter: QueryFilter<UserFields> = {};
    if (q.status) filter.status = q.status;
    if (q.role) filter.role = q.role;
    if (q.restricted === 'true') filter.restrictedUntil = { $gt: new Date() };
    if (q.q) filter.displayName = { $regex: `^${escapeRegex(q.q)}`, $options: 'i' };

    // The approval queue is oldest first; everything else newest first.
    const sort = q.status === 'pending' ? { createdAt: 1 as const } : { createdAt: -1 as const };
    const [users, total] = await Promise.all([
      User.find(filter)
        .select('+idCardRef +aiScore')
        .sort(sort)
        .skip((q.page - 1) * LIMITS.pageSize)
        .limit(LIMITS.pageSize),
      User.countDocuments(filter),
    ]);
    const body: Paginated<AdminUserSummary> = {
      items: users.map(toAdminSummary),
      page: q.page,
      pageSize: LIMITS.pageSize,
      total,
    };
    res.json(body);
  });

  // Real name, USN, phone and e-mail, for reviewing a sign-up.
  router.get('/users/:id/pii', async (req, res) => {
    res.json({ user: toAdminPii(await findUser(req, PII_FIELDS)) });
  });

  // The ID card image, streamed through the server (the store is never public).
  router.get('/users/:id/id-card', async (req, res) => {
    const user = await findUser(req, '+idCardRef');
    const file = user.idCardRef ? await deps.idCards.open(user.idCardRef) : null;
    if (!file) throw notFound('ID card not found');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.on('error', () => res.destroy());
    file.stream.pipe(res);
  });

  router.post('/users/:id/approve', validateBody(approveSchema), async (req, res) => {
    const user = await findUser(req, '+idCardRef +aiScore');
    assertNotSelf(req, user);
    if (user.status !== 'pending') throw new HttpError(409, `This account is already ${user.status}`);
    const { role } = req.body as z.infer<typeof approveSchema>;
    if (role) user.role = role;
    user.status = 'active';
    user.reviewedBy = new Types.ObjectId(req.user!.id);
    user.reviewedAt = new Date();
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  router.post('/users/:id/reject', validateBody(rejectSchema), async (req, res) => {
    const user = await findUser(req, '+idCardRef +aiScore');
    assertNotSelf(req, user);
    if (user.status !== 'pending') throw new HttpError(409, `This account is already ${user.status}`);
    const { reason } = req.body as z.infer<typeof rejectSchema>;
    // A rejected sign-up has no reason to keep a copy of someone's ID card.
    if (user.idCardRef) await deps.idCards.remove(user.idCardRef);
    user.idCardRef = undefined;
    user.status = 'rejected';
    user.rejectionReason = reason ?? null;
    user.reviewedBy = new Types.ObjectId(req.user!.id);
    user.reviewedAt = new Date();
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  router.post('/users/:id/role', validateBody(setRoleSchema), async (req, res) => {
    const user = await findUser(req, '+idCardRef +aiScore');
    assertNotSelf(req, user);
    user.role = (req.body as z.infer<typeof setRoleSchema>).role;
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // Lift a restriction and timeout, or extend the restriction by N days.
  router.post('/users/:id/restriction', validateBody(restrictionSchema), async (req, res) => {
    const user = await findUser(req, '+idCardRef +aiScore');
    assertNotSelf(req, user);
    const input = req.body as RestrictionInput;
    if (input.action === 'lift') {
      user.restrictedUntil = undefined;
      user.timeoutUntil = undefined;
    } else {
      const from = Math.max(Date.now(), user.restrictedUntil?.getTime() ?? 0);
      user.restrictedUntil = new Date(from + input.days * 24 * 60 * 60_000);
    }
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // GET /warnings?userId=&limit=  blocked-post log for the Restrictions tab.
  router.get('/warnings', validateQuery(warningsQuery), async (_req, res) => {
    const { userId, limit } = res.locals.query as z.infer<typeof warningsQuery>;
    const warnings = await Warning.find(userId ? { user: userId } : {})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ items: warnings.map(toWarningItem) });
  });

  return router;
}
