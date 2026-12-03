import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventView, MeUser } from '@bithub/shared';
import { AuthProvider } from '../auth/AuthContext';
import { api, ApiRequestError, tokenStore } from '../lib/api';
import { EventsPage } from '../pages/events/EventsPage';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const del = vi.mocked(api.delete);

const DAY = 86_400_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();

const open: EventView = {
  id: 'e1',
  title: 'Hackathon 2026',
  description: '24-hour hackathon in the ISE block.',
  startDate: iso(-DAY),
  endDate: iso(2 * DAY),
  status: 'open',
  registrationCount: 4,
  registered: false,
  sponsorName: null,
  happensAt: null,
  venue: null,
};
const upcoming: EventView = {
  ...open,
  id: 'e2',
  title: 'Placement talk',
  startDate: iso(3 * DAY),
  endDate: iso(5 * DAY),
  status: 'upcoming',
  registrationCount: 0,
};
const closed: EventView = {
  ...open,
  id: 'e3',
  title: 'Freshers day',
  startDate: iso(-10 * DAY),
  endDate: iso(-5 * DAY),
  status: 'closed',
  registered: true,
};

function me(extra: Partial<MeUser> = {}): MeUser {
  return {
    id: 'u1',
    displayName: 'arnav',
    role: 'student',
    status: 'active',
    restrictedUntil: null,
    timeoutUntil: null,
    ...extra,
  };
}

function renderPage(user = me(), events = [open, upcoming, closed]) {
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user } };
    if (url === '/events') return { data: { items: events } };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
  tokenStore.set('jwt');
  render(
    <AuthProvider>
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

const section = (name: string) =>
  screen.getByRole('heading', { name }).closest('section') as HTMLElement;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  del.mockReset();
});

describe('EventsPage', () => {
  it('groups events by registration status', async () => {
    renderPage();
    await screen.findByText('Hackathon 2026');
    expect(within(section('Registration open')).getByText('Hackathon 2026')).toBeInTheDocument();
    expect(within(section('Coming up')).getByText('Placement talk')).toBeInTheDocument();
    expect(within(section('Past')).getByText('Freshers day')).toBeInTheDocument();
    // Only open events can be registered for; a past registration is still shown.
    expect(screen.getAllByRole('button', { name: /^Register for/ })).toHaveLength(1);
    expect(within(section('Past')).getByText('You registered')).toBeInTheDocument();
  });

  it('marks a sponsored event with its sponsor', async () => {
    renderPage(me(), [{ ...open, sponsorName: 'IEEE BIT' }, upcoming]);
    await screen.findByText('Hackathon 2026');
    expect(screen.getByText('Sponsored by IEEE BIT')).toBeInTheDocument();
    expect(screen.getAllByText(/^Sponsored by/)).toHaveLength(1);
  });

  it('registers with one click and can cancel', async () => {
    renderPage();
    const user = userEvent.setup();
    post.mockResolvedValue({ data: { ...open, registered: true, registrationCount: 5 } });
    await user.click(await screen.findByRole('button', { name: 'Register for Hackathon 2026' }));
    expect(post).toHaveBeenCalledWith('/events/e1/register');
    expect(screen.getByText('5 registered')).toBeInTheDocument();

    del.mockResolvedValue({ data: { ...open, registered: false, registrationCount: 4 } });
    await user.click(
      screen.getByRole('button', { name: 'Cancel registration for Hackathon 2026' }),
    );
    expect(del).toHaveBeenCalledWith('/events/e1/register');
    expect(screen.getByRole('button', { name: 'Register for Hackathon 2026' })).toBeInTheDocument();
  });

  it("shows the server's message when registration has just closed", async () => {
    renderPage();
    post.mockImplementation(async () => {
      throw new ApiRequestError(409, 'REGISTRATION_CLOSED', 'Registration has closed');
    });
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Register for Hackathon 2026' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration has closed');
  });

  it('disables registering while restricted', async () => {
    renderPage(me({ restrictedUntil: iso(DAY) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('restricted from posting');
    expect(
      await screen.findByRole('button', { name: 'Register for Hackathon 2026' }),
    ).toBeDisabled();
  });

  it('opens and closes registration on its own while the page stays open', async () => {
    const soon: EventView = {
      ...upcoming,
      id: 'e4',
      title: 'Opens in a moment',
      startDate: iso(1500),
      endDate: iso(DAY),
    };
    const ending: EventView = {
      ...open,
      id: 'e5',
      title: 'Closes in a moment',
      endDate: iso(1500),
    };
    renderPage(me(), [ending, soon]);
    await screen.findByText('Opens in a moment');
    expect(within(section('Coming up')).getByText('Opens in a moment')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register for Closes in a moment' })).toBeEnabled();

    // No reload: the page notices both boundaries pass.
    expect(
      await screen.findByRole(
        'button',
        { name: 'Register for Opens in a moment' },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(within(section('Registration open')).getByText('Opens in a moment')).toBeInTheDocument();
    expect(within(section('Past')).getByText('Closes in a moment')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Register for Closes in a moment' })).toBeNull();
  });

  it('moves an event to Past when the server says registration has closed', async () => {
    renderPage();
    post.mockImplementation(async () => {
      throw new ApiRequestError(409, 'REGISTRATION_CLOSED', 'Registration has closed', {
        status: 'closed',
      });
    });
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Register for Hackathon 2026' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration has closed');
    expect(within(section('Past')).getByText('Hackathon 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Register for Hackathon 2026' })).toBeNull();
  });

  it('says when nothing is open', async () => {
    renderPage(me(), [closed]);
    expect(await screen.findByText('No events are taking registrations now.')).toBeInTheDocument();
  });
});
