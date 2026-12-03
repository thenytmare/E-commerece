/**
 * Pure, consent-aware attribution and Meta cookie helpers.
 *
 * Kept free of React and `next/headers` so both browser components and
 * server actions can share exact parsing, validation, and `_fbc` formatting.
 */

export const ATTRIBUTION_STORAGE_KEY = 'storefront.attribution';

const MAX_URL_LENGTH = 1024;
const MAX_FIELD_LENGTH = 255;

export interface OrderAttributionPayload {
  fbp?: string;
  fbc?: string;
  fbclid?: string;
  gclid?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  landingPageUrl?: string;
}

function cleanString(value: unknown, maxLen = MAX_FIELD_LENGTH): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/**
 * Formats a Facebook `fbclid` query parameter into Meta's `_fbc` cookie format:
 * `fb.1.<creation_time_ms>.<fbclid>`.
 *
 * Returns undefined if `fbclid` is blank.
 */
export function formatFbcFromFbclid(
  fbclid: string | null | undefined,
  creationTimeMs: number = Date.now()
): string | undefined {
  const cleaned = cleanString(fbclid, MAX_FIELD_LENGTH);
  if (!cleaned) return undefined;
  const ts = Number.isFinite(creationTimeMs) && creationTimeMs > 0
    ? Math.floor(creationTimeMs)
    : Date.now();
  return `fb.1.${ts}.${cleaned}`;
}

/** Reads a single cookie value from a `document.cookie` / `Cookie` header string. */
export function parseCookieValue(cookieString: string, name: string): string | undefined {
  if (!cookieString) return undefined;
  const prefix = `${name}=`;
  for (const part of cookieString.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length).trim();
      if (!raw) return undefined;
      try {
        return cleanString(decodeURIComponent(raw), MAX_FIELD_LENGTH);
      } catch {
        return cleanString(raw, MAX_FIELD_LENGTH);
      }
    }
  }
  return undefined;
}

/**
 * Extracts UTM parameters, `fbclid`, `gclid`, and landing URL from a URL.
 * Strips hash fragments from the stored landing URL.
 */
function safeLandingPage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    const origin = typeof window === 'undefined' ? process.env.NEXT_PUBLIC_APP_URL : window.location.origin;
    if (!origin || url.origin !== new URL(origin).origin || !['http:', 'https:'].includes(url.protocol)) return undefined;
    // Product and category slugs are public. Other routes can contain order identifiers.
    const path = /^\/(products|categories)(\/[a-z0-9-]+)?\/?$/i.test(url.pathname) ? url.pathname : '/';
    return cleanString(url.origin + path, MAX_URL_LENGTH);
  } catch {
    return undefined;
  }
}

export function extractUrlAttribution(urlString: string): Partial<OrderAttributionPayload> {
  if (!urlString) return {};
  try {
    const url = new URL(urlString);
    url.hash = '';
    const params = url.searchParams;
    return {
      landingPageUrl: safeLandingPage(urlString),
      utmSource: cleanString(params.get('utm_source')),
      utmMedium: cleanString(params.get('utm_medium')),
      utmCampaign: cleanString(params.get('utm_campaign')),
      utmTerm: cleanString(params.get('utm_term')),
      utmContent: cleanString(params.get('utm_content')),
      fbclid: cleanString(params.get('fbclid')),
      gclid: cleanString(params.get('gclid')),
    };
  } catch {
    return {};
  }
}

