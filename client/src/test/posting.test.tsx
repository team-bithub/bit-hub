import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MeUser } from '@bithub/shared';
import { usePostingBlock } from '../lib/posting';

const DAY = 86_400_000;

function user(extra: Partial<MeUser>): MeUser {
  return {
    id: 'u1',
    displayName: 'x',
    role: 'student',
    status: 'active',
    restrictedUntil: null,
    timeoutUntil: null,
    ...extra,
  };
}

describe('usePostingBlock', () => {
  afterEach(() => vi.useRealTimers());

  it('clears a 1-minute timeout by itself', () => {
    vi.useFakeTimers();
    // Computed once: the hook callback re-runs on every render.
    const me = user({ timeoutUntil: new Date(Date.now() + 60_000).toISOString() });
    const { result } = renderHook(() => usePostingBlock(me));
    expect(result.current).toMatch(/short timeout/);
    act(() => vi.advanceTimersByTime(61_000));
    expect(result.current).toBeNull();
  });

  it('clears a multi-day restriction by itself (the timer re-arms after each daily check)', () => {
    vi.useFakeTimers();
    const me = user({ restrictedUntil: new Date(Date.now() + 3 * DAY).toISOString() });
    const { result } = renderHook(() => usePostingBlock(me));
    expect(result.current).toMatch(/restricted/);
    act(() => vi.advanceTimersByTime(DAY));
    expect(result.current).toMatch(/restricted/);
    act(() => vi.advanceTimersByTime(DAY));
    act(() => vi.advanceTimersByTime(DAY + 1_000));
    expect(result.current).toBeNull();
  });
});
