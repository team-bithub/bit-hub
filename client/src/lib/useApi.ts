import { useCallback, useEffect, useRef, useState } from 'react';

interface ApiState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Load again (e.g. after an action changed the data). */
  reload: () => Promise<void>;
}

interface ApiOptions {
  /**
   * Fetch again in the background every this many milliseconds, so other people's changes show
   * up without a reload. Background fetches show no spinner and keep what is on screen if they
   * fail. They pause while the tab is hidden and run at once when it is shown again.
   */
  refreshMs?: number;
}

/**
 * Runs `load` on mount and whenever `deps` change. Ignores responses that arrive after a newer
 * request started, so fast filter changes cannot show stale results.
 */
export function useApi<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
  { refreshMs }: ApiOptions = {},
): ApiState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const inFlight = useRef(false);

  // `load` is re-created every render; `deps` decide when it really changed.
  const run = useCallback(load, deps);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    setError(undefined);
    inFlight.current = true;
    try {
      const result = await run();
      if (id === latest.current) setData(result);
    } catch (err) {
      if (id === latest.current) setError(err);
    } finally {
      if (id === latest.current) {
        setLoading(false);
        inFlight.current = false;
      }
    }
  }, [run]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!refreshMs) return;
    const quietly = async () => {
      if (inFlight.current || document.visibilityState !== 'visible') return;
      const id = ++latest.current;
      inFlight.current = true;
      try {
        const result = await run();
        if (id === latest.current) {
          setData(result);
          setError(undefined); // a later success clears an earlier failure
        }
      } catch {
        // Keep showing the last good data; the next round tries again.
      } finally {
        if (id === latest.current) inFlight.current = false;
      }
    };
    const timer = window.setInterval(() => void quietly(), refreshMs);
    const onShow = () => {
      if (document.visibilityState === 'visible') void quietly();
    };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [run, refreshMs]);

  return { data, error, loading, reload };
}

/** How often each kind of page checks for changes. */
export const REFRESH = {
  /** A question and its answers, being read right now. */
  thread: 10_000,
  /** Lists: questions, events, the admin queues. */
  list: 15_000,
  /** Slow-moving admin lists. */
  slow: 30_000,
} as const;
