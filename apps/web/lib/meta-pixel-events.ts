'use client';

/**
 * Thin wrappers around `window.fbq` for the standard e-commerce events Meta
 * expects from a shop. Each is a no-op whenever the pixel hasn't loaded —
 * either because NEXT_PUBLIC_META_PIXEL_ID isn't set, or the shopper hasn't
 * accepted the cookie banner yet (see MetaPixelClient) — so callers never
 * need to check that themselves.
 */

import { COOKIE_CONSENT_EVENT, hasTrackingConsent } from './cookie-consent';

export const PIXEL_READY_EVENT = 'storefront-pixel-ready';

export function trackVisiblePageOnce(track: () => void): () => void {
  let sent = false;
  const attempt = () => {
    if (!sent && hasTrackingConsent() && typeof window.fbq === 'function') {
      sent = true;
      track();
    }
  };
  window.addEventListener(PIXEL_READY_EVENT, attempt);
  window.addEventListener(COOKIE_CONSENT_EVENT, attempt);
  window.addEventListener('storage', attempt);
  attempt();
  return () => {
    window.removeEventListener(PIXEL_READY_EVENT, attempt);
    window.removeEventListener(COOKIE_CONSENT_EVENT, attempt);
    window.removeEventListener('storage', attempt);
  };
}

/**
 * Sends one pixel call. If the pixel script has not finished loading yet
 * (common on a fresh landing from an ad, where a Search or an early tap can
 * happen first), the call waits for it instead of being silently dropped.
 */
function fbq(...args: unknown[]): void {
  if (typeof window === 'undefined') return;
  trackOnConsent(() => window.fbq?.(...args));
}

/**
 * Fires a one-shot action (a single Meta pixel event tied to something the
 * shopper just did, e.g. tapping "Order on WhatsApp") once consent allows it.
 *
 * Unlike `trackVisiblePageOnce` — meant for a page-level view that's wired up
 * in a `useEffect` and torn down when the component unmounts — this is called
 * directly from an event handler with no cleanup required: if consent is
 * already granted it fires immediately; otherwise it registers a one-time
 * listener on the same consent/pixel-ready signals and self-detaches the
 * moment it fires, so it never fires twice and never needs an unmount effect.
 *
 * This is the fix for a real bug: `trackWhatsAppOrderIntent` (Meta's `Lead`
 * event) used to be a single, unguarded `fbq()` call gated only by consent at
 * the exact instant of the click. A shopper who tapped "Order on WhatsApp"
 * before explicitly accepting the cookie banner had that Lead silently and
 * permanently dropped — no retry, nothing recorded in Meta Ads Manager, even
 * though the WhatsApp handoff itself (and the separate, consent-independent
 * `WhatsAppOrderIntent` capture) happened normally. That is the leading,
 * evidenced explanation for good ad CTR alongside near-zero recorded Leads.
 */
export function trackOnConsent(track: () => void): void {
  if (hasTrackingConsent() && typeof window.fbq === 'function') {
    track();
    return;
  }
  let sent = false;
  const attempt = () => {
    if (sent || !hasTrackingConsent() || typeof window.fbq !== 'function') return;
    sent = true;
    track();
    window.removeEventListener(PIXEL_READY_EVENT, attempt);
    window.removeEventListener(COOKIE_CONSENT_EVENT, attempt);
    window.removeEventListener('storage', attempt);
  };
  window.addEventListener(PIXEL_READY_EVENT, attempt);
  window.addEventListener(COOKIE_CONSENT_EVENT, attempt);
  window.addEventListener('storage', attempt);
}

/**
 * Resolves the price actually shown to the customer: active flash sale wins
 * when lower than the selected variant price (or base price if no variant).
 */
export function resolveProductDisplayPrice(input: {
  basePrice: number;
  variantPrice?: number | null;
  flashSalePrice?: number | null;
}): number {
  const listPrice = typeof input.variantPrice === 'number' ? input.variantPrice : input.basePrice;
  if (typeof input.flashSalePrice === 'number' && input.flashSalePrice < listPrice) {
    return input.flashSalePrice;
  }
  return listPrice;
}

export function trackViewContent(input: {
  contentId: string;
  contentName: string;
  value: number;
  currency?: string;
}): void {
  fbq('track', 'ViewContent', {
    content_ids: [input.contentId],
    content_name: input.contentName,
    content_type: 'product',
    value: input.value,
    currency: input.currency ?? 'KES',
  });
}

export function trackSearch(searchString: string): void {
  if (!searchString.trim()) return;
  fbq('track', 'Search', { search_string: searchString });
}

export function trackAddToCart(input: {
  contentId: string;
  contentName?: string;
  value: number;
  quantity: number;
  currency?: string;
}): void {
  fbq('track', 'AddToCart', {
    content_ids: [input.contentId],
    ...(input.contentName ? { content_name: input.contentName } : {}),
    content_type: 'product',
    value: input.value * input.quantity,
    quantity: input.quantity,
    num_items: input.quantity,
    contents: [{ id: input.contentId, quantity: input.quantity }],
    currency: input.currency ?? 'KES',
  });
}

/**
 * Fired the instant a shopper taps "Order on WhatsApp", on every surface that
 * offers it (product page, product cards, saved items).
 *
 * In WhatsApp ordering mode no cart, checkout, or Order row exists until —
 * and unless — staff later log the sale by hand, so this is the only signal
 * Meta ever gets for one of these sales; AddToCart, InitiateCheckout and
 * Purchase never fire for them. `Lead` is the standard event Meta itself
 * recommends optimizing Click-to-WhatsApp ads against (not Purchase), so an
 * ad set can still learn from this even though it is intent, not confirmed
 * revenue.
 */
export function trackWhatsAppOrderIntent(input: {
  contentId: string;
  contentName: string;
  value: number;
  currency?: string;
}): void {
  // fbq() waits for the pixel to load (see trackOnConsent), so a tap made
  // before the script is ready still reaches Meta.
  fbq('track', 'Lead', {
    content_ids: [input.contentId],
    content_name: input.contentName,
    content_type: 'product',
    value: input.value,
    currency: input.currency ?? 'KES',
  });
}

export function trackInitiateCheckout(input: {
  contentIds: string[];
  value: number;
  numItems: number;
  currency?: string;
}): void {
  fbq('track', 'InitiateCheckout', {
    content_ids: input.contentIds,
    content_type: 'product',
    value: input.value,
    num_items: input.numItems,
    currency: input.currency ?? 'KES',
  });
}

export type AddToCartResult = {
  error?: string;
  success?: boolean;
};

/**
 * Shared add-to-cart executor for customer-facing components (product detail,
 * product grid cards, etc.). Fires `AddToCart` only after the cart action
 * succeeds, never when it fails.
 */
export async function addToCartWithTracking(input: {
  action: (prevState: null, formData: FormData) => Promise<AddToCartResult>;
  variantId: string;
  quantity: number;
  productId: string;
  productName?: string;
  unitPrice: number;
  currency?: string;
}): Promise<AddToCartResult> {
  const formData = new FormData();
  formData.set('variantId', input.variantId);
  formData.set('quantity', String(input.quantity));

  const result = await input.action(null, formData);
  if (result.success && !result.error) {
    trackAddToCart({
      contentId: input.productId,
      contentName: input.productName,
      value: input.unitPrice,
      quantity: input.quantity,
      currency: input.currency,
    });
  }
  return result;
}
