'use server';

import { resolveCart, getOrCreateActiveCart } from '@/lib/cart';
import { getStoreSettings } from '@/lib/store';
import { createRepositories } from '@repo/database';
import { revalidatePath } from 'next/cache';

export type CartActionState = {
  error?: string;
  success?: boolean;
};

function revalidateCartPaths() {
  revalidatePath('/cart');
  revalidatePath('/', 'layout');
}

export async function addToCartAction(
  _prevState: CartActionState | null,
  formData: FormData
): Promise<CartActionState> {
  const variantId = String(formData.get('variantId') ?? '');
  const quantity = Math.max(1, Number(formData.get('quantity') ?? 1));

  if (!variantId) {
    return { error: 'Please select a product variant' };
  }

  try {
    if ((await getStoreSettings()).orderingMode === 'whatsapp') {
      return { error: 'Confirm availability on WhatsApp to order this item.' };
    }
    const cart = await getOrCreateActiveCart();
    const repos = createRepositories();
    await repos.cart.addItem(cart.id, variantId, quantity);
    revalidateCartPaths();
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to add to cart';
    return { error: message };
  }
}

export async function updateCartItemAction(
  _prevState: CartActionState | null,
  formData: FormData
): Promise<CartActionState> {
  const cartItemId = String(formData.get('cartItemId') ?? '');
  const quantity = Number(formData.get('quantity') ?? 1);

  if (!cartItemId) {
    return { error: 'Invalid cart item' };
  }

  try {
    if ((await getStoreSettings()).orderingMode === 'whatsapp') return { error: 'Your cart is saved while ordering is on WhatsApp.' };
    const { cart } = await resolveCart();
    if (!cart) {
      return { error: 'Invalid cart item' };
    }
    const repos = createRepositories();
    await repos.cart.updateItemQuantity(cart.id, cartItemId, quantity);
    revalidateCartPaths();
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update cart';
    return { error: message };
  }
}

export async function removeCartItemAction(cartItemId: string): Promise<CartActionState> {
  if (!cartItemId) {
    return { error: 'Invalid cart item' };
  }

  try {
    if ((await getStoreSettings()).orderingMode === 'whatsapp') return { error: 'Your cart is saved while ordering is on WhatsApp.' };
    const { cart } = await resolveCart();
    if (!cart) {
      return { error: 'Invalid cart item' };
    }
    const repos = createRepositories();
    await repos.cart.removeItem(cart.id, cartItemId);
    revalidateCartPaths();
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to remove item';
    return { error: message };
  }
}
