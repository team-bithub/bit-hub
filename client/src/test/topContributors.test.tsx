import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { TopContributors } from '../pages/boards/TopContributors';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn() } };
});
const get = vi.mocked(api.get);

beforeEach(() => get.mockReset());

describe('TopContributors', () => {
  it('ranks members and switches between 30 days and all time', async () => {
    get.mockImplementation(
      async (_url: string, opts?: { params?: { period?: string } } | object) => ({
        data: {
          items:
            (opts as { params?: { period?: string } } | undefined)?.params?.period === 'all'
              ? [
                  {
                    user: { id: 'u3', displayName: 'prof_rao', role: 'teacher' },
                    votes: 40,
                    answers: 22,
                    accepted: 9,
                  },
                ]
              : [
                  {
                    user: { id: 'u2', displayName: 'riya_s', role: 'alumni' },
                    votes: 12,
                    answers: 5,
                    accepted: 2,
                  },
                ],
        },
      }),
    );
    render(
      <MemoryRouter>
        <TopContributors />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: /riya_s/ });
    expect(link).toHaveAttribute('href', '/u/u2');
    expect(link).toHaveTextContent('12 votes');
    expect(get).toHaveBeenCalledWith('/users/top', { params: { period: 'month' } });

    await userEvent.setup().click(screen.getByRole('button', { name: 'All time' }));
    expect(await screen.findByRole('link', { name: /prof_rao/ })).toHaveTextContent('40 votes');
  });

  it('says when nobody has been upvoted yet', async () => {
    get.mockResolvedValue({ data: { items: [] } });
    render(
      <MemoryRouter>
        <TopContributors />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText('No upvoted answers in the last 30 days yet.'),
    ).toBeInTheDocument();
  });
});
