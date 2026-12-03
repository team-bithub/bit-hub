import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUserSummary } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { RestrictionsTab } from '../pages/admin/RestrictionsTab';
import { UsersTab } from '../pages/admin/UsersTab';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const del = vi.mocked(api.delete);

const soon = () => new Date(Date.now() + 45_000).toISOString();
const member = (over: Partial<AdminUserSummary>): AdminUserSummary => ({
  id: 'u2',
  displayName: 'atul_k',
  role: 'student',
  status: 'active',
  aiScore: 3,
  strikes: 0,
  restrictedUntil: null,
  timeoutUntil: null,
  hasIdCard: false,
  banReason: null,
  createdAt: new Date().toISOString(),
  ...over,
});
const me = member({ id: 'me', displayName: 'arnav', role: 'admin' });

function show(ui: React.ReactNode, items: AdminUserSummary[]) {
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: me } };
    if (url === '/admin/users') return { data: { items, total: items.length, page: 1, limit: 20 } };
    if (url === '/admin/warnings') return { data: { items: [] } };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
  tokenStore.set('jwt');
  render(
    <AuthProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </AuthProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  del.mockReset();
});

describe('Admin › Users member actions', () => {
  it('bans after a confirm step, sending the reason', async () => {
    const user = show(<UsersTab />, [me, member({})]);
    await user.click(await screen.findByRole('button', { name: 'Ban atul_k' }));
    expect(post).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Reason/), 'Spam');
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Ban' }));
    expect(post).toHaveBeenCalledWith('/admin/users/u2/ban', { reason: 'Spam' });
    expect(
      await screen.findByText('atul_k is banned and has been signed out.'),
    ).toBeInTheDocument();
  });

  it('removes only after a permanent-delete warning, which can be cancelled', async () => {
    const user = show(<UsersTab />, [member({})]);
    await user.click(await screen.findByRole('button', { name: 'Remove atul_k' }));
    expect(screen.getByText(/This can't be undone/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/This can't be undone/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Remove atul_k' }));
    del.mockResolvedValue({ data: undefined });
    await user.click(screen.getByRole('button', { name: 'Remove account' }));
    expect(del).toHaveBeenCalledWith('/admin/users/u2');
  });

  it('offers Unban for a banned member and shows the reason', async () => {
    const user = show(<UsersTab />, [member({ status: 'banned', banReason: 'Spam' })]);
    expect(await screen.findByText('Banned: Spam')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ban atul_k' })).toBeNull();
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Unban atul_k' }));
    expect(post).toHaveBeenCalledWith('/admin/users/u2/unban');
  });

  it('offers Unfreeze only while timed out or restricted', async () => {
    const user = show(<UsersTab />, [
      member({ timeoutUntil: soon() }),
      member({ id: 'u3', displayName: 'calm_one' }),
    ]);
    expect(await screen.findByText(/Timed out, ends/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unfreeze calm_one' })).toBeNull();
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Unfreeze atul_k' }));
    expect(post).toHaveBeenCalledWith('/admin/users/u2/restriction', { action: 'lift' });
  });

  it('gives no actions on yourself or another admin', async () => {
    show(<UsersTab />, [me, member({ id: 'a2', displayName: 'atul_admin', role: 'admin' })]);
    await screen.findByText('atul_admin');
    expect(screen.queryByRole('button', { name: /^(Ban|Remove|Unfreeze) / })).toBeNull();
  });
});

describe('Admin › Restrictions', () => {
  it('lists a timed-out member with an Unfreeze button', async () => {
    const user = show(<RestrictionsTab />, [member({ timeoutUntil: soon() })]);
    const row = (await screen.findByText('atul_k')).closest('li')!;
    expect(within(row).getByText(/timed out, ends/)).toBeInTheDocument();
    post.mockResolvedValue({ data: {} });
    await user.click(within(row).getByRole('button', { name: 'Unfreeze' }));
    expect(post).toHaveBeenCalledWith('/admin/users/u2/restriction', { action: 'lift' });
  });
});
