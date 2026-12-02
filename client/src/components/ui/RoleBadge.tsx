import { BookOpen, GraduationCap, ShieldCheck, UserRound } from 'lucide-react';
import type { Role } from '@bithub/shared';
import { cx } from '../../lib/cx';

// The one place role colours live, so a role badge reads the same on every page.
// No role uses green, so a badge never looks like the brand colour or a success message.
const ROLE_STYLE: Record<Role, { label: string; className: string; Icon: typeof UserRound }> = {
  student: { label: 'Student', className: 'bg-sky-50 text-sky-800 ring-sky-200', Icon: UserRound },
  teacher: {
    label: 'Teacher',
    className: 'bg-amber-50 text-amber-800 ring-amber-200',
    Icon: BookOpen,
  },
  alumni: {
    label: 'Alumni',
    className: 'bg-violet-50 text-violet-800 ring-violet-200',
    Icon: GraduationCap,
  },
  admin: { label: 'Admin', className: 'bg-rose-50 text-rose-800 ring-rose-200', Icon: ShieldCheck },
};

/** Shown next to every display name, so readers know who is answering (Phase I slide 2). */
export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const { label, className: tone, Icon } = ROLE_STYLE[role];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        tone,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  );
}
