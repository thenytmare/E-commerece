import { ProductCard } from '@/components/catalog/product-card';
import { getStoreSettings } from '@/lib/store';
import { getWishlistOwner } from '@/lib/wishlist-owner';
import { createRepositories, type ProductListItem } from '@repo/database';
import { Grid, Text } from '@repo/ui';
import { cache } from 'react';

interface ProductGridProps {
  products: ProductListItem[];
  emptyMessage?: string;
}

/**
 * The shopper's saved products (signed in or guest), looked up once per page
 * even when the page shows several grids (the homepage has three).
 */
const getSavedProductIds = cache(async (): Promise<Set<string>> => {
  try {
    const owner = await getWishlistOwner();
    if (!owner) return new Set();
    return new Set(await createRepositories().wishlist.listProductIdsForOwner(owner));
  } catch {
    // Hearts simply show empty if this fails; the page still works.
    return new Set();
  }
});

/**
 * WhatsApp needs the number with the country code and no leading zero.
 * Accepts what people usually type in Kenya: 0712 345 678, 712345678 or +254 712 345 678.
 */
export function toWhatsAppNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.length === 9 && /^[17]/.test(digits)) return `254${digits}`;
  return digits;
}

const getActiveFlashSales = async (productIds: string[]): Promise<Map<string, number>> => {
  try {
    const sales = await createRepositories().flashSale.getActiveForProducts(productIds);
    const prices = new Map<string, number>();
    for (const [productId, sale] of sales) {
      prices.set(productId, Number(sale.salePrice));
    }
    return prices;
  } catch {
    return new Map();
  }
};

export async function ProductGrid({
  products,
  emptyMessage = 'No products found. Try adjusting your filters.',
}: ProductGridProps) {
  if (products.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-16 text-center">
        <Text variant="muted">{emptyMessage}</Text>
      </div>
    );
  }

  const [saved, store, flashSales] = await Promise.all([
    getSavedProductIds(),
    getStoreSettings(),
    getActiveFlashSales(products.map((product) => product.id)),
  ]);
  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://primeaccessorieskenya.store').replace(/\/+$/, '');

  return (
    <Grid cols={4} gap="md">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          priority={index < 4}
          saved={saved.has(product.id)}
          whatsappOrdering={store.orderingMode === 'whatsapp'}
          flashSalePrice={flashSales.get(product.id) ?? null}
          whatsappNumber={toWhatsAppNumber(store.whatsappNumber)}
          storeName={store.name}
          siteUrl={siteUrl}
        />
      ))}
    </Grid>
  );
}
