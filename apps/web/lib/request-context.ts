import { headers } from 'next/headers';

/**
 * Best-effort client IP for audit logging. Behind a proxy/load balancer the
 * socket address is the proxy's, so prefer the standard forwarding headers.
 * Returns null rather than a bogus value when nothing usable is present.
 */
export async function getClientIp(): Promise<string | null> {
  try {
    const headerList = await headers();
    const forwardedFor = headerList.get('x-forwarded-for');
    if (forwardedFor) {
      // Left-most entry is the original client.
      const first = forwardedFor.split(',')[0]?.trim();
      if (first) return first;
    }
    return headerList.get('x-real-ip') ?? null;
  } catch {
    // headers() throws outside a request scope — not fatal for an audit log.
    return null;
  }
}

/**
 * Best-effort User-Agent from the active HTTP request, bounded for safe storage.
 * Returns null outside a request scope.
 */
export async function getClientUserAgent(): Promise<string | null> {
  try {
    const headerList = await headers();
    const ua = headerList.get('user-agent')?.trim();
    return ua ? ua.slice(0, 512) : null;
  } catch {
    return null;
  }
}
