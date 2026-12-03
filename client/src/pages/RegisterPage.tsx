import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Check, GraduationCap, ImageUp, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import {
  DEFAULT_STUDENT_EMAIL_DOMAIN,
  ID_CARD,
  registerSchema,
  type RegisterResponse,
  type SelfRegisterRole,
} from '@bithub/shared';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { api, ApiRequestError, errorMessage } from '../lib/api';
import { cx } from '../lib/cx';

type Step = 'role' | 'details' | 'idCard' | 'done';
type Fields = {
  realName: string;
  usn: string;
  phone: string;
  email: string;
  displayName: string;
  password: string;
  /** Typed again to catch typos; checked here and never sent to the server. */
  confirmPassword: string;
};
type FieldErrors = Partial<Record<keyof Fields | 'idCard', string>>;

const EMPTY: Fields = {
  realName: '',
  usn: '',
  phone: '',
  email: '',
  displayName: '',
  password: '',
  confirmPassword: '',
};

const ROLES: { role: SelfRegisterRole; title: string; blurb: string; Icon: typeof UserRound }[] = [
  { role: 'student', title: 'Student', blurb: 'Currently studying at BIT', Icon: UserRound },
  { role: 'teacher', title: 'Teacher', blurb: 'Faculty or staff at BIT', Icon: BookOpen },
  { role: 'alumni', title: 'Alumni', blurb: 'Graduated from BIT', Icon: GraduationCap },
];

const STEPS: { key: Exclude<Step, 'done'>; label: string }[] = [
  { key: 'role', label: 'Who you are' },
  { key: 'details', label: 'Your details' },
  { key: 'idCard', label: 'ID card' },
];

/** Server conflict field names (details.fields on 409) → form fields. */
const CONFLICT_FIELD: Record<string, keyof Fields> = {
  'e-mail': 'email',
  USN: 'usn',
  'display name': 'displayName',
};

