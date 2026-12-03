import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeUser, Role, ThreadSummary, ThreadWithAnswers } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { BoardsPage } from '../pages/boards/BoardsPage';
import { ThreadPage } from '../pages/boards/ThreadPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);

const ID = 'a'.repeat(24);

function me(role: Role, extra: Partial<MeUser> = {}): MeUser {
  return {
    id: 'u1',
    displayName: 'arnav',
    role,
    status: 'active',
    restrictedUntil: null,
    timeoutUntil: null,
    ...extra,
  };
}

const summary: ThreadSummary = {
  id: ID,
  title: 'How do I apply for the hostel?',
  tag: 'students',
  score: 3,
  answerCount: 1,
  author: { id: 'u2', displayName: 'atul_k', role: 'student' },
  createdAt: new Date().toISOString(),
  solved: false,
};

const detail: ThreadWithAnswers = {
  thread: {
    ...summary,
    body: 'Where is the form and what is the deadline?',
    myVote: 0,
    acceptedAnswerId: null,
    bookmarked: false,
  },
  answers: [
    {
      id: 'b'.repeat(24),
      body: 'Ask the hostel office near Gate 2.',
      score: 2,
      author: { id: 'u3', displayName: 'prof_rao', role: 'teacher' },
      createdAt: new Date().toISOString(),
      myVote: 0,
    },
  ],
};

/** Mocks GET by URL: /auth/me returns `user`; others come from `routes`. */
function mockGet(user: MeUser, routes: Record<string, unknown>) {
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user } };
    if (url in routes) return { data: routes[url] };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
}

