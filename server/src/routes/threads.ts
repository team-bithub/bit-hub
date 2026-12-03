import { Router, type RequestHandler } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { z } from 'zod';
import {
  AUDIENCE_TAGS,
  CONTENT_LIMITS,
  createAnswerSchema,
  createThreadSchema,
  type AnswerView,
  type AudienceTag,
  type CreateAnswerInput,
  type CreateThreadInput,
  type Paginated,
  type PublicUser,
  type Role,
  type ThreadDetail,
  type ThreadSummary,
  type ThreadWithAnswers,
  type VoteValue,
} from '@bithub/shared';
import type { AppDeps } from '../app.js';
import {
  checkRestriction,
  currentUser,
  profanityFilter,
  validateBody,
  verifyJwt,
} from '../middleware/index.js';
import { Answer, Bookmark, Thread, Vote } from '../models/index.js';
import {
  canAccess,
  canDeleteAnswer,
  canDeleteThread,
  canPostThread,
  visibleTags,
} from '../services/audience.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { escapeRegex } from '../utils/regex.js';
import { avatarVersion } from '../utils/serialize.js';

// Only these author fields are ever loaded for posts, so PII cannot reach a response.
const AUTHOR_FIELDS = 'displayName role avatarRef avatarUpdatedAt';

/** The most saved questions listed at once. */
const BOOKMARKS_MAX = 100;

const acceptSchema = z.object({
  answerId: z
    .string()
    .regex(/^[0-9a-f]{24}$/i)
    .nullable(),
});

