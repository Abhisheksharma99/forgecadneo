/**
 * CookieConsentBanner — GDPR/CCPA-compliant cookie consent with marketing cookies.
 *
 * Categories:
 * - Essential (always on): consent preference cookie
 * - Analytics: visitor ID, visit count, page views, device info
 * - Marketing: UTM params, referrer tracking, user profiling
 *
 * Consent stored in localStorage. Marketing cookies set/cleared based on choice.
 * Updates page-view tracking on route changes when consent is "all".
 */
import { useState, useEffect, useCallback } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { setAnalyticsConsent, capturePageView } from '../lib/analytics';

// ── Cookie helpers ───────────────────────────────────────────

const CONSENT_KEY = 'fcn-cookie-consent';

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string, days: number) {
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax${secure}`;
}

function deleteCookie(name: string) {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
}

function generateVisitorId(): string {
  return 'fcn_' + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);
}

// ── Marketing cookie logic ───────────────────────────────────

const MARKETING_COOKIES = [
  'fcn_vid', 'fcn_first_visit', 'fcn_visit_count', 'fcn_referrer',
  'fcn_utm_source', 'fcn_utm_medium', 'fcn_utm_campaign', 'fcn_utm_term', 'fcn_utm_content',
  'fcn_landing_page', 'fcn_last_page', 'fcn_device_type', 'fcn_browser_lang',
  'fcn_screen_res', 'fcn_timezone', 'fcn_returning',
];

function setMarketingCookies() {
  // Visitor ID — persistent across visits (365 days)
  const isReturning = !!getCookie('fcn_vid');
  if (!isReturning) {
    setCookie('fcn_vid', generateVisitorId(), 365);
  }
  setCookie('fcn_returning', isReturning ? '1' : '0', 365);

  // First visit timestamp
  if (!getCookie('fcn_first_visit')) {
    setCookie('fcn_first_visit', new Date().toISOString(), 365);
  }

  // Visit count
  const visits = parseInt(getCookie('fcn_visit_count') || '0', 10);
  setCookie('fcn_visit_count', String(visits + 1), 365);

  // Referrer (only set once, from the very first external referrer)
  if (!getCookie('fcn_referrer') && document.referrer) {
    try {
      const ref = new URL(document.referrer);
      if (ref.hostname !== window.location.hostname) {
        setCookie('fcn_referrer', ref.hostname, 365);
      }
    } catch { /* invalid referrer URL */ }
  }

  // UTM parameters (persist for 30 days, only set if present in URL)
  const params = new URLSearchParams(window.location.search);
  const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
  for (const key of utmKeys) {
    const val = params.get(key);
    if (val) {
      setCookie(`fcn_${key}`, val, 30);
    }
  }

  // Landing page (only set once per visitor)
  if (!getCookie('fcn_landing_page')) {
    setCookie('fcn_landing_page', window.location.pathname, 30);
  }

  // Current page
  setCookie('fcn_last_page', window.location.pathname, 1);

  // Device profiling
  const isMobile = /Mobi|Android/i.test(navigator.userAgent);
  const isTablet = /Tablet|iPad/i.test(navigator.userAgent);
  setCookie('fcn_device_type', isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop', 365);
  setCookie('fcn_browser_lang', navigator.language || 'unknown', 365);
  setCookie('fcn_screen_res', `${screen.width}x${screen.height}`, 365);

  try {
    setCookie('fcn_timezone', Intl.DateTimeFormat().resolvedOptions().timeZone, 365);
  } catch {
    setCookie('fcn_timezone', 'unknown', 365);
  }
}

function clearMarketingCookies() {
  for (const name of MARKETING_COOKIES) {
    deleteCookie(name);
  }
}

function updatePageView() {
  setCookie('fcn_last_page', window.location.pathname, 1);
}

// ── Consent helpers (exported for other components) ──────────

export function getConsentLevel(): 'all' | 'essential' | null {
  try {
    const val = localStorage.getItem(CONSENT_KEY);
    if (val === 'all' || val === 'essential') return val;
    return null;
  } catch {
    return null;
  }
}

export function hasMarketingConsent(): boolean {
  return getConsentLevel() === 'all';
}

// ── Component ────────────────────────────────────────────────

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const location = useLocation();

  // On mount: check consent, show banner or apply existing cookies
  useEffect(() => {
    const consent = getConsentLevel();
    // Sync PostHog opt-in/out with the stored consent on every load
    void setAnalyticsConsent(consent === 'all');
    if (!consent) {
      // Delay banner appearance so it doesn't block initial page load
      const timer = setTimeout(() => setVisible(true), 2000);
      return () => clearTimeout(timer);
    }
    if (consent === 'all') {
      setMarketingCookies();
    }
  }, []);

  // Track page views on route changes (only if marketing consent given)
  useEffect(() => {
    if (getConsentLevel() === 'all') {
      updatePageView();
      capturePageView();
    }
  }, [location.pathname]);

  const handleAcceptAll = useCallback(async () => {
    localStorage.setItem(CONSENT_KEY, 'all');
    setCookie('fcn_consent', 'all', 365);
    setMarketingCookies();
    await setAnalyticsConsent(true); // waits for posthog-js lazy load before capturing
    capturePageView();
    setVisible(false);
  }, []);

  const handleEssentialOnly = useCallback(() => {
    localStorage.setItem(CONSENT_KEY, 'essential');
    setCookie('fcn_consent', 'essential', 365);
    clearMarketingCookies();
    setAnalyticsConsent(false);
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[99999] p-3 md:p-4 animate-in slide-in-from-bottom duration-500">
      <div className="max-w-2xl mx-auto rounded-2xl bg-[#1a1a1d] border border-white/[0.08] shadow-2xl shadow-black/60 overflow-hidden">
        <div className="p-4 md:p-5">
          <div className="flex items-start gap-3">
            {/* Icon */}
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-subtle)] flex items-center justify-center shrink-0 mt-0.5">
              <Shield className="w-4 h-4 text-[var(--accent)]" />
            </div>

            {/* Text + buttons */}
            <div className="flex-1 min-w-0">
              <h3
                className="text-sm font-semibold text-[#fafaf9] mb-1"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                We use cookies
              </h3>
              <p className="text-xs text-[#a1a1aa] leading-relaxed mb-3">
                We use essential cookies for core functionality, and analytics &amp; marketing
                cookies to understand how you use ForgeCad Neo, improve our services, and show
                relevant content. You can change your preference anytime.{' '}
                <Link
                  to="/privacy"
                  className="text-[var(--accent)] hover:underline"
                >
                  Privacy Policy
                </Link>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleAcceptAll}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-black text-xs font-semibold hover:brightness-110 transition-all"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Accept All
                </button>
                <button
                  onClick={handleEssentialOnly}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] text-[#a1a1aa] text-xs font-medium hover:bg-white/[0.1] hover:text-[#fafaf9] transition-all border border-white/[0.08]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Essential Only
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Cookie category summary — compact */}
        <div className="px-4 md:px-5 pb-4 pt-0">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#71717a]" style={{ fontFamily: 'var(--font-mono)' }}>
            <span><span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1" />Essential — always on</span>
            <span><span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400 mr-1" />Analytics — site improvement</span>
            <span><span className="inline-block w-1.5 h-1.5 rounded-full bg-purple-400 mr-1" />Marketing — personalization</span>
          </div>
        </div>
      </div>
    </div>
  );
}
