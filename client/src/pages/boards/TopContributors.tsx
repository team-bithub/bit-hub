import { useState } from 'react';
import { CircleCheck, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import type { TopContributor } from '@bithub/shared';
import { Avatar } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { Spinner } from '../../components/ui/Spinner';
import { api } from '../../lib/api';
import { cx } from '../../lib/cx';
import { REFRESH, useApi } from '../../lib/useApi';

type Period = 'month' | 'all';

/** Members whose answers got the most votes, this month or ever. Shown beside the boards. */
export function TopContributors() {
  const [period, setPeriod] = useState<Period>('month');
  const { data, error } = useApi(
    () =>
      api
        .get<{ items: TopContributor[] }>('/users/top', { params: { period } })
        .then((r) => r.data.items),
    [period],
    { refreshMs: REFRESH.slow },
  );

  const tab = (p: Period, label: string) => (
    <button
      type="button"
      aria-pressed={period === p}
      onClick={() => setPeriod(p)}
      className={cx(
        'rounded-md px-2 py-1 text-xs font-medium',
        period === p ? 'bg-accent-600 text-white' : 'text-ink-600 hover:bg-ink-100',
      )}
    >
      {label}
    </button>
  );

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <Trophy className="size-4 text-amber-600" aria-hidden />
          Top contributors
        </h2>
        <div className="flex gap-1">
          {tab('month', '30 days')}
          {tab('all', 'All time')}
        </div>
      </div>
      {error ? (
        <p className="text-sm text-ink-500">Couldn't load the list.</p>
      ) : !data ? (
        <Spinner label="Loading top contributors" />
      ) : data.length === 0 ? (
        <p className="text-sm text-ink-500">
          {period === 'month'
            ? 'No upvoted answers in the last 30 days yet.'
            : 'No upvoted answers yet.'}
        </p>
      ) : (
        <ol className="space-y-2">
          {data.map((c, i) => (
            <li key={c.user.id}>
              <Link
                to={`/u/${c.user.id}`}
                className="flex items-center gap-2 rounded-lg p-1 text-sm hover:bg-ink-50"
              >
                <span className="w-4 text-right text-xs text-ink-500 tabular-nums">{i + 1}</span>
                <Avatar user={c.user} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium text-ink-800">
                  {c.user.displayName}
                </span>
                <span className="text-right text-xs text-ink-500">
                  <span className="font-semibold text-ink-800 tabular-nums">{c.votes}</span>{' '}
                  {c.votes === 1 ? 'vote' : 'votes'}
                  {c.accepted > 0 && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-accent-700">
                      <CircleCheck className="size-3" aria-hidden />
                      {c.accepted}
                      <span className="sr-only"> accepted</span>
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-ink-500">Ranked by upvotes on answers, then accepted answers.</p>
    </Card>
  );
}
