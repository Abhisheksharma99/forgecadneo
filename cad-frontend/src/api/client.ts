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

/**
 * Safely parse a response as JSON. If the response is HTML (e.g. nginx 504
 * timeout page), returns a structured error instead of crashing on JSON.parse.
 */
export async function safeResponseJson(response: Response): Promise<any> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    // HTML error page from nginx (504 Gateway Timeout, 502 Bad Gateway, etc.)
    if (text.includes('<!DOCTYPE') || text.includes('<html')) {
      if (response.status === 504 || response.status === 0) {
        return { detail: 'Request timed out. The AI model is taking too long — please try a simpler prompt or a faster model.' };
      }
      if (response.status === 502) {
        return { detail: 'Server is temporarily unavailable. Please try again in a moment.' };
      }
      return { detail: `Server error (${response.status}). Please try again.` };
    }
    return { detail: text || `Request failed (${response.status})` };
  }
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
 * - On AbortError (timeout): returns a synthetic 504 response
 */
export async function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const opts: RequestInit = {
    ...init,
    credentials: 'include',
  };

  let response: Response;
  try {
    response = await fetch(input, opts);
  } catch (err: any) {
    // Convert AbortError (from timeout AbortControllers) into a synthetic 504
    if (err.name === 'AbortError') {
      return new Response(
        JSON.stringify({ detail: 'Request timed out. The AI model is taking too long — please try again or use a simpler prompt.' }),
        { status: 504, headers: { 'Content-Type': 'application/json' } },
      );
    }
    // Network errors (offline, DNS failure, backend down). Note: Response
    // only accepts status 200-599, so status 0 would throw a RangeError here.
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    return new Response(
      JSON.stringify({
        detail: offline
          ? 'You appear to be offline. Please check your internet connection and try again.'
          : 'Cannot reach the server — please check your connection and try again.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }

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