function renderAt(path: string) {
  tokenStore.set('jwt');
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/boards" element={<BoardsPage />} />
          <Route path="/boards/:id" element={<ThreadPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

const page = { items: [summary], total: 1, page: 1, limit: 20 };

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('BoardsPage', () => {
  it('lists questions and shows only the boards the role may read', async () => {
    mockGet(me('teacher'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards');
    expect(await screen.findByText(summary.title)).toBeInTheDocument();
    const boards = screen.getByRole('navigation', { name: 'Boards' });
    expect(within(boards).getByRole('button', { name: 'Teachers' })).toBeInTheDocument();
    expect(within(boards).queryByRole('button', { name: 'Students' })).toBeNull();
  });

  it('filters by board through the API', async () => {
    mockGet(me('student'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards');
    await screen.findByText(summary.title);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Students' }));
    expect(get).toHaveBeenLastCalledWith('/threads', {
      params: { tag: 'students', q: undefined, page: 1 },
    });
  });

  it('shows the sponsored strip as a safe external link', async () => {
    mockGet(me('student'), {
      '/threads': page,
      '/sponsor': {
        sponsor: {
          text: 'Hackathon by IEEE',
          link: 'https://ieee.org',
          active: true,
          updatedAt: '',
        },
      },
    });
    renderAt('/boards');
    const link = await screen.findByRole('link', { name: /Hackathon by IEEE/ });
    expect(link).toHaveAttribute('href', 'https://ieee.org');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('only offers alumni the Everyone board when asking', async () => {
    mockGet(me('alumni'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards');
    await screen.findByText(summary.title);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ask a question' }));
    const options = within(screen.getByLabelText('Board')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Everyone']);
  });

  it('checks the form before sending and posts a valid question', async () => {
    mockGet(me('student'), {
      '/threads': page,
      '/sponsor': { sponsor: null },
      [`/threads/${ID}`]: detail,
    });
    post.mockResolvedValue({ data: { ...detail.thread } });
    renderAt('/boards');
    await screen.findByText(summary.title);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ask a question' }));
    await user.type(screen.getByLabelText('Title'), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Post question' }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');

    await user.type(screen.getByLabelText('Title'), ' there, where is the library?');
    await user.type(screen.getByLabelText('Details'), 'First week here, cannot find it.');
    await user.click(screen.getByRole('button', { name: 'Post question' }));
    expect(post).toHaveBeenCalledWith('/threads', {
      title: 'Hi there, where is the library?',
      body: 'First week here, cannot find it.',
      tag: 'all',
    });
    expect(await screen.findByRole('heading', { name: summary.title })).toBeInTheDocument();
  });

  it('disables asking during a timeout', async () => {
    const until = new Date(Date.now() + 60_000).toISOString();
    mockGet(me('student', { timeoutUntil: until }), {
      '/threads': page,
      '/sponsor': { sponsor: null },
    });
    renderAt('/boards');
    expect(await screen.findByRole('alert')).toHaveTextContent('short timeout');
    expect(screen.getByRole('button', { name: 'Ask a question' })).toBeDisabled();
  });
});

describe('BoardsPage URL handling', () => {
  it('ignores a board in the URL that the role cannot read, instead of showing an error', async () => {
    mockGet(me('student'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards?tag=teachers');
    expect(await screen.findByText(summary.title)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/threads', {
      params: { tag: undefined, q: undefined, page: 1 },
    });
    expect(screen.getByRole('button', { name: 'All boards' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the search box in step with the URL (e.g. after Back or a link)', async () => {
    mockGet(me('student'), { '/threads': page, '/sponsor': { sponsor: null } });
    tokenStore.set('jwt');
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/boards?q=hostel']}>
          <Link to="/boards?q=exam">exam search</Link>
          <Routes>
            <Route path="/boards" element={<BoardsPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    const box = await screen.findByRole('searchbox', { name: 'Search questions' });
    expect(box).toHaveValue('hostel');
    await userEvent.setup().click(screen.getByRole('link', { name: 'exam search' }));
    expect(box).toHaveValue('exam');
  });

  it('searches while typing, once the user pauses, without pressing Enter', async () => {
    mockGet(me('student'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards');
    const box = await screen.findByRole('searchbox', { name: 'Search questions' });
    const searches = () =>
      get.mock.calls
        .filter(([url]) => url === '/threads')
        .map(([, cfg]) => (cfg as { params: { q?: string } }).params.q);

    await userEvent.setup().type(box, 'hos');
    // Nothing per letter: one search for the whole word after the pause.
    await waitFor(() => expect(searches()).toContain('hos'));
    expect(searches()).not.toContain('h');
    expect(searches()).not.toContain('ho');
    expect(box).toHaveValue('hos');
  });

  it('keeps a trailing space while typing the next word', async () => {
    mockGet(me('student'), { '/threads': page, '/sponsor': { sponsor: null } });
    renderAt('/boards');
    const box = await screen.findByRole('searchbox', { name: 'Search questions' });
    const user = userEvent.setup();
    await user.type(box, 'hostel ');
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/threads',
        expect.objectContaining({ params: expect.objectContaining({ q: 'hostel' }) }),
      ),
    );
    expect(box).toHaveValue('hostel ');
    await user.type(box, 'form');
    expect(box).toHaveValue('hostel form');
  });
});

describe('ThreadPage', () => {
  it('shows the question with role badges and answers', async () => {
    mockGet(me('student'), { [`/threads/${ID}`]: detail });
    renderAt(`/boards/${ID}`);
    expect(await screen.findByRole('heading', { name: summary.title })).toBeInTheDocument();
    expect(screen.getByText('Ask the hostel office near Gate 2.')).toBeInTheDocument();
    expect(screen.getByText('Teacher')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1 answer' })).toBeInTheDocument();
  });

  it('votes, and clicking the same vote again removes it', async () => {
    mockGet(me('student'), { [`/threads/${ID}`]: detail });
    renderAt(`/boards/${ID}`);
    await screen.findByRole('heading', { name: summary.title });
    const user = userEvent.setup();
    const up = screen.getByRole('button', { name: 'Upvote question' });

    post.mockResolvedValueOnce({
      data: { targetType: 'thread', targetId: ID, score: 4, myVote: 1 },
    });
    await user.click(up);
    expect(post).toHaveBeenLastCalledWith('/votes', {
      targetType: 'thread',
      targetId: ID,
      value: 1,
    });
    expect(up).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Score 4')).toBeInTheDocument();

    post.mockResolvedValueOnce({
      data: { targetType: 'thread', targetId: ID, score: 3, myVote: 0 },
    });
    await user.click(up);
    expect(post).toHaveBeenLastCalledWith('/votes', {
      targetType: 'thread',
      targetId: ID,
      value: 0,
    });
    expect(up).toHaveAttribute('aria-pressed', 'false');
  });

  it('adds a posted answer to the list', async () => {
    mockGet(me('student'), { [`/threads/${ID}`]: detail });
    renderAt(`/boards/${ID}`);
    await screen.findByRole('heading', { name: summary.title });
    post.mockResolvedValue({
      data: {
        id: 'c'.repeat(24),
        body: 'The form is on the BIT website.',
        score: 0,
        author: { id: 'u1', displayName: 'arnav', role: 'student' },
        createdAt: new Date().toISOString(),
        myVote: 0,
      },
    });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your answer'), 'The form is on the BIT website.');
    await user.click(screen.getByRole('button', { name: 'Post answer' }));
    expect(await screen.findByText('The form is on the BIT website.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '2 answers' })).toBeInTheDocument();
    expect(screen.getByLabelText('Your answer')).toHaveValue('');
  });

  it("shows the server's message when an answer is blocked for profanity", async () => {
    mockGet(me('student'), { [`/threads/${ID}`]: detail });
    renderAt(`/boards/${ID}`);
    await screen.findByRole('heading', { name: summary.title });
    post.mockImplementation(async () => {
      throw new ApiRequestError(
        422,
        'PROFANITY_BLOCKED',
        'Your post was blocked for offensive language. You can post again in 1 minute.',
        { action: 'timeout' },
      );
    });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your answer'), 'something rude');
    await user.click(screen.getByRole('button', { name: 'Post answer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('blocked for offensive language');
    // The user's standing is reloaded so the timeout shows straight away.
    expect(get.mock.calls.filter(([url]) => url === '/auth/me').length).toBeGreaterThan(1);
  });

  it('does not offer voting on your own question or answer (the server refuses it)', async () => {
    // Signed in as the question's author (u2); the answer is by someone else (u3).
    mockGet(me('student', { id: 'u2' }), { [`/threads/${ID}`]: detail });
    renderAt(`/boards/${ID}`);
    await screen.findByRole('heading', { name: summary.title });

    for (const name of ['Upvote question', 'Downvote question']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: 'Upvote answer' })).toBeEnabled();
    expect(screen.getByText(/can't vote on your own/i)).toBeInTheDocument();
  });

  it('explains a question the user cannot see', async () => {
    mockGet(me('teacher'), {});
    renderAt(`/boards/${ID}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('does not exist');
  });
});
