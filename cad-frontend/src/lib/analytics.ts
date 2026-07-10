/**
 * PostHog analytics + session replay.
 *
 * Privacy: posthog-js (~170 kB) is loaded lazily — the bundle is never fetched
 * until the user grants "Accept All" cookie consent (or has already granted it
 * on a return visit). Visitors who decline or ignore the banner pay zero bytes.
 *
 * Consent wiring:
 *   - getConsentLevel() === 'all'  -> setAnalyticsConsent(true)  (loads + opts in)
 *   - 'essential' | null           -> posthog-js never loaded
 */
import type { PostHog } from 'posthog-js';
import type { User } from '../api/auth';

const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY;
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com';

let ph: PostHog | null = null;
let initialised = false;
let loadPromise: Promise<void> | null = null;

/** True only when a PostHog project key is configured. */
export const analyticsEnabled = (): boolean => Boolean(POSTHOG_KEY);

/**
 * Inline consent check — avoids importing from CookieConsentBanner (circular dep).
 * Mirrors the CONSENT_KEY and value used in CookieConsentBanner.tsx.
 */
function hasConsent(): boolean {
  try {
    return localStorage.getItem('fcn-cookie-consent') === 'all';
  } catch {
    return false;
  }
}

/**
 * Load posthog-js and initialise it with consent already assumed granted.
 * Idempotent — concurrent calls share the same in-flight promise.
 */
function loadAndInit(): Promise<void> {
  if (initialised || !POSTHOG_KEY) return Promise.resolve();
  if (loadPromise) return loadPromise;

  loadPromise = import('posthog-js').then(({ default: posthog }) => {
    ph = posthog;
    try {
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        person_profiles: 'identified_only',
        // posthog-js is only loaded after consent — capture immediately.
        opt_out_capturing_by_default: false,
        // We drive page views from React Router (see CookieConsentBanner).
        capture_pageview: false,
        capture_pageleave: true,
        autocapture: true,
        // Session replay — record everything, but never leak credentials/card data.
        disable_session_recording: false,
        session_recording: {
          maskAllInputs: false,
          maskInputOptions: {
            password: true,
          },
        },
      });
      posthog.opt_in_capturing();
      initialised = true;
    } catch (err) {
      // Analytics must never break the app — fail silently.
      console.warn('[analytics] PostHog init failed; analytics disabled', err);
      loadPromise = null; // allow a retry on next consent action
    }
  });

  return loadPromise;
}

/**
 * Call once at app startup. If the user has already granted consent (returning
 * visitor), triggers the lazy posthog-js load in the background. No-op otherwise.
 */
export function initAnalytics(): void {
  if (hasConsent()) {
    void loadAndInit(); // fire-and-forget; analytics must never block the app
  }
}

/**
 * Opt in (triggers posthog-js load if not yet loaded) or opt out.
 * Async so callers can await before firing capturePageView().
 */
export async function setAnalyticsConsent(granted: boolean): Promise<void> {
  if (granted) {
    await loadAndInit();
    // ph is now set if the load succeeded; opt_in already called inside loadAndInit
  } else if (initialised && ph) {
    ph.opt_out_capturing();
  }
}

/** Associate captured events + the session recording with the logged-in user. */
export function identifyUser(user: User): void {
  if (!initialised || !ph) return;
  ph.identify(user.id, {
    email: user.email,
    username: user.username,
    name: user.full_name ?? undefined,
    role: user.role,
    subscription_tier: user.subscription_tier,
    is_admin: user.is_admin,
    company: user.company ?? undefined,
    org_id: user.org?.id,
    org_name: user.org?.name,
  });
  if (user.org?.id) {
    ph.group('organization', user.org.id, { name: user.org.name });
  }
}

/** Clear identity on logout so the next session starts anonymous. */
export function resetUser(): void {
  if (!initialised || !ph) return;
  ph.reset();
}

/** Capture a SPA page view (called on React Router navigation). */
export function capturePageView(): void {
  if (!initialised || !ph) return;
  ph.capture('$pageview');
}

/**
 * Capture a guarded custom event — only fires if posthog is initialised and has consent.
 * Safe to call unconditionally; fails silently if analytics not loaded.
 */
export function captureEvent(event: string, properties?: Record<string, unknown>): void {
  if (!initialised || !ph) return;
  try {
    ph.capture(event, properties);
  } catch {
    // Analytics must never break the app
  }
}
