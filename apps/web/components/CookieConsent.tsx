'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@repo/ui';
import {
  COOKIE_CONSENT_EVENT,
  COOKIE_CONSENT_KEY,
  readCookieConsent,
  type CookieConsentValue,
} from '@/lib/cookie-consent';

const OPEN_PREFERENCES = 'storefront-open-tracking-preferences';
export function CookieConsent({ preferences = false }: { preferences?: boolean }) {
  // Rendered on the server, so it starts hidden and only appears after mount
  // once we know this browser hasn't already decided — never the other way
  // round, which would flash the banner at everyone who already chose.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (preferences) return;
    const sync = () => setVisible(readCookieConsent() === null);
    const open = () => setVisible(true);
    sync();
    window.addEventListener(OPEN_PREFERENCES, open);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(OPEN_PREFERENCES, open);
      window.removeEventListener('storage', sync);
    };
  }, [preferences]);

  const choose = (value: CookieConsentValue) => {
    setVisible(false);
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, value);
      window.dispatchEvent(new Event(COOKIE_CONSENT_EVENT));
    } catch {
      // Not persisting just means we ask again next visit — fine.
    }
  };

  if (preferences) {
    return <Button variant="outline" onClick={() => window.dispatchEvent(new Event(OPEN_PREFERENCES))}>Change tracking preferences</Button>;
  }
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Cookie consent"
      // On a product page, a sticky "Order on WhatsApp" bar is also fixed
      // to the bottom of the screen on mobile. Both being pinned to
      // bottom-0 meant this banner, with the higher z-index, sat directly
      // on top of that button — the one thing a shopper arriving from an
      // ad is there to tap — and silently blocked it until the banner was
      // dismissed. ProductActions publishes the bar's real height as
      // --sticky-cta-bar-height while it's on screen, so this banner
      // stacks just above it instead of covering it; elsewhere the
      // variable is unset and this falls back to the plain bottom-0 edge.
      className="fixed inset-x-0 bottom-0 z-[100] border-t border-border bg-card px-4 py-4 shadow-elevated sm:px-6"
      style={{ bottom: 'var(--sticky-cta-bar-height, 0px)' }}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          May we measure store visits and share shopping activity with Meta to measure ads?
          This includes purchase value, browser and click identifiers, IP address, and hashed
          contact details for matching purchases. You can change your choice in our{' '}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
            privacy policy
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={() => choose('declined')}>
            Decline
          </Button>
          <Button variant="primary" size="sm" onClick={() => choose('accepted')}>
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}
