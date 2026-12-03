import { useEffect, useState } from 'react';
import { Download, Megaphone, Search, UserPlus } from 'lucide-react';
import {
  EVENT_LIMITS,
  type AdminUserSummary,
  type EventAttendee,
  type EventView,
  type Paginated,
} from '@bithub/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { Spinner } from '../../components/ui/Spinner';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';

/** "Sponsored by …" label, on the Events page and in Admin › Events. */
export function SponsorBadge({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
      <Megaphone className="size-3" aria-hidden />
      Sponsored by {name}
    </span>
  );
}

/** One CSV cell: quoted, with quotes doubled, and formula-looking text defused for spreadsheets. */
function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function attendeesCsv(items: EventAttendee[]): string {
  const rows = [
    ['Name', 'College e-mail', 'Display name', 'Role', 'Registered at', 'Added by admin'],
    ...items.map((a) => [
      a.realName,
      a.email,
      a.user.displayName,
      a.user.role,
      formatDateTime(a.registeredAt),
      a.addedByAdmin ? 'yes' : 'no',
    ]),
  ];
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function download(name: string, text: string) {
  // A BOM so Excel opens the UTF-8 file with the right characters.
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Finds active members by display name and registers one. */
function AddAttendee({
  eventId,
  registered,
  onAdded,
}: {
  eventId: string;
  registered: Set<string>;
  onAdded: (who: string) => void;
}) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const results = useApi(
    () =>
      query
        ? api
            .get<Paginated<AdminUserSummary>>('/admin/users', {
              params: { q: query, status: 'active', limit: 6 },
            })
            .then((r) => r.data.items)
        : Promise.resolve([]),
    [query],
  );

  async function add(u: AdminUserSummary) {
    setBusy(u.id);
    setError(null);
    try {
      await api.post(`/admin/events/${eventId}/attendees`, { userId: u.id });
      onAdded(u.displayName);
      setQ('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Input
          label="Register a member"
          placeholder="Search display name…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="pl-9"
        />
        <Search
          className="pointer-events-none absolute bottom-3 left-3 size-4 text-ink-500"
          aria-hidden
        />
      </div>
      {error && <Alert tone="error" title={error} />}
      {query && results.data && (
        <ul className="divide-y divide-ink-100 rounded-lg bg-surface ring-1 ring-ink-200">
          {results.data.length === 0 && (
            <li className="px-3 py-2 text-sm text-ink-500">No active member matches “{query}”.</li>
          )}
          {results.data.map((u) => (
            <li key={u.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="font-medium">{u.displayName}</span>
              <RoleBadge role={u.role} />
              {registered.has(u.id) ? (
                <span className="ml-auto text-xs text-ink-500">Already registered</span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  className="ml-auto"
                  loading={busy === u.id}
                  icon={<UserPlus className="size-4" aria-hidden />}
                  aria-label={`Register ${u.displayName}`}
                  onClick={() => void add(u)}
                >
                  Register
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Everyone registered for an event, with the name and e-mail from their account. Admins can add
 * or remove people at any time, also outside the registration window, and download a CSV.
 */
export function AttendeesPanel({
  event,
  onCount,
}: {
  event: EventView;
  onCount: (n: number) => void;
}) {
  const { data, error, reload } = useApi(
    () =>
      api
        .get<{ items: EventAttendee[] }>(`/admin/events/${event.id}/attendees`)
        .then((r) => r.data.items),
    [event.id],
    { refreshMs: REFRESH.list },
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const count = data?.length;
  useEffect(() => {
    if (count !== undefined) onCount(count);
  }, [count, onCount]);

  async function remove(a: EventAttendee) {
    setRemoving(a.user.id);
    setActionError(null);
    try {
      await api.delete(`/admin/events/${event.id}/attendees/${a.user.id}`);
      setNotice(`${a.realName} was unregistered.`);
      await reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setRemoving(null);
    }
  }

  if (error) return <Alert tone="error" title={errorMessage(error)} />;
  if (!data) return <Spinner label="Loading attendees" />;

  return (
    <div className="space-y-4 rounded-lg bg-ink-50 p-4 ring-1 ring-ink-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">{data.length}</span>{' '}
          <span className="text-ink-500">attending</span>
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={data.length === 0}
          icon={<Download className="size-4" aria-hidden />}
          onClick={() =>
            download(`${event.title.replace(/[^\w-]+/g, '_')}-attendees.csv`, attendeesCsv(data))
          }
        >
          Download CSV
        </Button>
      </div>
      {notice && <Alert tone="success" title={notice} />}
      {actionError && <Alert tone="error" title={actionError} />}

      {data.length === 0 ? (
        <p className="text-sm text-ink-500">No one is registered yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-surface ring-1 ring-ink-200">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink-200 text-xs text-ink-500 uppercase">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">College e-mail</th>
                <th className="px-3 py-2 font-medium">Registered</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.user.id} className="border-b border-ink-100 last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{a.realName}</div>
                    <div className="flex items-center gap-1.5 text-xs text-ink-500">
                      {a.user.displayName} <RoleBadge role={a.user.role} />
                    </div>
                  </td>
                  <td className="px-3 py-2 break-all">{a.email}</td>
                  <td className="px-3 py-2 text-xs text-ink-600">
                    <span title={formatDateTime(a.registeredAt)}>
                      {formatRelative(a.registeredAt)}
                    </span>
                    {a.addedByAdmin && <div className="text-ink-500">added by an admin</div>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-700"
                      loading={removing === a.user.id}
                      aria-label={`Unregister ${a.realName}`}
                      onClick={() => void remove(a)}
                    >
                      Unregister
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddAttendee
        eventId={event.id}
        registered={new Set(data.map((a) => a.user.id))}
        onAdded={(who) => {
          setNotice(`${who} is registered.`);
          void reload();
        }}
      />
    </div>
  );
}

/** Mark an event as sponsored, rename the sponsor, or remove it. */
export function SponsorEditor({
  event,
  onSaved,
  onCancel,
}: {
  event: EventView;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(event.sponsorName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(sponsorName: string | null) {
    setBusy(true);
    setError(null);
    try {
      await api.put(`/admin/events/${event.id}/sponsor`, { sponsorName });
      onSaved(
        sponsorName
          ? `“${event.title}” is sponsored by ${sponsorName}.`
          : `“${event.title}” is no longer sponsored.`,
      );
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
      <Input
        label="Sponsored by"
        placeholder="e.g. IEEE BIT"
        maxLength={EVENT_LIMITS.SPONSOR_NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="Sponsored events are listed first with a badge. At most two at a time."
      />
      {error && <Alert tone="error" title={error} />}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={busy}
          disabled={!name.trim()}
          onClick={() => void save(name.trim())}
        >
          Save sponsor
        </Button>
        {event.sponsorName && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void save(null)}>
            Remove sponsor
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
