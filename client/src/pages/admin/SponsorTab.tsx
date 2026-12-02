import { useState, type FormEvent } from 'react';
import { sponsorSchema, SPONSOR_TEXT_MAX, type SponsorView } from '@bithub/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, SectionHeader } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import { api, ApiRequestError, errorMessage } from '../../lib/api';
import { formatRelative } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { SponsorBanner } from '../boards/parts';

function SponsorForm({ initial }: { initial: SponsorView | null }) {
  const [saved, setSaved] = useState(initial);
  const [text, setText] = useState(initial?.text ?? '');
  const [link, setLink] = useState(initial?.link ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Preview a link only once it would pass the same check as Save (http/https only), so the
  // preview never shows an invalid or javascript: link as clickable.
  const checkedLink = sponsorSchema.shape.link.safeParse(link.trim() || null);
  const previewLink = checkedLink.success ? checkedLink.data : null;

  const dirty =
    !saved ||
    text !== saved.text ||
    (link.trim() || null) !== saved.link ||
    active !== saved.active;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const parsed = sponsorSchema.safeParse({ text, link: link.trim() || null, active });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        errs[key] ??= key === 'text' ? 'Enter the text to show' : issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const res = await api.put<{ sponsor: SponsorView }>('/admin/sponsor', parsed.data);
      const s = res.data.sponsor;
      setSaved(s);
      setText(s.text);
      setLink(s.link ?? '');
      setActive(s.active);
      setNotice(
        s.active ? 'Saved. The strip is showing on the boards.' : 'Saved. The strip is hidden.',
      );
    } catch (err) {
      if (err instanceof ApiRequestError) setFieldErrors(err.fieldErrors());
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-4">
        <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
          <Input
            label="Text"
            value={text}
            maxLength={SPONSOR_TEXT_MAX}
            onChange={(e) => setText(e.target.value)}
            error={fieldErrors.text}
            hint={`${text.length}/${SPONSOR_TEXT_MAX}`}
          />
          <Input
            label="Link (optional)"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            error={fieldErrors.link}
            hint="Opens in a new tab. Must start with http:// or https://."
          />
          <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="size-4 rounded accent-accent-600"
            />
            Show on the boards
          </label>
          {error && <Alert tone="error" title={error} />}
          {notice && <Alert tone="success" title={notice} />}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-ink-500">
              {saved ? `Last saved ${formatRelative(saved.updatedAt)}` : 'Not set up yet'}
            </span>
            <Button type="submit" loading={saving} disabled={!dirty}>
              Save
            </Button>
          </div>
        </form>
      </Card>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-ink-700">Preview</h3>
        {text.trim() ? (
          <SponsorBanner sponsor={{ text: text.trim(), link: previewLink }} />
        ) : (
          <p className="text-sm text-ink-500">Type some text to see the strip.</p>
        )}
        {link.trim() && !previewLink && (
          <p className="text-xs text-ink-500">
            The link will appear once it is a full http(s) URL.
          </p>
        )}
        {!active && (
          <p className="text-xs text-ink-500">
            Hidden: members will not see it while switched off.
          </p>
        )}
      </div>
    </div>
  );
}

/** Admin › Sponsor: the single sponsored strip shown at the top of the boards. */
export function SponsorTab() {
  const { data, error } = useApi(
    () => api.get<{ sponsor: SponsorView | null }>('/admin/sponsor').then((r) => r.data.sponsor),
    [],
  );

  return (
    <section className="space-y-4">
      <SectionHeader
        title="Sponsored strip"
        description="One banner at the top of the boards, for a sponsor or a college announcement."
      />
      {error ? (
        <Alert tone="error" title={errorMessage(error)} />
      ) : data === undefined ? (
        <PageSpinner />
      ) : (
        <SponsorForm initial={data} />
      )}
    </section>
  );
}
