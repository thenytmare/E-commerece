/**
 * Builds the app's Content-Security-Policy header value for one request,
 * parameterised by a per-request `nonce` for `script-src`.
 *
 * This used to be a static header set in `next.config.ts`, but a nonce has
 * to be freshly generated per request, which a static config file can't do
 * — so it now lives here and is only called from `middleware.ts`, which
 * generates the nonce and sets this as both a request header (so Next.js
 * can read the nonce for its own injected inline scripts — see
 * `middleware.ts` for details) and the actual response header.
 *
 * `'unsafe-inline'` is kept alongside the nonce/`strict-dynamic` sources
 * deliberately, as a fallback: per the CSP Level 3 spec, a browser new
 * enough to support nonces/`strict-dynamic` ignores `unsafe-inline` when
 * both are present in the same directive, so this only weakens the policy
 * for browsers that don't understand nonces in the first place (which would
 * otherwise be left with no `script-src` protection at all rather than
 * falling back to the previous, already-`unsafe-inline` behavior).
 */
export function getContentSecurityPolicy(nonce: string): string {
  // Next's development bundle evaluates source maps during hydration.
  const devScripts = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const sentryDsn = process.env.SENTRY_DSN ?? '';
  // NEXT_PUBLIC_ vars are plain env vars on the server too, so this check
  // works here even though the Meta Pixel itself only runs in the browser.
  const metaPixelEnabled = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim());
  // The pixel's settings in Meta Events Manager link it to a Conversions API
  // Gateway (Meta calls it "openbridge"). fbevents.js then also POSTs every
  // event to these two hosts (main + fallback). Seen blocked in the browser
  // console on 3 Dec 2026. If the gateway is removed or moved in Events
  // Manager, update or delete these.
  const metaGatewayHosts =
    ' https://9g-ac6a647e3798428284c03f22dad79a04.ecs.us-east-1.on.aws https://snofje0za8n8.cloud.run';

  // Mirrors the same derivation next.config.ts used to do for its (now
  // removed) static CSP header — see that file's `sentryIngestHost` comment
  // for why this is derived from the DSN instead of hardcoded.
  let sentryIngestHost: string | undefined;
  if (sentryDsn) {
    try {
      sentryIngestHost = new URL(sentryDsn).host;
    } catch {
      // Malformed DSN — leave connect-src untouched; Sentry.init() also warns/no-ops on this.
    }
  }

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'${devScripts}${metaPixelEnabled ? ' https://connect.facebook.net' : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    `connect-src 'self'${sentryIngestHost ? ` https://${sentryIngestHost}` : ''}${metaPixelEnabled ? ` https://www.facebook.com${metaGatewayHosts}` : ''}`,
    // The Meta Pixel falls back to a hidden iframe + form POST to
    // www.facebook.com when its normal beacon/fetch delivery is unavailable
    // (common under some browser tracking-protection settings). Without an
    // explicit frame-src, that iframe falls back to the strict default-src
    // and is blocked; form-action needs the same host for the POST inside
    // it. Confirmed via browser console CSP violations — the pixel script
    // loaded and "fired" but every one of its delivery paths was silently
    // blocked until both of these were added.
    `frame-src 'self'${metaPixelEnabled ? ' https://www.facebook.com' : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    `form-action 'self'${metaPixelEnabled ? ' https://www.facebook.com' : ''}`,
    "object-src 'none'",
  ].join('; ');
}
