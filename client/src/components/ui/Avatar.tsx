import { useState } from 'react';
import type { PublicUser } from '@bithub/shared';
import { API_BASE_URL } from '../../lib/api';
import { cx } from '../../lib/cx';

const SIZES = {
  xs: 'size-5 text-[10px]',
  sm: 'size-7 text-xs',
  md: 'size-9 text-sm',
  xl: 'size-24 text-3xl',
};
const TONES = [
  'bg-sky-100 text-sky-800',
  'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-800',
  'bg-rose-100 text-rose-800',
  'bg-teal-100 text-teal-800',
  'bg-orange-100 text-orange-800',
];

/** URL of a member's profile picture, or null when they have none. */
export function avatarSrc(user: Pick<PublicUser, 'id' | 'avatar'>): string | null {
  return user.id && user.avatar ? `${API_BASE_URL}/users/${user.id}/avatar?v=${user.avatar}` : null;
}

function initials(name: string): string {
  const parts = name.split(/[._\s]+/).filter(Boolean);
  const [a, b] = parts;
  const letters = a && b ? a.charAt(0) + b.charAt(0) : name.slice(0, 2);
  return letters.toUpperCase();
}

/** Profile picture, or coloured initials when there is none (or it fails to load). */
export function Avatar({
  user,
  size = 'sm',
  src,
  className,
}: {
  user: Pick<PublicUser, 'id' | 'displayName' | 'avatar'>;
  size?: keyof typeof SIZES;
  /** Overrides the stored picture, e.g. a preview before upload. */
  src?: string | null;
  className?: string;
}) {
  const url = src ?? avatarSrc(user);
  const [broken, setBroken] = useState<string | null>(null);
  const base = cx('inline-flex shrink-0 rounded-full', SIZES[size], className);

  if (url && broken !== url) {
    return (
      <img
        src={url}
        alt=""
        className={cx(base, 'object-cover ring-1 ring-ink-200')}
        onError={() => setBroken(url)}
      />
    );
  }
  let hash = 0;
  for (const c of user.displayName) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={cx(base, 'items-center justify-center font-semibold', TONES[hash % TONES.length])}
    >
      {initials(user.displayName)}
    </span>
  );
}
