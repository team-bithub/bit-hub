import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { UserStatus } from '@bithub/shared';
import { Spinner } from '../../components/ui/Spinner';
import { api } from '../../lib/api';
import { cx } from '../../lib/cx';

// Caution states use orange: accent is the brand green (it would read as "fine"), and amber is
// the teacher badge.
const STATUS_STYLE: Record<UserStatus, string> = {
  pending: 'bg-orange-50 text-orange-700 ring-orange-200',
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rejected: 'bg-ink-100 text-ink-600 ring-ink-200',
  banned: 'bg-red-50 text-red-700 ring-red-200',
};

export function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <span
      className={cx(
        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset',
        STATUS_STYLE[status],
      )}
    >
      {status}
    </span>
  );
}

/**
 * How likely the ID card is AI-generated. Scores over 90% never reach the queue (rejected at
 * sign-up); null means the check could not run, so the admin has to judge alone.
 */
export function AiScore({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="text-xs font-medium text-orange-700">AI check unavailable</span>;
  }
  const tone = score < 50 ? 'text-emerald-700' : score < 75 ? 'text-orange-700' : 'text-red-700';
  const label = score < 50 ? 'Looks genuine' : score < 75 ? 'Check carefully' : 'Likely edited';
  return (
    <span className={cx('text-xs font-medium', tone)}>
      {label} · AI {score}%
    </span>
  );
}

/** The user's ID card, fetched through the admin-only route (never a public URL). */
export function IdCardImage({ userId }: { userId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    api
      .get<Blob>(`/admin/users/${userId}/id-card`, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId]);

  if (failed) {
    return (
      <div className="flex h-40 items-center justify-center gap-2 rounded-lg bg-ink-100 text-sm text-ink-500">
        <ImageOff className="size-4" aria-hidden /> No ID card on file
      </div>
    );
  }
  if (!url) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg bg-ink-100">
        <Spinner label="Loading ID card" />
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Open full size">
      <img
        src={url}
        alt="Uploaded ID card"
        className="max-h-72 w-full rounded-lg bg-ink-100 object-contain ring-1 ring-ink-200"
      />
    </a>
  );
}
