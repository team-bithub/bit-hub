import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  SELF_REGISTER_ROLES,
  type AdminUserPii,
  type AdminUserSummary,
  type Paginated,
  type Role,
} from '@bithub/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime, formatRelative } from '../../lib/format';
import { REFRESH, useApi } from '../../lib/useApi';
import { AiScore, IdCardImage } from './parts';

/** The real details to compare with the ID card. Loaded only when an admin opens a sign-up. */
function PiiDetails({ userId }: { userId: string }) {
  const { data, error, loading } = useApi(
    () => api.get<{ user: AdminUserPii }>(`/admin/users/${userId}/pii`).then((r) => r.data.user),
    [userId],
  );
  if (loading) return <PageSpinner />;
  if (error || !data) return <Alert tone="error" title={errorMessage(error)} />;
  const rows: [string, string][] = [
    ['Full name', data.realName],
    ['USN', data.usn ?? '—'],
    ['E-mail', data.email],
    ['Phone', data.phone],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-500">{k}</dt>
          <dd className="font-medium break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One click fills the reason box; the admin can still edit it. */
const COMMON_REASONS = [
  "The USN doesn't match the ID card",
  "The name doesn't match the ID card",
  'The ID card photo is unreadable',
  "This isn't a BIT ID card",
] as const;

function PendingRow({
  user,
  onDone,
}: {
  user: AdminUserSummary;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role>(user.role);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(kind: 'approve' | 'reject') {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'approve') {
        await api.post(`/admin/users/${user.id}/approve`, role === user.role ? {} : { role });
        onDone(`${user.displayName} approved as ${role}.`);
      } else {
        await api.post(
          `/admin/users/${user.id}/reject`,
          reason.trim() ? { reason: reason.trim() } : {},
        );
        onDone(`${user.displayName} rejected. Their ID card has been deleted.`);
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <Card className="p-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
      >
        <span className="font-medium">{user.displayName}</span>
        <RoleBadge role={user.role} />
        <AiScore score={user.aiScore} />
        <span className="ml-auto flex items-center gap-2 text-xs text-ink-500">
          <span title={formatDateTime(user.createdAt)}>
            Signed up {formatRelative(user.createdAt)}
          </span>
          {open ? (
            <ChevronUp className="size-4" aria-hidden />
          ) : (
            <ChevronDown className="size-4" aria-hidden />
          )}
        </span>
      </button>

      {open && (
        <div className="mt-4 grid gap-6 border-t border-ink-200 pt-4 md:grid-cols-2">
          <IdCardImage userId={user.id} />
          <div className="space-y-4">
            <PiiDetails userId={user.id} />
            {error && <Alert tone="error" title={error} />}
            {!rejecting ? (
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-40">
                  <Select
                    label="Approve as"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    hint={role === 'alumni' ? 'Grants the alumni badge' : undefined}
                  >
                    {SELF_REGISTER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r[0]!.toUpperCase() + r.slice(1)}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  loading={busy === 'approve'}
                  disabled={busy !== null}
                  icon={<Check className="size-4" aria-hidden />}
                  onClick={() => act('approve')}
                >
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => setRejecting(true)}
                >
                  Reject…
                </Button>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg bg-red-50 p-3 ring-1 ring-red-200">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Common reasons">
                  {COMMON_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={reason === r}
                      onClick={() => setReason(r)}
                      className={
                        reason === r
                          ? 'rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white'
                          : 'rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink-700 ring-1 ring-red-200 hover:bg-red-100'
                      }
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <Input
                  label="Reason (shown to the applicant when they try to sign in)"
                  placeholder="Pick one above or write your own"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    loading={busy === 'reject'}
                    icon={<X className="size-4" aria-hidden />}
                    onClick={() => act('reject')}
                  >
                    Reject and delete ID card
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => setRejecting(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/** Admin › Approvals: the sign-up queue, oldest first. */
export function ApprovalsTab() {
  const { data, error, loading, reload } = useApi(
    () =>
      api
        .get<Paginated<AdminUserSummary>>('/admin/users', {
          params: { status: 'pending', limit: 50 },
        })
        .then((r) => r.data),
    [],
    { refreshMs: REFRESH.list },
  );
  const [done, setDone] = useState<string | null>(null);

  return (
    <section className="space-y-4">
      <SectionHeader
        title="Pending sign-ups"
        description="Compare each ID card with the details given, then approve or reject. Oldest first."
      />
      {done && <Alert tone="success" title={done} />}
      {loading && !data ? (
        <PageSpinner />
      ) : error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : data && data.items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-ink-500">No sign-ups are waiting.</Card>
      ) : (
        <div className="space-y-3">
          {data?.total && data.total > data.items.length ? (
            <p className="text-sm text-ink-500">
              Showing the oldest {data.items.length} of {data.total}.
            </p>
          ) : null}
          {data?.items.map((u) => (
            <PendingRow
              key={u.id}
              user={u}
              onDone={(message) => {
                setDone(message);
                void reload();
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
