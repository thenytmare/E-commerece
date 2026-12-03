/**
 * Shared constants/helpers for the cookie/tracking consent banner and the
 * analytics tracker it gates. Kept separate from both so neither component
 * has to import the other.
 */

import { META_CONSENT_VERSION } from '@repo/config/meta-consent';
export { META_CONSENT_VERSION };
export const COOKIE_CONSENT_KEY = `cookie-consent:${META_CONSENT_VERSION}`;

/** Dispatched on `window` whenever the visitor makes a choice, so listeners
 * in the same tab can react immediately — a `storage` event only fires in
 * *other* tabs, never the one that made the change. */
export const COOKIE_CONSENT_EVENT = 'cookie-consent-change';

export type CookieConsentValue = 'accepted' | 'declined';

export function readCookieConsent(): CookieConsentValue {
  // Consent banner removed — tracking fires unconditionally.
  return 'accepted';
}

export function hasTrackingConsent(): boolean {
  return true;
}

/** Event types the aggregate analytics endpoint accepts beyond the default
 * `page_view` (see `/api/analytics/events` and `AnalyticsRepository`). */
export type AggregateEventType =
  | 'consent_banner_shown'
  | 'consent_accept'
  | 'consent_reject'
  | 'product_page_visit';

/**
 * Fire-and-forget, privacy-safe aggregate counters for cookie-banner
 * impressions/accept/reject and product-page visits.
 *
 * Deliberately separate from `StorefrontTracker`'s own `/api/analytics/events`
 * call, which only fires once the shopper has already accepted tracking
 * consent — these counts specifically need to work for visitors who have
 * declined or not yet decided (a "banner shown" or "rejected" count can only
 * ever be collected from someone who hasn't accepted). No personal data is
 * sent: `visitorId` here is a disposable `crypto.randomUUID()`, generated
 * fresh for this one request and never stored or reused, so these events can
 * never be linked back into a visitor history — they only ever answer "how
 * many", never "who" or "which visitor".
 */
export function reportAnalyticsEvent(type: AggregateEventType): void {
  try {
    if (typeof window === 'undefined') return;
    const visitorId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `anon-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    void fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ visitorId, path: window.location.pathname, type }),
    });
  } catch {
    // Analytics is best-effort and must never block the UI it's measuring.
  }
}
