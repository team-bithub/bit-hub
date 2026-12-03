import { useEffect, useState } from 'react';
import { CalendarDays, CircleCheck, Clock, MapPin, Users } from 'lucide-react';
import { eventStatusAt, type EventList, type EventStatus, type EventView } from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { cx } from '../../lib/cx';
import { formatDateTime, formatRelative } from '../../lib/format';
import { changesStanding, postErrorMessage, usePostingBlock } from '../../lib/posting';
import { REFRESH, useApi } from '../../lib/useApi';
import { SponsorBadge } from '../admin/eventParts';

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

const RANK: Record<EventStatus, number> = { upcoming: 0, open: 1, closed: 2 };

/**
 * The status to show now. The server's status is from when the page loaded; the clock moves it on
 * (upcoming -> open -> closed) without a reload. It only ever moves forward, so a small difference
 * between this device's clock and the server's cannot reopen an event the server has closed.
 */
function liveStatus(e: EventView, now: number): EventStatus {
  const local = eventStatusAt(e.startDate, e.endDate, now);
  return RANK[local] > RANK[e.status] ? local : e.status;
}

/** The current time, updated just after the next registration window opens or closes. */
function useClock(events: EventView[] | null): number {
  const [now, setNow] = useState(() => Date.now());
  const next = Math.min(
    Infinity,
    ...(events ?? [])
      // A window closes just after endDate (it is inclusive).
      .flatMap((e) => [new Date(e.startDate).getTime(), new Date(e.endDate).getTime() + 1])
      .filter((t) => t > now),
  );
  useEffect(() => {
    if (next === Infinity) return;
    // setTimeout caps at ~24.8 days; re-check at least daily.
    const id = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now() + 50, 86_400_000));
    return () => clearTimeout(id);
    // `now` too: after a capped (daily) re-check `next` is unchanged, and the timer must re-arm.
  }, [next, now]);
  return now;
}

/** When registration opens or closes, in words. */
function windowText(e: EventView, status: EventStatus): string {
  if (status === 'upcoming') return `Registration opens ${formatRelative(e.startDate)}`;
  if (status === 'open') return `Registration closes ${formatRelative(e.endDate)}`;
  return `Registration closed ${formatRelative(e.endDate)}`;
}

function EventCard({
  event,
  status,
  blocked,
  error,
  setError,
  onChange,
}: {
  event: EventView;
  status: EventStatus;
  blocked: string | null;
  /** Kept by the page, so it survives the card moving to another section. */
  error: string | null;
  setError: (message: string | null) => void;
  onChange: (e: EventView) => void;
}) {
  const { refresh } = useAuth();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const res = event.registered
        ? await api.delete<EventView>(`/events/${event.id}/register`)
        : await api.post<EventView>(`/events/${event.id}/register`);
      onChange(res.data);
    } catch (err) {
      setError(postErrorMessage(err));
      if (changesStanding(err)) void refresh();
      // The server knows best whether registration is open; show what it says.
      if (err instanceof ApiRequestError && err.code === 'REGISTRATION_CLOSED') {
        const said = (err.details as { status?: EventStatus } | undefined)?.status;
        if (said) onChange({ ...event, status: said });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={cx('flex flex-col gap-3 p-5', event.sponsorName && 'ring-2 ring-amber-200')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold text-ink-900">{event.title}</h3>
        <EventStatusBadge status={status} />
      </div>
      {event.sponsorName && (
        <div>
          <SponsorBadge name={event.sponsorName} />
        </div>
      )}
      {(event.happensAt || event.venue) && (
        <dl className="space-y-1 text-sm font-medium text-ink-800">
          {event.happensAt && (
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-accent-700" aria-hidden />
              <dt className="sr-only">When</dt>
              <dd>
                <time dateTime={event.happensAt}>{formatDateTime(event.happensAt)}</time>
              </dd>
            </div>
          )}
          {event.venue && (
            <div className="flex items-center gap-2">
              <MapPin className="size-4 text-accent-700" aria-hidden />
              <dt className="sr-only">Where</dt>
              <dd className="break-words">{event.venue}</dd>
            </div>
          )}
        </dl>
      )}
      <p className="text-sm break-words whitespace-pre-wrap text-ink-700">{event.description}</p>
      <dl className="space-y-1 text-xs text-ink-500">
        <div className="flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden />
          <dt className="sr-only">Registration window</dt>
          <dd>
            Registration <time dateTime={event.startDate}>{formatDateTime(event.startDate)}</time> –{' '}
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
        <span className="text-xs text-ink-500">{windowText(event, status)}</span>
        {event.registered && status !== 'open' && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
            <CircleCheck className="size-4" aria-hidden />
            You registered
          </span>
        )}
        {status === 'open' &&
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
    () => api.get<EventList>('/events').then((r) => r.data.items),
    [],
    { refreshMs: REFRESH.slow },
  );
  // The list lives here so a registration or a closed window can move a card between sections.
  const [events, setEvents] = useState<EventView[] | null>(null);
  useEffect(() => setEvents(data ?? null), [data]);
  const now = useClock(events);
  const replace = (updated: EventView) =>
    setEvents((list) => list && list.map((e) => (e.id === updated.id ? updated : e)));
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Events"
        description="College events. Register with one click while registration is open."
      />
      {blocked && <Alert tone="error" title={blocked} />}
      {error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : !events || loading ? (
        <PageSpinner />
      ) : (
        SECTIONS.map(({ status, title, empty }) => {
          const inSection = events.filter((e) => liveStatus(e, now) === status);
          if (inSection.length === 0 && !empty) return null;
          return (
            <section key={status} aria-labelledby={`events-${status}`} className="space-y-3">
              <h2 id={`events-${status}`} className="font-semibold text-ink-900">
                {title}
              </h2>
              {inSection.length === 0 ? (
                <p className="text-sm text-ink-500">{empty}</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {inSection.map((e) => (
                    <EventCard
                      key={e.id}
                      event={e}
                      status={status}
                      blocked={blocked}
                      error={errors[e.id] ?? null}
                      setError={(message) => setErrors((all) => ({ ...all, [e.id]: message }))}
                      onChange={replace}
                    />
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
