import { BaseRepository } from './base.repository';

/** Event types the aggregate analytics endpoint accepts. Keeping an explicit
 * allowlist here (rather than trusting any string the client sends) stops a
 * typo or a stray client payload from quietly fragmenting the traffic figures
 * the store owner relies on across an unbounded set of `type` values. */
const AGGREGATE_EVENT_TYPES = new Set([
  'consent_banner_shown',
  'consent_accept',
  'consent_reject',
  'product_page_visit',
]);

export class AnalyticsRepository extends BaseRepository {
  recordPageView(visitorId: string, path: string) {
    return this.db.analyticsEvent.create({ data: { visitorId, path, type: 'page_view' } });
  }

  /**
   * Records a privacy-safe, aggregate-only event: a cookie-banner impression,
   * an accept/reject choice, or a product-page visit. `visitorId` here is
   * expected to be disposable (a fresh id the caller never persists or
   * reuses) because these events must be countable even without consent, and
   * the column is non-nullable in the schema — it is not a durable visitor
   * identifier the way `recordPageView`'s is.
   */
  recordEvent(visitorId: string, path: string, type: string) {
    if (!AGGREGATE_EVENT_TYPES.has(type)) {
      throw new Error(`Unknown analytics event type: ${type}`);
    }
    return this.db.analyticsEvent.create({ data: { visitorId, path, type } });
  }

  async getTrafficSummary(since: Date) {
    const [pageViews, visitors] = await Promise.all([
      this.db.analyticsEvent.count({ where: { type: 'page_view', createdAt: { gte: since } } }),
      this.db.analyticsEvent.groupBy({ by: ['visitorId'], where: { type: 'page_view', createdAt: { gte: since } } }),
    ]);
    return { pageViews, visitors: visitors.length };
  }

  /**
   * Counts only — cookie-banner impressions/accepts/rejects and product-page
   * visits since the given time. No visitor-level detail is exposed; this is
   * exactly the aggregate shape the cookie-consent audit's analytics
   * requirement asks for (banner impressions, acceptance, rejection, product
   * page visits), and nothing more.
   */
  async getConsentEngagementSummary(since: Date) {
    const types = [...AGGREGATE_EVENT_TYPES];
    const counts = await Promise.all(
      types.map((type) => this.db.analyticsEvent.count({ where: { type, createdAt: { gte: since } } }))
    );
    return Object.fromEntries(types.map((type, i) => [type, counts[i]])) as Record<string, number>;
  }
}
