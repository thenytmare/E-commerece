'use server';

import { auth } from '@/auth';
import { resolveCart } from '@/lib/cart';
import { addressSchema } from '@/lib/validations/checkout';
import { rememberGuestOrder } from '@/lib/guest-orders';
import { clientIdentifier, rateLimit, retryMessage } from '@/lib/rate-limit';
import { createRepositories } from '@repo/database';
import { deliveryFeeFor, isCashOnDeliveryAvailable, isDeliveryZone } from '@repo/config';
import { getPaymentSettings } from '@/lib/payment-settings';
import { getStoreSettings } from '@/lib/store';
import { META_CONSENT_VERSION } from '@/lib/cookie-consent';
import { parseAttributionJson } from '@/lib/attribution';
import { getClientIp, getClientUserAgent } from '@/lib/request-context';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

export type CheckoutActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
};

const guestEmailSchema = z.string().trim().email('Enter a valid email address.').max(200);

export async function placeOrderAction(
  _prevState: CheckoutActionState | null,
  formData: FormData
): Promise<CheckoutActionState> {
  const store = await getStoreSettings();
  if (store.orderingMode === 'whatsapp') {
    return { error: 'New orders are placed on WhatsApp. Visit a product page to confirm availability.' };
  }

  // Checkout no longer requires an account. Requiring one is a well-known
  // cart-abandonment driver, and nothing about placing an order actually
  // needed a user record — Order.userId was already nullable.
  const session = await auth();
  const userId = session?.user?.id ?? null;

  // Defense in depth — order creation is already bounded by real cart and
  // inventory state, but nothing stopped a script from hammering this action.
  const limit = await rateLimit(`place-order:${await clientIdentifier()}`, 10, 5 * 60_000);
  if (!limit.allowed) {
    return { error: retryMessage(limit.retryAfterSeconds) };
  }

  const repos = createRepositories();
  const { cart } = await resolveCart();

  if (!cart || cart.items.length === 0) {
    return { error: 'Your cart is empty' };
  }

  const addressId = String(formData.get('addressId') ?? '');
  const notes = String(formData.get('notes') ?? '').trim();

  // Delivery option and location. Checked against the shared delivery table;
  // the fee itself is worked out again inside createFromCart.
  const deliveryZoneRaw = formData.get('deliveryZone');
  if (!isDeliveryZone(deliveryZoneRaw)) {
    return { fieldErrors: { deliveryZone: 'Choose a delivery option.' } };
  }
  const deliveryZone = deliveryZoneRaw;
  const deliveryLocation =
    deliveryZone === 'PICKUP' ? null : String(formData.get('deliveryLocation') ?? '').trim();
  if (deliveryFeeFor(deliveryZone, deliveryLocation) === null) {
    return { fieldErrors: { deliveryLocation: 'Choose your location from the list.' } };
  }

  // Guests get their order updates by email, so it's required for them and
  // ignored for signed-in customers (whose account address is used instead).
  let guestEmail: string | undefined;
  if (!userId) {
    const parsedEmail = guestEmailSchema.safeParse(formData.get('guestEmail') ?? '');
    if (!parsedEmail.success) {
      return { fieldErrors: { guestEmail: parsedEmail.error.issues[0]!.message } };
    }
    guestEmail = parsedEmail.data;
  }

  let resolvedAddressId = addressId || undefined;

  if (!resolvedAddressId) {
    // County and town follow from the delivery choice, so the customer isn't
    // asked twice. Shop pickup only needs a name and phone number.
    let county = formData.get('county');
    let city = formData.get('city');
    let street = formData.get('street');
    if (deliveryZone === 'PICKUP') {
      county = 'Nairobi';
      city = 'Shop pickup';
      street = store.address;
    } else if (deliveryZone === 'NAIROBI') {
      county = 'Nairobi';
      city = deliveryLocation;
    } else {
      // Outside Nairobi: the county; outside Kenya: the country.
      county = deliveryLocation;
    }

    const parsed = addressSchema.safeParse({
      name: formData.get('name'),
      phone: formData.get('phone'),
      county,
      city,
      street,
      postalCode: formData.get('postalCode') || undefined,
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      return { fieldErrors };
    }

    const address = userId
      ? await repos.address.createForUser(userId, parsed.data)
      : await repos.address.createForGuest(parsed.data);
    resolvedAddressId = address.id;
  } else if (userId) {
    const existing = await repos.address.findByIdForUser(resolvedAddressId, userId);
    if (!existing) {
      return { error: 'Invalid shipping address selected' };
    }
  } else {
    // A guest can't select a saved address — there are none to select.
    return { error: 'Please enter a delivery address.' };
  }

  const couponCode = String(formData.get('couponCode') ?? '').trim() || undefined;
  const metaTrackingConsent = formData.get('metaTrackingConsent') === META_CONSENT_VERSION;
  const consentedAttribution = metaTrackingConsent
    ? parseAttributionJson(String(formData.get('attribution') ?? ''))
    : null;
  const [clientIp, userAgent] = metaTrackingConsent
    ? await Promise.all([getClientIp(), getClientUserAgent()])
    : [null, null];
  const attribution = {
    metaTrackingConsent,
    ...(consentedAttribution ?? {}),
    ...(metaTrackingConsent ? { clientIp, userAgent, consentVersion: META_CONSENT_VERSION } : {}),
  };

  // Nairobi customers choose here whether to pay now or pay the rider in cash.
  // Checked before the order exists, so nobody ends up with an order on a
  // method that is not allowed.
  const payOnDelivery = formData.get('paymentChoice') === 'cod';
  if (payOnDelivery) {
    const { methods } = await getPaymentSettings();
    if (!methods.cod || !isCashOnDeliveryAvailable(deliveryZone)) {
      return { error: 'Pay on delivery is only available for Nairobi deliveries.' };
    }
  }

  let orderNumber: string;
  let orderId: string;
  try {
    const order = await repos.order.createFromCart({
      cart,
      userId,
      addressId: resolvedAddressId,
      notes: notes || undefined,
      couponCode,
      guestEmail,
      deliveryZone,
      deliveryLocation,
      attribution,
    });
    orderNumber = order.orderNumber;
    orderId = order.id;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to place order';
    return { error: message };
  }

  // Signed cookie so this browser can reach the order it just placed. Without
  // it a guest would be redirected to a payment page they have no way to open.
  if (!userId) {
    await rememberGuestOrder(orderNumber);
  }

  revalidatePath('/cart');
  revalidatePath('/', 'layout');
  revalidatePath('/account/orders');

  // Must stay outside the try/catch above. redirect() signals navigation by
  // throwing, so catching it here would swallow the redirect and leave the
  // customer on the checkout form with their order already created, their
  // stock already reserved, and their cart already emptied.
  if (payOnDelivery) {
    try {
      await repos.order.placeCashOnDelivery(orderId);

      revalidatePath('/account/orders');
    } catch (error) {
      // The order exists, so never lose it. Send the customer to the payment
      // page instead, where they can still pay.
      console.error('Could not set Cash on Delivery at checkout', {
        orderNumber,
        error: error instanceof Error ? error.message : 'unknown',
      });
      redirect(`/orders/${orderNumber}/pay`);
    }
    redirect(`/orders/${orderNumber}?cod=1`);
  }

  redirect(`/orders/${orderNumber}/pay`);
}
