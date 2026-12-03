import { NextResponse } from 'next/server';
import { createRepositories } from '@repo/database';
import { clientIdentifier, rateLimit } from '@/lib/rate-limit';
import { getClientIp, getClientUserAgent } from '@/lib/request-context';
import { parseAttributionPayload } from '@/lib/attribution';
import { META_CONSENT_VERSION } from '@/lib/cookie-consent';

/**
 * Captures the instant a shopper taps "Order on WhatsApp" — see
 * WhatsAppOrderIntent in schema.prisma for why. Public, unauthenticated, and
 * fired with `keepalive: true` right as the browser navigates away, so this
 * mirrors /api/analytics/events: same rate limiting, same tolerant, best-effort
 * handling of a request that's racing the page unload.
 */
export async function POST(request: Request) {
  const limit = await rateLimit(`whatsapp-order-intent:${await clientIdentifier()}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json();
    const productId = body?.productId;
    const variantId = body?.variantId;
    const price = body?.price;

    if (
      typeof productId !== 'string' ||
      productId.length === 0 ||
      productId.length > 100 ||
      (variantId !== null && variantId !== undefined && typeof variantId !== 'string') ||
      typeof price !== 'number' ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      return NextResponse.json({ error: 'Invalid order intent' }, { status: 400 });
    }

    // Consent is asserted by the client the same way checkout's own
    // attribution form field is: trusted here only to decide whether to also
    // trust the attribution payload, never to grant anything else.
    const metaTrackingConsent = body?.metaTrackingConsent === true;
    const attribution = metaTrackingConsent ? parseAttributionPayload(body?.attribution) : null;
    const [clientIp, userAgent] = metaTrackingConsent
      ? await Promise.all([getClientIp(), getClientUserAgent()])
      : [null, null];

    await createRepositories().whatsAppOrderIntent.capture({
      productId,
      variantId: variantId ?? null,
      price,
      metaTrackingConsent,
      consentVersion: metaTrackingConsent ? META_CONSENT_VERSION : null,
      ...(attribution ?? {}),
      clientIp,
      userAgent,
    });

    return new NextResponse(null, { status: 204 });
  } catch {
    // Best-effort by design — a shopper's WhatsApp handoff must never hinge
    // on this succeeding, so failures here are swallowed, not surfaced.
    return new NextResponse(null, { status: 204 });
  }
}
