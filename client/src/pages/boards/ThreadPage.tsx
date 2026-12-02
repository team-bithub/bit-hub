import { useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import {
  CONTENT_LIMITS,
  createAnswerSchema,
  type AnswerView,
  type ThreadWithAnswers,
} from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Textarea } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { changesStanding, postErrorMessage, usePostingBlock } from '../../lib/posting';
import { BoardTag, VoteControl } from './parts';

function Byline({ author, createdAt }: Pick<AnswerView, 'author' | 'createdAt'>) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
      <span className="font-medium text-ink-700">{author.displayName}</span>
      <RoleBadge role={author.role} />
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
export function ThreadPage() {
  const { id = '' } = useParams();
  return <Thread key={id} id={id} />;
}

/** One question, its answers (best first) and the answer form. */
function Thread({ id }: { id: string }) {
  const { user, refresh } = useAuth();
  const blocked = usePostingBlock(user);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [posted, setPosted] = useState<AnswerView[]>([]);

  const { data, error, loading } = useApi(
    () => api.get<ThreadWithAnswers>(`/threads/${id}`).then((r) => r.data),
    [id],
  );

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
  const answers = [
    ...data.answers,
    ...posted.filter((p) => !data.answers.some((a) => a.id === p.id)),
  ];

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
          <div className="flex flex-wrap items-center gap-2">
            <BoardTag tag={thread.tag} />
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
          <Card key={a.id} className="flex gap-4 p-4">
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
              <Byline author={a.author} createdAt={a.createdAt} />
              <PostBody text={a.body} />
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
