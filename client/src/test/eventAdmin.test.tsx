import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventAttendee, EventView } from '@bithub/shared';
import { api, ApiRequestError } from '../lib/api';
import { AttendeesPanel, SponsorEditor, attendeesCsv } from '../pages/admin/eventParts';

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  };
});
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const put = vi.mocked(api.put);
const del = vi.mocked(api.delete);

const event: EventView = {
  id: 'e1',
  title: 'Hackathon 2026',
  description: '24-hour hackathon in the ISE block.',
  startDate: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  endDate: new Date(Date.now() - 86_400_000).toISOString(),
  status: 'closed',
  registrationCount: 1,
  registered: false,
  sponsorName: null,
  happensAt: null,
  venue: null,
};
const riya: EventAttendee = {
  user: { id: 'u2', displayName: 'riya_s', role: 'student' },
  realName: 'Riya Sharma',
  email: '1bi24is904@bit-bangalore.edu.in',
  registeredAt: new Date().toISOString(),
  addedByAdmin: false,
};

function mockGet(attendees: EventAttendee[], members: { id: string; displayName: string }[] = []) {
  get.mockImplementation(async (url: string) => {
    if (url === '/admin/events/e1/attendees') return { data: { items: attendees } };
    if (url === '/admin/users') {
      return {
        data: {
          items: members.map((m) => ({ ...m, role: 'student', status: 'active' })),
          total: members.length,
          page: 1,
          limit: 6,
        },
      };
    }
    throw new ApiRequestError(404, 'NOT_FOUND', 'Not found');
  });
}

beforeEach(() => {
  for (const f of [get, post, put, del]) f.mockReset();
});

const show = (ui: React.ReactNode) => {
  render(<MemoryRouter>{ui}</MemoryRouter>);
  return userEvent.setup();
};

describe('Admin › Events › Attendees', () => {
  it('lists each attendee with their account name and college e-mail', async () => {
    mockGet([riya]);
    const onCount = vi.fn();
    show(<AttendeesPanel event={event} onCount={onCount} />);
    expect(await screen.findByText('Riya Sharma')).toBeInTheDocument();
    expect(screen.getByText('1bi24is904@bit-bangalore.edu.in')).toBeInTheDocument();
    await waitFor(() => expect(onCount).toHaveBeenCalledWith(1));
  });

  it('unregisters someone even though registration has closed', async () => {
    mockGet([riya]);
    const user = show(<AttendeesPanel event={event} onCount={() => {}} />);
    del.mockResolvedValue({ data: undefined });
    await user.click(await screen.findByRole('button', { name: 'Unregister Riya Sharma' }));
    expect(del).toHaveBeenCalledWith('/admin/events/e1/attendees/u2');
    expect(await screen.findByText('Riya Sharma was unregistered.')).toBeInTheDocument();
  });

  it('finds a member by display name and registers them', async () => {
    mockGet(
      [riya],
      [
        { id: 'u2', displayName: 'riya_s' },
        { id: 'u5', displayName: 'rahul_k' },
      ],
    );
    const user = show(<AttendeesPanel event={event} onCount={() => {}} />);
    await user.type(await screen.findByLabelText('Register a member'), 'r');
    expect(await screen.findByText('rahul_k')).toBeInTheDocument();
    expect(screen.getByText('Already registered')).toBeInTheDocument(); // riya_s
    post.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Register rahul_k' }));
    expect(post).toHaveBeenCalledWith('/admin/events/e1/attendees', { userId: 'u5' });
    expect(await screen.findByText('rahul_k is registered.')).toBeInTheDocument();
  });

  it('builds a CSV that spreadsheets open safely', () => {
    const csv = attendeesCsv([
      { ...riya, realName: 'Riya "R" Sharma' },
      { ...riya, realName: '=HYPERLINK("x")', addedByAdmin: true },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      '"Name","College e-mail","Display name","Role","Registered at","Added by admin"',
    );
    expect(lines[1]).toContain('"Riya ""R"" Sharma","1bi24is904@bit-bangalore.edu.in"');
    expect(lines[2]).toMatch(/^"'=HYPERLINK/); // a formula is kept as text
    expect(lines[2]).toMatch(/"yes"$/);
  });
});

describe('Admin › Events › Sponsor', () => {
  it('saves a sponsor name', async () => {
    const onSaved = vi.fn();
    const user = show(
      <SponsorEditor event={{ ...event, status: 'open' }} onSaved={onSaved} onCancel={() => {}} />,
    );
    await user.type(screen.getByLabelText('Sponsored by'), 'IEEE BIT');
    put.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Save sponsor' }));
    expect(put).toHaveBeenCalledWith('/admin/events/e1/sponsor', { sponsorName: 'IEEE BIT' });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("shows the server's reason when both sponsor slots are taken", async () => {
    const user = show(
      <SponsorEditor event={{ ...event, status: 'open' }} onSaved={() => {}} onCancel={() => {}} />,
    );
    await user.type(screen.getByLabelText('Sponsored by'), 'ACM');
    put.mockRejectedValue(
      new ApiRequestError(409, 'CONFLICT', '2 events are already sponsored. Remove one first.'),
    );
    await user.click(screen.getByRole('button', { name: 'Save sponsor' }));
    expect(await screen.findByText(/2 events are already sponsored/)).toBeInTheDocument();
  });

  it('removes a sponsor', async () => {
    const user = show(
      <SponsorEditor
        event={{ ...event, status: 'open', sponsorName: 'IEEE BIT' }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    put.mockResolvedValue({ data: {} });
    await user.click(screen.getByRole('button', { name: 'Remove sponsor' }));
    expect(put).toHaveBeenCalledWith('/admin/events/e1/sponsor', { sponsorName: null });
  });
});
