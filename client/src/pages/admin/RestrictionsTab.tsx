import { useState } from 'react';
import {
  MODERATION,
  type AdminUserSummary,
  type Paginated,
  type WarningItem,
} from '@bithub/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';
import { cx } from '../../lib/cx';

function RestrictedRow({
  user,
  onDone,
}: {
  user: AdminUserSummary;
  onDone: (msg: string) => void;
}) {
  const [days, setDays] = useState(1);
  const [busy, setBusy] = useState<'lift' | 'extend' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Listed for a restriction (a day or more) or the short timeout after a first offence.
  const restricted = !!user.restrictedUntil && new Date(user.restrictedUntil) > new Date();
  const until = restricted ? user.restrictedUntil : user.timeoutUntil;

  async function act(action: 'lift' | 'extend') {
    setBusy(action);
    setError(null);
    try {
      await api.post(
        `/admin/users/${user.id}/restriction`,
        action === 'lift' ? { action } : { action, days },
      );
      onDone(
        action === 'lift'
          ? `${user.displayName} can post again.`
          : `${user.displayName}'s restriction was extended by ${days} day${days === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-48 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{user.displayName}</span>
          <RoleBadge role={user.role} />
        </div>
        <p className="mt-0.5 text-xs text-ink-500">
          {user.strikes} strike{user.strikes === 1 ? '' : 's'} ·{' '}
          {restricted ? 'restricted' : 'timed out'}, ends{' '}
          <span title={formatDateTime(until!)}>{formatRelative(until!)}</span>
        </p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor={`days-${user.id}`}>
          Days to extend {user.displayName}'s restriction
        </label>
        <input
          id={`days-${user.id}`}
          type="number"
          min={1}
          max={MODERATION.MAX_EXTEND_DAYS}
          value={days}
          onChange={(e) =>
            setDays(Math.max(1, Math.min(MODERATION.MAX_EXTEND_DAYS, Number(e.target.value) || 1)))
          }
          className="h-8 w-16 rounded-md bg-surface px-2 text-sm tabular-nums ring-1 ring-ink-200"
        />
        <Button
          size="sm"
          variant="secondary"
          loading={busy === 'extend'}
          disabled={busy !== null}
          onClick={() => act('extend')}
        >
          Extend
        </Button>
        <Button
          size="sm"
          loading={busy === 'lift'}
          disabled={busy !== null}
          onClick={() => act('lift')}
        >
          Unfreeze
        </Button>
      </div>
    </li>
  );
}

const ACTION_STYLE: Record<WarningItem['action'], string> = {
  timeout: 'bg-orange-50 text-orange-700 ring-orange-200',
  restrict: 'bg-red-50 text-red-700 ring-red-200',
};

/** Admin › Restrictions: members currently restricted, and the log of blocked posts. */
export function RestrictionsTab() {
  const [notice, setNotice] = useState<string | null>(null);
  const restricted = useApi(
    () =>
      api
        .get<Paginated<AdminUserSummary>>('/admin/users', {
          params: { restricted: true, limit: 100 },
        })
        .then((r) => r.data),
    [],
    { refreshMs: REFRESH.list },
  );
  const warnings = useApi(
    () =>
      api
        .get<{ items: WarningItem[] }>('/admin/warnings', { params: { limit: 50 } })
        .then((r) => r.data.items),
    [],
    { refreshMs: REFRESH.list },
  );

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <SectionHeader
          title="Restricted members"
          description="A first offence times a member out for 1 minute; a repeat offence restricts them from asking or answering for 1 day. Unfreeze either early, or extend a restriction."
        />
        {notice && <Alert tone="success" title={notice} />}
        {restricted.loading && !restricted.data ? (
          <PageSpinner />
        ) : restricted.error ? (
          <Alert tone="error" title={errorMessage(restricted.error)} />
        ) : restricted.data?.items.length === 0 ? (
          <Card className="p-8 text-center text-sm text-ink-500">
            Nobody is restricted or timed out right now.
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-ink-100">
              {restricted.data?.items.map((u) => (
                <RestrictedRow
                  key={u.id}
                  user={u}
                  onDone={(msg) => {
                    setNotice(msg);
                    void restricted.reload();
                  }}
                />
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section className="space-y-4">
        <SectionHeader
          title="Blocked posts"
          description="Posts stopped by the profanity filter. They were never published; the excerpt is kept for context."
        />
        {warnings.loading && !warnings.data ? (
          <PageSpinner />
        ) : warnings.error ? (
          <Alert tone="error" title={errorMessage(warnings.error)} />
        ) : warnings.data?.length === 0 ? (
          <Card className="p-8 text-center text-sm text-ink-500">No posts have been blocked.</Card>
        ) : (
          <Card>
            <ul className="divide-y divide-ink-100">
              {warnings.data?.map((w) => (
                <li key={w.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{w.user?.displayName ?? 'Deleted user'}</span>
                    {w.user && <RoleBadge role={w.user.role} />}
                    <span
                      className={cx(
                        'rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
                        ACTION_STYLE[w.action],
                      )}
                    >
                      {w.action === 'timeout' ? '1-minute timeout' : '1-day restriction'}
                    </span>
                    <span
                      className="ml-auto text-xs text-ink-500"
                      title={formatDateTime(w.createdAt)}
                    >
                      {formatRelative(w.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-ink-600 italic">
                    "{w.postSnippet}"
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
