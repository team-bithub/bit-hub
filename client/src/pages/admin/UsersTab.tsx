import { useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  ROLES,
  USER_STATUSES,
  type AdminUserSummary,
  type Paginated,
  type Role,
} from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, errorMessage } from '../../lib/api';
import { formatDate, formatRelative } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { StatusBadge } from './parts';

const PAGE_SIZE = 20;
const label = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Inline role change. Admins cannot change their own role (the server refuses too). */
function RoleSelect({
  user,
  onChanged,
}: {
  user: AdminUserSummary;
  onChanged: (msg: string) => void;
}) {
  const { user: me } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMe = me?.id === user.id;

  async function change(role: Role) {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/admin/users/${user.id}/role`, { role });
      onChanged(`${user.displayName} is now ${role === 'admin' ? 'an' : 'a'} ${role}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label className="sr-only" htmlFor={`role-${user.id}`}>
        Role for {user.displayName}
      </label>
      <select
        id={`role-${user.id}`}
        value={user.role}
        disabled={isMe || saving || user.status !== 'active'}
        title={isMe ? 'You cannot change your own role' : undefined}
        onChange={(e) => void change(e.target.value as Role)}
        className="h-8 rounded-md bg-white px-2 text-sm ring-1 ring-ink-200 disabled:bg-ink-100 disabled:text-ink-500"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {label(r)}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Admin › Users: every account, filterable, with role changes. */
export function UsersTab() {
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);

  const { data, error, loading, reload } = useApi(
    () =>
      api
        .get<Paginated<AdminUserSummary>>('/admin/users', {
          params: {
            status: status || undefined,
            role: role || undefined,
            q: q.trim() || undefined,
            page,
            limit: PAGE_SIZE,
          },
        })
        .then((r) => r.data),
    [status, role, q, page],
  );

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    setPage(1);
  };

  return (
    <section className="space-y-4">
      <SectionHeader title="Users" description="Search members and change roles." />
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem]">
        <div className="relative">
          <Input
            label="Search display name"
            placeholder="Starts with…"
            value={q}
            onChange={filter(setQ)}
            className="pl-9"
          />
          <Search
            className="pointer-events-none absolute bottom-3 left-3 size-4 text-ink-500"
            aria-hidden
          />
        </div>
        <Select label="Status" value={status} onChange={filter(setStatus)}>
          <option value="">Any status</option>
          {USER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </Select>
        <Select label="Role" value={role} onChange={filter(setRole)}>
          <option value="">Any role</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {label(r)}
            </option>
          ))}
        </Select>
      </div>

      {notice && <Alert tone="success" title={notice} />}
      {error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : !data && loading ? (
        <PageSpinner />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink-200 text-xs text-ink-500 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Member</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Strikes</th>
                <th className="px-4 py-3 font-medium">Joined</th>
                <th className="px-4 py-3 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className={loading ? 'opacity-60' : undefined}>
              {data?.items.map((u) => (
                <tr key={u.id} className="border-b border-ink-100 last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{u.displayName}</span>
                      <RoleBadge role={u.role} />
                    </div>
                    {u.restrictedUntil && new Date(u.restrictedUntil) > new Date() && (
                      <p className="mt-0.5 text-xs text-red-700">
                        Restricted, ends {formatRelative(u.restrictedUntil)}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-4 py-3 tabular-nums">{u.strikes}</td>
                  <td className="px-4 py-3 text-ink-600">{formatDate(u.createdAt)}</td>
                  <td className="px-4 py-3">
                    <RoleSelect
                      user={u}
                      onChanged={(msg) => {
                        setNotice(msg);
                        void reload();
                      }}
                    />
                  </td>
                </tr>
              ))}
              {data?.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-500">
                    No members match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-ink-500">
          <span>
            Page {page} of {pages} · {data.total} members
          </span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              icon={<ChevronLeft className="size-4" aria-hidden />}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
