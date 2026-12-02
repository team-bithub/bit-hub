import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { cx } from '../../lib/cx';

type Tone = 'error' | 'success' | 'info';

const TONES: Record<Tone, { className: string; Icon: typeof Info }> = {
  error: { className: 'bg-red-50 text-red-800 ring-red-200', Icon: CircleAlert },
  success: { className: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: CircleCheck },
  info: { className: 'bg-accent-50 text-ink-900 ring-accent-100', Icon: Info },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const { className: toneClass, Icon } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex gap-3 rounded-lg p-3 text-sm ring-1 ring-inset', toneClass, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="space-y-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}