const listQuery = z.object({
  tag: z.enum(AUDIENCE_TAGS).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

type PopulatedAuthor = {
  _id: Types.ObjectId;
  displayName: string;
  role: Role;
  avatarRef?: string | null;
  avatarUpdatedAt?: Date | null;
} | null;

interface ThreadRow {
  _id: Types.ObjectId;
  title: string;
  body: string;
  tag: AudienceTag;
  score: number;
  answerCount: number;
  author: PopulatedAuthor;
  createdAt: Date;
  acceptedAnswer?: Types.ObjectId | null;
}

interface AnswerRow {
  _id: Types.ObjectId;
  body: string;
  score: number;
  author: PopulatedAuthor;
  createdAt: Date;
}

function author(a: PopulatedAuthor): PublicUser {
  return a
    ? { id: a._id.toString(), displayName: a.displayName, role: a.role, avatar: avatarVersion(a) }
    : { id: '', displayName: 'Deleted user', role: 'student', avatar: null };
}

function toSummary(t: ThreadRow): ThreadSummary {
  return {
    id: t._id.toString(),
    title: t.title,
    tag: t.tag,
    score: t.score,
    answerCount: t.answerCount,
    author: author(t.author),
    createdAt: t.createdAt.toISOString(),
    solved: Boolean(t.acceptedAnswer),
  };
}

function toAnswerView(a: AnswerRow, myVote: VoteValue | 0): AnswerView {
  return {
    id: a._id.toString(),
    body: a.body,
    score: a.score,
    author: author(a.author),
    createdAt: a.createdAt.toISOString(),
    myVote,
  };
}

/** The signed-in user's own votes on the given posts, as a map of id -> +1/-1. */
async function myVotes(userId: Types.ObjectId, ids: Types.ObjectId[]) {
  const votes = await Vote.find({ user: userId, targetId: { $in: ids } }, 'targetId value').lean();
  return new Map(votes.map((v) => [v.targetId.toString(), v.value as VoteValue]));
}

/** Loads a thread the user may see. Hidden threads return 404 so their existence is not revealed. */
async function findVisibleThread(id: unknown, role: Role): Promise<ThreadRow> {
  if (typeof id !== 'string' || !isValidObjectId(id)) throw notFound('Thread');
  const thread = await Thread.findById(id).populate('author', AUTHOR_FIELDS).lean<ThreadRow>();
  if (!thread || !canAccess(role, thread.tag)) throw notFound('Thread');
  return thread;
}

// Access checks run as middleware *before* profanityFilter: a post the user was never allowed to
// make gets a plain 403/404, not a profanity strike and timeout.

/** POST /api/threads: the user's role must be allowed to post on the chosen board. */
const requireBoardAccess: RequestHandler = (req, _res, next) => {
  const { tag } = req.body as CreateThreadInput;
  if (!canPostThread(currentUser(req).role as Role, tag)) {
    throw new HttpError(403, 'FORBIDDEN', 'You cannot post on this board');
  }
  next();
};

/** POST /api/threads/:id/answers: loads the thread into res.locals.thread, or 404s if hidden or missing. */
const loadVisibleThread: RequestHandler = async (req, res, next) => {
  res.locals.thread = await findVisibleThread(req.params.id, currentUser(req).role as Role);
  next();
};

/** Part B boards: /api/threads. Every route is for signed-in, verified members only. */
export function threadsRouter({ config }: AppDeps): Router {
  const router = Router();
  router.use(verifyJwt(config));

  // GET /api/threads?tag=&q=&page=  newest first, only tags the user's role may see.
  router.get('/', async (req, res) => {
    const { tag, q, page } = listQuery.parse(req.query);
    const role = currentUser(req).role as Role;
    if (tag && !canAccess(role, tag)) {
      throw new HttpError(403, 'FORBIDDEN', 'You cannot view this board');
    }

    const filter: Record<string, unknown> = { tag: tag ?? { $in: visibleTags(role) } };
    if (q) {
      // Every word typed must appear in the title or the details, in any case and even as part
      // of a longer word, so results narrow down while the user is still typing ("hos" → hostel).
      const words = q.split(/\s+/).filter(Boolean).slice(0, 8);
      filter.$and = words.map((w) => {
        const re = new RegExp(escapeRegex(w), 'i');
        return { $or: [{ title: re }, { body: re }] };
      });
    }

    const limit = CONTENT_LIMITS.PAGE_SIZE;
    const [rows, total] = await Promise.all([
      Thread.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('author', AUTHOR_FIELDS)
        .lean<ThreadRow[]>(),
      Thread.countDocuments(filter),
    ]);
    const body: Paginated<ThreadSummary> = { items: rows.map(toSummary), total, page, limit };
    res.json(body);
  });

  // POST /api/threads  ask a question. A profane post stops in profanityFilter and is never saved.
  router.post(
    '/',
    checkRestriction,
    validateBody(createThreadSchema),
    requireBoardAccess,
    profanityFilter(['title', 'body']),
    async (req, res) => {
      const user = currentUser(req);
      const { title, body, tag } = req.body as CreateThreadInput;
      const thread = await Thread.create({ author: user._id, title, body, tag });
      const detail: ThreadDetail = {
        ...toSummary({
          ...(thread.toObject() as unknown as ThreadRow),
          author: {
            _id: user._id,
            displayName: user.displayName,
            role: user.role as Role,
            avatarRef: user.avatarRef,
            avatarUpdatedAt: user.avatarUpdatedAt,
          },
        }),
        body: thread.body,
        myVote: 0,
        acceptedAnswerId: null,
        bookmarked: false,
      };
      res.status(201).json(detail);
    },
  );

  // GET /api/threads/bookmarks  the signed-in member's saved questions, newest saved first.
  // Questions on boards they can no longer see are left out.
  router.get('/bookmarks', async (req, res) => {
    const user = currentUser(req);
    const saved = await Bookmark.find({ user: user._id }, 'thread')
      .sort({ createdAt: -1 })
      .limit(BOOKMARKS_MAX)
      .lean();
    const threads = await Thread.find({
      _id: { $in: saved.map((b) => b.thread) },
      tag: { $in: visibleTags(user.role as Role) },
    })
      .populate('author', AUTHOR_FIELDS)
      .lean<ThreadRow[]>();
    const byId = new Map(threads.map((t) => [t._id.toString(), t]));
    const items = saved
      .map((b) => byId.get(b.thread.toString()))
      .filter((t): t is ThreadRow => Boolean(t))
      .map(toSummary);
    res.json({ items });
  });

  // GET /api/threads/:id  the question and its answers, best answers first.
  router.get('/:id', async (req, res) => {
    const user = currentUser(req);
    const thread = await findVisibleThread(req.params.id, user.role as Role);
    const answers = await Answer.find({ thread: thread._id })
      .sort({ score: -1, createdAt: 1 })
      .populate('author', AUTHOR_FIELDS)
      .lean<AnswerRow[]>();

    // The accepted answer goes first; the rest stay best first.
    const accepted = thread.acceptedAnswer?.toString() ?? null;
    answers.sort(
      (a, b) => Number(b._id.toString() === accepted) - Number(a._id.toString() === accepted),
    );

    const [votes, bookmarked] = await Promise.all([
      myVotes(user._id, [thread._id, ...answers.map((a) => a._id)]),
      Bookmark.exists({ user: user._id, thread: thread._id }),
    ]);
    const body: ThreadWithAnswers = {
      thread: {
        ...toSummary(thread),
        body: thread.body,
        myVote: votes.get(thread._id.toString()) ?? 0,
        acceptedAnswerId: accepted,
        bookmarked: Boolean(bookmarked),
      },
      answers: answers.map((a) => toAnswerView(a, votes.get(a._id.toString()) ?? 0)),
    };
    res.json(body);
  });

  // POST /api/threads/:id/answers  answer a question.
  router.post(
    '/:id/answers',
    checkRestriction,
    validateBody(createAnswerSchema),
    loadVisibleThread,
    profanityFilter(['body']),
    async (req, res) => {
      const user = currentUser(req);
      const thread = res.locals.thread as ThreadRow;
      const { body } = req.body as CreateAnswerInput;

      const answer = await Answer.create({ thread: thread._id, author: user._id, body });
      // Recount instead of $inc, so the cached count heals itself if an earlier write failed.
      const answerCount = await Answer.countDocuments({ thread: thread._id });
      await Thread.updateOne({ _id: thread._id }, { $set: { answerCount } });

      const view = toAnswerView(
        {
          ...(answer.toObject() as unknown as AnswerRow),
          author: { _id: user._id, displayName: user.displayName, role: user.role as Role },
        },
        0,
      );
      res.status(201).json(view);
    },
  );

  // DELETE /api/threads/:id  admins any time; the author only while nobody has answered.
  // Removes the question's answers and every vote on them too.
  router.delete('/:id', async (req, res) => {
    const user = currentUser(req);
    const actor = { id: user._id.toString(), role: user.role as Role };
    const thread = await findVisibleThread(req.params.id, actor.role);
    const authorId = thread.author?._id.toString() ?? '';
    // Count afresh rather than trust the cached answerCount.
    const answerIds = (await Answer.find({ thread: thread._id }, '_id').lean()).map((a) => a._id);

    if (!canDeleteThread(actor, { authorId, answerCount: answerIds.length })) {
      if (authorId === actor.id) {
        throw new HttpError(
          409,
          'CONFLICT',
          'This question has answers now, so only an admin can delete it',
        );
      }
      throw new HttpError(403, 'FORBIDDEN', 'You can only delete your own posts');
    }

    await Vote.deleteMany({ targetId: { $in: [thread._id, ...answerIds] } });
    await Answer.deleteMany({ thread: thread._id });
    await Bookmark.deleteMany({ thread: thread._id });
    await Thread.deleteOne({ _id: thread._id });
    res.status(204).end();
  });

  // DELETE /api/threads/:id/answers/:answerId  admins any time; the author any time.
  router.delete('/:id/answers/:answerId', async (req, res) => {
    const user = currentUser(req);
    const actor = { id: user._id.toString(), role: user.role as Role };
    const thread = await findVisibleThread(req.params.id, actor.role);
    const { answerId } = req.params;
    if (!isValidObjectId(answerId)) throw notFound('Answer');
    const answer = await Answer.findOne({ _id: answerId, thread: thread._id }, 'author').lean();
    if (!answer) throw notFound('Answer');

    if (!canDeleteAnswer(actor, { authorId: answer.author.toString() })) {
      throw new HttpError(403, 'FORBIDDEN', 'You can only delete your own posts');
    }

    await Vote.deleteMany({ targetId: answer._id });
    await Answer.deleteOne({ _id: answer._id });
    const answerCount = await Answer.countDocuments({ thread: thread._id });
    const unaccept = thread.acceptedAnswer?.equals(answer._id) ? { acceptedAnswer: null } : {};
    await Thread.updateOne({ _id: thread._id }, { $set: { answerCount, ...unaccept } });
    res.status(204).end();
  });

  // PUT / DELETE /api/threads/:id/bookmark  save or unsave a question you can see
  router.put('/:id/bookmark', async (req, res) => {
    const user = currentUser(req);
    const thread = await findVisibleThread(req.params.id, user.role as Role);
    await Bookmark.updateOne(
      { user: user._id, thread: thread._id },
      { $setOnInsert: { user: user._id, thread: thread._id } },
      { upsert: true },
    );
    res.json({ bookmarked: true });
  });
  router.delete('/:id/bookmark', async (req, res) => {
    const user = currentUser(req);
    const thread = await findVisibleThread(req.params.id, user.role as Role);
    await Bookmark.deleteOne({ user: user._id, thread: thread._id });
    res.json({ bookmarked: false });
  });

  // PUT /api/threads/:id/accepted  { answerId | null }  only the asker marks (or clears) the answer
  // that solved their question; choosing another answer moves the mark.
  router.put('/:id/accepted', validateBody(acceptSchema), async (req, res) => {
    const user = currentUser(req);
    const thread = await findVisibleThread(req.params.id, user.role as Role);
    if (!thread.author || !thread.author._id.equals(user._id)) {
      throw new HttpError(403, 'FORBIDDEN', 'Only the person who asked can accept an answer');
    }
    const { answerId } = req.body as z.infer<typeof acceptSchema>;
    if (answerId && !(await Answer.exists({ _id: answerId, thread: thread._id }))) {
      throw notFound('Answer');
    }
    await Thread.updateOne({ _id: thread._id }, { $set: { acceptedAnswer: answerId } });
    res.json({ acceptedAnswerId: answerId });
  });

  return router;
}
