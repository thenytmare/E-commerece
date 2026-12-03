import type { Metadata } from 'next';
import { ProductGrid } from '@/components/catalog/product-grid';
import { ProductImage } from '@/components/catalog/product-image';
import { BannerStrip } from '@/components/BannerStrip';
import { TrustStrip } from '@/components/trust-strip';
import { formatPrice } from '@/lib/format';
import { getHomepageSections } from '@/lib/homepage';
import { getStoreSettings } from '@/lib/store';
import { Button, Container, Heading, Section, Text } from '@repo/ui';
import Image from 'next/image';
import Link from 'next/link';
import { CategoryCards, MoreCategories } from '@/components/catalog/category-cards';
import { getCachedCategoryCards, getHomeProducts } from '@/lib/catalog-cache';

/* ------------------------------------------------------------------ */
/*  SEO: Static metadata + JSON-LD structured data                    */
/* ------------------------------------------------------------------ */

export async function generateMetadata(): Promise<Metadata> {
  const store = await getStoreSettings();
  const title = `${store.name} — Quality Phone Accessories in Kenya`;
  const description =
    'Shop premium phone cases, screen protectors, chargers, earphones and accessories. ' +
    'Fast delivery across Kenya. Affordable prices, trusted quality.';

  return {
    title,
    description,
    keywords: [
      'phone accessories Kenya',
      'phone cases Nairobi',
      'screen protectors Kenya',
      'chargers Kenya',
      'earphones Kenya',
      'affordable phone accessories',
      'buy phone accessories online Kenya',
      store.name,
    ],
    openGraph: {
      title,
      description,
      type: 'website',
      locale: 'en_KE',
      siteName: store.name,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    alternates: {
      canonical: 'https://primeaccessorieskenya.store',
    },
  };
}

function JsonLd({ store }: { store: { name: string; phone: string; email: string } }) {
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: store.name,
      url: 'https://primeaccessorieskenya.store',
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: store.phone,
        email: store.email,
        contactType: 'customer service',
        areaServed: 'KE',
        availableLanguage: ['en', 'sw'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: store.name,
      url: 'https://primeaccessorieskenya.store',
      potentialAction: {
        '@type': 'SearchAction',
        target: 'https://primeaccessorieskenya.store/products?q={search_term_string}',
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

/* ------------------------------------------------------------------ */
/*  Homepage                                                          */
/* ------------------------------------------------------------------ */

export default async function HomePage() {
  const sections = await getHomepageSections();
  const store = await getStoreSettings();

  const [categories, { featured, newArrivals, bestSellers }] = await Promise.all([
    sections.featuredCategories.enabled
      ? getCachedCategoryCards()
      : Promise.resolve([]),
    getHomeProducts({
      featured: sections.featuredProducts.enabled,
      newArrivals: sections.newArrivals.enabled,
      bestSellers: sections.bestSellers.enabled,
    }),
  ]);

  const HOME_TILES = 5;
  const picked = categories.filter((category) => category.isFeatured);
  const homeTiles = (picked.length > 0 ? picked : categories).slice(0, HOME_TILES);
  const tileIds = new Set(homeTiles.map((category) => category.id));
  const otherCategories = categories.filter((category) => !tileIds.has(category.id));

  const spotlight = (featured ?? newArrivals ?? [])[0];

  return (
    <main>
      <JsonLd store={store} />

      {/* ---- Hero ---- */}
      {sections.hero.enabled && (
        <Section spacing="lg" className="overflow-hidden border-b border-border bg-card">
          <Container>
            <div className="grid items-center gap-10 lg:grid-cols-[3fr_2fr] lg:gap-16">
              <div className="max-w-xl">
                <Heading as="h1" size="xl" className="mb-5">
                  {sections.hero.title}
                </Heading>
                <Text variant="lead" className="mb-8 max-w-md">
                  {sections.hero.subtitle}
                </Text>
                <div className="flex flex-wrap items-center gap-4">
                  <Button size="lg" asChild>
                    <Link href={sections.hero.ctaLink || '/products'}>
                      {sections.hero.ctaText || 'Shop Now'}
                    </Link>
                  </Button>
                  <Button variant="outline" size="lg" asChild>
                    <Link href="/products?featured=true">Featured Deals</Link>
                  </Button>
                </div>
              </div>

              {sections.hero.imageUrl ? (
                <div className="relative hidden aspect-[4/3] overflow-hidden rounded-lg lg:block">
                  <Image
                    src={sections.hero.imageUrl}
                    alt=""
                    fill
                    sizes="(max-width: 1024px) 0px, 40vw"
                    className="object-cover"
                    priority
                  />
                </div>
              ) : spotlight ? (
                <Link
                  href={`/products/${spotlight.slug}`}
                  className="group hidden justify-self-end lg:block lg:w-full lg:max-w-sm"
                >
                  <div className="overflow-hidden rounded-2xl bg-muted">
                    <ProductImage
                      src={spotlight.images[0]?.url}
                      alt={spotlight.name}
                      priority
                    />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-4">
                    <span className="line-clamp-1 font-medium group-hover:underline">
                      {spotlight.name}
                    </span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {formatPrice(spotlight.variants[0]?.price ?? spotlight.basePrice)}
                    </span>
                  </div>
                </Link>
              ) : null}
            </div>
          </Container>
        </Section>
      )}

      {/* ---- Value proposition strip ---- */}
      <TrustStrip />

      {/* ---- Promotional banners ---- */}
      <BannerStrip position="homepage" />

      {/* ---- Shop by Category (image tiles) ---- */}
      {sections.featuredCategories.enabled && categories.length > 0 && (
        <Section>
          <Container>
            <Heading size="lg" className="mb-6">
              Shop by Category
            </Heading>
            <CategoryCards categories={homeTiles} />
            <MoreCategories categories={otherCategories} />
            <div className="mt-8 flex justify-center">
              <Button
                size="lg"
                asChild
                className="w-full rounded-full sm:w-auto sm:px-10"
              >
                <Link href="/products">See all products</Link>
              </Button>
            </div>
          </Container>
        </Section>
      )}

      {/* ---- Featured Products ---- */}
      {sections.featuredProducts.enabled && featured && featured.length > 0 && (
        <Section>
          <Container>
            <div className="mb-6 flex items-end justify-between gap-4">
              <Heading size="lg">Featured Products</Heading>
              <Button variant="link" asChild>
                <Link href="/products?featured=true">View all</Link>
              </Button>
            </div>
            <ProductGrid products={featured} />
          </Container>
        </Section>
      )}

      {/* ---- New Arrivals ---- */}
      {sections.newArrivals.enabled && newArrivals && newArrivals.length > 0 && (
        <Section>
          <Container>
            <div className="mb-6 flex items-end justify-between gap-4">
              <Heading size="lg">New Arrivals</Heading>
              <Button variant="link" asChild>
                <Link href="/products?sort=newest">View all</Link>
              </Button>
            </div>
            <ProductGrid products={newArrivals} />
          </Container>
        </Section>
      )}

      {/* ---- Best Sellers ---- */}
      {sections.bestSellers.enabled && bestSellers && bestSellers.length > 0 && (
        <Section>
          <Container>
            <div className="mb-6 flex items-end justify-between gap-4">
              <Heading size="lg">Best Sellers</Heading>
              <Button variant="link" asChild>
                <Link href="/products?sort=popular">Shop best sellers</Link>
              </Button>
            </div>
            <ProductGrid products={bestSellers} />
          </Container>
        </Section>
      )}

      {/* ---- WhatsApp CTA ---- */}
      {store.whatsappNumber && (
        <Section className="bg-muted/50">
          <Container>
            <div className="mx-auto max-w-lg text-center">
              <Heading size="md" className="mb-3">
                Need help choosing?
              </Heading>
              <Text className="mb-6 text-muted-foreground">
                Chat with us on WhatsApp for personalised recommendations and
                quick answers.
              </Text>
              <Button size="lg" asChild className="rounded-full">
                <a
                  href={`https://wa.me/${store.whatsappNumber.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Chat on WhatsApp
                </a>
              </Button>
            </div>
          </Container>
        </Section>
      )}
    </main>
  );
}
