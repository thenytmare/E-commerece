'use client';

import { addToCartAction, type CartActionState } from '@/lib/actions/cart';
import { trackAddToCart } from '@/lib/meta-pixel-events';
import { Button } from '@repo/ui';
import { useActionState, useEffect, useRef } from 'react';

const initialState: CartActionState = {};

interface AddToCartButtonProps {
  variantId: string;
  disabled?: boolean;
  productId?: string;
  productName?: string;
  price?: number;
}

export function AddToCartButton({
  variantId,
  disabled,
  productId,
  productName,
  price,
}: AddToCartButtonProps) {
  const [state, action, pending] = useActionState(addToCartAction, initialState);
  const lastTrackedStateRef = useRef<CartActionState | null>(null);

  useEffect(() => {
    if (
      state?.success &&
      !state.error &&
      state !== lastTrackedStateRef.current &&
      productId &&
      typeof price === 'number'
    ) {
      lastTrackedStateRef.current = state;
      trackAddToCart({
        contentId: productId,
        contentName: productName,
        value: price,
        quantity: 1,
      });
    }
  }, [state, productId, productName, price]);

  return (
    <div className="space-y-2">
      <form action={action}>
        <input type="hidden" name="variantId" value={variantId} />
        <input type="hidden" name="quantity" value="1" />
        <Button type="submit" className="w-full sm:w-auto" isLoading={pending} disabled={disabled}>
          {state?.success ? 'Added to cart' : 'Add to cart'}
        </Button>
      </form>
      {state?.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
