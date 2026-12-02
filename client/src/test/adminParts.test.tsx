import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AiScore, StatusBadge } from '../pages/admin/parts';

// Caution must never share a colour with "safe" or with the brand accent (green), or a
// suspicious ID card would look fine in the approval queue.
const toneOf = (el: HTMLElement) =>
  el.className.split(' ').find((c) => /^text-(emerald|orange|red|accent)-/.test(c));

describe('admin colour semantics', () => {
  it('gives each AI score band a distinct colour, with caution in orange', () => {
    const { container } = render(
      <>
        <AiScore score={12} />
        <AiScore score={70} />
        <AiScore score={85} />
        <AiScore score={null} />
      </>,
    );
    const [genuine, careful, likelyEdited, unavailable] = [
      ...container.querySelectorAll('span'),
    ] as HTMLElement[];

    expect(toneOf(genuine!)).toBe('text-emerald-700');
    expect(toneOf(careful!)).toBe('text-orange-700');
    expect(toneOf(likelyEdited!)).toBe('text-red-700');
    expect(toneOf(unavailable!)).toBe('text-orange-700');
    expect(screen.getByText(/Check carefully/)).toBeInTheDocument();
  });

  it('does not show a pending account in the brand green', () => {
    render(<StatusBadge status="pending" />);
    const badge = screen.getByText('pending');
    expect(badge.className).toContain('text-orange-700');
    expect(badge.className).not.toMatch(/accent-|emerald-/);
  });
});
