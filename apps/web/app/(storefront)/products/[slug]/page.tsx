import { ProductGrid } from '@/components/catalog/product-grid';
import { ProductDetailView } from '@/components/catalog/ProductDetailView';
import { ProductJsonLd } from '@/components/catalog/ProductJsonLd';
import { StarRating } from '@/components/catalog/StarRating';
import { ProductAssurances } from '@/components/catalog/product-assurances';
import { ProductReviews } from '@/components/catalog/ProductReviews';
import { WishlistButton } from '@/components/catalog/WishlistButton';
import { getCatalogRepos } from '@/lib/catalog';
import { getStoreSettings } from '@/lib/store';
import { getWishlistOwner } from '@/lib/wishlist-owner';
import { getPublicProduct, getRatingSummary } from '@/lib/request-cache';
import { toClientProductDetail } from '@/lib/catalog-dtos';
import { Container, Heading, Section, Text } from '@repo/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * The product photo, resized for a link preview.
 *
 * Product photos are uploaded at full size — often two megabytes or more.
 * WhatsApp, which is how most of our links get shared, gives up on a preview
 * image that heavy and shows a bare link with no picture. Routing it through
 * Next's image optimiser brings a 2.2 MB photo down to roughly 220 KB.
 *
 * The optimiser answers with WebP for clients that ask for it and PNG for
 * those that don't, and sets `Vary: Accept`, so a crawler that cannot read
 * WebP still gets a picture it can use.
 *
 * 828px is one of Next's built-in widths and is comfortably above the 600px
 * that Facebook and WhatsApp want before they will draw the large card.
 *
 * An image hosted somewhere else is returned untouched: the optimiser only
 * accepts outside hosts listed in `images.remotePatterns`, and none are.
 */
function previewImageUrl(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (!src.startsWith('/')) return src;
  return `/_next/image?url=${encodeURIComponent(src)}&w=828&q=70`;
}

