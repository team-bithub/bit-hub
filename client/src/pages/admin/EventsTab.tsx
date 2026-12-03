import { useEffect, useState, type FormEvent } from 'react';
import { BarChart3, Megaphone, Pencil, Plus, RefreshCw, Trash2, Users, X } from 'lucide-react';
import {
  createEventSchema,
  updateEventSchema,
  EVENT_LIMITS,
  ROLES,
  type EventList,
  type EventStats,
  type EventView,
} from '@bithub/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input, Textarea } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner, Spinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { formatDate, formatDateTime, formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';
import { EventStatusBadge } from '../events/EventsPage';
import { AttendeesPanel, SponsorBadge, SponsorEditor } from './eventParts';

const HOUR = 3_600_000;

/** A Date as the value of an <input type="datetime-local"> (local time, to the minute). */
export function toLocalInput(d: Date): string {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/**
 * Create an event, or edit one when `event` is given. startDate/endDate are the registration
 * window; happensAt and venue say when and where the event itself is.
 */
export function EventForm({
  event,
  onSaved,
  onCancel,
}: {
  event?: EventView;
  onSaved: (view: EventView) => void;
  onCancel: () => void;
}) {
  const nextHour = Math.ceil(Date.now() / HOUR) * HOUR;
  const local = (iso: string | null | undefined, fallback: number) =>
    toLocalInput(iso ? new Date(iso) : new Date(fallback));
  const [title, setTitle] = useState(event?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  // Default window: opens at the next full hour, closes a week later; the event a day after.
  const [startDate, setStartDate] = useState(() => local(event?.startDate, nextHour));
  const [endDate, setEndDate] = useState(() => local(event?.endDate, nextHour + 7 * 24 * HOUR));
  const [happensAt, setHappensAt] = useState(() =>
    local(event?.happensAt, nextHour + 8 * 24 * HOUR),
  );
  const [venue, setVenue] = useState(event?.venue ?? '');
  const [sponsorName, setSponsorName] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // datetime-local values are local time; new Date() reads them as such.
    const fields = {
      title,
      description,
      startDate: startDate ? new Date(startDate) : '',
      endDate: endDate ? new Date(endDate) : '',
      happensAt: happensAt ? new Date(happensAt) : '',
      venue,
    };
    const parsed = event
      ? updateEventSchema.safeParse(fields)
      : createEventSchema.safeParse({ ...fields, sponsorName });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        errs[key] ??=
          (key.endsWith('Date') || key === 'happensAt') && issue.code !== 'custom'
            ? 'Pick a date and time'
            : issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const body = {
        ...parsed.data,
        startDate: parsed.data.startDate.toISOString(),
        endDate: parsed.data.endDate.toISOString(),
        happensAt: parsed.data.happensAt.toISOString(),
      };
      const res = event
        ? await api.put<EventView>(`/admin/events/${event.id}`, body)
        : await api.post<EventView>('/events', body);
      onSaved(res.data);
    } catch (err) {
      if (err instanceof ApiRequestError) setFieldErrors(err.fieldErrors());
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{event ? 'Edit event' : 'New event'}</h3>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Close"
            icon={<X className="size-4" aria-hidden />}
            onClick={onCancel}
          />
        </div>
        <Input
          label="Title"
          value={title}
          maxLength={EVENT_LIMITS.TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          error={fieldErrors.title}
        />
        <Textarea
          label="Description"
          value={description}
          rows={4}
          maxLength={EVENT_LIMITS.DESCRIPTION_MAX}
          onChange={(e) => setDescription(e.target.value)}
          error={fieldErrors.description}
          hint="What it is and who it is for."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Event date and time"
            type="datetime-local"
            value={happensAt}
            min={startDate}
            onChange={(e) => setHappensAt(e.target.value)}
            error={fieldErrors.happensAt}
          />
          <Input
            label="Venue"
            placeholder="e.g. ISE seminar hall"
            value={venue}
            maxLength={EVENT_LIMITS.VENUE_MAX}
            onChange={(e) => setVenue(e.target.value)}
            error={fieldErrors.venue}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Registration opens"
            type="datetime-local"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            error={fieldErrors.startDate}
          />
          <Input
            label="Registration closes"
            type="datetime-local"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            error={fieldErrors.endDate}
          />
        </div>
        {!event && (
          <Input
            label="Sponsored by (optional)"
            placeholder="e.g. IEEE BIT"
            value={sponsorName}
            maxLength={EVENT_LIMITS.SPONSOR_NAME_MAX}
            onChange={(e) => setSponsorName(e.target.value)}
            error={fieldErrors.sponsorName}
            hint="Sponsored events are listed first with a badge. At most two at a time."
          />
        )}
        {error && <Alert tone="error" title={error} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {event ? 'Save changes' : 'Create event'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Live registration numbers for one event. */
function StatsPanel({ eventId, onTotal }: { eventId: string; onTotal: (n: number) => void }) {
  const { data, error, loading, reload } = useApi(
    () => api.get<EventStats>(`/admin/events/${eventId}/stats`).then((r) => r.data),
    [eventId],
    { refreshMs: REFRESH.list },
  );
  // Keep the row's count in step with the latest numbers.
  const total = data?.total;
  useEffect(() => {
    if (total !== undefined) onTotal(total);
  }, [total, onTotal]);
  if (error) return <Alert tone="error" title={errorMessage(error)} />;
  if (!data) return <Spinner label="Loading stats" />;

  const maxDay = Math.max(1, ...data.byDay.map((d) => d.count));

  return (
    <div className="space-y-4 rounded-lg bg-ink-50 p-4 ring-1 ring-ink-200">
      <div className="flex items-center justify-between">
        <p className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">{data.total}</span>{' '}
          <span className="text-ink-500">registered</span>
        </p>
        <Button
          variant="ghost"
          size="sm"
          loading={loading}
          icon={<RefreshCw className="size-4" aria-hidden />}
          onClick={() => void reload()}
        >
          Refresh
        </Button>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-medium text-ink-500 uppercase">By role</h4>
        <ul className="flex flex-wrap gap-3">
          {ROLES.map((r) => (
            <li key={r} className="flex items-center gap-1.5 text-sm">
              <RoleBadge role={r} />
              <span className="tabular-nums">{data.byRole[r]}</span>
            </li>
          ))}
        </ul>
      </div>

      {data.byDay.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-medium text-ink-500 uppercase">Registrations per day</h4>
          <ul className="space-y-1">
            {data.byDay.map((d) => (
              <li
                key={d.date}
                className="grid grid-cols-[6rem_1fr_2rem] items-center gap-2 text-xs"
              >
                <span className="text-ink-600">{formatDate(`${d.date}T00:00`)}</span>
                <span className="h-2 rounded-full bg-ink-200">
                  <span
                    className="block h-2 rounded-full bg-accent-600"
                    style={{ width: `${(d.count / maxDay) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">{d.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-xs font-medium text-ink-500 uppercase">Latest registrations</h4>
        {data.recent.length === 0 ? (
          <p className="text-sm text-ink-500">No one has registered yet.</p>
        ) : (
          <ul className="divide-y divide-ink-200 text-sm">
            {data.recent.map((r) => (
              <li key={`${r.user.id}-${r.registeredAt}`} className="flex items-center gap-2 py-1.5">
                <span className="font-medium">{r.user.displayName}</span>
                <RoleBadge role={r.user.role} />
                <span className="ml-auto text-xs text-ink-500">
                  {formatRelative(r.registeredAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function EventRow({
  event,
  onDeleted,
  onChanged,
}: {
  event: EventView;
  onDeleted: (title: string) => void;
  onChanged: (message: string) => void;
}) {
  const [showStats, setShowStats] = useState(false);
  const [showAttendees, setShowAttendees] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState(false);
  const [editing, setEditing] = useState(false);
  const [count, setCount] = useState(event.registrationCount);
  useEffect(() => setCount(event.registrationCount), [event.registrationCount]);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await api.delete(`/admin/events/${event.id}`);
      onDeleted(event.title);
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{event.title}</h3>
            <EventStatusBadge status={event.status} />
            {event.sponsorName && <SponsorBadge name={event.sponsorName} />}
          </div>
          {event.happensAt && (
            <p className="mt-1 text-sm text-ink-700">
              {formatDateTime(event.happensAt)}
              {event.venue && ` · ${event.venue}`}
            </p>
          )}
          <p className="mt-1 text-xs text-ink-500">
            Registration {formatDateTime(event.startDate)} – {formatDateTime(event.endDate)} ·{' '}
            {count} registered
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={editing}
            icon={<Pencil className="size-4" aria-hidden />}
            onClick={() => setEditing((s) => !s)}
          >
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={showAttendees}
            icon={<Users className="size-4" aria-hidden />}
            onClick={() => setShowAttendees((s) => !s)}
          >
            {showAttendees ? 'Hide attendees' : 'Attendees'}
          </Button>
          {(event.status !== 'closed' || event.sponsorName) && (
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={editingSponsor}
              icon={<Megaphone className="size-4" aria-hidden />}
              onClick={() => setEditingSponsor((s) => !s)}
            >
              Sponsor
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={showStats}
            icon={<BarChart3 className="size-4" aria-hidden />}
            onClick={() => setShowStats((s) => !s)}
          >
            {showStats ? 'Hide stats' : 'Stats'}
          </Button>
          {confirming ? (
            <>
              <Button variant="danger" size="sm" loading={deleting} onClick={() => void remove()}>
                {count === 0
                  ? 'Delete event'
                  : `Delete event and ${count} registration${count === 1 ? '' : 's'}`}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete ${event.title}`}
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setConfirming(true)}
            />
          )}
        </div>
      </div>
      {error && <Alert tone="error" title={error} />}
      {editing && (
        <EventForm
          event={event}
          onCancel={() => setEditing(false)}
          onSaved={(v) => {
            setEditing(false);
            onChanged(`Saved “${v.title}”.`);
          }}
        />
      )}
      {editingSponsor && (
        <SponsorEditor
          event={event}
          onCancel={() => setEditingSponsor(false)}
          onSaved={(msg) => {
            setEditingSponsor(false);
            onChanged(msg);
          }}
        />
      )}
      {showAttendees && <AttendeesPanel event={event} onCount={setCount} />}
      {showStats && <StatsPanel eventId={event.id} onTotal={setCount} />}
    </li>
  );
}

/** Admin › Events: create events, watch registrations, delete events. */
export function EventsTab() {
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi(
    () => api.get<EventList>('/events').then((r) => r.data),
    [],
    { refreshMs: REFRESH.slow },
  );
  // Past events beyond the first page, loaded on request. Page 1 of past events is in `data`.
  const [older, setOlder] = useState<{ items: EventView[]; page: number; hasMore: boolean }>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);

  /** Reload the list after a change; older pages are dropped, as their positions moved. */
  function refresh() {
    setOlder(undefined);
    setOlderError(null);
    void reload();
  }

  async function loadOlder() {
    const page = (older?.page ?? 1) + 1;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const res = await api.get<EventList>('/events', { params: { status: 'closed', page } });
      setOlder((o) => ({
        items: [...(o?.items ?? []), ...res.data.items],
        page,
        hasMore: res.data.hasMore,
      }));
    } catch (err) {
      setOlderError(errorMessage(err));
    } finally {
      setLoadingOlder(false);
    }
  }

  // An event can end between loads and shift page boundaries, so never show one twice.
  const shown = new Set(data?.items.map((e) => e.id));
  const events = [...(data?.items ?? []), ...(older?.items ?? []).filter((e) => !shown.has(e.id))];
  const hasMore = older ? older.hasMore : (data?.hasMore ?? false);

  return (
    <section className="space-y-4">
      <SectionHeader
        title="Events"
        description="Members can register while an event's registration window is open. Admins can register or unregister anyone at any time from Attendees."
        actions={
          !creating && (
            <Button
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => {
                setNotice(null);
                setCreating(true);
              }}
            >
              New event
            </Button>
          )
        }
      />
      {creating && (
        <EventForm
          onCancel={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setNotice('Event created.');
            refresh();
          }}
        />
      )}
      {notice && <Alert tone="success" title={notice} />}
      {error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : !data && loading ? (
        <PageSpinner />
      ) : events.length === 0 ? (
        <Card className="p-8 text-center text-sm text-ink-500">No events yet.</Card>
      ) : (
        <Card>
          <ul className="divide-y divide-ink-100">
            {events.map((e) => (
              <EventRow
                key={e.id}
                event={e}
                onDeleted={(title) => {
                  setNotice(`Deleted “${title}”.`);
                  refresh();
                }}
                onChanged={(msg) => {
                  setNotice(msg);
                  refresh();
                }}
              />
            ))}
          </ul>
        </Card>
      )}
      {olderError && <Alert tone="error" title={olderError} />}
      {data && hasMore && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingOlder} onClick={() => void loadOlder()}>
            Load older events
          </Button>
        </div>
      )}
    </section>
  );
}
