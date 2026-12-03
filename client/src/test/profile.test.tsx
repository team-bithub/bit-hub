import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeUser, ProfileView } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { Avatar, avatarSrc } from '../components/ui/Avatar';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { ProfilePage } from '../pages/profile/ProfilePage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  };
});
const get = vi.mocked(api.get);
const put = vi.mocked(api.put);
const patch = vi.mocked(api.patch);
const del = vi.mocked(api.delete);

const me: MeUser = {
  id: 'u1',
  displayName: 'arnav',
  role: 'student',
  status: 'active',
  restrictedUntil: null,
  timeoutUntil: null,
  avatar: null,
};

function profileOf(user: ProfileView['user']): ProfileView {
  return {
    user,
    joinedAt: '2026-11-01T10:00:00.000Z',
    bio: null,
    branch: null,
    batch: null,
    skills: [],
    questions: 2,
    answers: 5,
    acceptedAnswers: 1,
    score: 7,
    recent: [
      {
        id: 't1',
        title: 'Best electives for 5th sem?',
        score: 3,
        answerCount: 2,
        createdAt: new Date().toISOString(),
      },
    ],
    recentAnswers: [
      {
        id: 'a1',
        threadId: 't9',
        threadTitle: 'Is the library open on Saturdays?',
        score: 4,
        accepted: true,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

function renderAt(path: string, viewer: MeUser = me, other?: ProfileView['user']) {
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: viewer } };
    if (url === `/users/${viewer.id}`) return { data: profileOf(viewer) };
    if (other && url === `/users/${other.id}`) return { data: profileOf(other) };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Member not found');
  });
  tokenStore.set('jwt');
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/u/:id" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  for (const f of [get, put, patch, del]) f.mockReset();
});

describe('ProfilePage', () => {
  it('shows your profile with activity and lets you change your display name', async () => {
    const user = renderAt('/profile');
    expect(
      await screen.findByRole('heading', { name: 'arnav' }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Best electives for 5th sem?')).toBeInTheDocument();
    expect(screen.getByText('Votes received').nextSibling).toHaveTextContent('7');

    const field = screen.getByLabelText('Display name');
    await user.clear(field);
    await user.type(field, 'arnav.m');
    patch.mockResolvedValue({ data: { user: { ...me, displayName: 'arnav.m' } } });
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(patch).toHaveBeenCalledWith('/me/profile', { displayName: 'arnav.m' });
    expect(await screen.findByText('Display name updated.')).toBeInTheDocument();
  });

  it('checks the name before sending, and shows a taken name', async () => {
    const user = renderAt('/profile');
    const field = await screen.findByLabelText('Display name');
    await user.clear(field);
    await user.type(field, 'no spaces');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText(/3-24 letters, digits, dot or underscore$/)).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, 'riya_s');
    patch.mockRejectedValue(
      new ApiRequestError(409, 'CONFLICT', 'That display name is taken. Choose another.'),
    );
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(
      await screen.findByText('That display name is taken. Choose another.'),
    ).toBeInTheDocument();
  });

  it('uploads a profile picture', async () => {
    const user = renderAt('/profile');
    const file = new File(['png-bytes'], 'me.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Choose a profile picture'), file);
    put.mockResolvedValue({ data: { user: { ...me, avatar: 'v1' } } });
    await user.click(await screen.findByRole('button', { name: 'Save picture' }));
    expect(put).toHaveBeenCalledWith('/me/avatar', expect.any(FormData));
    const form = put.mock.calls[0]![1] as FormData;
    expect(form.get('avatar')).toBeInstanceOf(Blob);
    expect(await screen.findByText('Profile picture updated.')).toBeInTheDocument();
  });

  it("shows someone else's profile without edit controls", async () => {
    renderAt('/u/u2', me, { id: 'u2', displayName: 'riya_s', role: 'teacher', avatar: 'v9' });
    expect(await screen.findByRole('heading', { name: 'riya_s' })).toBeInTheDocument();
    expect(screen.queryByText('Edit profile')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove picture' })).toBeNull();
  });

  it('lets an admin remove an unsuitable picture', async () => {
    const admin: MeUser = { ...me, id: 'a1', displayName: 'admin', role: 'admin' };
    const user = renderAt('/u/u2', admin, {
      id: 'u2',
      displayName: 'riya_s',
      role: 'student',
      avatar: 'v9',
    });
    del.mockResolvedValue({ data: {} });
    await user.click(await screen.findByRole('button', { name: 'Remove picture' }));
    expect(del).toHaveBeenCalledWith('/admin/users/u2/avatar');
  });

  it('says when a member does not exist', async () => {
    renderAt('/u/zzz');
    expect(await screen.findByText('Member not found')).toBeInTheDocument();
  });
});

