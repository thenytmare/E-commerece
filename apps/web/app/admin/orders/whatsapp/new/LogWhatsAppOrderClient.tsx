'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  findWhatsAppProductForOrderAction,
  logWhatsAppOrderAction,
  type WhatsAppOrderProductLookup,
} from '@/lib/actions/admin-whatsapp-orders';
import { FormSection } from '@/components/admin/forms/FormSection';
import { FormField } from '@/components/admin/forms/FormField';
import { FormActions } from '@/components/admin/forms/FormActions';
import { formatDate, formatPrice } from '@/lib/format';

const inputClass =
  'block w-full min-h-[44px] rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

function Notice({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        error
          ? 'rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground'
          : 'rounded-md border border-green-600/30 bg-green-600/10 p-3 text-sm text-foreground'
      }
    >
      {error ?? success}
    </p>
  );
}

/** Step 1: find the product the customer ordered, from its own WhatsApp link. */
function ProductLookup({ onFound }: { onFound: (product: WhatsAppOrderProductLookup) => void }) {
  const [state, lookup, pending] = useActionState(findWhatsAppProductForOrderAction, {});

  useEffect(() => {
    if (state.product) onFound(state.product);
  }, [state.product, onFound]);

  return (
    <FormSection
      title="Which product?"
      description="Paste the product link straight out of the WhatsApp message — it's already in there."
    >
      <form action={lookup} className="flex flex-col gap-4">
        <FormField id="productLink" label="Product link or slug" required>
          <input
            id="productLink"
            name="productLink"
            placeholder="https://primeaccessorieskenya.store/products/havit-sk875bt-..."
            className={inputClass}
            required
          />
        </FormField>
        <Notice error={state.error} />
        <FormActions submitText="Find product" isSubmitting={pending} />
      </form>
    </FormSection>
  );
}

/** Step 2: the actual sale — who bought it, what, and how they paid. */
function OrderForm({ product, onReset }: { product: WhatsAppOrderProductLookup; onReset: () => void }) {
  const [state, submit, pending] = useActionState(logWhatsAppOrderAction, {});
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? '');
  const [intentId, setIntentId] = useState('');
  const selectedVariant = product.variants.find((variant) => variant.id === variantId);

  if (state.success) {
    return (
      <FormSection title="Sale logged">
        <Notice success={`Order ${state.orderNumber} created. Stock has been reserved and it's confirmed in your reports.`} />
        <div className="flex gap-3">
          <Link href="/admin/orders" className="text-sm font-medium text-primary underline underline-offset-4">
            View orders
          </Link>
          <button type="button" onClick={onReset} className="text-sm font-medium text-primary underline underline-offset-4">
            Log another sale
          </button>
        </div>
      </FormSection>
    );
  }

  return (
    <form action={submit} className="flex flex-col gap-6">
      <input type="hidden" name="productId" value={product.productId} />
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="intentId" value={intentId} />

      <FormSection title={product.productName} description="Confirm which option was ordered and the price actually agreed.">
        <FormField id="variantId-select" label="Option" required>
          <select
            id="variantId-select"
            className={inputClass}
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
          >
            {product.variants.map((variant) => (
              <option key={variant.id} value={variant.id} disabled={variant.available < 1}>
                {variant.label} — {formatPrice(variant.price)} ({variant.available} in stock)
              </option>
            ))}
          </select>
        </FormField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField id="quantity" label="Quantity" required>
            <input id="quantity" name="quantity" type="number" min={1} defaultValue={1} className={inputClass} required />
          </FormField>
          <FormField
            id="unitPrice"
            label="Price per item"
            description="What was actually agreed over WhatsApp — edit if it differs from the list price."
            required
          >
            <input
              id="unitPrice"
              name="unitPrice"
              type="number"
              min={0}
              step="0.01"
              defaultValue={selectedVariant?.price ?? 0}
              className={inputClass}
              required
            />
          </FormField>
        </div>

        <FormField id="shippingFee" label="Delivery fee" description="0 for pickup or a price that already included delivery.">
          <input id="shippingFee" name="shippingFee" type="number" min={0} step="0.01" defaultValue={0} className={inputClass} />
        </FormField>
      </FormSection>

      {product.intents.length > 0 && (
        <FormSection
          title="Link a WhatsApp click (optional)"
          description="If one of these matches, the sale carries real ad attribution and reports a genuine Purchase to Meta. If none match, leave it unlinked — the order is still logged correctly."
        >
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="intentRadio" checked={intentId === ''} onChange={() => setIntentId('')} />
              Don&apos;t link one
            </label>
            {product.intents.map((intent) => (
              <label key={intent.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="intentRadio"
                  checked={intentId === intent.id}
                  onChange={() => setIntentId(intent.id)}
                />
                {formatDate(new Date(intent.createdAt))} · {formatPrice(intent.price)}
                {!intent.metaTrackingConsent && ' (no ad-tracking consent — won’t report to Meta)'}
              </label>
            ))}
          </div>
        </FormSection>
      )}

      <FormSection title="Customer">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField id="customerName" label="Name" required>
            <input id="customerName" name="customerName" className={inputClass} required />
          </FormField>
          <FormField id="customerPhone" label="Phone" required>
            <input id="customerPhone" name="customerPhone" className={inputClass} required />
          </FormField>
        </div>
        <FormField id="deliveryNote" label="Delivery note" description={'e.g. "Pickup at the shop" or "Rider to Kilimani"'}>
          <input id="deliveryNote" name="deliveryNote" className={inputClass} />
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormField id="county" label="County" required description='Write "Pickup" if nothing is being delivered.'>
            <input id="county" name="county" className={inputClass} required />
          </FormField>
          <FormField id="city" label="City / town" required>
            <input id="city" name="city" className={inputClass} required />
          </FormField>
          <FormField id="street" label="Street" required>
            <input id="street" name="street" className={inputClass} required />
          </FormField>
        </div>
      </FormSection>

      <FormSection title="Payment">
        <FormField id="paymentMethod" label="How they paid" description='e.g. "M-Pesa till 123456", "Cash on pickup"' required>
          <input id="paymentMethod" name="paymentMethod" className={inputClass} required />
        </FormField>
        <FormField id="staffNote" label="Note (optional)">
          <textarea id="staffNote" name="staffNote" rows={2} className={inputClass} />
        </FormField>
      </FormSection>

      <Notice error={state.error} />
      <FormActions submitText="Log sale" isSubmitting={pending} onCancel={onReset} cancelText="Back" />
    </form>
  );
}

export function LogWhatsAppOrderClient() {
  const [product, setProduct] = useState<WhatsAppOrderProductLookup | null>(null);

  return product ? (
    <OrderForm product={product} onReset={() => setProduct(null)} />
  ) : (
    <ProductLookup onFound={setProduct} />
  );
}
