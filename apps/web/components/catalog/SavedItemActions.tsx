import Link from 'next/link';
import { trackWhatsAppOrderIntent } from '@/lib/meta-pixel-events';
import { buildAvailabilityLink } from '@/lib/whatsapp-availability';
import { captureWhatsAppOrderIntent } from '@/lib/whatsapp-order-intent-client';
import { WhatsAppIcon } from '@/components/catalog/WhatsAppIcon';

/**
 * The action under a saved item, on /saved and /account/wishlist.
 *
 * In WhatsApp ordering mode a saved product has to behave like one in any
 * other grid: open a chat asking whether it is in stock, or send the shopper
 * to the product page first when there is still a colour or size to pick.
 * Without this the two saved-item pages were the only grids in the shop with
 * no way to order at all once the cart was switched off.
 *
 * Renders nothing in website-checkout mode — the saved pages keep their
 * existing "tap the item to open it" behaviour there.
 */
export function SavedItemActions({
  whatsappOrdering,
  whatsappNumber,
  productId,
  variantId,
  productName,
  productSlug,
  productUrl,
  price,
  priceText,
  variant,
  hasOptions,
}: {
  whatsappOrdering: boolean;
  whatsappNumber: string;
  productId: string;
  /** The specific variant this row was saved under, if any. */
  variantId?: string | null;
  productName: string;
  productSlug: string;
  productUrl: string;
  /** Numeric price actually shown, for the Meta Lead event's value. */
  price: number;
  priceText: string;
  /** The colour or size it was saved under, as words. Empty if saved plain. */
  variant?: string;
  /** Still a choice to make: the shopper picks on the product page. */
  hasOptions: boolean;
}) {
  if (!whatsappOrdering) return null;

  const action =
    'inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  if (hasOptions) {
    return (
      <Link
        href={`/products/${productSlug}`}
        className={action}
        aria-label={`Choose options for ${productName}`}
      >
        Choose options
      </Link>
    );
  }

  return (
    <a
      href={buildAvailabilityLink({
        phone: whatsappNumber,
        productName,
        variant,
        price: priceText,
        productUrl,
      })}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        trackWhatsAppOrderIntent({ contentId: productId, contentName: productName, value: price });
        captureWhatsAppOrderIntent({ productId, variantId, price });
      }}
      aria-label={`Order ${productName} on WhatsApp`}
      className={action}
    >
      <WhatsAppIcon className="h-4 w-4 shrink-0" />
      Order on WhatsApp
    </a>
  );
}
