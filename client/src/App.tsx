import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AuthProvider } from './auth/AuthContext';
import { RedirectIfSignedIn, RequireAuth } from './auth/RequireAuth';
import { AppLayout, AuthLayout } from './layout/AppLayout';
import { AdminLayout } from './pages/admin/AdminLayout';
import { Placeholder } from './pages/Placeholder';
import { ForbiddenPage, NotFoundPage } from './pages/StatusPages';

// Route map. Placeholders mark pages still to be built and who owns them (PLAN.md).
const router = createBrowserRouter([
  {
    element: (
      <RedirectIfSignedIn>
        <AuthLayout />
      </RedirectIfSignedIn>
    ),
    children: [
      { path: '/login', element: <Placeholder title="Sign in" owner="Part A" /> },
      { path: '/register', element: <Placeholder title="Join BIT HUB" owner="Part A" /> },
    ],
  },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: '/', element: <Navigate to="/boards" replace /> },
      { path: '/boards', element: <Placeholder title="Boards" owner="Part B" /> },
      { path: '/events', element: <Placeholder title="Events" owner="Part B" /> },
      {
        path: '/admin',
        element: (
          <RequireAuth roles={['admin']}>
            <AdminLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Navigate to="approvals" replace /> },
          { path: 'approvals', element: <Placeholder title="Approvals" owner="Part A" /> },
          { path: 'users', element: <Placeholder title="Users" owner="Part A" /> },
          { path: 'restrictions', element: <Placeholder title="Restrictions" owner="Part A" /> },
          { path: 'events', element: <Placeholder title="Events" owner="Part B" /> },
          { path: 'sponsor', element: <Placeholder title="Sponsored strip" owner="Part B" /> },
        ],
      },
      { path: '/forbidden', element: <ForbiddenPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
