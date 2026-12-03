import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { Types } from 'mongoose';
import {
  AVATAR,
  updateProfileSchema,
  canAccess,
  visibleTags,
  type AudienceTag,
  type ProfileView,
  type Role,
  type TopContributor,
  type UpdateProfileInput,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import { currentUser, validateBody, verifyJwt } from '../middleware/index.js';
import { looksLikeImage } from '../middleware/registration.js';
import { Answer, Thread, User } from '../models/index.js';
import { containsProfanity } from '../services/profanity.js';
import { HttpError } from '../utils/HttpError.js';
import { toMeUser, toPublicUser } from '../utils/serialize.js';

/** Multer, in memory: one picture, checked again by signature before it is stored. */
const avatarMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR.MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if ((AVATAR.MIME_TYPES as readonly string[]).includes(file.mimetype)) cb(null, true);
    else
      cb(new HttpError(400, 'VALIDATION_ERROR', 'The picture must be a JPEG, PNG or WebP image'));
  },
}).single(AVATAR.FIELD);

/**
 * Multer's own errors would reach the shared error handler, which words them for ID cards
 * ("ID card image must be 4 MB or smaller"). Give profile pictures their own message.
 */
const uploadAvatar: RequestHandler = (req, res, next) =>
  avatarMulter(req, res, (err?: unknown) => {
    if (!(err instanceof multer.MulterError)) return next(err);
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `The profile picture must be ${AVATAR.MAX_MB} MB or smaller`
        : 'Upload one profile picture in the "avatar" field';
    next(new HttpError(400, 'VALIDATION_ERROR', message));
  });

const DAY = 86_400_000;

interface ParentThread {
  _id: Types.ObjectId;
  title: string;
  tag: AudienceTag;
  acceptedAnswer?: Types.ObjectId | null;
}
const TOP_LIMIT = 10;

const notFound = () => new HttpError(404, 'NOT_FOUND', 'Member not found');

/**
 * Profiles: /api/me/* for the signed-in member's own name and picture, /api/users/:id for anyone's
 * public profile. Only public fields (display name, role, picture, activity) are ever returned.
 */
