import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, MessageSquare, Trash2 } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { AVATAR, updateProfileSchema, type ProfileView } from '@bithub/shared';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { RoleBadge } from '../../components/ui/RoleBadge';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { formatDate, formatRelative } from '../../lib/format';
import { useApi } from '../../lib/useApi';

/**
 * Crops a picture to a centred square and shrinks it to AVATAR.SIZE px, so uploads stay small.
 * Falls back to the original file where the browser can't draw it.
 */
export async function shrinkPicture(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR.SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR.SIZE,
      AVATAR.SIZE,
    );
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

function NameForm({ current, onSaved }: { current: string; onSaved: () => void }) {
  const [name, setName] = useState(current);
  // Starts from the saved name; the page remounts this form (key) after a rename.
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = updateProfileSchema.safeParse({ displayName: name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the display name');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api.patch('/me/profile', parsed.data);
      onSaved();
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? (err.fieldErrors().displayName ?? err.message)
          : errorMessage(err),
      );
    } finally {
      setSaving(false);
    }
  }

  const unchanged = name.trim() === current;
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-start gap-2" noValidate>
      <div className="min-w-56 flex-1">
        <Input
          label="Display name"
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          hint="3-24 letters, digits, dot or underscore. This is the name shown on your posts."
        />
      </div>
      <Button type="submit" className="mt-7" loading={saving} disabled={unchanged}>
        Save name
      </Button>
    </form>
  );
}

function PictureForm({
  profile,
  onSaved,
}: {
  profile: ProfileView['user'];
  onSaved: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  async function choose(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!(AVATAR.MIME_TYPES as readonly string[]).includes(file.type)) {
      setError('Choose a JPEG, PNG or WebP picture');
      return;
    }
    const blob = await shrinkPicture(file);
    if (blob.size > AVATAR.MAX_BYTES) {
      setError(`The picture must be under ${AVATAR.MAX_MB} MB`);
      return;
    }
    setPicked({ blob, url: URL.createObjectURL(blob) });
  }

  async function upload() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      const ext =
        picked.blob.type === 'image/png'
          ? 'png'
          : picked.blob.type === 'image/webp'
            ? 'webp'
            : 'jpg';
      form.append(AVATAR.FIELD, picked.blob, `avatar.${ext}`);
      await api.put('/me/avatar', form);
      setPicked(null);
      onSaved('Profile picture updated.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.delete('/me/avatar');
      onSaved('Profile picture removed.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-ink-800">Profile picture</p>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar user={profile} size="xl" src={picked?.url} />
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={AVATAR.MIME_TYPES.join(',')}
            className="sr-only"
            aria-label="Choose a profile picture"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {picked ? (
            <>
              <Button loading={busy} onClick={() => void upload()}>
                Save picture
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setPicked(null)}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                icon={<Camera className="size-4" aria-hidden />}
                onClick={() => input.current?.click()}
              >
                {profile.avatar ? 'Change picture' : 'Upload picture'}
              </Button>
              {profile.avatar && (
                <Button
                  variant="ghost"
                  loading={busy}
                  icon={<Trash2 className="size-4" aria-hidden />}
                  onClick={() => void remove()}
                >
                  Remove
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      <p className="text-xs text-ink-500">
        JPEG, PNG or WebP. It's cropped to a square. Everyone signed in can see it.
      </p>
      {error && <Alert tone="error" title={error} />}
    </div>
  );
}

/** /profile (your own, editable) and /u/:id (anyone's). */
export function ProfilePage() {
  const { id: param } = useParams();
  const { user: me, refresh } = useAuth();
  const id = param ?? me?.id ?? '';
  const own = id === me?.id;
  const { data, error, reload } = useApi(
    // Until the signed-in user is known, /profile has no id to load.
    () => (id ? api.get<ProfileView>(`/users/${id}`).then((r) => r.data) : Promise.resolve(null)),
    [id],
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  async function saved(message: string) {
    setNotice(message);
    await Promise.all([refresh(), reload()]);
  }

  async function adminRemovePicture() {
    setAdminBusy(true);
    setAdminError(null);
    try {
      await api.delete(`/admin/users/${id}/avatar`);
      setNotice('Picture removed.');
      await reload();
    } catch (err) {
      setAdminError(errorMessage(err));
    } finally {
      setAdminBusy(false);
    }
  }

  if (error) return <Alert tone="error" title={errorMessage(error)} />;
  if (!data) return <PageSpinner />;
  const { user } = data;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar user={user} size="xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold break-all text-ink-900">{user.displayName}</h1>
            <RoleBadge role={user.role} />
          </div>
          <p className="text-sm text-ink-500">Joined {formatDate(data.joinedAt)}</p>
          <dl className="flex flex-wrap gap-6 pt-1 text-sm">
            {[
              ['Questions', data.questions],
              ['Answers', data.answers],
              ['Votes received', data.score],
            ].map(([label, n]) => (
              <div key={label}>
                <dt className="text-xs text-ink-500">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
        {!own && me?.role === 'admin' && user.avatar && (
          <Button
            variant="secondary"
            size="sm"
            loading={adminBusy}
            icon={<Trash2 className="size-4" aria-hidden />}
            onClick={() => void adminRemovePicture()}
          >
            Remove picture
          </Button>
        )}
      </Card>
      {notice && <Alert tone="success" title={notice} />}
      {adminError && <Alert tone="error" title={adminError} />}

      {own && (
        <Card className="space-y-6 p-6">
          <SectionHeader title="Edit profile" description="Sign-in still uses your e-mail." />
          <PictureForm profile={user} onSaved={(m) => void saved(m)} />
          <NameForm
            key={user.displayName}
            current={user.displayName}
            onSaved={() => void saved('Display name updated.')}
          />
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">{own ? 'Your questions' : 'Questions'}</h2>
        {data.recent.length === 0 ? (
          <Card className="p-6 text-center text-sm text-ink-500">No questions yet.</Card>
        ) : (
          <Card>
            <ul className="divide-y divide-ink-100">
              {data.recent.map((t) => (
                <li key={t.id}>
                  <Link
                    to={`/boards/${t.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-ink-50"
                  >
                    <span className="w-10 text-center font-semibold tabular-nums">{t.score}</span>
                    <span className="min-w-0 flex-1 font-medium text-ink-900">{t.title}</span>
                    <span className="flex items-center gap-1 text-xs text-ink-500">
                      <MessageSquare className="size-3.5" aria-hidden />
                      {t.answerCount} · {formatRelative(t.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
