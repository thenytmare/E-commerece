import { readConsentedAttribution } from '@/lib/attribution';
import { META_CONSENT_VERSION, hasTrackingConsent } from '@/lib/cookie-consent';

/**
 * Fired alongside the Lead pixel event the instant a shopper taps "Order on
 * WhatsApp" (see `trackWhatsAppOrderIntent` in meta-pixel-events.ts).
 *
 * In WhatsApp ordering mode no Order (and so no OrderAttribution) exists
 * until a staff member later logs a confirmed sale by hand. This is the one
 * chance to capture that moment's real, consented ad attribution — exactly
 * the same cookie-consent gate and fields checkout's own attribution capture
 * uses — so staff can link a logged sale back to it and get a genuine
 * Purchase report, rather than none at all.
 *
 * Fire-and-forget: never awaited, never blocks the WhatsApp handoff, and a
 * failure here only means that one click's attribution is lost, nothing more.
 */
export function captureWhatsAppOrderIntent(input: {
  productId: string;
  variantId?: string | null;
  price: number;
}): void {
  try {
    const consented = hasTrackingConsent();
    const attribution = readConsentedAttribution(
      typeof document !== 'undefined' ? document.cookie : '',
      typeof window !== 'undefined' ? window.sessionStorage : null,
      consented
    );

    void fetch('/api/whatsapp-order-intent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        productId: input.productId,
        variantId: input.variantId ?? null,
        price: input.price,
        metaTrackingConsent: consented,
        consentVersion: consented ? META_CONSENT_VERSION : null,
        attribution,
      }),
    });
  } catch {
    // Never let a tracking failure stop the shopper from reaching WhatsApp.
  }
}
