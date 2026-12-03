import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventStats, EventView, SponsorView } from '@bithub/shared';
import { api, ApiRequestError } from '../lib/api';
import { EventsTab, toLocalInput } from '../pages/admin/EventsTab';
import { SponsorTab } from '../pages/admin/SponsorTab';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const put = vi.mocked(api.put);
const del = vi.mocked(api.delete);

const DAY = 86_400_000;
const event: EventView = {
  id: 'e1',
  title: 'Hackathon 2026',
  description: '24-hour hackathon in the ISE block.',
  startDate: new Date(Date.now() - DAY).toISOString(),
  endDate: new Date(Date.now() + DAY).toISOString(),
  status: 'open',
  registrationCount: 2,
  registered: false,
  sponsorName: null,
  happensAt: null,
  venue: null,
};
const stats: EventStats = {
  eventId: 'e1',
  title: event.title,
  status: 'open',
  total: 2,
  byRole: { student: 1, teacher: 0, alumni: 1, admin: 0 },
  byDay: [{ date: '2026-12-01', count: 2 }],
  recent: [
    {
      user: { id: 'u2', displayName: 'atul_k', role: 'student' },
      registeredAt: new Date().toISOString(),
    },
  ],
};

function mockGet(routes: Record<string, unknown>) {
  get.mockImplementation(async (url: string) => {
    if (url in routes) return { data: routes[url] };
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
}

const setDate = (label: string, d: Date) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: toLocalInput(d) } });

const renderIn = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  for (const m of [get, post, put, del]) m.mockReset();
});

