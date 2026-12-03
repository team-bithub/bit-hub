import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeUser, ThreadWithAnswers } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { ThreadPage } from '../pages/boards/ThreadPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});
const get = vi.mocked(api.get);
const put = vi.mocked(api.put);

const ID = 'a'.repeat(24);
const FIRST = 'b'.repeat(24);
const SECOND = 'c'.repeat(24);

const me = (id: string): MeUser => ({
  id,
  displayName: `name_${id}`,
  role: 'student',
  status: 'active',
  restrictedUntil: null,
  timeoutUntil: null,
});

function thread(acceptedAnswerId: string | null = null): ThreadWithAnswers {
  const now = new Date().toISOString();
  const answer = (id: string, who: string) => ({
    id,
    body: `Answer from ${who}`,
    score: 0,
    author: { id: who, displayName: who, role: 'alumni' as const },
    createdAt: now,
    myVote: 0 as const,
  });
  return {
    thread: {
      id: ID,
      title: 'How do I start with DSA?',
      tag: 'all',
      score: 0,
      answerCount: 2,
      author: { id: 'asker', displayName: 'asker', role: 'student' },
      createdAt: now,
      solved: acceptedAnswerId !== null,
      acceptedAnswerId,
      bookmarked: false,
      body: 'Which topics come first?',
      myVote: 0,
    },
    answers: [answer(FIRST, 'riya'), answer(SECOND, 'rahul')],
  };
}

function renderAs(user: MeUser, data: ThreadWithAnswers) {
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user } };
    if (url === `/threads/${ID}`) return { data };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
  tokenStore.set('jwt');
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[`/boards/${ID}`]}>
        <Routes>
          <Route path="/boards/:id" element={<ThreadPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return userEvent.setup();
}

const answerTexts = () =>
  screen.getAllByText(/^Answer from/).map((el) => el.textContent?.replace('Answer from ', ''));

beforeEach(() => {
  get.mockReset();
  put.mockReset();
});

describe('accepted answer', () => {
  it('lets the asker accept an answer, which moves to the top', async () => {
    const user = renderAs(me('asker'), thread());
    await screen.findByText('Answer from rahul');
    expect(answerTexts()).toEqual(['riya', 'rahul']);

    put.mockResolvedValue({ data: { acceptedAnswerId: SECOND } });
    await user.click(screen.getByRole('button', { name: 'Accept answer by rahul' }));
    expect(put).toHaveBeenCalledWith(`/threads/${ID}/accepted`, { answerId: SECOND });
    expect(await screen.findByText('Accepted answer')).toBeInTheDocument();
    expect(answerTexts()).toEqual(['rahul', 'riya']);

    put.mockResolvedValue({ data: { acceptedAnswerId: null } });
    await user.click(screen.getByRole('button', { name: 'Unaccept answer by rahul' }));
    expect(put).toHaveBeenLastCalledWith(`/threads/${ID}/accepted`, { answerId: null });
  });

  it('shows others the accepted answer without the buttons', async () => {
    renderAs(me('someone'), thread(SECOND));
    await screen.findByText('Answer from rahul');
    expect(answerTexts()).toEqual(['rahul', 'riya']);
    const card = screen.getByText('Answer from rahul').closest('div') as HTMLElement;
    expect(within(card.parentElement as HTMLElement).getByText('Accepted answer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Accept answer/ })).toBeNull();
  });
});

describe('bookmarks', () => {
  it('saves and unsaves a question', async () => {
    const user = renderAs(me('someone'), thread());
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-pressed', 'false');
    put.mockResolvedValue({ data: { bookmarked: true } });
    await user.click(save);
    expect(put).toHaveBeenCalledWith(`/threads/${ID}/bookmark`);
    const saved = await screen.findByRole('button', { name: 'Saved' });
    expect(saved).toHaveAttribute('aria-pressed', 'true');

    vi.mocked(api.delete).mockResolvedValue({ data: { bookmarked: false } });
    await user.click(saved);
    expect(api.delete).toHaveBeenCalledWith(`/threads/${ID}/bookmark`);
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});
