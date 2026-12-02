import { Ban, CalendarDays, Megaphone, UserCheck, Users } from 'lucide-react';
import { Outlet } from 'react-router';
import { TabNav, type TabLink } from '../../components/ui/Tabs';

// Part A owns Users / Approvals / Restrictions; Part B owns Events / Sponsor (PLAN.md).
const TABS: TabLink[] = [
  {
    to: '/admin/approvals',
    label: 'Approvals',
    icon: <UserCheck className="size-4" aria-hidden />,
  },
  { to: '/admin/users', label: 'Users', icon: <Users className="size-4" aria-hidden /> },
  {
    to: '/admin/restrictions',
    label: 'Restrictions',
    icon: <Ban className="size-4" aria-hidden />,
  },
  { to: '/admin/events', label: 'Events', icon: <CalendarDays className="size-4" aria-hidden /> },
  { to: '/admin/sponsor', label: 'Sponsor', icon: <Megaphone className="size-4" aria-hidden /> },
];

/** Tabbed /admin shell. Each tab is a child route rendered into the <Outlet/>. */
export function AdminLayout() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 text-sm text-ink-500">
          Verify members, manage users and keep the boards civil.
        </p>
      </div>
      <TabNav tabs={TABS} label="Admin sections" />
      <Outlet />
    </div>
  );
}
