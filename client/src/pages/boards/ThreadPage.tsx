import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Bookmark, BookmarkCheck, CircleCheck, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  CONTENT_LIMITS,
  canDeleteAnswer,
  canDeleteThread,
  createAnswerSchema,
  type AnswerView,
  type ThreadWithAnswers,
} from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Textarea } from '../../components/ui/Input';
import { Avatar } from '../../components/ui/Avatar';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatDateTime, formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';
import { changesStanding, postErrorMessage, usePostingBlock } from '../../lib/posting';
import { BoardTag, VoteControl } from './parts';

function Byline({ author, createdAt }: Pick<AnswerView, 'author' | 'createdAt'>) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
      {/* A removed account has no id, profile or role to show. */}
      {author.id ? (
        <Link
          to={`/u/${author.id}`}
          className="flex items-center gap-1.5 font-medium text-ink-700 hover:underline"
        >
          <Avatar user={author} size="xs" />
          {author.displayName}
        </Link>
      ) : (
        <span className="font-medium text-ink-700">{author.displayName}</span>
      )}
      {author.id && <RoleBadge role={author.role} />}
      <time dateTime={createdAt} title={formatDateTime(createdAt)}>
        {formatRelative(createdAt)}
      </time>
    </div>
  );
}

/** Post text keeps the author's line breaks; React escapes it, so no HTML is ever rendered. */
function PostBody({ text }: { text: string }) {
  return <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</p>;
}

/**
 * A bin icon that turns into "Delete … / Keep" on click, so nothing is deleted by a single stray
 * click. Shows the server's reason if the delete is refused.
 */
function DeleteControl({
  label,
  confirmLabel,
  onDelete,
}: {
  label: string;
  confirmLabel: string;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {confirming ? (
        <div className="flex items-center gap-2">
          <Button variant="danger" size="sm" loading={deleting} onClick={() => void remove()}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            Keep
          </Button>
        </div>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          aria-label={label}
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => setConfirming(true)}
        />
      )}
      {error && <Alert tone="error" title={error} />}
    </div>
  );
}

function AnswerForm({
  threadId,
  blocked,
  onPosted,
}: {
  threadId: string;
  blocked: string | null;
  onPosted: (a: AnswerView) => void;
}) {
  const { refresh } = useAuth();
  const [body, setBody] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = createAnswerSchema.safeParse({ body });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message);
      return;
    }
    setFieldError(undefined);
    setSaving(true);
    try {
      const res = await api.post<AnswerView>(`/threads/${threadId}/answers`, parsed.data);
      setBody('');
      onPosted(res.data);
    } catch (err) {
      if (err instanceof ApiRequestError) setFieldError(err.fieldErrors().body);
      setError(postErrorMessage(err));
      if (changesStanding(err)) void refresh();
    } finally {
      setSaving(false);
    }
  }

  if (blocked) return <Alert tone="error" title={blocked} />;

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3" noValidate>
      <Textarea
        label="Your answer"
        value={body}
        rows={5}
        maxLength={CONTENT_LIMITS.ANSWER_BODY_MAX}
        onChange={(e) => setBody(e.target.value)}
        error={fieldError}
        hint={`${body.length}/${CONTENT_LIMITS.ANSWER_BODY_MAX}`}
      />
      {error && <Alert tone="error" title={error} />}
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Post answer
        </Button>
      </div>
    </form>
  );
}

