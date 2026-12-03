import { CalendarDays, LogOut, MessagesSquare, ShieldCheck } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { RoleBadge } from '../components/ui/RoleBadge';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { cx } from '../lib/cx';

function Logo() {
  return (
    <Link
      to="/"
      className="flex shrink-0 items-center gap-2 tracking-tight whitespace-nowrap text-ink-900"
    >
      <img src="/favicon.svg" alt="" className="size-7" />
      <span>
        <span className="font-bold">BIT</span> <span className="text-ink-600">HUB</span>
      </span>
    </Link>
  );
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  cx(
    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
    isActive ? 'bg-ink-100 text-ink-900' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
  );

/** Shell for signed-in pages: top bar with navigation and the user's display name + role badge. */
export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-ink-200 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
          <Logo />
          <nav aria-label="Main" className="flex flex-1 items-center gap-1">
            <NavLink to="/boards" className={navClass}>
              <MessagesSquare className="size-4" aria-hidden />
              <span className="hidden sm:inline">Boards</span>
            </NavLink>
            <NavLink to="/events" className={navClass}>
              <CalendarDays className="size-4" aria-hidden />
              <span className="hidden sm:inline">Events</span>
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navClass}>
                <ShieldCheck className="size-4" aria-hidden />
                <span className="hidden sm:inline">Admin</span>
              </NavLink>
            )}
          </nav>
          <ThemeToggle />
          {user && (
            <div className="flex items-center gap-2">
              <Link
                to="/profile"
                aria-label="Your profile"
                className="flex items-center gap-2 rounded-full py-0.5 pr-2 pl-0.5 hover:bg-ink-100"
              >
                <Avatar user={user} size="sm" />
                <span className="hidden text-sm font-medium text-ink-700 sm:inline">
                  {user.displayName}
                </span>
              </Link>
              <RoleBadge role={user.role} />
              <Button
                variant="ghost"
                size="sm"
                aria-label="Sign out"
                icon={<LogOut className="size-4" aria-hidden />}
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
              />
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

/** Centred card layout for the signed-out pages (login, register). */
export function AuthLayout() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <div className="mb-6">
        <Logo />
      </div>
      <div className="w-full max-w-md">
        <Outlet />
      </div>
      <p className="mt-6 text-xs text-ink-500">Only verified members of BIT can join.</p>
    </div>
  );
}
