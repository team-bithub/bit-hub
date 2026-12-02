import axios, { AxiosError } from 'axios';
import type { ApiError, ApiErrorCode } from '@bithub/shared';

const TOKEN_KEY = 'bithub.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Fired when the server rejects our token, so the auth context can sign the user out. */
export const SESSION_EXPIRED_EVENT = 'bithub:session-expired';

/** Every failed request becomes one of these, with the server's error code and message. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | 'NETWORK',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }

  /** Per-field messages from a 400 VALIDATION_ERROR, keyed by field name. */
  fieldErrors(): Record<string, string> {
    if (this.code !== 'VALIDATION_ERROR' || !Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const d of this.details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
    }
    return out;
  }
}

/**
 * Shared Axios instance for the BIT HUB API. Requests go to /api (proxied to the server in
 * development) with the signed-in user's token attached.
 */
export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: AxiosError<ApiError>) => {
    const status = err.response?.status ?? 0;
    const body = err.response?.data?.error;
    if (status === 401 && tokenStore.get()) {
      tokenStore.clear();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    if (status === 0) {
      return Promise.reject(
        new ApiRequestError(0, 'NETWORK', 'Could not reach BIT HUB. Check your connection.'),
      );
    }
    if (!body) {
      // A response without our JSON error body (e.g. a blob request that failed).
      const code: ApiErrorCode =
        status === 404
          ? 'NOT_FOUND'
          : status === 403
            ? 'FORBIDDEN'
            : status === 401
              ? 'UNAUTHENTICATED'
              : 'INTERNAL';
      return Promise.reject(new ApiRequestError(status, code, `Request failed (${status})`));
    }
    return Promise.reject(new ApiRequestError(status, body.code, body.message, body.details));
  },
);

/** A readable message for any error thrown by an API call. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) return err.message;
  return 'Something went wrong. Please try again.';
}