describe('profile details', () => {
  it('saves bio, branch, graduating year and skills', async () => {
    const user = renderAt('/profile');
    await user.type(await screen.findByLabelText('Bio'), 'Third-year ISE.');
    await user.type(screen.getByLabelText('Branch'), 'Information Science');
    await user.type(screen.getByLabelText('Graduating year'), '20x28');
    await user.type(screen.getByLabelText('Skills and interests'), 'React, DSA , ,Placements');
    expect(screen.getByRole('list', { name: 'Skills' })).toHaveTextContent('ReactDSAPlacements');
    patch.mockResolvedValue({ data: { user: me } });
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    expect(patch).toHaveBeenCalledWith('/me/profile', {
      bio: 'Third-year ISE.',
      branch: 'Information Science',
      batch: 2028,
      skills: ['React', 'DSA', 'Placements'],
    });
    expect(await screen.findByText('Profile details saved.')).toBeInTheDocument();
  });

  it('refuses an impossible graduating year before sending', async () => {
    const user = renderAt('/profile');
    await user.type(await screen.findByLabelText('Graduating year'), '1850');
    await user.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText(/Enter a year between/)).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
  });

  it("shows another member's details and their answers", async () => {
    get.mockReset();
    const other = { id: 'u2', displayName: 'riya_s', role: 'alumni' as const, avatar: null };
    get.mockImplementation(async (url: string) => {
      if (url === '/auth/me') return { data: { user: me } };
      if (url === '/users/u2') {
        return {
          data: {
            ...profileOf(other),
            bio: 'SDE at a product company.',
            branch: 'Computer Science',
            batch: 2024,
            skills: ['Java', 'System design'],
          },
        };
      }
      throw new ApiRequestError(404, 'NOT_FOUND', 'Member not found');
    });
    tokenStore.set('jwt');
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/u/u2']}>
          <Routes>
            <Route path="/u/:id" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    const user = userEvent.setup();
    expect(await screen.findByText('SDE at a product company.')).toBeInTheDocument();
    expect(screen.getByText(/Computer Science · Class of 2024 · Joined/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Skills' })).toHaveTextContent('JavaSystem design');
    expect(screen.getByText('Accepted answers').nextSibling).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: 'Answers' }));
    expect(screen.getByText('Is the library open on Saturdays?')).toBeInTheDocument();
    expect(screen.getByText('Accepted')).toBeInTheDocument();
  });
});

describe('saved questions', () => {
  it('lists your saved questions on your own profile only', async () => {
    get.mockReset();
    get.mockImplementation(async (url: string) => {
      if (url === '/auth/me') return { data: { user: me } };
      if (url === '/users/u1') return { data: profileOf(me) };
      if (url === '/threads/bookmarks') {
        return {
          data: {
            items: [
              {
                id: 't5',
                title: 'Best way to prepare for GATE?',
                tag: 'all',
                score: 6,
                answerCount: 3,
                author: { id: 'u7', displayName: 'prof_rao', role: 'teacher' },
                createdAt: new Date().toISOString(),
                solved: true,
              },
            ],
          },
        };
      }
      throw new ApiRequestError(404, 'NOT_FOUND', 'Member not found');
    });
    tokenStore.set('jwt');
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/profile']}>
          <Routes>
            <Route path="/profile" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Saved' }));
    const link = await screen.findByRole('link', { name: /Best way to prepare for GATE\?/ });
    expect(link).toHaveAttribute('href', '/boards/t5');
    expect(link).toHaveTextContent('Solved');
  });

  it("has no Saved tab on someone else's profile", async () => {
    renderAt('/u/u2', me, { id: 'u2', displayName: 'riya_s', role: 'student', avatar: null });
    await screen.findByRole('heading', { name: 'riya_s' }, { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Saved' })).toBeNull();
  });
});

describe('Avatar', () => {
  it('shows the picture when there is one, initials otherwise', () => {
    expect(avatarSrc({ id: 'u2', avatar: 'v9' })).toBe('/api/users/u2/avatar?v=v9');
    expect(avatarSrc({ id: 'u2', avatar: null })).toBeNull();
    const { container } = render(
      <Avatar user={{ id: 'u3', displayName: 'riya.sharma', avatar: null }} />,
    );
    expect(container).toHaveTextContent('RS');
  });
});