/** Plain text, no HTML tags, cut at a word near 155 characters (the length search results show). */
function plainSnippet(html: string | null | undefined, max = 155): string {
  const text = (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 0) || max).trimEnd()}...`;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const repos = getCatalogRepos();
  const product = await getPublicProduct(slug);

  if (!product) {
    return { title: 'Product Not Found' };
  }

  // Search engines want a description on every page. Use the SEO text, then the
  // short text, then the start of the full description, and as a last resort a
  // plain sentence, so no product page is ever left without one.
  const description = (
    product.seoDescription?.trim() ||
    product.shortDescription?.trim() ||
    plainSnippet(product.description) ||
    `Buy ${product.name} at Prime Accessories Kenya. Delivery across Kenya.`
  );
  const image = previewImageUrl(product.images[0]?.url);

  return {
    title: product.seoTitle ?? product.name,
    description,
    // Canonical + OG image so a shared product link previews properly and
    // filtered variants of the same page don't compete in search results.
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      type: 'website',
      title: product.seoTitle ?? product.name,
      description,
      url: `/products/${product.slug}`,
      images: image ? [{ url: image, alt: product.name }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: product.seoTitle ?? product.name,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const repos = getCatalogRepos();
  const [product, settings] = await Promise.all([
    getPublicProduct(slug),
    getStoreSettings(),
  ]);

  if (!product) {
    notFound();
  }

  // These reads do not depend on each other, so they run together. Run one
  // after another, each await waits again behind other requests when the
  // server is busy (load test: product page p95 2.8 s at saturation).
  const [flashSale, related, ratingSummary, wishlistOwner] = await Promise.all([
    // An active flash sale overrides the variant price for the duration of
    // its window (see Admin → Marketing → Flash Sales).
    repos.flashSale.getActiveForProduct(product.id),
    // Related products: same brand + same category, excluding current
    repos.product.findMany({
      brandId: product.brandId,
      categoryId: product.categoryId,
      isActive: true,
      limit: 4,
    }),
    getRatingSummary(product.id),
    getWishlistOwner(),
  ]);
  const relatedProducts = related.items.filter(p => p.id !== product.id).slice(0, 4);
  const whatsappOrdering = settings.orderingMode === 'whatsapp';
  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://primeaccessorieskenya.store').replace(/\/+$/, '');

  // Structured-data inputs, taken from the same values the page renders so the
  // markup can't drift from what a shopper actually sees.
  const defaultVariant = product.variants[0];
  const listedPrice = defaultVariant ? Number(defaultVariant.price) : Number(product.basePrice);
  const jsonLdPrice = flashSale
    ? Math.min(listedPrice, Number(flashSale.salePrice))
    : listedPrice;
  const inStock = product.variants.some(
    (variant) => (variant.inventory?.quantity ?? 0) - (variant.inventory?.reserved ?? 0) > 0
  );
  // Saved state (signed in or guest), so the heart renders correctly on
  // first paint instead of flickering after hydration.
  const isSaved = wishlistOwner ? await repos.wishlist.has(wishlistOwner, product.id) : false;

  return (
    // Room at the bottom on phones, so the purchase bar never covers the footer.
    <main className="pb-20 lg:pb-0">
      <ProductJsonLd
        name={product.name}
        description={product.seoDescription ?? product.shortDescription}
        sku={defaultVariant?.sku}
        brand={product.brand.name}
        category={product.category.name}
        images={product.images.map((image) => image.url)}
        price={jsonLdPrice}
        inStock={whatsappOrdering ? undefined : inStock}
        url={`/products/${product.slug}`}
        ratingValue={ratingSummary.average}
        reviewCount={ratingSummary.count}
      />
      <Section spacing="md" className="border-b border-border">
        <Container>
          {/* Breadcrumb */}
          <nav className="mb-4 text-sm text-muted-foreground" aria-label="Breadcrumb">
            <Link href="/products" className="hover:text-foreground">
              Products
            </Link>
            <span className="mx-2">/</span>
            <Link href={`/categories/${product.category.slug}`} className="hover:text-foreground">
              {product.category.name}
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground">{product.name}</span>
          </nav>

          {/* Photo on the left; name, price and buy buttons beside it (below it on a phone). */}
          <ProductDetailView
            product={toClientProductDetail(product)}
            whatsappNumber={settings.whatsappNumber}
            whatsappOrdering={whatsappOrdering}
            productUrl={`${siteUrl}/products/${product.slug}`}
            flashSalePrice={flashSale ? Number(flashSale.salePrice) : null}
            flashSaleEndsAt={flashSale ? flashSale.endsAt.toISOString() : null}
            heading={
              <div className="mb-5 space-y-3">
                <Text variant="muted" className="text-xs font-medium text-primary">
                  {product.brand.name}
                </Text>
                <Heading as="h1" size="lg">
                  {product.name}
                </Heading>
                {ratingSummary.count > 0 && ratingSummary.average !== null ? (
                  <a href="#reviews" className="inline-flex items-center gap-2 text-sm hover:underline">
                    <StarRating value={ratingSummary.average} />
                    <span className="text-muted-foreground">
                      {ratingSummary.average.toFixed(1)} ({ratingSummary.count} review
                      {ratingSummary.count === 1 ? '' : 's'})
                    </span>
                  </a>
                ) : null}
              </div>
            }
            footer={
              <div className="mt-6 space-y-5">
                <ProductAssurances />
                {product.shortDescription && <Text className="text-muted-foreground">{product.shortDescription}</Text>}
                <WishlistButton
                  productId={product.id}
                  productSlug={product.slug}
                  initialSaved={isSaved}
                  showLabel
                />
              </div>
            }
          />
        </Container>
      </Section>

      {/* Features */}
      {product.features.length > 0 && (
        <Section className="bg-muted/30">
          <Container>
            <Heading size="md" className="mb-4">
              Key Features
            </Heading>
            <ul className="grid gap-3 sm:grid-cols-2">
              {product.features.map((feature) => (
                <li key={feature.id} className="flex items-start gap-2 text-sm">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" />
                  {feature.text}
                </li>
              ))}
            </ul>
          </Container>
        </Section>
      )}

      {/* Specifications */}
      {product.specs.length > 0 && (
        <Section>
          <Container>
            <Heading size="md" className="mb-6">
              Specifications
            </Heading>
            <div className="grid gap-6 md:grid-cols-2">
              {Object.entries(
                product.specs.reduce<Record<string, typeof product.specs>>((groups, spec) => {
                  const group = groups[spec.groupName] ?? [];
                  group.push(spec);
                  groups[spec.groupName] = group;
                  return groups;
                }, {})
              ).map(([groupName, specs]) => (
                <div key={groupName} className="rounded-xl border border-border bg-card p-6">
                  <Heading as="h3" size="xs" className="mb-4">
                    {groupName}
                  </Heading>
                  <dl className="space-y-3">
                    {specs.map((spec) => (
                      <div key={spec.id} className="flex justify-between gap-4 text-sm">
                        <dt className="text-muted-foreground">{spec.key}</dt>
                        <dd className="text-right font-medium">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </Container>
        </Section>
      )}

      {/* Box Contents */}
      {product.boxContents.length > 0 && (
        <Section className="bg-muted/30">
          <Container>
            <Heading size="md" className="mb-4">
              In the Box
            </Heading>
            <ul className="grid gap-2 sm:grid-cols-2">
              {product.boxContents.map((item) => (
                <li key={item.id} className="text-sm text-muted-foreground">
                  • {item.item}
                </li>
              ))}
            </ul>
          </Container>
        </Section>
      )}

      <div id="reviews">
        <ProductReviews productId={product.id} productSlug={product.slug} />
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <Section>
          <Container>
            <Heading size="md" className="mb-6">
              You May Also Like
            </Heading>
            <ProductGrid products={relatedProducts} emptyMessage="" />
          </Container>
        </Section>
      )}
    </main>
  );
}
