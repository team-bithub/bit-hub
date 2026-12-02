import { useState } from 'react';
import { CalendarDays, CircleCheck, Users } from 'lucide-react';
import type { EventStatus, EventView } from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, errorMessage } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatDateTime, formatRelative } from '../../lib/format';
import { changesStanding, postErrorMessage, usePostingBlock } from '../../lib/posting';
import { useApi } from '../../lib/useApi';

const SECTIONS: { status: EventStatus; title: string; empty: string }[] = [
  { status: 'open', title: 'Registration open', empty: 'No events are taking registrations now.' },
  { status: 'upcoming', title: 'Coming up', empty: 'Nothing scheduled yet.' },
  { status: 'closed', title: 'Past', empty: '' },
];

const STATUS_STYLE: Record<EventStatus, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-accent-50 text-accent-700 ring-accent-100' },
  upcoming: { label: 'Opens soon', className: 'bg-ink-100 text-ink-700 ring-ink-200' },
  closed: { label: 'Closed', className: 'bg-ink-100 text-ink-500 ring-ink-200' },
};

/** Registration status of an event. Also used in Admin › Events. */
export function EventStatusBadge({ status }: { status: EventStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        s.className,
      )}
    >
      {s.label}
    </span>
  );
}

/** When registration opens or closes, in words. */
function windowText(e: EventView): string {
  if (e.status === 'upcoming') return `Registration opens ${formatRelative(e.startDate)}`;
  if (e.status === 'open') return `Registration closes ${formatRelative(e.endDate)}`;
  return `Registration closed ${formatRelative(e.endDate)}`;
}

function EventCard({ event: initial, blocked }: { event: EventView; blocked: string | null }) {
  const { refresh } = useAuth();
  const [event, setEvent] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const res = event.registered
        ? await api.delete<EventView>(`/events/${event.id}/register`)
        : await api.post<EventView>(`/events/${event.id}/register`);
      setEvent(res.data);
    } catch (err) {
      setError(postErrorMessage(err));
      if (changesStanding(err)) void refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold text-ink-900">{event.title}</h3>
        <EventStatusBadge status={event.status} />
      </div>
      <p className="text-sm break-words whitespace-pre-wrap text-ink-700">{event.description}</p>
      <dl className="space-y-1 text-xs text-ink-500">
        <div className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5" aria-hidden />
          <dt className="sr-only">Registration window</dt>
          <dd>
            <time dateTime={event.startDate}>{formatDateTime(event.startDate)}</time> –{' '}
            <time dateTime={event.endDate}>{formatDateTime(event.endDate)}</time>
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <Users className="size-3.5" aria-hidden />
          <dt className="sr-only">Registrations</dt>
          <dd>
            {event.registrationCount === 1
              ? '1 registered'
              : `${event.registrationCount} registered`}
          </dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-xs text-ink-500">{windowText(event)}</span>
        {event.registered && event.status !== 'open' && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
            <CircleCheck className="size-4" aria-hidden />
            You registered
          </span>
        )}
        {event.status === 'open' &&
          (event.registered ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
                <CircleCheck className="size-4" aria-hidden />
                Registered
              </span>
              <Button
                variant="secondary"
                size="sm"
                loading={busy}
                aria-label={`Cancel registration for ${event.title}`}
                onClick={() => void toggle()}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              loading={busy}
              disabled={!!blocked}
              title={blocked ?? undefined}
              aria-label={`Register for ${event.title}`}
              onClick={() => void toggle()}
            >
              Register
            </Button>
          ))}
      </div>
      {error && <Alert tone="error" title={error} />}
    </Card>
  );
}

/** /events: one-click registration while an event's registration window is open. */
export function EventsPage() {
  const { user } = useAuth();
  const blocked = usePostingBlock(user);
  const { data, error, loading } = useApi(
    () => api.get<{ items: EventView[] }>('/events').then((r) => r.data.items),
    [],
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Events"
        description="College events. Register with one click while registration is open."
      />
      {blocked && <Alert tone="error" title={blocked} />}
      {error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : !data || loading ? (
        <PageSpinner />
      ) : (
        SECTIONS.map(({ status, title, empty }) => {
          const events = data.filter((e) => e.status === status);
          if (events.length === 0 && !empty) return null;
          return (
            <section key={status} aria-labelledby={`events-${status}`} className="space-y-3">
              <h2 id={`events-${status}`} className="font-semibold text-ink-900">
                {title}
              </h2>
              {events.length === 0 ? (
                <p className="text-sm text-ink-500">{empty}</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {events.map((e) => (
                    <EventCard key={e.id} event={e} blocked={blocked} />
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
