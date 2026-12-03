import type { Prisma } from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { BaseRepository } from './base.repository';

export interface CaptureWhatsAppOrderIntentInput {
  productId: string;
  variantId: string | null;
  price: number;
  metaTrackingConsent: boolean;
  consentVersion: string | null;
  fbp?: string | null;
  fbc?: string | null;
  fbclid?: string | null;
  gclid?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmTerm?: string | null;
  utmContent?: string | null;
  landingPageUrl?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
}

/** A recent, still-unclaimed click, offered to staff logging a confirmed sale. */
export interface WhatsAppOrderIntentSummary {
  id: string;
  variantId: string | null;
  price: Prisma.Decimal;
  metaTrackingConsent: boolean;
  createdAt: Date;
}

/**
 * The only record of a WhatsApp-mode "Order on WhatsApp" tap, captured
 * before the shopper ever leaves for the chat. See the model's own doc
 * comment in schema.prisma for why this exists.
 */
export class WhatsAppOrderIntentRepository extends BaseRepository {
  async capture(input: CaptureWhatsAppOrderIntentInput): Promise<void> {
    await this.db.whatsAppOrderIntent.create({
      data: {
        productId: input.productId,
        variantId: input.variantId,
        price: new PrismaNamespace.Decimal(input.price),
        metaTrackingConsent: input.metaTrackingConsent,
        consentVersion: input.consentVersion,
        fbp: input.fbp ?? null,
        fbc: input.fbc ?? null,
        fbclid: input.fbclid ?? null,
        gclid: input.gclid ?? null,
        utmSource: input.utmSource ?? null,
        utmMedium: input.utmMedium ?? null,
        utmCampaign: input.utmCampaign ?? null,
        utmTerm: input.utmTerm ?? null,
        utmContent: input.utmContent ?? null,
        landingPageUrl: input.landingPageUrl ?? null,
        clientIp: input.clientIp ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  /**
   * Recent, unclaimed clicks for a product, newest first, for staff to pick
   * from when logging a confirmed sale. Bounded to a short window — an old
   * click is unlikely to be the one that turned into today's sale, and
   * letting it be picked anyway would misattribute someone else's visit.
   */
  async listRecentUnclaimed(productId: string, sinceDays = 7, take = 20): Promise<WhatsAppOrderIntentSummary[]> {
    const since = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);
    return this.db.whatsAppOrderIntent.findMany({
      where: { productId, claimedByOrderId: null, createdAt: { gte: since } },
      select: { id: true, variantId: true, price: true, metaTrackingConsent: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  /** Full attribution for one intent, to copy onto the Order being created. */
  async findUnclaimedById(tx: Prisma.TransactionClient, id: string) {
    return tx.whatsAppOrderIntent.findFirst({ where: { id, claimedByOrderId: null } });
  }

  /** Marks the click as spent, inside the same transaction as the Order it fed. */
  async claim(tx: Prisma.TransactionClient, id: string, orderId: string): Promise<void> {
    await tx.whatsAppOrderIntent.update({ where: { id }, data: { claimedByOrderId: orderId } });
  }
}
