import { Router } from 'express';
import multer from 'multer';
import { Types } from 'mongoose';
import {
  AVATAR,
  updateProfileSchema,
  visibleTags,
  type ProfileView,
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
const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR.MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if ((AVATAR.MIME_TYPES as readonly string[]).includes(file.mimetype)) cb(null, true);
    else
      cb(new HttpError(400, 'VALIDATION_ERROR', 'The picture must be a JPEG, PNG or WebP image'));
  },
}).single(AVATAR.FIELD);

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
    const { displayName } = req.body as UpdateProfileInput;
    if (containsProfanity(displayName)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a display name without bad language', [
        { path: 'displayName', message: 'Choose a display name without bad language' },
      ]);
    }
    const lower = displayName.toLowerCase();
    if (lower !== me.displayNameLower) {
      const taken = await User.exists({ displayNameLower: lower, _id: { $ne: me._id } });
      if (taken) {
        throw new HttpError(409, 'CONFLICT', 'That display name is taken. Choose another.');
      }
    }
    me.displayName = displayName;
    me.displayNameLower = lower;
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

  // GET /api/users/:id  public profile with activity the viewer may see
  router.get('/users/:id', async (req, res) => {
    const viewer = currentUser(req);
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound();
    const user = await User.findById(req.params.id);
    if (!user || user.status !== 'active') throw notFound();

    const tags = { $in: visibleTags(viewer.role) };
    const [questions, answers, recent, threadScore, answerScore] = await Promise.all([
      Thread.countDocuments({ author: user._id, tag: tags }),
      Answer.countDocuments({ author: user._id }),
      Thread.find({ author: user._id, tag: tags }, 'title score answerCount createdAt')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      sumScore(Thread, user._id),
      sumScore(Answer, user._id),
    ]);
    const body: ProfileView = {
      user: toPublicUser(user),
      joinedAt: user.createdAt.toISOString(),
      questions,
      answers,
      score: threadScore + answerScore,
      recent: recent.map((t) => ({
        id: t._id.toString(),
        title: t.title,
        score: t.score,
        answerCount: t.answerCount,
        createdAt: t.createdAt.toISOString(),
      })),
    };
    res.json(body);
  });

  return router;
}

async function sumScore(model: typeof Thread | typeof Answer, author: Types.ObjectId) {
  const [row] = await (model as typeof Thread).aggregate<{ total: number }>([
    { $match: { author } },
    { $group: { _id: null, total: { $sum: '$score' } } },
  ]);
  return row?.total ?? 0;
}
