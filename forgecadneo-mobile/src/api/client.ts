/**
 * Centralized API client.
 *
 * Mirrors cad-frontend/src/api/client.ts (authFetch) for a native client:
 * - The access token is sent as `Authorization: Bearer` (the backend's
 *   get_current_user accepts the header when no cookie is present).
 * - On 401 the refresh token (kept in expo-secure-store) is POSTed to
 *   /api/auth/refresh in the body, tokens are rotated, and the request is
 *   retried once. If that fails the session is cleared and `auth:expired`
 *   fires so the app can return to the login screen.
 * - Cookies are deliberately disabled: the backend prefers a cookie over the
 *   header, so a stale access-token cookie in the native cookie jar would
 *   shadow a freshly refreshed bearer token.
 */
import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import type { TokenResponse } from '../types/api';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

// A release build pointed at localhost can never reach the backend from a real
// device. Fail loudly at startup rather than shipping an app that only shows
// network errors. Set EXPO_PUBLIC_API_URL in the eas.json build profile.
if (!__DEV__ && /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)\b/.test(API_BASE_URL)) {
  throw new Error(
    `EXPO_PUBLIC_API_URL is "${API_BASE_URL}" in a release build. ` +
      'Set it to the public backend URL in the eas.json build profile.',
  );
}

const ACCESS_TOKEN_KEY = 'forgecad_access_token';
const REFRESH_TOKEN_KEY = 'forgecad_refresh_token';

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

let accessToken: string | null = null;
let refreshToken: string | null = null;

/** Load persisted tokens into memory (call once on app start). */
export async function loadTokens(): Promise<boolean> {
  try {
    [accessToken, refreshToken] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
    ]);
  } catch {
    accessToken = null;
    refreshToken = null;
  }
  return refreshToken !== null;
}

export async function setTokens(tokens: Pick<TokenResponse, 'access_token' | 'refresh_token'>): Promise<void> {
  accessToken = tokens.access_token;
  refreshToken = tokens.refresh_token;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.access_token),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refresh_token),
  ]);
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

// ---------------------------------------------------------------------------
// Auth-expired notifications
// ---------------------------------------------------------------------------

const expiredListeners = new Set<() => void>();

export function onAuthExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Refresh
// ---------------------------------------------------------------------------

let refreshPromise: Promise<string | null> | null = null;

/** Rotate tokens via /api/auth/refresh. Deduplicates concurrent calls. */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    if (!refreshToken) return null;
    try {
      const response = await axios.post<TokenResponse>(
        `${API_BASE_URL}/api/auth/refresh`,
        { refresh_token: refreshToken },
        { timeout: 15000, withCredentials: false },
      );
      await setTokens(response.data);
      return response.data.access_token;
    } catch {
      await clearTokens();
      expiredListeners.forEach((listener) => listener());
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ---------------------------------------------------------------------------
// Axios instance
// ---------------------------------------------------------------------------

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

const NO_REFRESH_PATHS = ['/api/auth/login', '/api/auth/refresh', '/api/auth/register'];

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  withCredentials: false,
});

apiClient.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers = AxiosHeaders.from(config.headers);
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined;
    const url = original?.url ?? '';
    const skip = NO_REFRESH_PATHS.some((path) => url.includes(path));

    if (error.response?.status === 401 && original && !original._retry && !skip && refreshToken) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.set('Authorization', `Bearer ${newToken}`);
        return apiClient.request(original);
      }
    }

    return Promise.reject(error);
  },
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Turn a FastAPI error (string / validation array / structured object) into a message. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  if (error.code === 'ECONNABORTED') {
    return 'Request timed out. Please try again.';
  }
  if (!error.response) {
    return 'Cannot reach the server. Check your connection and EXPO_PUBLIC_API_URL.';
  }

  const data: unknown = error.response.data;
  const detail = typeof data === 'object' && data !== null && 'detail' in data ? (data as { detail: unknown }).detail : undefined;

  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item: unknown) => (typeof item === 'object' && item !== null && 'msg' in item ? String((item as { msg: unknown }).msg) : String(item)))
      .join(', ');
  }
  if (typeof detail === 'object' && detail !== null) {
    const structured = detail as { message?: string; msg?: string };
    return structured.message ?? structured.msg ?? fallback;
  }
  return fallback;
}

export function isApiStatus(error: unknown, status: number): boolean {
  return axios.isAxiosError(error) && error.response?.status === status;
}
