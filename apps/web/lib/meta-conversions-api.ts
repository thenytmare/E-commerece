import { META_CONSENT_VERSION } from '@repo/config/meta-consent';
import { createHash } from 'node:crypto';
import { createRepositories } from '@repo/database';
import { formatFbcFromFbclid } from '@/lib/attribution';
import { getMetaPixelId } from '@/lib/meta-pixel';

/**
 * Normalizes a customer phone number into digits-only E.164 format for Meta CAPI
 * (`ph`). Handles Kenyan local numbers (`07XXXXXXXX`, `01XXXXXXXX`, `7XXXXXXXX`,
 * `+254...`) as well as international numbers. Returns undefined for unusable inputs.
 */
export function normalizeMetaPhone(phone: string | null | undefined): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return undefined;

  if (digits.length === 10 && digits.startsWith('0')) {
    return `254${digits.slice(1)}`;
  }
  if (digits.length === 9 && /^[17]/.test(digits)) {
    return `254${digits}`;
  }
  if (digits.length < 7) return undefined;
  return digits;
}

/** Splits a full name into normalized first and optional last name parts. */
export function splitNameParts(fullName: string | null | undefined): {
  firstName?: string;
  lastName?: string;
} {
  if (!fullName) return {};
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  const firstName = parts[0]!.toLowerCase();
  const lastName = parts.length > 1 ? parts.slice(1).join(' ').toLowerCase() : undefined;
  return { firstName, lastName };
}

/**
 * Reports the Meta "Purchase" standard event from the server, once an order
 * is actually confirmed — paid online, confirmed manually by staff after
 * verifying a Paybill receipt, or collected on delivery.
 *
 * Uses persisted shopper request context (`OrderAttribution`) captured at
 * checkout instead of reading `headers()` here, so webhooks and admin actions
 * never send a payment gateway's or admin's IP/User-Agent as shopper data.
 *
 * Called by the retryable background job, after settlement commits.
 */
export async function reportPurchase(orderId: string, paidAt: Date): Promise<void> {
  const pixelId = getMetaPixelId();
  const accessToken = process.env.META_CONVERSIONS_API_TOKEN?.trim();
  const repos = createRepositories();
  const order = await repos.order.findById(orderId);
  if (!order) return;

  const attribution = await repos.order.findAttributionByOrderId(orderId);
  // Browser and server-side Meta tracking both require the shopper's
  // explicit choice. A missing record covers legacy orders created before
  // consent was persisted, so those events are safely skipped as well.
  if (!attribution?.metaTrackingConsent || attribution.consentVersion !== META_CONSENT_VERSION) return;
  if (!pixelId || !accessToken) throw new Error('Meta Purchase delivery is not configured.');

  const email = order.user?.email ?? order.guestEmail ?? undefined;
  const phone = normalizeMetaPhone(order.address?.phone);
  const { firstName, lastName } = splitNameParts(order.address?.name ?? order.user?.name);
  const fbp = attribution?.fbp?.trim() || undefined;
  const fbc =
    attribution?.fbc?.trim() ||
    (attribution?.fbclid ? formatFbcFromFbclid(attribution.fbclid) : undefined);
  const clientIp = attribution?.clientIp?.trim() || undefined;
  const userAgent = attribution?.userAgent?.trim() || undefined;
  const externalId = order.userId ? sha256(order.userId) : undefined;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  const eventSourceUrl = appUrl
    ? `${appUrl}/orders/${order.orderNumber}`
    : undefined;

  const userData: Record<string, unknown> = {
    ...(email ? { em: [sha256(email)] } : {}),
    ...(phone ? { ph: [sha256(phone)] } : {}),
    ...(firstName ? { fn: [sha256(firstName)] } : {}),
    ...(lastName ? { ln: [sha256(lastName)] } : {}),
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
    ...(clientIp ? { client_ip_address: clientIp } : {}),
    ...(userAgent ? { client_user_agent: userAgent } : {}),
    ...(externalId ? { external_id: [externalId] } : {}),
  };

  const payload = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(paidAt.getTime() / 1000),
        // Deterministic event_id ensures webhook retries or repeated manual
        // confirmations deduplicate cleanly in Meta Events Manager.
        event_id: `order-${order.id}`,
        ...(eventSourceUrl ? { event_source_url: eventSourceUrl } : {}),
        action_source: 'website',
        user_data: userData,
        custom_data: {
          currency: order.currency,
          value: Number(order.total),
          content_type: 'product',
          content_ids: order.items.map((item) => item.productId),
          num_items: order.items.reduce((sum, item) => sum + item.quantity, 0),
          order_id: order.orderNumber,
        },
      },
    ],
    access_token: accessToken,
  };

  const response = await fetch(
    `https://graph.facebook.com/v21.0/${pixelId}/events`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    throw new Error(`Meta rejected Purchase (HTTP ${response.status}).`);
  }
  const result = await response.json();
  if (result.events_received !== 1) throw new Error('Meta did not acknowledge the Purchase.');
}

function sha256(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}
