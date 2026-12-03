import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { LoginPage } from '../pages/LoginPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
const post = vi.mocked(api.post);

async function signIn() {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/boards" element={<p>Boards page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('E-mail'), 'a@bit-bangalore.edu.in');
  await user.type(screen.getByLabelText('Password'), 'Secret123');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('LoginPage', () => {
  it('stores the token and goes to the boards', async () => {
    post.mockResolvedValue({
      data: {
        token: 'jwt-token',
        user: {
          id: '1',
          displayName: 'atul_k',
          role: 'student',
          status: 'active',
          restrictedUntil: null,
          timeoutUntil: null,
        },
      },
    });
    await signIn();
    expect(await screen.findByText('Boards page')).toBeInTheDocument();
    expect(tokenStore.get()).toBe('jwt-token');
  });

  it('explains a pending account instead of showing an error', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(403, 'ACCOUNT_PENDING', 'Waiting for approval');
    });
    await signIn();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your account is waiting for approval',
    );
    expect(tokenStore.get()).toBeNull();
  });

  it("shows the admin's reason for a rejected account", async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(403, 'ACCOUNT_REJECTED', 'Rejected', {
        reason: 'ID card unreadable',
      });
    });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('not approved');
    expect(alert).toHaveTextContent('Reason: ID card unreadable. Fix this and sign up again');
    expect(alert).not.toHaveTextContent('clearer ID card photo');
  });

  it('still explains what to do when no reason was given', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(403, 'ACCOUNT_REJECTED', 'Rejected', { reason: null });
    });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('Reason:');
    expect(alert).toHaveTextContent('Check your details and ID card photo, then sign up again');
  });

  it('tells a banned member why, without suggesting they sign up again', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(403, 'ACCOUNT_BANNED', 'Banned', { reason: 'Repeated spam' });
    });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This account has been banned');
    expect(alert).toHaveTextContent('Reason: Repeated spam.');
    expect(alert).not.toHaveTextContent('sign up again');
  });

  it('shows the server message for wrong credentials', async () => {
    post.mockImplementation(async () => {
      throw new ApiRequestError(401, 'INVALID_CREDENTIALS', 'Incorrect e-mail or password');
    });
    await signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect e-mail or password');
  });
});
