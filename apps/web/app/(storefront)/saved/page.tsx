import { createRepositories } from '@repo/database';
import { Button, Container, Heading, Section, Text } from '@repo/ui';
import { ProductImage } from '@/components/catalog/product-image';
import { SavedItemActions } from '@/components/catalog/SavedItemActions';
import { WishlistButton } from '@/components/catalog/WishlistButton';
import { formatPrice } from '@/lib/format';
import { savedItemPricing } from '@/lib/saved-items';
import { getWishlistOwner } from '@/lib/wishlist-owner';
import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Saved items',
  description: 'Products you have saved for later.',
  robots: { index: false },
};

// Saved items differ per shopper, so this page is never cached.
export const dynamic = 'force-dynamic';

/**
 * Saved items, for signed-in customers and guests alike. A guest's items are
 * kept on this browser and move to their account when they sign in.
 */
export default async function SavedItemsPage() {
  const owner = await getWishlistOwner();
  const items = owner ? await createRepositories().wishlist.listForOwner(owner) : [];
  const isGuest = !owner?.userId;
  const pricing = await savedItemPricing(items);

  return (
    <main>
      <Section spacing="md" className="border-b border-border bg-card">
        <Container>
          <Heading as="h1" size="lg" className="mb-2">
            Saved items
          </Heading>
          <Text variant="muted">
            {items.length === 0
              ? 'Nothing saved yet.'
              : `${items.length} item${items.length === 1 ? '' : 's'} saved for later.`}
          </Text>
          {isGuest && (
            <Text variant="muted" className="mt-3 text-sm">
              These are kept on this browser only.{' '}
              <Link href="/login?callbackUrl=/saved" className="font-medium text-primary hover:underline">
                Sign in
              </Link>{' '}
              or{' '}
              <Link href="/register" className="font-medium text-primary hover:underline">
                create an account
              </Link>{' '}
              to keep them on any phone or computer.
            </Text>
          )}
        </Container>
      </Section>

      <Section>
        <Container>
          {items.length === 0 ? (
            <div className="mx-auto max-w-md rounded-xl border border-dashed border-border bg-muted/30 px-6 py-16 text-center">
              <Heading as="h2" size="sm" className="mb-3">
                No saved items
              </Heading>
              <Text variant="muted" className="mb-6">
                Tap the heart on any product to keep it here for later.
              </Text>
              <Button asChild>
                <Link href="/products">Browse products</Link>
              </Button>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const image = item.product.images[0];
                const price = pricing.price(item);
                const chosenVariant = pricing.variant(item);

                return (
                  <li
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
                  >
                    <Link href={`/products/${item.product.slug}`} className="block">
                      <ProductImage
                        src={image?.url}
                        alt={image?.alt ?? item.product.name}
                        className="aspect-square"
                      />
                    </Link>
                    <div className="flex flex-1 flex-col gap-2 p-4">
                      <Text variant="muted" className="text-xs font-medium text-primary">
                        {item.product.brand?.name}
                      </Text>
                      <Link
                        href={`/products/${item.product.slug}`}
                        className="font-medium leading-snug hover:text-primary"
                      >
                        {item.product.name}
                      </Link>
                      {/* Which one was saved. The price below is that variant's,
                          so without this a two-colour product looks mispriced. */}
                      {chosenVariant && (
                        <Text variant="muted" className="text-xs">
                          {chosenVariant}
                        </Text>
                      )}
                      <Text className="font-semibold">{formatPrice(price)}</Text>

                      <div className="mt-auto flex flex-col gap-2 pt-2">
                        <SavedItemActions
                          whatsappOrdering={pricing.whatsappOrdering}
                          whatsappNumber={pricing.whatsappNumber}
                          productId={item.productId}
                          variantId={item.variantId}
                          productName={item.product.name}
                          productSlug={item.product.slug}
                          productUrl={pricing.productUrl(item.product.slug)}
                          price={price}
                          priceText={formatPrice(price)}
                          variant={chosenVariant}
                          hasOptions={pricing.hasOptions(item)}
                        />
                        <WishlistButton
                          productId={item.productId}
                          productSlug={item.product.slug}
                          variantId={item.variantId}
                          initialSaved
                          showLabel
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Container>
      </Section>
    </main>
  );
}
