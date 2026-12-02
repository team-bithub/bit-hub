import { useEffect, useState } from 'react';
import { ArrowBigDown, ArrowBigUp, ExternalLink, Megaphone } from 'lucide-react';
import {
  BOARD_LABELS,
  type AudienceTag,
  type MeUser,
  type SponsorView,
  type VoteResult,
  type VoteTarget,
  type VoteValue,
} from '@bithub/shared';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatRelative } from '../../lib/format';
import { useApi } from '../../lib/useApi';

/** Small label showing which board a thread is on. */
export function BoardTag({ tag }: { tag: AudienceTag }) {
  return (
    <span className="inline-flex items-center rounded-md bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">
      {BOARD_LABELS[tag]}
    </span>
  );
}

/**
 * Why the user cannot post right now, or null if they can. The server enforces this too; showing
 * it up front saves typing a post that would be refused.
 */
export function postingBlock(user: MeUser | null, now = Date.now()): string | null {
  if (!user) return null;
  if (user.restrictedUntil && new Date(user.restrictedUntil).getTime() > now) {
    return `You are restricted from posting. It ends ${formatRelative(user.restrictedUntil, now)}.`;
  }
  if (user.timeoutUntil && new Date(user.timeoutUntil).getTime() > now) {
    return `You are in a short timeout. You can post again ${formatRelative(user.timeoutUntil, now)}.`;
  }
  return null;
}

/**
 * postingBlock() for the current user that clears itself when the timeout or restriction ends,
 * so a 1-minute timeout does not need a page reload.
 */
export function usePostingBlock(user: MeUser | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  const block = postingBlock(user, now);
  const ends = [user?.timeoutUntil, user?.restrictedUntil]
    .map((d) => (d ? new Date(d).getTime() : 0))
    .filter((t) => t > now);
  const next = ends.length ? Math.min(...ends) : 0;

  useEffect(() => {
    if (!next) return;
    // setTimeout caps at ~24.8 days; re-check at least daily for long restrictions.
    const id = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now() + 500, 86_400_000));
    return () => clearTimeout(id);
  }, [next]);

  return block;
}

/**
 * A readable message for a failed post or vote. Timeouts and restrictions say when they end;
 * a blocked post keeps the server's explanation (strike, timeout or restriction).
 */
export function postErrorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    const until = (err.details as { until?: string } | undefined)?.until;
    if (err.code === 'TIMEOUT' && until) {
      return `You are in a short timeout. You can post again ${formatRelative(until)}.`;
    }
    if (err.code === 'RESTRICTED' && until) {
      return `You are restricted from posting. It ends ${formatRelative(until)}.`;
    }
  }
  return errorMessage(err);
}

/** Errors after which the user's own timeout/restriction may have changed. */
export function changesStanding(err: unknown): boolean {
  return (
    err instanceof ApiRequestError &&
    (err.code === 'PROFANITY_BLOCKED' || err.code === 'TIMEOUT' || err.code === 'RESTRICTED')
  );
}

/**
 * Up/down vote buttons with the score between them. Clicking your current vote again removes it.
 * The score shown is always the server's total after the vote.
 */
export function VoteControl({
  targetType,
  targetId,
  score: initialScore,
  myVote: initialVote,
  disabled,
  own,
  onError,
  className,
}: {
  targetType: VoteTarget;
  targetId: string;
  score: number;
  myVote: VoteValue | 0;
  disabled?: boolean;
  /** The signed-in user wrote this post; the server refuses self-votes, so don't offer them. */
  own?: boolean;
  onError?: (err: unknown) => void;
  className?: string;
}) {
  const [score, setScore] = useState(initialScore);
  const [myVote, setMyVote] = useState(initialVote);
  const [busy, setBusy] = useState(false);
  const noun = targetType === 'thread' ? 'question' : 'answer';
  const ownNote = own ? `You can't vote on your own ${noun}.` : undefined;
  const noteId = `vote-note-${targetType}-${targetId}`;

  async function vote(value: VoteValue) {
    setBusy(true);
    try {
      const res = await api.post<VoteResult>('/votes', {
        targetType,
        targetId,
        value: myVote === value ? 0 : value,
      });
      setScore(res.data.score);
      setMyVote(res.data.myVote);
    } catch (err) {
      onError?.(err);
    } finally {
      setBusy(false);
    }
  }

  const button = (value: VoteValue) => {
    const on = myVote === value;
    const Icon = value === 1 ? ArrowBigUp : ArrowBigDown;
    return (
      <button
        type="button"
        aria-label={`${value === 1 ? 'Upvote' : 'Downvote'} ${noun}`}
        aria-pressed={on}
        aria-describedby={own ? noteId : undefined}
        title={ownNote}
        disabled={disabled || own || busy}
        onClick={() => void vote(value)}
        className={cx(
          'rounded-md p-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          on
            ? value === 1
              ? 'text-accent-600'
              : 'text-red-600'
            : 'text-ink-500 hover:bg-ink-100 hover:text-ink-900',
        )}
      >
        <Icon className={cx('size-6', on && 'fill-current')} aria-hidden />
      </button>
    );
  };

  return (
    <div className={cx('flex flex-col items-center', className)}>
      {button(1)}
      <span
        className="text-sm font-semibold tabular-nums text-ink-900"
        aria-label={`Score ${score}`}
      >
        {score}
      </span>
      {button(-1)}
      {own && (
        <span id={noteId} className="sr-only">
          {ownNote}
        </span>
      )}
    </div>
  );
}

/** The admin-managed sponsored strip at the top of the boards. Shows nothing if none is active. */
export function SponsorStrip() {
  const { data } = useApi(
    () => api.get<{ sponsor: SponsorView | null }>('/sponsor').then((r) => r.data.sponsor),
    [],
  );
  if (!data?.active) return null;

  const content = (
    <>
      <Megaphone className="size-4 shrink-0 text-accent-600" aria-hidden />
      <span className="flex-1">{data.text}</span>
      <span className="text-xs text-ink-500">Sponsored</span>
      {data.link && <ExternalLink className="size-4 shrink-0" aria-hidden />}
    </>
  );
  const className =
    'flex items-center gap-3 rounded-lg bg-accent-50 px-4 py-2.5 text-sm text-ink-900 ring-1 ring-inset ring-accent-100';

  return data.link ? (
    <a
      href={data.link}
      target="_blank"
      rel="noopener noreferrer sponsored"
      className={cx(className, 'hover:bg-accent-100/70')}
    >
      {content}
    </a>
  ) : (
    <aside className={className}>{content}</aside>
  );
}
