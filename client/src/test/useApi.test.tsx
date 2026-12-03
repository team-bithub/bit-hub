import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApi } from '../lib/useApi';

function Probe({ load, refreshMs }: { load: () => Promise<string>; refreshMs?: number }) {
  const { data, error, loading } = useApi(load, [], { refreshMs });
  return (
    <p>
      {loading ? 'loading' : 'idle'}|{data ?? '-'}|{error ? 'error' : 'ok'}
    </p>
  );
}

let visibility: DocumentVisibilityState = 'visible';
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
});

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useApi background refresh', () => {
  it('picks up new data on its own, without a spinner', async () => {
    let n = 0;
    const load = vi.fn(async () => `v${++n}`);
    render(<Probe load={load} refreshMs={10_000} />);
    expect(await screen.findByText('idle|v1|ok')).toBeInTheDocument();

    await tick(10_000);
    expect(screen.getByText('idle|v2|ok')).toBeInTheDocument();
    await tick(10_000);
    expect(screen.getByText('idle|v3|ok')).toBeInTheDocument();
  });

  it('keeps the last good data when a refresh fails', async () => {
    const load = vi.fn().mockResolvedValueOnce('v1').mockRejectedValueOnce(new Error('offline'));
    render(<Probe load={load} refreshMs={10_000} />);
    await screen.findByText('idle|v1|ok');
    await tick(10_000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText('idle|v1|ok')).toBeInTheDocument();
  });

  it('pauses while the tab is hidden and catches up as soon as it is shown', async () => {
    let n = 0;
    const load = vi.fn(async () => `v${++n}`);
    render(<Probe load={load} refreshMs={10_000} />);
    await screen.findByText('idle|v1|ok');

    visibility = 'hidden';
    await tick(60_000);
    expect(load).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('idle|v2|ok')).toBeInTheDocument();
  });

  it('does nothing extra without refreshMs', async () => {
    const load = vi.fn(async () => 'v1');
    render(<Probe load={load} />);
    await screen.findByText('idle|v1|ok');
    await tick(120_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stops when the page is left', async () => {
    const load = vi.fn(async () => 'v');
    const { unmount } = render(<Probe load={load} refreshMs={10_000} />);
    await screen.findByText('idle|v|ok');
    unmount();
    await tick(60_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
