'use server';

import { createRepositories, type WhatsAppOrderIntentSummary } from '@repo/database';
import { requirePermission } from './auth';
import { variantLabel } from '@/lib/variant-label';
import { revalidatePath } from 'next/cache';

const repos = createRepositories();

export interface WhatsAppOrderProductLookup {
  productId: string;
  productName: string;
  variants: { id: string; sku: string; label: string; price: number; available: number }[];
  /** Recent, unclaimed "Order on WhatsApp" taps for this product, newest first. */
  intents: (Omit<WhatsAppOrderIntentSummary, 'price'> & { price: number })[];
}

export type WhatsAppOrderLookupState = { product?: WhatsAppOrderProductLookup; error?: string };

/**
 * Staff paste the product link straight out of the WhatsApp conversation —
 * it's already sitting right there in the message — rather than hunting for
 * the product again in the catalog. That means the input is often the whole
 * message, with other words both before AND after the URL (e.g. "... Is it
 * available?"), so we pull out just the slug itself rather than splitting
 * the string and hoping nothing else follows it on the same line.
 */
function slugFromPastedLink(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/products\/([a-z0-9-]+)/i);
  if (urlMatch?.[1]) return urlMatch[1];
  // No "/products/" in what was pasted — treat it as a bare slug, taking
  // only the leading run of slug characters in case other text follows it.
  const bareMatch = trimmed.match(/^[a-z0-9-]+/i);
  return bareMatch?.[0] ?? '';
}

export async function findWhatsAppProductForOrderAction(
  _prev: WhatsAppOrderLookupState,
  formData: FormData
): Promise<WhatsAppOrderLookupState> {
  await requirePermission('orders.write');

  const slug = slugFromPastedLink(String(formData.get('productLink') ?? ''));
  if (!slug) return { error: 'Paste the product link from the WhatsApp message, or its slug.' };

  const product = await repos.product.findBySlug(slug);
  if (!product) return { error: `No product found for "${slug}".` };

  const intents = await repos.whatsAppOrderIntent.listRecentUnclaimed(product.id);

  return {
    product: {
      productId: product.id,
      productName: product.name,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        label: variantLabel(variant.attributes) || 'Default',
        price: Number(variant.price),
        available: Math.max(0, (variant.inventory?.quantity ?? 0) - (variant.inventory?.reserved ?? 0)),
      })),
      intents: intents.map((intent) => ({ ...intent, price: Number(intent.price) })),
    },
  };
}

export type LogWhatsAppOrderState = { success?: boolean; orderNumber?: string; error?: string };

export async function logWhatsAppOrderAction(
  _prev: LogWhatsAppOrderState,
  formData: FormData
): Promise<LogWhatsAppOrderState> {
  await requirePermission('orders.write');

  const productId = String(formData.get('productId') ?? '').trim();
  const variantId = String(formData.get('variantId') ?? '').trim();
  const quantity = Number(formData.get('quantity'));
  const unitPrice = Number(formData.get('unitPrice'));
  const shippingFee = Number(formData.get('shippingFee') ?? 0);
  const customerName = String(formData.get('customerName') ?? '').trim();
  const customerPhone = String(formData.get('customerPhone') ?? '').trim();
  const county = String(formData.get('county') ?? '').trim();
  const city = String(formData.get('city') ?? '').trim();
  const street = String(formData.get('street') ?? '').trim();
  const deliveryNote = String(formData.get('deliveryNote') ?? '').trim();
  const paymentMethod = String(formData.get('paymentMethod') ?? '').trim();
  const staffNote = String(formData.get('staffNote') ?? '').trim();
  const intentId = String(formData.get('intentId') ?? '').trim();

  if (!productId || !variantId) return { error: 'Choose the product and the option that was ordered.' };
  if (!Number.isInteger(quantity) || quantity < 1) return { error: 'Quantity must be at least 1.' };
  if (!Number.isFinite(unitPrice) || unitPrice < 0) return { error: 'Enter the price actually agreed.' };
  if (!Number.isFinite(shippingFee) || shippingFee < 0) return { error: 'Enter a valid delivery fee, or 0.' };
  if (!customerName || !customerPhone) return { error: "Enter the customer's name and phone number." };
  if (!county || !city || !street) {
    return { error: 'Enter a county, city/town and street — write "Pickup" if nothing is being delivered.' };
  }
  if (!paymentMethod) return { error: 'Say how the customer paid, e.g. "M-Pesa till 123456".' };

  try {
    const order = await repos.order.createFromWhatsAppLog({
      productId,
      variantId,
      quantity,
      unitPrice,
      shippingFee,
      customerName,
      customerPhone,
      county,
      city,
      street,
      deliveryNote: deliveryNote || null,
      paymentMethod,
      staffNote: staffNote || null,
      intentId: intentId || null,
    });

    revalidatePath('/admin/orders');
    return { success: true, orderNumber: order.orderNumber };
  } catch (error) {
    console.error('Failed to log WhatsApp order:', error);
    const message = error instanceof Error ? error.message : 'Could not log this sale.';
    return { error: message };
  }
}
