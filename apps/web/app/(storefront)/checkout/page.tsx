import { CheckoutClient } from '@/components/checkout/CheckoutClient';
import { calculateOrderTotals } from '@/lib/checkout';
import { auth } from '@/auth';
import { resolveCart } from '@/lib/cart';
import { isCartItemAvailable } from '@/lib/cart-view';
import { getPaymentSettings } from '@/lib/payment-settings';
import { variantLabel } from '@/lib/variant-label';
import { getStoreSettings } from '@/lib/store';
import { createRepositories } from '@repo/database';
import { Container, Grid, Heading, Section, Text } from '@repo/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Checkout',
  description: 'Complete your Prime Accessories Kenya order.',
};

export default async function CheckoutPage() {
  const store = await getStoreSettings();
  if (store.orderingMode === 'whatsapp') redirect('/cart');

  // Guests can check out; an account is optional.
  const session = await auth();
  const { cart } = await resolveCart();

  if (!cart || cart.items.length === 0) {
    redirect('/cart');
  }

  // A hidden or removed product blocks checkout. Send the customer back to the
  // cart, where it is marked "No longer available".
  if (cart.items.some((item) => !isCartItemAvailable(item))) {
    redirect('/cart');
  }

  const repos = createRepositories();
  const addresses = session?.user?.id
    ? await repos.address.findByUserId(session.user.id)
    : [];

  // Totals and line items are computed here (server) and handed to the
  // client component as plain numbers — the cart/checkout helpers depend on
  // `next/headers` and cannot be pulled into a client bundle.
  const { subtotal, unitPrices } = await calculateOrderTotals(cart);
  const { methods } = await getPaymentSettings();
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const lines = cart.items.map((item) => ({
    id: item.id,
    productId: item.variant.productId,
    name: item.variant.product.name,
    detail: variantLabel(item.variant.attributes),
    quantity: item.quantity,
    // Uses the same flash-sale-aware price the order will be charged at.
    lineTotal: unitPrices.get(item.variantId)! * item.quantity,
  }));

  return (
    <main>
      <Section spacing="md" className="border-b border-border bg-card">
        <Container>
          <Heading as="h1" size="lg" className="mb-2">
            Checkout
          </Heading>
          <Text variant="muted">
            <Link href="/cart" className="underline-offset-4 hover:underline">
              Back to cart
            </Link>
          </Text>
        </Container>
      </Section>

      <Section>
        <Container>
          <Grid cols={1} gap="lg" className="lg:grid-cols-[1fr_360px]">
            <CheckoutClient
              isGuest={!session?.user?.id}
              addresses={addresses}
              subtotal={subtotal}
              storeAddress={store.address}
              codEnabled={methods.cod}
              itemCount={itemCount}
              lines={lines}
            />
          </Grid>
        </Container>
      </Section>
    </main>
  );
}