/** /boards/:id. Keyed by id, so moving to another thread starts with fresh state. */
/** The asker's tick on an answer; everyone else just sees the "Accepted" label. */
function AcceptControl({
  threadId,
  answer,
  accepted,
  isAsker,
  onChange,
}: {
  threadId: string;
  answer: AnswerView;
  accepted: boolean;
  isAsker: boolean;
  onChange: (acceptedId: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = (
    <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
      <CircleCheck className="size-4" aria-hidden />
      Accepted answer
    </span>
  );
  if (!isAsker) return accepted ? label : null;

  async function toggle() {
    setBusy(true);
    setError(null);
    const next = accepted ? null : answer.id;
    try {
      await api.put(`/threads/${threadId}/accepted`, { answerId: next });
      onChange(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {accepted && label}
      <Button
        size="sm"
        variant={accepted ? 'ghost' : 'secondary'}
        loading={busy}
        icon={accepted ? undefined : <CircleCheck className="size-4" aria-hidden />}
        aria-label={
          accepted
            ? `Unaccept answer by ${answer.author.displayName}`
            : `Accept answer by ${answer.author.displayName}`
        }
        onClick={() => void toggle()}
      >
        {accepted ? 'Undo' : 'Accept'}
      </Button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </div>
  );
}

/** Save a question to read later; saved ones are listed on your profile. */
function BookmarkButton({ threadId, initial }: { threadId: string; initial: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setSaved(initial), [initial]);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (saved) await api.delete(`/threads/${threadId}/bookmark`);
      else await api.put(`/threads/${threadId}/bookmark`);
      setSaved(!saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-700">{error}</span>}
      <Button
        variant={saved ? 'secondary' : 'ghost'}
        size="sm"
        loading={busy}
        aria-pressed={saved}
        icon={
          saved ? (
            <BookmarkCheck className="size-4 text-accent-700" aria-hidden />
          ) : (
            <Bookmark className="size-4" aria-hidden />
          )
        }
        onClick={() => void toggle()}
      >
        {saved ? 'Saved' : 'Save'}
      </Button>
    </span>
  );
}

export function ThreadPage() {
  const { id = '' } = useParams();
  return <Thread key={id} id={id} />;
}

/** One question, its answers (best first) and the answer form. */
function Thread({ id }: { id: string }) {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const blocked = usePostingBlock(user);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [posted, setPosted] = useState<AnswerView[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);

  const { data, error, loading } = useApi(
    () => api.get<ThreadWithAnswers>(`/threads/${id}`).then((r) => r.data),
    [id],
    { refreshMs: REFRESH.thread },
  );
  // The asker's latest choice, shown until the next load confirms it.
  const [acceptedNow, setAcceptedNow] = useState<string | null>();
  const serverAccepted = data?.thread.acceptedAnswerId;
  useEffect(() => setAcceptedNow(undefined), [serverAccepted]);

  const onVoteError = (err: unknown) => {
    setVoteError(postErrorMessage(err));
    if (changesStanding(err)) void refresh();
  };

  const back = (
    <Link
      to="/boards"
      className="inline-flex items-center gap-1 text-sm text-ink-600 hover:text-ink-900"
    >
      <ArrowLeft className="size-4" aria-hidden />
      All questions
    </Link>
  );

  if (error) {
    const missing = error instanceof ApiRequestError && error.code === 'NOT_FOUND';
    return (
      <div className="space-y-4">
        {back}
        <Alert
          tone="error"
          title={
            missing ? 'This question does not exist or is not on your boards.' : errorMessage(error)
          }
        />
      </div>
    );
  }
  if (!data || loading) return <PageSpinner />;

  const { thread } = data;
  // Answers posted on this visit go at the end, where the user is looking, until the next load.
  const accepted = acceptedNow !== undefined ? acceptedNow : thread.acceptedAnswerId;
  const answers = [
    ...data.answers,
    ...posted.filter((p) => !data.answers.some((a) => a.id === p.id)),
  ]
    .filter((a) => !removed.includes(a.id))
    // The accepted answer first; the rest keep the server's order.
    .sort((a, b) => Number(b.id === accepted) - Number(a.id === accepted));
  const isAsker = !!user && thread.author.id === user.id;
  const actor = user ? { id: user.id, role: user.role } : null;
  const mayDeleteThread =
    !!actor && canDeleteThread(actor, { authorId: thread.author.id, answerCount: answers.length });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {back}
      <Card className="flex gap-4 p-5">
        <VoteControl
          targetType="thread"
          targetId={thread.id}
          score={thread.score}
          myVote={thread.myVote}
          disabled={!!blocked}
          own={thread.author.id === user?.id}
          onError={onVoteError}
        />
        <article className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <BoardTag tag={thread.tag} />
            <span className="ml-auto" />
            <BookmarkButton threadId={thread.id} initial={thread.bookmarked} />
            {mayDeleteThread && (
              <DeleteControl
                label="Delete this question"
                confirmLabel={
                  answers.length === 0
                    ? 'Delete question'
                    : `Delete question and ${answers.length} answer${answers.length === 1 ? '' : 's'}`
                }
                onDelete={async () => {
                  await api.delete(`/threads/${thread.id}`);
                  navigate('/boards', { replace: true });
                }}
              />
            )}
          </div>
          <h1 className="text-xl font-semibold text-ink-900">{thread.title}</h1>
          <Byline author={thread.author} createdAt={thread.createdAt} />
          <PostBody text={thread.body} />
        </article>
      </Card>

      {voteError && <Alert tone="error" title={voteError} />}

      <section aria-labelledby="answers-heading" className="space-y-3">
        <h2 id="answers-heading" className="font-semibold">
          {answers.length === 1 ? '1 answer' : `${answers.length} answers`}
        </h2>
        {answers.length === 0 && (
          <p className="text-sm text-ink-500">No answers yet. Know the answer? Help out below.</p>
        )}
        {answers.map((a) => (
          <Card
            key={a.id}
            className={cx(
              'flex gap-4 p-4',
              a.id === accepted && 'bg-accent-50/50 ring-2 ring-accent-200',
            )}
          >
            <VoteControl
              targetType="answer"
              targetId={a.id}
              score={a.score}
              myVote={a.myVote}
              disabled={!!blocked}
              own={a.author.id === user?.id}
              onError={onVoteError}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Byline author={a.author} createdAt={a.createdAt} />
                {actor && canDeleteAnswer(actor, { authorId: a.author.id }) && (
                  <DeleteControl
                    label={`Delete answer by ${a.author.displayName}`}
                    confirmLabel="Delete answer"
                    onDelete={async () => {
                      await api.delete(`/threads/${thread.id}/answers/${a.id}`);
                      setRemoved((r) => [...r, a.id]);
                    }}
                  />
                )}
              </div>
              <PostBody text={a.body} />
              <AcceptControl
                threadId={thread.id}
                answer={a}
                accepted={a.id === accepted}
                isAsker={isAsker}
                onChange={setAcceptedNow}
              />
            </div>
          </Card>
        ))}
      </section>

      <Card className="p-4">
        <AnswerForm
          threadId={thread.id}
          blocked={blocked}
          onPosted={(a) => setPosted((p) => [...p, a])}
        />
      </Card>
    </div>
  );
}
