import { useEffect, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  AUDIENCE_TAGS,
  BOARD_LABELS,
  CONTENT_LIMITS,
  createThreadSchema,
  postableTags,
  visibleTags,
  type AudienceTag,
  type Paginated,
  type ThreadDetail,
  type ThreadSummary,
} from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Avatar } from '../../components/ui/Avatar';
import { TopContributors } from './TopContributors';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';
import { changesStanding, postErrorMessage, usePostingBlock } from '../../lib/posting';
import { BoardTag, SponsorStrip } from './parts';

/** How long typing must pause before the search runs. */
const SEARCH_DELAY_MS = 300;

const isTag = (v: string | null): v is AudienceTag =>
  v !== null && (AUDIENCE_TAGS as readonly string[]).includes(v);

/** The "Ask a question" form. On success it opens the new thread. */
function AskForm({
  boards,
  initialTag,
  onCancel,
}: {
  boards: readonly AudienceTag[];
  initialTag: AudienceTag;
  onCancel: () => void;
}) {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tag, setTag] = useState<AudienceTag>(initialTag);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = createThreadSchema.safeParse({ title, body, tag });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        errs[key] ??= issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const res = await api.post<ThreadDetail>('/threads', parsed.data);
      navigate(`/boards/${res.data.id}`);
    } catch (err) {
      if (err instanceof ApiRequestError) setFieldErrors(err.fieldErrors());
      setError(postErrorMessage(err));
      if (changesStanding(err)) void refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Ask a question</h2>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Close"
            icon={<X className="size-4" aria-hidden />}
            onClick={onCancel}
          />
        </div>
        <Input
          label="Title"
          value={title}
          maxLength={CONTENT_LIMITS.THREAD_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          error={fieldErrors.title}
          hint="One line that sums up your question."
        />
        <Textarea
          label="Details"
          value={body}
          rows={6}
          maxLength={CONTENT_LIMITS.THREAD_BODY_MAX}
          onChange={(e) => setBody(e.target.value)}
          error={fieldErrors.body}
          hint={`${body.length}/${CONTENT_LIMITS.THREAD_BODY_MAX}`}
        />
        <Select
          label="Board"
          value={tag}
          onChange={(e) => setTag(e.target.value as AudienceTag)}
          error={fieldErrors.tag}
          hint="Who can see and answer this question."
        >
          {boards.map((t) => (
            <option key={t} value={t}>
              {BOARD_LABELS[t]}
            </option>
          ))}
        </Select>
        {error && <Alert tone="error" title={error} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Post question
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ThreadRow({ thread }: { thread: ThreadSummary }) {
  return (
    <li>
      <Link
        to={`/boards/${thread.id}`}
        className="flex gap-4 px-4 py-3 transition-colors hover:bg-ink-50"
      >
        <div className="w-12 shrink-0 text-center">
          <p className="font-semibold tabular-nums">{thread.score}</p>
          <p className="text-xs text-ink-500">votes</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink-900">
            {thread.title}
            {thread.solved && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 align-middle text-xs font-medium text-accent-700 ring-1 ring-accent-100 ring-inset">
                <CircleCheck className="size-3" aria-hidden />
                Solved
              </span>
            )}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-500">
            <BoardTag tag={thread.tag} />
            <span className="flex items-center gap-1.5 font-medium text-ink-700">
              {thread.author.id && <Avatar user={thread.author} size="xs" />}
              {thread.author.displayName}
            </span>
            {thread.author.id && <RoleBadge role={thread.author.role} />}
            <span>{formatRelative(thread.createdAt)}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 self-center text-sm text-ink-500">
          <MessageSquare className="size-4" aria-hidden />
          <span className="tabular-nums">{thread.answerCount}</span>
          <span className="sr-only">answers</span>
        </div>
      </Link>
    </li>
  );
}

/** /boards: questions from every board the user may read, filterable by board and searchable. */
export function BoardsPage() {
  const { user } = useAuth();
  const role = user?.role ?? 'student';
  const boards = visibleTags(role);
  const [params, setParams] = useSearchParams();
  const tagParam = params.get('tag');
  // A board the role cannot read (e.g. a shared ?tag=teachers link) is ignored rather than
  // sent to the server, which would answer 403.
  const tag = isTag(tagParam) && boards.includes(tagParam) ? tagParam : undefined;
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(q);
  const [asking, setAsking] = useState(false);
  // Keep the box in step with the URL when it changes from outside (Back/Forward, a link), but
  // leave it alone when the URL just caught up with what is typed (e.g. a trailing space).
  useEffect(() => setSearch((s) => (s.trim() === q ? s : q)), [q]);

  const canPostOn = postableTags(role);
  const blocked = usePostingBlock(user);

  const { data, error, loading } = useApi(
    () =>
      api
        .get<Paginated<ThreadSummary>>('/threads', {
          params: { tag, q: q || undefined, page },
        })
        .then((r) => r.data),
    [tag, q, page],
    { refreshMs: REFRESH.list },
  );
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  /** Updates the URL, so filters survive a refresh and work with Back. */
  function update(
    next: { tag?: AudienceTag; q?: string; page?: number },
    { replace = false }: { replace?: boolean } = {},
  ) {
    const p = new URLSearchParams();
    const t = 'tag' in next ? next.tag : tag;
    const query = 'q' in next ? next.q : q;
    if (t) p.set('tag', t);
    if (query) p.set('q', query);
    if (next.page && next.page > 1) p.set('page', String(next.page));
    setParams(p, { replace });
  }

  // Search as the user types, once they pause. Replacing the URL rather than adding to history
  // keeps Back from stepping through every letter.
  useEffect(() => {
    const next = search.trim();
    if (next === q) return;
    const timer = window.setTimeout(() => update({ q: next }, { replace: true }), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, q, tag]);

  const tabClass = (on: boolean) =>
    cx(
      'rounded-full px-3 py-1 text-sm font-medium transition-colors',
      on ? 'bg-accent-600 text-white' : 'text-ink-600 ring-1 ring-ink-200 hover:bg-ink-100',
    );

  return (
    <div className="space-y-5">
      <SponsorStrip />
      <SectionHeader
        title="Boards"
        description="Ask questions and get answers from verified BIT students, teachers and alumni."
        actions={
          !asking && (
            <Button
              icon={<Plus className="size-4" aria-hidden />}
              disabled={!!blocked}
              title={blocked ?? undefined}
              onClick={() => setAsking(true)}
            >
              Ask a question
            </Button>
          )
        }
      />
      {blocked && <Alert tone="error" title={blocked} />}
      {asking && !blocked && (
        <AskForm
          boards={canPostOn}
          initialTag={tag && canPostOn.includes(tag) ? tag : canPostOn[0]!}
          onCancel={() => setAsking(false)}
        />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Boards" className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={!tag}
                className={tabClass(!tag)}
                onClick={() => update({ tag: undefined })}
              >
                All boards
              </button>
              {boards.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tag === t}
                  className={tabClass(tag === t)}
                  onClick={() => update({ tag: t })}
                >
                  {BOARD_LABELS[t]}
                </button>
              ))}
            </nav>
            <form
              role="search"
              className="relative ml-auto w-full sm:w-72"
              onSubmit={(e) => {
                e.preventDefault();
                update({ q: search.trim() });
              }}
            >
              <label htmlFor="thread-search" className="sr-only">
                Search questions
              </label>
              <input
                id="thread-search"
                type="search"
                value={search}
                maxLength={100}
                placeholder="Search questions"
                onChange={(e) => setSearch(e.target.value)}
                className="block h-9 w-full rounded-lg bg-surface pr-3 pl-9 text-sm ring-1 ring-ink-200 placeholder:text-ink-500 focus:ring-2 focus:ring-accent-600 focus:outline-none"
              />
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-500"
                aria-hidden
              />
            </form>
          </div>

          {error ? (
            <Alert tone="error" title={errorMessage(error)} />
          ) : !data && loading ? (
            <PageSpinner />
          ) : data && data.items.length === 0 ? (
            <Card className="p-8 text-center text-sm text-ink-500">
              {q ? `No questions match “${q}”.` : 'No questions here yet. Be the first to ask.'}
            </Card>
          ) : (
            <Card className={cx('overflow-hidden', loading && 'opacity-60')}>
              <ul className="divide-y divide-ink-100">
                {data?.items.map((t) => (
                  <ThreadRow key={t.id} thread={t} />
                ))}
              </ul>
            </Card>
          )}

          {data && data.total > data.limit && (
            <div className="flex items-center justify-between text-sm text-ink-500">
              <span>
                Page {page} of {pages} · {data.total} questions
              </span>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  icon={<ChevronLeft className="size-4" aria-hidden />}
                  onClick={() => update({ page: page - 1 })}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= pages}
                  onClick={() => update({ page: page + 1 })}
                >
                  Next
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}
        </div>
        <aside>
          <TopContributors />
        </aside>
      </div>
    </div>
  );
}
