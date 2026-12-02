import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, LoginInput, MeUser } from '@bithub/shared';
import { api, SESSION_EXPIRED_EVENT, tokenStore } from '../lib/api';

interface AuthState {
  /** The signed-in user, or null. */
  user: MeUser | null;
  /** True until the stored token has been checked on first load. */
  loading: boolean;
  login: (input: LoginInput) => Promise<MeUser>;
  logout: () => void;
  /** Reload the user (e.g. to pick up a new timeout or role). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      return;
    }
    try {
      const res = await api.get<{ user: MeUser }>('/auth/me');
      setUser(res.data.user);
    } catch {
      // A 401 already cleared the token in the API client; anything else leaves the user signed out.
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
    const onExpired = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [refresh]);

  const login = useCallback(async (input: LoginInput) => {
    const res = await api.post<AuthResponse>('/auth/login', input);
    tokenStore.set(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, refresh }),
    [user, loading, login, logout, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
