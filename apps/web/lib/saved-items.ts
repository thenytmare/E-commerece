import { createRepositories, type WishlistEntry } from '@repo/database';
import { getStoreSettings } from '@/lib/store';
import { variantLabel } from '@/lib/variant-label';

/**
 * Everything the two saved-items grids (/saved and /account/wishlist) need to
 * render a card the same way the rest of the shop does.
 *
 * Both pages build their own markup rather than reusing ProductCard, because
 * a saved item carries a chosen variant that a catalogue listing does not.
 * That left them as the only grids that ignored the ordering mode and showed
 * a price that could be above an active flash sale. This gathers the two
 * lookups they were missing, once per page rather than once per card.
 */
export async function savedItemPricing(items: WishlistEntry[]) {
  const productIds = items.map((item) => item.productId);

  const [store, flashSales] = await Promise.all([
    getStoreSettings(),
    getActiveFlashSalePrices(productIds),
  ]);

  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://primeaccessorieskenya.store').replace(
    /\/+$/,
    ''
  );

  return {
    whatsappOrdering: store.orderingMode === 'whatsapp',
    whatsappNumber: store.whatsappNumber,

    /** Absolute URL, so it still works once pasted into a WhatsApp chat. */
    productUrl(slug: string): string {
      return `${siteUrl}/products/${slug}`;
    },

    /**
     * What the shopper actually sees: the price of the variant they saved,
     * falling back to the default variant and then the base price, with an
     * active flash sale winning whenever it is lower.
     */
    price(item: WishlistEntry): number {
      const saved = item.variant ?? item.product.variants[0];
      const listPrice = saved ? Number(saved.price) : Number(item.product.basePrice);
      const salePrice = flashSales.get(item.productId);
      return typeof salePrice === 'number' && salePrice < listPrice ? salePrice : listPrice;
    },

    /**
     * The colour or size this was saved under, as words ("Colour: Black"), or
     * an empty string when it was saved as a plain product. This goes into
     * the WhatsApp message so the shop is asked about the right one.
     */
    variant(item: WishlistEntry): string {
      return item.variant ? variantLabel(item.variant.attributes) : '';
    },

    /**
     * Whether the shopper still has a choice to make. Saving one specific
     * variant already settles it, even on a product with several, so those go
     * straight to WhatsApp rather than back to the product page.
     */
    hasOptions(item: WishlistEntry): boolean {
      return !item.variantId && item.product._count.variants > 1;
    },
  };
}

async function getActiveFlashSalePrices(productIds: string[]): Promise<Map<string, number>> {
  try {
    const sales = await createRepositories().flashSale.getActiveForProducts(productIds);
    const prices = new Map<string, number>();
    for (const [productId, sale] of sales) {
      prices.set(productId, Number(sale.salePrice));
    }
    return prices;
  } catch {
    // A pricing lookup must never take the saved page down with it; the
    // list price is still correct, just not discounted.
    return new Map();
  }
}
