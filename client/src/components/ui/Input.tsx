import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cx } from '../../lib/cx';

const CONTROL =
  'block w-full rounded-lg bg-surface px-3 text-sm text-ink-900 ring-1 ring-ink-200 placeholder:text-ink-500 ' +
  'focus:ring-2 focus:ring-accent-600 focus:outline-none disabled:bg-ink-100';

interface FieldProps {
  label: string;
  /** Shown under the control, replaced by `error` when there is one. */
  hint?: ReactNode;
  error?: string;
}

/** Label, control slot, and hint/error text wired up with ids for screen readers. */
function Field({
  id,
  label,
  hint,
  error,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink-700">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-sm text-ink-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({
  label,
  hint,
  error,
  className,
  ...rest
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cx(CONTROL, 'h-10', error && 'ring-red-500', className)}
        {...rest}
      />
    </Field>
  );
}

export function Select({
  label,
  hint,
  error,
  className,
  children,
  ...rest
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cx(CONTROL, 'h-10', error && 'ring-red-500', className)}
        {...rest}
      >
        {children}
      </select>
    </Field>
  );
}

export function Textarea({
  label,
  hint,
  error,
  className,
  rows = 5,
  ...rest
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cx(CONTROL, 'py-2', error && 'ring-red-500', className)}
        {...rest}
      />
    </Field>
  );
}
