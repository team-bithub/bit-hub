import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUserSummary } from '@bithub/shared';
import { api, ApiRequestError } from '../lib/api';
import { ApprovalsTab } from '../pages/admin/ApprovalsTab';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);

const pending = {
  id: 'p1',
  displayName: 'new_student',
  role: 'student',
  status: 'pending',
  aiScore: 3,
  strikes: 0,
  restrictedUntil: null,
  timeoutUntil: null,
  createdAt: new Date().toISOString(),
} as unknown as AdminUserSummary;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  get.mockImplementation(async (url: string) => {
    if (url.startsWith('/admin/users/p1/pii')) {
      return {
        data: {
          user: {
            realName: 'New Student',
            usn: '1BI24ISXXX',
            email: '1bi24isxxx@bit-bangalore.edu.in',
            phone: '9000000000',
          },
        },
      };
    }
    if (url.startsWith('/admin/users'))
      return { data: { items: [pending], total: 1, page: 1, limit: 50 } };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
});

async function openReject() {
  render(
    <MemoryRouter>
      <ApprovalsTab />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /new_student/ }));
  await user.click(await screen.findByRole('button', { name: 'Reject…' }));
  return user;
}

describe('Approvals › Reject', () => {
  it('fills the reason from a common one, which can still be edited, and sends it', async () => {
    const user = await openReject();
    const chip = screen.getByRole('button', { name: "The USN doesn't match the ID card" });
    await user.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    const box = screen.getByLabelText(/Reason/);
    expect(box).toHaveValue("The USN doesn't match the ID card");

    await user.type(box, ' (check the last 3 digits)');
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Reject and delete ID card' }));
    expect(post).toHaveBeenCalledWith('/admin/users/p1/reject', {
      reason: "The USN doesn't match the ID card (check the last 3 digits)",
    });
  });

  it('still allows rejecting without a reason', async () => {
    const user = await openReject();
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Reject and delete ID card' }));
    expect(post).toHaveBeenCalledWith('/admin/users/p1/reject', {});
  });
});