function compactAttribution(input: OrderAttributionPayload): OrderAttributionPayload | null {
  const out: OrderAttributionPayload = {};
  const keys: (keyof OrderAttributionPayload)[] = [
    'fbp',
    'fbc',
    'fbclid',
    'gclid',
    'utmSource',
    'utmMedium',
    'utmCampaign',
    'utmTerm',
    'utmContent',
    'landingPageUrl',
  ];
  for (const key of keys) {
    const maxLen = key === 'landingPageUrl' ? MAX_URL_LENGTH : MAX_FIELD_LENGTH;
    const val = cleanString(input[key], maxLen);
    if (val) out[key] = val;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function clearStoredAttribution(storage: Pick<Storage, 'removeItem'> | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(ATTRIBUTION_STORAGE_KEY);
  } catch {
    // Storage can be blocked in private mode.
  }
}

function readStoredAttribution(
  storage: Pick<Storage, 'getItem'> | null | undefined
): OrderAttributionPayload {
  if (!storage) return {};
  try {
    const raw = storage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parseAttributionPayload(parsed) ?? {};
  } catch {
    return {};
  }
}

/**
 * Validates and normalizes an untrusted attribution payload object (e.g. from
 * sessionStorage or checkout form submission).
 */
export function parseAttributionPayload(raw: unknown): OrderAttributionPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const fbclid = cleanString(obj.fbclid);
  const fbc = cleanString(obj.fbc) ?? (fbclid ? formatFbcFromFbclid(fbclid) : undefined);

  return compactAttribution({
    fbp: cleanString(obj.fbp),
    fbc,
    fbclid,
    gclid: cleanString(obj.gclid),
    utmSource: cleanString(obj.utmSource),
    utmMedium: cleanString(obj.utmMedium),
    utmCampaign: cleanString(obj.utmCampaign),
    utmTerm: cleanString(obj.utmTerm),
    utmContent: cleanString(obj.utmContent),
    landingPageUrl: safeLandingPage(obj.landingPageUrl),
  });
}

export function parseAttributionJson(rawJson: string | null | undefined): OrderAttributionPayload | null {
  if (!rawJson || !rawJson.trim()) return null;
  if (rawJson.length > 8192) return null;
  try {
    return parseAttributionPayload(JSON.parse(rawJson));
  } catch {
    return null;
  }
}

/**
 * Captures and persists URL attribution and Meta cookies into `sessionStorage`,
 * strictly gated by `hasConsent`. When consent is absent/false, clears any
 * previously stored attribution and returns null.
 */
export function captureConsentedAttribution(
  urlString: string,
  cookieString: string,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined,
  hasConsent: boolean,
  nowMs: number = Date.now()
): OrderAttributionPayload | null {
  if (!hasConsent) {
    clearStoredAttribution(storage);
    return null;
  }

  const prev = readStoredAttribution(storage);
  const fromUrl = extractUrlAttribution(urlString);
  const fbpCookie = parseCookieValue(cookieString, '_fbp');
  const fbcCookie = parseCookieValue(cookieString, '_fbc');

  const fbclid = fromUrl.fbclid ?? prev.fbclid;
  // Real `_fbc` cookie always takes precedence; only synthesize from `fbclid`
  // when `_fbc` is absent.
  const fbc =
    fbcCookie ??
    (fromUrl.fbclid && fromUrl.fbclid !== prev.fbclid
      ? formatFbcFromFbclid(fromUrl.fbclid, nowMs)
      : prev.fbc) ??
    (fbclid ? formatFbcFromFbclid(fbclid, nowMs) : undefined);

  const merged = compactAttribution({
    landingPageUrl: prev.landingPageUrl ?? fromUrl.landingPageUrl,
    utmSource: fromUrl.utmSource ?? prev.utmSource,
    utmMedium: fromUrl.utmMedium ?? prev.utmMedium,
    utmCampaign: fromUrl.utmCampaign ?? prev.utmCampaign,
    utmTerm: fromUrl.utmTerm ?? prev.utmTerm,
    utmContent: fromUrl.utmContent ?? prev.utmContent,
    fbclid,
    gclid: fromUrl.gclid ?? prev.gclid,
    fbp: fbpCookie ?? prev.fbp,
    fbc,
  });

  if (storage && merged) {
    try {
      storage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }

  return merged;
}

/**
 * Reads persisted consented attribution merged with live `_fbp`/`_fbc` cookies.
 * Returns null whenever tracking consent has not been granted.
 */
export function readConsentedAttribution(
  cookieString: string,
  storage: Pick<Storage, 'getItem'> | null | undefined,
  hasConsent: boolean,
  nowMs: number = Date.now()
): OrderAttributionPayload | null {
  if (!hasConsent) return null;
  const prev = readStoredAttribution(storage);
  const fbpCookie = parseCookieValue(cookieString, '_fbp');
  const fbcCookie = parseCookieValue(cookieString, '_fbc');
  const fbclid = prev.fbclid;
  const fbc = fbcCookie ?? prev.fbc ?? (fbclid ? formatFbcFromFbclid(fbclid, nowMs) : undefined);

  return compactAttribution({
    ...prev,
    fbp: fbpCookie ?? prev.fbp,
    fbc,
  });
}
