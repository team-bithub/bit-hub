import { useCallback, useEffect, useRef, useState } from 'react';

interface ApiState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Load again (e.g. after an action changed the data). */
  reload: () => Promise<void>;
}

/**
 * Runs `load` on mount and whenever `deps` change. Ignores responses that arrive after a newer
 * request started, so fast filter changes cannot show stale results.
 */
export function useApi<T>(load: () => Promise<T>, deps: readonly unknown[]): ApiState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  // `load` is re-created every render; `deps` decide when it really changed.
  const run = useCallback(load, deps);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    setError(undefined);
    try {
      const result = await run();
      if (id === latest.current) setData(result);
    } catch (err) {
      if (id === latest.current) setError(err);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [run]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}
