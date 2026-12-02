import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Role } from '@bithub/shared';
import { useAuth } from './AuthContext';
import { PageSpinner } from '../components/ui/Spinner';

/**
 * Wrap a route that needs a signed-in user. Signed-out visitors go to /login and come back
 * afterwards; with `roles`, other roles see a 403 page instead.
 */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/forbidden" replace />;
  return <>{children}</>;
}

/** For /login and /register: signed-in users go straight to the boards. */
export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <PageSpinner />;
  if (user) return <Navigate to="/boards" replace />;
  return <>{children}</>;
}
