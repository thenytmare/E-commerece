import { ProductCardActions } from '@/components/catalog/ProductCardActions';
import { ProductImage } from '@/components/catalog/product-image';
import { formatPrice, toNumber } from '@/lib/format';
import { variantLabel } from '@/lib/variant-label';
import type { ProductListItem } from '@repo/database';
import { Text } from '@repo/ui';
import Link from 'next/link';

interface ProductCardProps {
  product: ProductListItem;
  priority?: boolean;
  /** Is it on the signed-in shopper's saved list? */
  saved?: boolean;
  flashSalePrice?: number | null;
  whatsappNumber: string;
  whatsappOrdering: boolean;
  storeName: string;
  /** Full address of the site, for the product link in WhatsApp messages. */
  siteUrl: string;
}

export function ProductCard({
  product,
  priority,
  saved = false,
  flashSalePrice = null,
  whatsappNumber,
  whatsappOrdering,
  storeName,
  siteUrl,
}: ProductCardProps) {
  const defaultVariant = product.variants[0];
  const listPrice = toNumber(defaultVariant?.price ?? product.basePrice);
  const onFlashSale = typeof flashSalePrice === 'number' && flashSalePrice < listPrice;
  const price = onFlashSale ? flashSalePrice : listPrice;
  const compareAt = onFlashSale ? listPrice : (defaultVariant?.compareAtPrice ?? product.compareAtPrice);
  const featuredImage = product.images[0];

  // Stock status on the card itself, so a shopper doesn't click through only
  // to find the product is sold out.
  const inventory = defaultVariant?.inventory;
  const available = !whatsappOrdering && inventory ? inventory.quantity - inventory.reserved : null;
  const isSoldOut = available !== null && available <= 0;
  const isLowStock = available !== null && available > 0 && available <= 5;

  return (
    // The picture and text open the product; the buttons underneath sit
    // outside that link, so each tap does exactly one thing.
    <div className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-soft transition-shadow hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <div className="relative">
        <ProductImage
          src={featuredImage?.url}
          alt={featuredImage?.alt ?? product.name}
          priority={priority}
        />
        {isSoldOut ? (
          <span className="absolute left-2 top-2 rounded-md bg-foreground/85 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-background">
            Sold out
          </span>
        ) : isLowStock ? (
          <span className="absolute left-2 top-2 rounded-md bg-warning px-2 py-1 text-xs font-semibold uppercase tracking-wide text-warning-foreground">
            Only {available} left
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3 pb-3 sm:p-4 sm:pb-3">
        <Text variant="muted" className="text-xs">
          {product.brand.name}
        </Text>
        <Text className="line-clamp-2 font-medium leading-snug">{product.name}</Text>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Text className="font-semibold">{formatPrice(price)}</Text>
          {compareAt && toNumber(compareAt) > toNumber(price) ? (
            <Text variant="muted" className="text-sm line-through">
              {formatPrice(compareAt)}
            </Text>
          ) : null}
        </div>
      </div>
      </Link>
      <ProductCardActions
        productId={product.id}
        productSlug={product.slug}
        productName={product.name}
        price={toNumber(price)}
        priceText={formatPrice(price)}
        whatsappOrdering={whatsappOrdering}
        variantDescription={variantLabel(defaultVariant?.attributes)}
        variantId={defaultVariant?.id ?? null}
        hasOptions={product._count.variants > 1}
        soldOut={isSoldOut}
        saved={saved}
        whatsappNumber={whatsappNumber}
        storeName={storeName}
        productUrl={`${siteUrl}/products/${product.slug}`}
      />
    </div>
  );
}
