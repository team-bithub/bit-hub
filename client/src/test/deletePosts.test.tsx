import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeUser, Role, ThreadWithAnswers } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { ThreadPage } from '../pages/boards/ThreadPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});
const get = vi.mocked(api.get);
const del = vi.mocked(api.delete);

const ID = 'a'.repeat(24);
const ANSWER = 'b'.repeat(24);

const me = (role: Role, id = 'u1'): MeUser => ({
  id,
  displayName: 'arnav',
  role,
  status: 'active',
  restrictedUntil: null,
  timeoutUntil: null,
});

/** A question by `asker` with the given answers (each { id, authorId }). */
function thread(asker: string, answers: { id: string; authorId: string }[]): ThreadWithAnswers {
  const now = new Date().toISOString();
  return {
    thread: {
      id: ID,
      title: 'How do I apply for the hostel?',
      tag: 'all',
      score: 0,
      answerCount: answers.length,
      author: { id: asker, displayName: `name_${asker}`, role: 'student' },
      createdAt: now,
      solved: false,
      acceptedAnswerId: null,
      bookmarked: false,
      body: 'Where is the form and what is the deadline?',
      myVote: 0,
    },
    answers: answers.map((a) => ({
      id: a.id,
      body: `Answer ${a.id.slice(0, 1)} text`,
      score: 0,
      author: { id: a.authorId, displayName: `name_${a.authorId}`, role: 'alumni' },
      createdAt: now,
      myVote: 0,
    })),
  };
}

function renderThread(user: MeUser, data: ThreadWithAnswers) {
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
          <Route path="/boards" element={<p>Boards list</p>} />
          <Route path="/boards/:id" element={<ThreadPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  get.mockReset();
  del.mockReset();
});

describe('deleting posts on the thread page', () => {
  it('lets the author delete an unanswered question after confirming, then goes to Boards', async () => {
    renderThread(me('student'), thread('u1', []));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete this question' }));
    expect(del).not.toHaveBeenCalled(); // one click only asks

    del.mockResolvedValue({ data: undefined });
    await user.click(screen.getByRole('button', { name: 'Delete question' }));
    expect(del).toHaveBeenCalledWith(`/threads/${ID}`);
    expect(await screen.findByText('Boards list')).toBeInTheDocument();
  });

  it('can be cancelled with Keep', async () => {
    renderThread(me('student'), thread('u1', []));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete this question' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByRole('button', { name: 'Delete this question' })).toBeInTheDocument();
    expect(del).not.toHaveBeenCalled();
  });

  it("offers no question delete to its author once answered, or on someone else's post", async () => {
    renderThread(me('student'), thread('u1', [{ id: ANSWER, authorId: 'u2' }]));
    await screen.findByText('Answer b text');
    expect(screen.queryByRole('button', { name: 'Delete this question' })).toBeNull();
    // Not their answer either.
    expect(screen.queryByRole('button', { name: /Delete answer by/ })).toBeNull();
  });

  it('lets an admin delete an answered question, saying the answers go too', async () => {
    renderThread(me('admin', 'u9'), thread('u1', [{ id: ANSWER, authorId: 'u2' }]));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete this question' }));
    expect(
      screen.getByRole('button', { name: 'Delete question and 1 answer' }),
    ).toBeInTheDocument();
  });

  it('lets the author delete their own answer, which then leaves the list', async () => {
    const mine = 'c'.repeat(24);
    renderThread(
      me('alumni'),
      thread('u2', [
        { id: ANSWER, authorId: 'u3' },
        { id: mine, authorId: 'u1' },
      ]),
    );
    const user = userEvent.setup();
    await screen.findByText('Answer c text');
    expect(screen.getAllByRole('button', { name: /Delete answer by/ })).toHaveLength(1);

    del.mockResolvedValue({ data: undefined });
    await user.click(screen.getByRole('button', { name: 'Delete answer by name_u1' }));
    await user.click(screen.getByRole('button', { name: 'Delete answer' }));
    expect(del).toHaveBeenCalledWith(`/threads/${ID}/answers/${mine}`);
    expect(screen.queryByText('Answer c text')).toBeNull();
    expect(screen.getByRole('heading', { name: '1 answer' })).toBeInTheDocument();
  });

  it("shows the server's reason when a delete is refused", async () => {
    renderThread(me('student'), thread('u1', []));
    const user = userEvent.setup();
    del.mockRejectedValue(
      new ApiRequestError(
        409,
        'CONFLICT',
        'This question has answers now, so only an admin can delete it',
      ),
    );
    await user.click(await screen.findByRole('button', { name: 'Delete this question' }));
    await user.click(screen.getByRole('button', { name: 'Delete question' }));
    expect(
      await screen.findByText('This question has answers now, so only an admin can delete it'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Boards list')).toBeNull();
  });
});