export function profileRouter({ config, avatars }: AppDeps): Router {
  const router = Router();

  // GET /api/users/:id/avatar  the picture itself. No sign-in: <img> tags can't send the token,
  // and a profile picture is public within the site anyway. The ?v= version makes it cacheable.
  router.get('/users/:id/avatar', async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound();
    const user = await User.findById(req.params.id, 'avatarRef status').lean();
    const file =
      user?.avatarRef && user.status === 'active' ? await avatars.open(user.avatarRef) : null;
    if (!file) throw new HttpError(404, 'NOT_FOUND', 'No profile picture');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    file.stream.on('error', () => res.destroy());
    file.stream.pipe(res);
  });

  router.use(['/me', '/users'], verifyJwt(config));

  // PATCH /api/me/profile  { displayName }
  router.patch('/me/profile', validateBody(updateProfileSchema), async (req, res) => {
    const me = currentUser(req);
    const input = req.body as UpdateProfileInput;
    const rude = (
      [
        ['displayName', input.displayName],
        ['bio', input.bio],
        ['branch', input.branch],
        ['skills', input.skills?.join(' ')],
      ] as const
    ).filter(([, text]) => text && containsProfanity(text));
    if (rude.length > 0) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Please keep your profile free of bad language',
        rude.map(([path]) => ({ path, message: 'Please remove the bad language' })),
      );
    }

    if (input.displayName !== undefined) {
      const lower = input.displayName.toLowerCase();
      if (lower !== me.displayNameLower) {
        const taken = await User.exists({ displayNameLower: lower, _id: { $ne: me._id } });
        if (taken) {
          throw new HttpError(409, 'CONFLICT', 'That display name is taken. Choose another.');
        }
      }
      me.displayName = input.displayName;
      me.displayNameLower = lower;
    }
    if (input.bio !== undefined) me.bio = input.bio;
    if (input.branch !== undefined) me.branch = input.branch;
    if (input.batch !== undefined) me.batch = input.batch;
    if (input.skills !== undefined) me.skills = input.skills;
    try {
      await me.save();
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      throw new HttpError(409, 'CONFLICT', 'That display name is taken. Choose another.');
    }
    res.json({ user: toMeUser(me) });
  });

  // PUT /api/me/avatar  multipart "avatar": set or replace the profile picture
  router.put('/me/avatar', uploadAvatar, async (req, res) => {
    const me = currentUser(req);
    const file = req.file;
    if (!file) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a picture to upload');
    if (!looksLikeImage(file.buffer, file.mimetype)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'That file is not a valid image');
    }
    const ref = await avatars.save(file.buffer, file.mimetype, `${me._id.toString()}-avatar`);
    const old = me.avatarRef;
    me.avatarRef = ref;
    me.avatarUpdatedAt = new Date();
    await me.save();
    if (old) await avatars.remove(old);
    res.json({ user: toMeUser(me) });
  });

  // DELETE /api/me/avatar  back to initials
  router.delete('/me/avatar', async (req, res) => {
    const me = currentUser(req);
    if (me.avatarRef) await avatars.remove(me.avatarRef);
    me.avatarRef = undefined;
    me.avatarUpdatedAt = undefined;
    await me.save();
    res.json({ user: toMeUser(me) });
  });

  // GET /api/users/top?period=month|all  whose answers helped most (votes, then accepted)
  router.get('/users/top', async (req, res) => {
    const month = req.query.period !== 'all';
    const since = month ? { createdAt: { $gte: new Date(Date.now() - 30 * DAY) } } : {};
    const rows = await Answer.aggregate<{
      _id: Types.ObjectId;
      votes: number;
      answers: number;
      accepted: number;
    }>([
      { $match: since },
      // Only answers on boards the viewer can see count, as on profiles.
      {
        $lookup: {
          from: Thread.collection.collectionName,
          localField: 'thread',
          foreignField: '_id',
          as: 'parent',
          pipeline: [{ $project: { tag: 1, acceptedAnswer: 1 } }],
        },
      },
      { $match: { 'parent.tag': { $in: visibleTags(currentUser(req).role) } } },
      {
        $group: {
          _id: '$author',
          votes: { $sum: '$score' },
          answers: { $sum: 1 },
          accepted: { $sum: { $cond: [{ $in: ['$_id', '$parent.acceptedAnswer'] }, 1, 0] } },
        },
      },
      { $match: { $or: [{ votes: { $gt: 0 } }, { accepted: { $gt: 0 } }] } },
      { $sort: { votes: -1, accepted: -1, answers: -1 } },
      { $limit: 30 }, // a few spare, in case some accounts are no longer active
    ]);
    const users = await User.find(
      { _id: { $in: rows.map((r) => r._id) }, status: 'active' },
      'displayName role avatarRef avatarUpdatedAt',
    );
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    const items: TopContributor[] = rows
      .filter((r) => byId.has(r._id.toString()))
      .slice(0, TOP_LIMIT)
      .map((r) => ({
        user: toPublicUser(byId.get(r._id.toString())!),
        votes: r.votes,
        answers: r.answers,
        accepted: r.accepted,
      }));
    res.json({ items });
  });

  // GET /api/users/:id  public profile with activity the viewer may see
  router.get('/users/:id', async (req, res) => {
    const viewer = currentUser(req);
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound();
    const user = await User.findById(req.params.id);
    if (!user || user.status !== 'active') throw notFound();

    // Everything here follows board visibility: questions, answers and votes on boards the
    // viewer can't see are left out, so a profile can't reveal hidden activity.
    const visible = visibleTags(viewer.role);
    const tags = { $in: visible };
    const [questions, recent, threadScore, answerStats, latest] = await Promise.all([
      Thread.countDocuments({ author: user._id, tag: tags }),
      Thread.find({ author: user._id, tag: tags }, 'title score answerCount createdAt')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      threadScoreOn(user._id, visible),
      answerStatsOn(user._id, visible),
      // Latest answers; hidden-board ones are dropped below.
      Answer.find({ author: user._id }, 'thread score createdAt')
        .sort({ createdAt: -1 })
        .limit(40)
        .populate<{ thread: ParentThread | null }>('thread', 'title tag acceptedAnswer')
        .lean(),
    ]);
    const recentAnswers = latest
      .filter((a) => a.thread && canAccess(viewer.role as Role, a.thread.tag))
      .slice(0, 10)
      .map((a) => ({
        id: a._id.toString(),
        threadId: a.thread!._id.toString(),
        threadTitle: a.thread!.title,
        score: a.score,
        accepted: Boolean(a.thread!.acceptedAnswer?.equals(a._id)),
        createdAt: a.createdAt.toISOString(),
      }));

    const body: ProfileView = {
      user: toPublicUser(user),
      joinedAt: user.createdAt.toISOString(),
      bio: user.bio ?? null,
      branch: user.branch ?? null,
      batch: user.batch ?? null,
      skills: user.skills ?? [],
      questions,
      answers: answerStats.count,
      acceptedAnswers: answerStats.accepted,
      score: threadScore + answerStats.score,
      recent: recent.map((t) => ({
        id: t._id.toString(),
        title: t.title,
        score: t.score,
        answerCount: t.answerCount,
        createdAt: t.createdAt.toISOString(),
      })),
      recentAnswers,
    };
    res.json(body);
  });

  return router;
}

/** Votes on the member's questions, on boards in `tags` only. */
async function threadScoreOn(author: Types.ObjectId, tags: readonly string[]) {
  const [row] = await Thread.aggregate<{ total: number }>([
    { $match: { author, tag: { $in: tags } } },
    { $group: { _id: null, total: { $sum: '$score' } } },
  ]);
  return row?.total ?? 0;
}

/** How many answers the member wrote, their votes and how many were accepted, under questions on boards in `tags`. */
async function answerStatsOn(author: Types.ObjectId, tags: readonly string[]) {
  const [row] = await Answer.aggregate<{ count: number; score: number; accepted: number }>([
    { $match: { author } },
    {
      $lookup: {
        from: Thread.collection.collectionName,
        localField: 'thread',
        foreignField: '_id',
        as: 'parent',
      },
    },
    { $match: { 'parent.tag': { $in: tags } } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        score: { $sum: '$score' },
        accepted: { $sum: { $cond: [{ $in: ['$_id', '$parent.acceptedAnswer'] }, 1, 0] } },
      },
    },
  ]);
  return { count: row?.count ?? 0, score: row?.score ?? 0, accepted: row?.accepted ?? 0 };
}
