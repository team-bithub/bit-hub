import { Router, type Request } from 'express';
import { isValidObjectId, type QueryFilter, type Types } from 'mongoose';
import { z } from 'zod';
import {
  approveSchema,
  banSchema,
  rejectSchema,
  restrictionSchema,
  setRoleSchema,
  ROLES,
  USER_STATUSES,
  type Paginated,
  type AdminUserSummary,
  type RestrictionInput,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { User, type UserDoc, type UserFields } from '../models/User.js';
import { EventRegistration } from '../models/EventRegistration.js';
import { Warning } from '../models/Warning.js';
import { Bookmark } from '../models/Bookmark.js';
import { verifyJwt, requireRole, currentUser } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { escapeRegex } from '../utils/regex.js';
import { toAdminPii, toAdminSummary, toWarningItem } from '../utils/serialize.js';

const listQuery = z.object({
  status: z.enum(USER_STATUSES).optional(),
  role: z.enum(ROLES).optional(),
  restricted: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

async function findUser(req: Request): Promise<UserDoc> {
  const id = req.params.id;
  const user = typeof id === 'string' && isValidObjectId(id) ? await User.findById(id) : null;
  if (!user) throw notFound('User');
  return user;
}

/** Admins cannot approve, demote or restrict themselves. */
function assertNotSelf(req: Request, target: UserDoc) {
  if (currentUser(req)._id.equals(target._id)) {
    throw new HttpError(403, 'FORBIDDEN', 'You cannot change your own account here');
  }
}

/** Another admin must be made a non-admin first, so one admin can't lock out the rest by accident. */
function assertNotAdmin(target: UserDoc) {
  if (target.role === 'admin') {
    throw new HttpError(409, 'CONFLICT', 'Change their role from admin first');
  }
}

/** Admin routes for Part A: Users / Approvals / Restrictions tabs. Part B adds its own under /admin. */
export function adminUsersRouter({ config, idCards, avatars }: AppDeps): Router {
  const router = Router();
  router.use(verifyJwt(config), requireRole('admin'));

  // List users for the Users / Approvals / Restrictions tabs. No PII here.
  router.get('/users', async (req, res) => {
    const q = listQuery.parse(req.query);
    const filter: QueryFilter<UserFields> = {};
    if (q.status) filter.status = q.status;
    if (q.role) filter.role = q.role;
    // Restricted (1 day or more) or in the short timeout: both can be lifted early.
    if (q.restricted === 'true') {
      const now = new Date();
      filter.$or = [{ restrictedUntil: { $gt: now } }, { timeoutUntil: { $gt: now } }];
    }
    if (q.q) filter.displayNameLower = { $regex: `^${escapeRegex(q.q.toLowerCase())}` };

    // The approval queue is oldest-first; everything else newest-first.
    const sort = q.status === 'pending' ? { createdAt: 1 as const } : { createdAt: -1 as const };
    const [users, total] = await Promise.all([
      User.find(filter)
        .sort(sort)
        .skip((q.page - 1) * q.limit)
        .limit(q.limit),
      User.countDocuments(filter),
    ]);
    const body: Paginated<AdminUserSummary> = {
      items: users.map(toAdminSummary),
      total,
      page: q.page,
      limit: q.limit,
    };
    res.json(body);
  });

  // Real name, USN, phone and e-mail, used when reviewing a sign-up.
  router.get('/users/:id/pii', async (req, res) => {
    res.json({ user: toAdminPii(await findUser(req)) });
  });

  // The ID card image, streamed through the server (the store is never public).
  router.get('/users/:id/id-card', async (req, res) => {
    const user = await findUser(req);
    const file = user.idCardRef ? await idCards.open(user.idCardRef) : null;
    if (!file) throw notFound('ID card');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.on('error', () => res.destroy());
    file.stream.pipe(res);
  });

  router.post('/users/:id/approve', validateBody(approveSchema), async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    if (user.status !== 'pending') {
      throw new HttpError(409, 'CONFLICT', `This account is already ${user.status}`);
    }
    const { role } = req.body as z.infer<typeof approveSchema>;
    if (role) user.role = role;
    user.status = 'active';
    user.reviewedBy = currentUser(req)._id;
    user.reviewedAt = new Date();
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  router.post('/users/:id/reject', validateBody(rejectSchema), async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    if (user.status !== 'pending') {
      throw new HttpError(409, 'CONFLICT', `This account is already ${user.status}`);
    }
    const { reason } = req.body as z.infer<typeof rejectSchema>;
    // A rejected sign-up has no reason to keep a copy of someone's ID card.
    if (user.idCardRef) await idCards.remove(user.idCardRef);
    user.idCardRef = undefined;
    user.status = 'rejected';
    user.rejectionReason = reason ?? null;
    user.reviewedBy = currentUser(req)._id;
    user.reviewedAt = new Date();
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  router.post('/users/:id/role', validateBody(setRoleSchema), async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    user.role = (req.body as z.infer<typeof setRoleSchema>).role;
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // Lift a restriction/timeout, or extend the restriction by N days.
  router.post('/users/:id/restriction', validateBody(restrictionSchema), async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    const input = req.body as RestrictionInput;
    if (input.action === 'lift') {
      user.restrictedUntil = null;
      user.timeoutUntil = null;
    } else {
      const from = Math.max(Date.now(), user.restrictedUntil?.getTime() ?? 0);
      user.restrictedUntil = new Date(from + input.days * 24 * 60 * 60_000);
    }
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // Ban: the member can't sign in (and is signed out at once, since every request reloads the
  // account). Their posts stay. Reversible with /unban.
  router.post('/users/:id/ban', validateBody(banSchema), async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    assertNotAdmin(user);
    if (user.status !== 'active') {
      throw new HttpError(
        409,
        'CONFLICT',
        `Only active accounts can be banned; this one is ${user.status}`,
      );
    }
    user.status = 'banned';
    user.banReason = (req.body as { reason?: string }).reason || null;
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  router.post('/users/:id/unban', async (req, res) => {
    const user = await findUser(req);
    if (user.status !== 'banned') {
      throw new HttpError(409, 'CONFLICT', 'This account is not banned');
    }
    user.status = 'active';
    user.banReason = null;
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // Removes an unsuitable profile picture; the member goes back to initials.
  router.delete('/users/:id/avatar', async (req, res) => {
    const user = await findUser(req);
    if (user.avatarRef) await avatars.remove(user.avatarRef);
    user.avatarRef = undefined;
    user.avatarUpdatedAt = undefined;
    await user.save();
    res.json({ user: toAdminSummary(user) });
  });

  // Remove: deletes the account, its ID card photo and its event sign-ups. Questions, answers and
  // votes stay, and posts show "Deleted user". Frees the e-mail, USN and display name.
  router.delete('/users/:id', async (req, res) => {
    const user = await findUser(req);
    assertNotSelf(req, user);
    assertNotAdmin(user);
    if (user.idCardRef) await idCards.remove(user.idCardRef);
    if (user.avatarRef) await avatars.remove(user.avatarRef);
    await EventRegistration.deleteMany({ user: user._id });
    await Bookmark.deleteMany({ user: user._id });
    await user.deleteOne();
    res.status(204).end();
  });

  // Blocked-post log for the Restrictions tab; optionally for one user.
  router.get('/warnings', async (req, res) => {
    const { userId, limit } = z
      .object({
        userId: z.string().refine(isValidObjectId, { message: 'Invalid user id' }).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      })
      .parse(req.query);
    // Populate only the public identity, so the Restrictions tab can show who posted.
    const warnings = await Warning.find(userId ? { user: userId } : {})
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate<{ user: { _id: Types.ObjectId; displayName: string; role: string } | null }>(
        'user',
        'displayName role',
      )
      .lean();
    res.json({ items: warnings.map(toWarningItem) });
  });

  return router;
}
