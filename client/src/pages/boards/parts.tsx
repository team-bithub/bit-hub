import { useEffect, useState } from 'react';
import { ArrowBigDown, ArrowBigUp, ExternalLink, Megaphone } from 'lucide-react';
import {
  BOARD_LABELS,
  type AudienceTag,
  type SponsorView,
  type VoteResult,
  type VoteTarget,
  type VoteValue,
} from '@bithub/shared';
import { api } from '../../lib/api';
import { cx } from '../../lib/cx';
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
  // Follow totals from a background refresh (other people's votes), but not mid-vote.
  useEffect(() => {
    if (busy) return;
    setScore(initialScore);
    setMyVote(initialVote);
  }, [initialScore, initialVote]);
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

/** The sponsored strip itself. Used on the boards and as the live preview in Admin › Sponsor. */
export function SponsorBanner({ sponsor }: { sponsor: Pick<SponsorView, 'text' | 'link'> }) {
  const content = (
    <>
      <Megaphone className="size-4 shrink-0 text-accent-600" aria-hidden />
      <span className="flex-1 break-words">{sponsor.text}</span>
      <span className="text-xs text-ink-500">Sponsored</span>
      {sponsor.link && <ExternalLink className="size-4 shrink-0" aria-hidden />}
    </>
  );
  const className =
    'flex items-center gap-3 rounded-lg bg-accent-50 px-4 py-2.5 text-sm text-ink-900 ring-1 ring-inset ring-accent-100';

  return sponsor.link ? (
    <a
      href={sponsor.link}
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

/** The admin-managed sponsored strip at the top of the boards. Shows nothing if none is active. */
export function SponsorStrip() {
  const { data } = useApi(
    () => api.get<{ sponsor: SponsorView | null }>('/sponsor').then((r) => r.data.sponsor),
    [],
  );
  return data?.active ? <SponsorBanner sponsor={data} /> : null;
}
