import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import { RequireAuth } from '../auth/RequireAuth';
import { api, ApiRequestError, tokenStore } from '../lib/api';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
const get = vi.mocked(api.get);

const me = (role: string) => ({
  data: {
    user: {
      id: '1',
      displayName: 'x',
      role,
      status: 'active',
      restrictedUntil: null,
      timeoutUntil: null,
    },
  },
});

function renderAdminRoute() {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireAuth roles={['admin']}>
                <p>Admin area</p>
              </RequireAuth>
            }
          />
          <Route path="/login" element={<p>Login page</p>} />
          <Route path="/forbidden" element={<p>Forbidden page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('RequireAuth', () => {
  it('sends signed-out visitors to /login without calling the API', async () => {
    renderAdminRoute();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('lets an admin in', async () => {
    tokenStore.set('t');
    get.mockResolvedValue(me('admin'));
    renderAdminRoute();
    expect(await screen.findByText('Admin area')).toBeInTheDocument();
  });

  it('sends other roles to /forbidden', async () => {
    tokenStore.set('t');
    get.mockResolvedValue(me('student'));
    renderAdminRoute();
    expect(await screen.findByText('Forbidden page')).toBeInTheDocument();
  });

  it('treats a rejected token as signed out', async () => {
    tokenStore.set('expired');
    get.mockImplementation(async () => {
      throw new ApiRequestError(401, 'UNAUTHENTICATED', 'Sign in');
    });
    renderAdminRoute();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });
});

describe('ApiRequestError.fieldErrors', () => {
  it('maps server validation issues to the first message per field', () => {
    const err = new ApiRequestError(400, 'VALIDATION_ERROR', 'Invalid', [
      { path: 'phone', message: 'Enter a 10-digit mobile number' },
      { path: 'phone', message: 'second message' },
      { path: 'usn', message: 'USN is required' },
    ]);
    expect(err.fieldErrors()).toEqual({
      phone: 'Enter a 10-digit mobile number',
      usn: 'USN is required',
    });
    expect(new ApiRequestError(409, 'CONFLICT', 'x').fieldErrors()).toEqual({});
  });
});
