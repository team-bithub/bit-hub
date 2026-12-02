import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  AUDIENCE_TAGS,
  LIMITS,
  type AnswerView,
  type Paginated,
  type ThreadDetail,
  type ThreadSummary,
  type VoteValue,
} from '@bithub/shared';
import { forbidden, notFound } from '../lib/http';
import { PUBLIC_USER_FIELDS, toPublicUser } from '../lib/publicUser';
import { verifyJwt } from '../middleware/auth';
import { checkRestriction } from '../middleware/restriction';
import { validateBody, validateQuery } from '../middleware/validate';
import { Answer, Thread, Vote } from '../models';
import { canAccess, visibleTags } from '../services/audience';
import { moderatePost } from '../services/moderatePost';

export const threadsRouter = Router();

// Every board route is for signed-in, verified members only.
threadsRouter.use(verifyJwt);

const listQuery = z.object({
  tag: z.enum(AUDIENCE_TAGS).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

const createThreadBody = z.object({
  title: z.string().trim().min(5).max(LIMITS.threadTitleMax),
  body: z.string().trim().min(10).max(LIMITS.threadBodyMax),
  tag: z.enum(AUDIENCE_TAGS).default('all'),
});

const createAnswerBody = z.object({
  body: z.string().trim().min(2).max(LIMITS.answerBodyMax),
});

type ThreadRow = {
  _id: Types.ObjectId;
  title: string;
  body: string;
  tag: (typeof AUDIENCE_TAGS)[number];
  score: number;
  answerCount: number;
  author: unknown;
  createdAt: Date;
};

function toSummary(t: ThreadRow): ThreadSummary {
  return {
    id: String(t._id),
    title: t.title,
    tag: t.tag,
    score: t.score,
    answerCount: t.answerCount,
    author: toPublicUser(t.author),
    createdAt: t.createdAt.toISOString(),
  };
}

// The signed-in user's own votes on the given posts, as a map of id -> +1/-1.
async function myVotes(userId: string, ids: Types.ObjectId[]): Promise<Map<string, VoteValue>> {
  if (ids.length === 0) return new Map();
  const votes = await Vote.find({ user: userId, targetId: { $in: ids } }, 'targetId value').lean();
  return new Map(votes.map((v) => [String(v.targetId), v.value as VoteValue]));
}

// GET /api/threads?tag=&q=&page=  newest first, only tags the user may see.
threadsRouter.get('/', validateQuery(listQuery), async (req, res) => {
  const { tag, q, page } = res.locals.query as z.infer<typeof listQuery>;
  const role = req.user!.role;
  if (tag && !canAccess(role, tag)) throw forbidden('You cannot view this board');

  const filter: Record<string, unknown> = { tag: tag ?? { $in: visibleTags(role) } };
  if (q) filter.$text = { $search: q };

  const [rows, total] = await Promise.all([
    Thread.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * LIMITS.pageSize)
      .limit(LIMITS.pageSize)
      .populate('author', PUBLIC_USER_FIELDS)
      .lean<ThreadRow[]>(),
    Thread.countDocuments(filter),
  ]);

  const result: Paginated<ThreadSummary> = {
    items: rows.map(toSummary),
    page,
    pageSize: LIMITS.pageSize,
    total,
  };
  res.json(result);
});

// POST /api/threads  ask a question
threadsRouter.post('/', checkRestriction, validateBody(createThreadBody), async (req, res) => {
  const { title, body, tag } = req.body as z.infer<typeof createThreadBody>;
  const user = req.user!;
  if (!canAccess(user.role, tag)) throw forbidden('You cannot post on this board');
  await moderatePost(user.id, title, body);

  const thread = await Thread.create({ author: user.id, title, body, tag });
  const populated = await thread.populate('author', PUBLIC_USER_FIELDS);
  const detail: ThreadDetail = {
    ...toSummary(populated.toObject() as unknown as ThreadRow),
    body: thread.body,
    myVote: 0,
  };
  res.status(201).json(detail);
});

// Loads a thread the user may see. Hidden threads return 404 so their existence is not revealed.
async function findVisibleThread(id: string, role: Parameters<typeof canAccess>[0]) {
  const thread = await Thread.findById(id).populate('author', PUBLIC_USER_FIELDS).lean<ThreadRow>();
  if (!thread || !canAccess(role, thread.tag)) throw notFound('Thread not found');
  return thread;
}

// GET /api/threads/:id  the question and its answers, best answers first
threadsRouter.get('/:id', async (req, res) => {
  const user = req.user!;
  const thread = await findVisibleThread(req.params.id, user.role);
  const answers = await Answer.find({ thread: thread._id })
    .sort({ score: -1, createdAt: 1 })
    .populate('author', PUBLIC_USER_FIELDS)
    .lean();

  const votes = await myVotes(user.id, [thread._id, ...answers.map((a) => a._id)]);
  const answerViews: AnswerView[] = answers.map((a) => ({
    id: String(a._id),
    body: a.body,
    score: a.score,
    author: toPublicUser(a.author),
    createdAt: a.createdAt.toISOString(),
    myVote: votes.get(String(a._id)) ?? 0,
  }));

  const detail: ThreadDetail = {
    ...toSummary(thread),
    body: thread.body,
    myVote: votes.get(String(thread._id)) ?? 0,
  };
  res.json({ thread: detail, answers: answerViews });
});

// POST /api/threads/:id/answers  answer a question
threadsRouter.post('/:id/answers', checkRestriction, validateBody(createAnswerBody), async (req, res) => {
  const user = req.user!;
  const thread = await findVisibleThread(String(req.params.id), user.role);
  const { body } = req.body as z.infer<typeof createAnswerBody>;
  await moderatePost(user.id, body);

  const answer = await Answer.create({ thread: thread._id, author: user.id, body });
  await Thread.updateOne({ _id: thread._id }, { $inc: { answerCount: 1 } });
  const populated = await answer.populate('author', PUBLIC_USER_FIELDS);

  const view: AnswerView = {
    id: String(answer._id),
    body: answer.body,
    score: 0,
    author: toPublicUser(populated.author),
    createdAt: answer.createdAt.toISOString(),
    myVote: 0,
  };
  res.status(201).json(view);
});
