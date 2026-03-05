/**
 * Centralized API client with automatic token refresh
 *
 * All API modules should use `authFetch` instead of raw `fetch` for
 * authenticated requests. On 401 responses it silently refreshes the
 * access token via the HTTP-only refresh cookie and retries once.
 */

export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

/**
 * Safely extract an error message string from a FastAPI error response.
 * Handles: plain strings, validation error arrays, and structured error objects.
 */
export function extractErrorMessage(error: any, fallback: string): string {
  const detail = error?.detail;
  if (!detail) return fallback;

  // FastAPI validation errors: detail is an array of { msg, loc, type }
  if (Array.isArray(detail)) {
    const messages = detail.map((err: any) => err.msg || String(err));
    return messages.join(', ');
  }

  // Structured error object: { message, code, ... }
  if (typeof detail === 'object') {
    return detail.message || detail.msg || fallback;
  }

  // Plain string
  return String(detail);
}

/** Track in-flight refresh so concurrent 401s don't trigger multiple refreshes */
let refreshPromise: Promise<boolean> | null = null;

async function attemptRefresh(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Authenticated fetch wrapper.
 *
 * - Always sends cookies (`credentials: 'include'`)
 * - On 401: silently refresh token and retry the request ONCE
 * - On 402: dispatch `credits-exhausted` event
 * - On failure after retry: dispatch `auth-expired` event (triggers logout)
 */
export async function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const opts: RequestInit = {
    ...init,
    credentials: 'include',
  };

  let response = await fetch(input, opts);

  if (response.status === 401) {
    // Deduplicate concurrent refreshes
    if (!refreshPromise) {
      refreshPromise = attemptRefresh().finally(() => {
        refreshPromise = null;
      });
    }

    const refreshed = await refreshPromise;

    if (refreshed) {
      // Retry the original request with fresh token
      response = await fetch(input, opts);
    }

    // If still 401 after refresh, session is truly expired
    if (response.status === 401) {
      window.dispatchEvent(new Event('auth-expired'));
    }
  }

  if (response.status === 402) {
    window.dispatchEvent(new Event('credits-exhausted'));
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after');
    const seconds = retryAfter ? parseInt(retryAfter, 10) : 60;
    window.dispatchEvent(new CustomEvent('rate-limited', { detail: { retryAfter: seconds } }));
  }

  return response;
}