describe('Admin › Events', () => {
  it('creates an event with the registration window as ISO dates', async () => {
    mockGet({ '/events': { items: [] } });
    post.mockResolvedValue({ data: event });
    renderIn(<EventsTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'New event' }));
    await user.type(screen.getByLabelText('Title'), 'Hackathon 2026');
    await user.type(screen.getByLabelText('Description'), '24-hour hackathon in the ISE block.');
    const opens = new Date(2030, 0, 10, 9, 0);
    const closes = new Date(2030, 0, 12, 18, 0);
    // Date inputs are set directly: typing into them is slow and adds nothing.
    setDate('Registration opens', opens);
    setDate('Registration closes', closes);
    const happens = new Date(2030, 0, 13, 10, 0);
    setDate('Event date and time', happens);
    await user.type(screen.getByLabelText('Venue'), 'ISE seminar hall');
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(post).toHaveBeenCalledWith('/events', {
      title: 'Hackathon 2026',
      description: '24-hour hackathon in the ISE block.',
      startDate: opens.toISOString(),
      endDate: closes.toISOString(),
      happensAt: happens.toISOString(),
      venue: 'ISE seminar hall',
      sponsorName: null,
    });
    expect(await screen.findByText('Event created.')).toBeInTheDocument();
  });

  it('refuses a window that closes before it opens', async () => {
    mockGet({ '/events': { items: [] } });
    renderIn(<EventsTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'New event' }));
    await user.type(screen.getByLabelText('Title'), 'Hackathon');
    await user.type(screen.getByLabelText('Description'), 'Long enough description.');
    setDate('Registration closes', new Date(2000, 0, 1, 10, 0));
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText('Registration must close after it opens')).toBeInTheDocument();
  });

  it('edits an event, including its date and venue', async () => {
    mockGet({ '/events': { items: [{ ...event, venue: 'Old hall', happensAt: event.endDate }] } });
    put.mockResolvedValue({ data: { ...event, title: 'Hackathon 2026 (moved)' } });
    renderIn(<EventsTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Title')).toHaveValue(event.title);
    const venue = screen.getByLabelText('Venue');
    expect(venue).toHaveValue('Old hall');
    await user.clear(venue);
    await user.type(venue, 'Main auditorium');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(put).toHaveBeenCalledWith(
      `/admin/events/${event.id}`,
      expect.objectContaining({ venue: 'Main auditorium', title: event.title }),
    );
    expect(put.mock.calls[0]![1]).not.toHaveProperty('sponsorName');
    expect(await screen.findByText('Saved “Hackathon 2026 (moved)”.')).toBeInTheDocument();
  });

  it('shows live stats for an event', async () => {
    mockGet({ '/events': { items: [event] }, '/admin/events/e1/stats': stats });
    renderIn(<EventsTab />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Stats' }));
    expect(await screen.findByText('atul_k')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/admin/events/e1/stats');
    expect(screen.getByText('registered')).toBeInTheDocument();
    expect(screen.queryByText('No one has registered yet.')).toBeNull();
  });

  it('updates the row count from the latest stats', async () => {
    mockGet({
      '/events': { items: [{ ...event, registrationCount: 0 }] },
      '/admin/events/e1/stats': stats,
    });
    renderIn(<EventsTab />);
    expect(await screen.findByText(/0 registered/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stats' }));
    expect(await screen.findByText(/· 2 registered/)).toBeInTheDocument();
  });

  it('words the delete confirmation for one registration', async () => {
    mockGet({ '/events': { items: [{ ...event, registrationCount: 1 }] } });
    renderIn(<EventsTab />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Delete Hackathon 2026' }));
    expect(
      screen.getByRole('button', { name: 'Delete event and 1 registration' }),
    ).toBeInTheDocument();
  });

  it('loads older past events page by page, without repeats', async () => {
    const past = (n: number): EventView => ({
      ...event,
      id: `p${n}`,
      title: `Past event ${n}`,
      status: 'closed',
    });
    get.mockImplementation(async (url: string, opts?: { params?: unknown }) => {
      if (url !== '/events') throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
      const page = (opts?.params as { page?: number } | undefined)?.page;
      if (!page) return { data: { items: [event, past(1)], hasMore: true } };
      // Page 2 repeats p1 (an event ended in between) and has one more page after it.
      if (page === 2) return { data: { items: [past(1), past(2)], hasMore: true } };
      return { data: { items: [past(3)], hasMore: false } };
    });
    renderIn(<EventsTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Load older events' }));
    expect(get).toHaveBeenLastCalledWith('/events', { params: { status: 'closed', page: 2 } });
    expect(await screen.findByText('Past event 2')).toBeInTheDocument();
    expect(screen.getAllByText('Past event 1')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Load older events' }));
    expect(get).toHaveBeenLastCalledWith('/events', { params: { status: 'closed', page: 3 } });
    expect(await screen.findByText('Past event 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load older events' })).toBeNull();
  });

  it('offers no Load older button when there are no older events', async () => {
    mockGet({ '/events': { items: [event], hasMore: false } });
    renderIn(<EventsTab />);
    await screen.findByText('Hackathon 2026');
    expect(screen.queryByRole('button', { name: 'Load older events' })).toBeNull();
  });

  it('asks before deleting, then deletes', async () => {
    mockGet({ '/events': { items: [event] } });
    del.mockResolvedValue({ data: undefined });
    renderIn(<EventsTab />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete Hackathon 2026' }));
    expect(del).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete event and 2 registrations' }));
    expect(del).toHaveBeenCalledWith('/admin/events/e1');
    expect(await screen.findByText('Deleted “Hackathon 2026”.')).toBeInTheDocument();
  });
});

describe('Admin › Sponsor', () => {
  const saved: SponsorView = {
    text: 'Hackathon by IEEE',
    link: 'https://ieee.org',
    active: true,
    updatedAt: new Date().toISOString(),
  };

  it('previews and saves the strip', async () => {
    mockGet({ '/admin/sponsor': { sponsor: null } });
    put.mockResolvedValue({ data: { sponsor: saved } });
    renderIn(<SponsorTab />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Text'), 'Hackathon by IEEE');
    await user.type(screen.getByLabelText('Link (optional)'), 'https://ieee.org');
    expect(screen.getByRole('link', { name: /Hackathon by IEEE/ })).toHaveAttribute(
      'href',
      'https://ieee.org',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(put).toHaveBeenCalledWith('/admin/sponsor', {
      text: 'Hackathon by IEEE',
      link: 'https://ieee.org',
      active: true,
    });
    expect(await screen.findByText(/The strip is showing/)).toBeInTheDocument();
  });

  it('rejects a link that is not http(s)', async () => {
    mockGet({ '/admin/sponsor': { sponsor: null } });
    renderIn(<SponsorTab />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Text'), 'Click me');
    await user.type(screen.getByLabelText('Link (optional)'), 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(put).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Link (optional)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('previews a link only once it is a valid http(s) URL', async () => {
    mockGet({ '/admin/sponsor': { sponsor: null } });
    renderIn(<SponsorTab />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Text'), 'Click me');
    const link = screen.getByLabelText('Link (optional)');

    for (const typed of ['javascript:alert(1)', 'https://', 'ieee.org']) {
      await user.clear(link);
      await user.type(link, typed);
      // The text still previews, but nothing clickable.
      expect(screen.getByText('Click me')).toBeInTheDocument();
      expect(screen.queryByRole('link'), typed).toBeNull();
    }
    await user.clear(link);
    await user.type(link, 'https://ieee.org');
    expect(screen.getByRole('link', { name: /Click me/ })).toHaveAttribute(
      'href',
      'https://ieee.org',
    );
  });

  it('can switch the strip off, and Save is only enabled after a change', async () => {
    mockGet({ '/admin/sponsor': { sponsor: saved } });
    put.mockResolvedValue({ data: { sponsor: { ...saved, active: false } } });
    renderIn(<SponsorTab />);
    const user = userEvent.setup();
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.click(screen.getByLabelText('Show on the boards'));
    await user.click(save);
    expect(put).toHaveBeenCalledWith('/admin/sponsor', {
      text: 'Hackathon by IEEE',
      link: 'https://ieee.org',
      active: false,
    });
    expect(await screen.findByText(/The strip is hidden/)).toBeInTheDocument();
  });
});
