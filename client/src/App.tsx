import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AuthProvider } from './auth/AuthContext';
import { RedirectIfSignedIn, RequireAuth } from './auth/RequireAuth';
import { AppLayout, AuthLayout } from './layout/AppLayout';
import { AdminLayout } from './pages/admin/AdminLayout';
import { ApprovalsTab } from './pages/admin/ApprovalsTab';
import { RestrictionsTab } from './pages/admin/RestrictionsTab';
import { UsersTab } from './pages/admin/UsersTab';
import { BoardsPage } from './pages/boards/BoardsPage';
import { ThreadPage } from './pages/boards/ThreadPage';
import { EventsPage } from './pages/events/EventsPage';
import { LoginPage } from './pages/LoginPage';
import { Placeholder } from './pages/Placeholder';
import { RegisterPage } from './pages/RegisterPage';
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
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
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
      { path: '/boards', element: <BoardsPage /> },
      { path: '/boards/:id', element: <ThreadPage /> },
      { path: '/events', element: <EventsPage /> },
      {
        path: '/admin',
        element: (
          <RequireAuth roles={['admin']}>
            <AdminLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Navigate to="approvals" replace /> },
          { path: 'approvals', element: <ApprovalsTab /> },
          { path: 'users', element: <UsersTab /> },
          { path: 'restrictions', element: <RestrictionsTab /> },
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