function StepIndicator({ current }: { current: Step }) {
  const index = STEPS.findIndex((s) => s.key === current);
  return (
    <ol className="mb-6 flex items-center gap-2 text-xs font-medium" aria-label="Sign-up progress">
      {STEPS.map((s, i) => (
        <li key={s.key} className="flex flex-1 items-center gap-2">
          <span
            aria-current={i === index ? 'step' : undefined}
            className={cx(
              'flex size-6 shrink-0 items-center justify-center rounded-full',
              i < index && 'bg-accent-700 text-white dark:bg-accent-600',
              // Current step: green ring and number on white (6.95:1), so it stands apart
              // from the filled "done" steps and stays readable.
              i === index && 'bg-surface text-accent-700 ring-2 ring-accent-600',
              i > index && 'bg-ink-100 text-ink-500',
            )}
          >
            {i < index ? <Check className="size-3.5" aria-hidden /> : i + 1}
          </span>
          <span className={cx('hidden sm:inline', i === index ? 'text-ink-900' : 'text-ink-500')}>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function RegisterPage() {
  const [step, setStep] = useState<Step>('role');
  const [role, setRole] = useState<SelfRegisterRole>('student');
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  /** The USN or e-mail belongs to an existing account: offer sign-in instead. */
  const [accountExists, setAccountExists] = useState(false);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  // Students must use <USN>@college domain, so fill it in for them as they type the USN.
  const studentEmail = fields.usn
    ? `${fields.usn.trim().toLowerCase()}@${DEFAULT_STUDENT_EMAIL_DOMAIN}`
    : '';
  const email = role === 'student' ? studentEmail : fields.email;

  const set = (key: keyof Fields) => (e: { target: { value: string } }) => {
    setFields((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  /** Runs the same zod schema the server uses; returns per-field messages. */
  function validateDetails(): FieldErrors {
    const parsed = registerSchema.safeParse({ ...fields, email, role });
    const out: FieldErrors = {};
    for (const issue of parsed.error?.issues ?? []) {
      const key = issue.path[0] as keyof Fields;
      if (key && !out[key]) out[key] = issue.message;
    }
    // A student's e-mail is derived from the USN, so point at the USN field instead.
    if (role === 'student' && out.email && !out.usn) out.usn = 'Check your USN';
    // Only compare once the password itself is acceptable, so one problem is shown at a time.
    if (!out.password) {
      if (!fields.confirmPassword) out.confirmPassword = 'Type your password again to confirm it';
      else if (fields.confirmPassword !== fields.password) {
        out.confirmPassword = "The passwords don't match. Type your password again.";
      }
    }
    return out;
  }

  async function onDetailsNext(e: FormEvent) {
    e.preventDefault();
    const found = validateDetails();
    setErrors(found);
    setAccountExists(false);
    // A mismatched confirmation is cleared, so it is typed afresh rather than edited.
    if (found.confirmPassword && fields.confirmPassword) {
      setFields((f) => ({ ...f, confirmPassword: '' }));
    }
    if (Object.keys(found).length > 0) return;

    // Catch an existing account now, before the ID card is uploaded.
    setChecking(true);
    try {
      await api.post('/auth/register/check', {
        email,
        usn: role === 'teacher' ? undefined : fields.usn,
        displayName: fields.displayName,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'CONFLICT') {
        showConflict(err);
        return;
      }
      // Anything else (offline, rate limit): carry on; sign-up checks again on submit.
    } finally {
      setChecking(false);
    }
    setStep('idCard');
  }

  /** Marks the taken fields, and offers sign-in when the account itself already exists. */
  function showConflict(err: ApiRequestError) {
    const details = err.details as { fields?: string[]; accountExists?: boolean } | undefined;
    const next: FieldErrors = {};
    for (const name of details?.fields ?? []) {
      const key = CONFLICT_FIELD[name];
      if (!key) continue;
      const field = key === 'email' && role === 'student' ? 'usn' : key;
      next[field] ??=
        key === 'displayName'
          ? 'This display name is taken. Choose another.'
          : `An account with this ${name} already exists`;
    }
    setErrors(next);
    setAccountExists(details?.accountExists ?? false);
    setStep('details');
  }

  function onPickFile(picked: File | undefined) {
    setFormError(null);
    if (!picked) return;
    if (!(ID_CARD.MIME_TYPES as readonly string[]).includes(picked.type)) {
      setErrors((er) => ({ ...er, idCard: 'Use a JPEG, PNG or WebP photo' }));
      return;
    }
    if (picked.size > ID_CARD.MAX_BYTES) {
      setErrors((er) => ({ ...er, idCard: `The photo must be ${ID_CARD.MAX_MB} MB or smaller` }));
      return;
    }
    setErrors((er) => ({ ...er, idCard: undefined }));
    setFile(picked);
  }

  /** Sends the user back to the step where the server found a problem. */
  function showServerError(err: unknown) {
    if (!(err instanceof ApiRequestError)) {
      setFormError(errorMessage(err));
      return;
    }
    if (err.code === 'ID_CARD_INVALID' || err.code === 'AI_GENERATED_ID') {
      setErrors({ idCard: err.message });
      return;
    }
    if (err.code === 'EMAIL_RULE') {
      setErrors(role === 'student' ? { usn: err.message } : { email: err.message });
      setStep('details');
      return;
    }
    if (err.code === 'CONFLICT') {
      showConflict(err);
      return;
    }
    if (err.code === 'VALIDATION_ERROR') {
      setErrors(err.fieldErrors() as FieldErrors);
      setStep('details');
      return;
    }
    setFormError(err.message);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setErrors({ idCard: 'Add a photo of your ID card' });
      return;
    }
    const form = new FormData();
    form.append('role', role);
    form.append('realName', fields.realName);
    if (role !== 'teacher') form.append('usn', fields.usn);
    form.append('phone', fields.phone);
    form.append('email', email);
    form.append('displayName', fields.displayName);
    form.append('password', fields.password);
    form.append(ID_CARD.FIELD, file);

    setSubmitting(true);
    setFormError(null);
    try {
      await api.post<RegisterResponse>('/auth/register', form);
      setStep('done');
    } catch (err) {
      showServerError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (step === 'done') {
    return (
      <Card className="p-6 text-center sm:p-8">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <Check className="size-6" aria-hidden />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Registration received</h1>
        <p className="mt-2 text-sm text-ink-500">
          An administrator will check your ID card. You can sign in once your account is approved.
        </p>
        <Link to="/login" className="mt-6 inline-block text-sm font-medium text-ink-900 underline">
          Go to sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-xl font-semibold tracking-tight">Join BIT HUB</h1>
      <p className="mt-1 mb-6 text-sm text-ink-500">
        Every account is checked against a college ID before it is activated.
      </p>
      <StepIndicator current={step} />

      {step === 'role' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStep('details');
          }}
        >
          <fieldset className="space-y-3">
            <legend className="mb-3 text-sm font-medium text-ink-700">I am a…</legend>
            {ROLES.map(({ role: r, title, blurb, Icon }) => (
              <label
                key={r}
                className={cx(
                  'flex cursor-pointer items-center gap-3 rounded-lg p-3 ring-1 transition-colors',
                  role === r
                    ? 'bg-accent-50 ring-2 ring-accent-600'
                    : 'ring-ink-200 hover:bg-ink-50',
                )}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={role === r}
                  onChange={() => setRole(r)}
                  className="sr-only"
                />
                <span className="flex size-9 items-center justify-center rounded-full bg-surface ring-1 ring-ink-200">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-sm text-ink-500">{blurb}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" className="mt-6 w-full">
            Continue
          </Button>
        </form>
      )}

      {step === 'details' && (
        <form onSubmit={onDetailsNext} className="space-y-4" noValidate>
          {accountExists && (
            <Alert tone="error" title="You already have an account">
              An account with these details already exists, so you can't sign up again.{' '}
              <Link to="/login" className="font-medium underline">
                Sign in instead
              </Link>
              .
            </Alert>
          )}
          <Input
            label="Full name (as on your ID card)"
            autoComplete="name"
            value={fields.realName}
            onChange={set('realName')}
            error={errors.realName}
            hint="Only administrators see this."
          />
          {role !== 'teacher' && (
            <Input
              label={role === 'alumni' ? 'USN (from when you studied)' : 'USN'}
              placeholder="1BI24ISXXX"
              autoCapitalize="characters"
              value={fields.usn}
              onChange={set('usn')}
              error={errors.usn}
            />
          )}
          {role === 'student' ? (
            <Input
              label="College e-mail"
              value={studentEmail}
              readOnly
              hint="Filled in from your USN. Students sign up with their college e-mail."
              error={errors.email}
            />
          ) : (
            <Input
              label={role === 'teacher' ? 'Staff e-mail' : 'E-mail'}
              type="email"
              autoComplete="email"
              value={fields.email}
              onChange={set('email')}
              error={errors.email}
              hint={
                role === 'teacher'
                  ? 'Use your BIT staff e-mail address.'
                  : 'Any e-mail you use. An administrator verifies alumni by hand.'
              }
            />
          )}
          <Input
            label="Mobile number"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="98XXXXXXXX"
            value={fields.phone}
            onChange={set('phone')}
            error={errors.phone}
            hint="10 digits, starting with 6, 7, 8 or 9. Only administrators see this."
          />
          <Input
            label="Display name"
            autoComplete="username"
            value={fields.displayName}
            onChange={set('displayName')}
            error={errors.displayName}
            hint="The only name other members see. 3-24 letters, digits, dot or underscore."
          />
          <Input
            label="Password"
            type="password"
            autoComplete="new-password"
            value={fields.password}
            onChange={set('password')}
            error={errors.password}
            hint="At least 8 characters, with a letter and a digit."
          />
          <Input
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={fields.confirmPassword}
            onChange={set('confirmPassword')}
            error={errors.confirmPassword}
            hint="Type the same password again."
          />
          <div className="flex gap-3 pt-2">
            <Button variant="secondary" onClick={() => setStep('role')}>
              Back
            </Button>
            <Button type="submit" className="flex-1" loading={checking}>
              Continue
            </Button>
          </div>
        </form>
      )}

      {step === 'idCard' && (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {formError && <Alert tone="error" title={formError} />}
          <div>
            <p className="text-sm font-medium text-ink-700">
              {role === 'alumni' ? 'College ID card or degree certificate' : 'College ID card'}
            </p>
            <p className="mt-1 text-sm text-ink-500">
              A clear photo of the real card. Edited or AI-generated images are rejected.
            </p>
            <label
              className={cx(
                'mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors',
                errors.idCard ? 'border-red-400' : 'border-ink-300 hover:border-ink-500',
              )}
            >
              {preview ? (
                <img
                  src={preview}
                  alt="Selected ID card"
                  className="max-h-48 rounded-md object-contain"
                />
              ) : (
                <ImageUp className="size-8 text-ink-500" aria-hidden />
              )}
              <span className="font-medium text-ink-900">
                {file ? file.name : 'Choose a photo'}
              </span>
              <span className="text-ink-500">JPEG, PNG or WebP, up to {ID_CARD.MAX_MB} MB</span>
              <input
                type="file"
                accept={ID_CARD.MIME_TYPES.join(',')}
                className="sr-only"
                aria-invalid={errors.idCard ? true : undefined}
                onChange={(e) => onPickFile(e.target.files?.[0])}
              />
            </label>
            {errors.idCard && (
              <p role="alert" className="mt-1.5 text-sm text-red-600">
                {errors.idCard}
              </p>
            )}
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="secondary" onClick={() => setStep('details')} disabled={submitting}>
              Back
            </Button>
            <Button type="submit" className="flex-1" loading={submitting}>
              Submit for review
            </Button>
          </div>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-ink-500">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-ink-900 underline">
          Sign in
        </Link>
      </p>
    </Card>
  );
}
