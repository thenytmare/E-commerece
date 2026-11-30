'use client';

import { formatPrice } from '@/lib/format';
import { Text } from '@repo/ui';
import type { DeliveryZone } from '@repo/config/delivery';
import type { AppliedCoupon } from './CheckoutClient';

/** One order line, pre-serialized on the server (no Prisma Decimals). */
export interface CheckoutSummaryLine {
  id: string;
  productId: string;
  name: string;
  /** Chosen options in words, such as "Colour: Black". */
  detail?: string;
  quantity: number;
  lineTotal: number;
}

interface CheckoutSummaryProps {
  subtotal: number;
  /** null until the customer has chosen a delivery option and location. */
  shipping: number | null;
  deliveryZone: DeliveryZone | null;
  itemCount: number;
  lines: CheckoutSummaryLine[];
  appliedCoupon?: AppliedCoupon | null;
}

export function CheckoutSummary({
  subtotal,
  shipping,
  deliveryZone,
  itemCount,
  lines,
  appliedCoupon,
}: CheckoutSummaryProps) {
  const discount = appliedCoupon?.discount ?? 0;
  const total = Math.max(0, subtotal + (shipping ?? 0) - discount);

  return (
    // On mobile this renders before the address form (order-1) so the total
    // is visible before a shopper commits to "Continue to payment" — on
    // desktop it reverts to its natural place in the right-hand column.
    <div className="order-1 rounded-xl border border-border bg-card p-6 shadow-soft lg:order-none">
      <Text className="mb-4 font-semibold">Order Summary</Text>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">
            Subtotal ({itemCount} item{itemCount === 1 ? '' : 's'})
          </dt>
          <dd className="font-medium">{formatPrice(subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">
            {deliveryZone === 'PICKUP' ? 'Shop pickup' : 'Delivery fee'}
          </dt>
          <dd className="font-medium">
            {shipping === null ? (
              <span className="text-muted-foreground">Select location</span>
            ) : shipping === 0 ? (
              'Free'
            ) : (
              formatPrice(shipping)
            )}
          </dd>
        </div>
        {appliedCoupon ? (
          <div className="flex justify-between text-primary">
            <dt>Coupon ({appliedCoupon.code})</dt>
            <dd className="font-medium">-{formatPrice(discount)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-4 space-y-3 border-t border-border pt-4">
        {lines.map((line) => (
          <div key={line.id} className="flex justify-between gap-4 text-sm">
            <span className="min-w-0 text-muted-foreground">
              <span className="line-clamp-1">
                {line.name} × {line.quantity}
              </span>
              {line.detail ? <span className="block text-xs">{line.detail}</span> : null}
            </span>
            <span className="shrink-0 font-medium">{formatPrice(line.lineTotal)}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-between border-t border-border pt-4">
        <Text className="font-semibold">Total</Text>
        <Text className="text-lg font-semibold">{formatPrice(total)}</Text>
      </div>
      <Text variant="muted" className="mt-3 text-xs">
        You will choose a payment method on the next step.
      </Text>
    </div>
  );
}
