'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { QuantitySelector } from './QuantitySelector';
import { ShoppingCart, Zap, Check, AlertTriangle, Wallet } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import type { ClientProductDetail } from '@/lib/catalog-dtos';
import { addToCartAction } from '@/lib/actions/cart';
import {
  addToCartWithTracking,
  resolveProductDisplayPrice,
  trackViewContent, trackVisiblePageOnce, trackWhatsAppOrderIntent,
} from '@/lib/meta-pixel-events';
import { captureWhatsAppOrderIntent } from '@/lib/whatsapp-order-intent-client';
import { reportAnalyticsEvent } from '@/lib/cookie-consent';
import { BackInStockForm } from './BackInStockForm';
import { formatDateTime, formatPrice } from '@/lib/format';
import { attributeName, variantLabel } from '@/lib/variant-label';
import { buildAvailabilityLink, buildProductEnquiryLink } from '@/lib/whatsapp-availability';

interface Props {
  product: ClientProductDetail;
  whatsappNumber?: string;
  whatsappOrdering: boolean;
  productUrl: string;
  selectedVariantId?: string | null;
  onVariantChange?: (variantId: string | null) => void;
  /** Active flash-sale price, if one is running for this product. */
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
}

function calcDiscount(price: number, compareAt: number | null): number | null {
  if (!compareAt || compareAt <= price) return null;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export function ProductActions({
  product,
  whatsappNumber,
  whatsappOrdering,
  productUrl,
  selectedVariantId,
  onVariantChange,
  flashSalePrice,
  flashSaleEndsAt,
}: Props) {
  const defaultVariant = product.variants.find((v) => v.isDefault) ?? product.variants[0];
  const selected =
    product.variants.find((v) => v.id === selectedVariantId) ?? defaultVariant;

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [justAdded, setJustAdded] = useState(false);
  // "Added" is a confirmation, not a state: it goes back after two seconds, so
  // adding a second one still gives a sign that it worked.
  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(false), 2000);
    return () => clearTimeout(timer);
  }, [justAdded]);
  // The bar at the bottom of a phone screen shows only while the main buy
  // buttons are out of view, so it never covers them or doubles them up.
  const buyButtonsRef = useRef<HTMLDivElement>(null);
  const [buyButtonsVisible, setBuyButtonsVisible] = useState(true);
  // The cookie-consent banner is also fixed to the bottom of the screen and
  // would otherwise render on top of this bar, hiding the one button most
  // shoppers land on. Publishing this bar's own height as a CSS variable lets
  // CookieConsent (an unrelated, site-wide component with no reference to
  // this one) sit itself just above the bar instead of over it, without the
  // two components needing to import or know about each other directly.
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const available = selected?.inventory
    ? Math.max(0, selected.inventory.quantity - selected.inventory.reserved)
    : 0;
  const inStock = available > 0;
  const hasPrimaryAction = whatsappOrdering ? Boolean(whatsappNumber) : inStock;
  useEffect(() => {
    const element = buyButtonsRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setBuyButtonsVisible(Boolean(entry?.isIntersecting)),
      // Treat the strip the bar would cover as "out of view".
      { rootMargin: '0px 0px -80px 0px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [whatsappOrdering, hasPrimaryAction]);
  const stickyBarShown = hasPrimaryAction && !buyButtonsVisible;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!stickyBarShown || !stickyBarRef.current) {
      root.style.removeProperty('--sticky-cta-bar-height');
      return;
    }
    const bar = stickyBarRef.current;
    const setHeight = () => root.style.setProperty('--sticky-cta-bar-height', `${bar.offsetHeight}px`);
    setHeight();
    // The bar's own height can change (e.g. a longer price wrapping to a
    // second line on a very narrow phone), so keep the variable in sync
    // rather than measuring once at mount.
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(setHeight);
    resizeObserver?.observe(bar);
    return () => {
      resizeObserver?.disconnect();
      root.style.removeProperty('--sticky-cta-bar-height');
    };
  }, [stickyBarShown]);
  const [cartError, setCartError] = useState<string | null>(null);
  const router = useRouter();

  const listPrice = selected ? selected.price : product.basePrice;
  // A running flash sale wins over the variant price; the variant price then
  // becomes the "was" figure so the saving is visible.
  const onFlashSale = typeof flashSalePrice === 'number' && flashSalePrice < listPrice;
  const price = resolveProductDisplayPrice({
    basePrice: product.basePrice,
    variantPrice: selected?.price,
    flashSalePrice,
  });
  const regularCompareAt = selected?.compareAtPrice ?? product.compareAtPrice ?? null;
  const compareAt = onFlashSale ? listPrice : regularCompareAt;
  const discount = calcDiscount(price, compareAt);

  // One ViewContent per product page using the price actually displayed on
  // arrival (flash-sale or selected/default variant price), not per colour/size
  // switch — keeps the event count meaningful.
  useEffect(() => {
    return trackVisiblePageOnce(() => trackViewContent({ contentId: product.id, contentName: product.name, value: price }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Privacy-safe aggregate counter for "product page visits" — separate from,
  // and unconditional on, the consent-gated Meta ViewContent pixel above. No
  // personal data is sent (see reportAnalyticsEvent); this is what lets the
  // analytics requirement be met even for visitors who declined or ignored
  // the cookie banner.
  useEffect(() => {
    reportAnalyticsEvent('product_page_visit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const availabilityHref = whatsappOrdering && whatsappNumber
    ? buildAvailabilityLink({
        phone: whatsappNumber,
        productName: product.name,
        variant: variantLabel(selected?.attributes),
        price: formatPrice(price),
        productUrl,
      })
    : null;

  // Colour swatches when the variants carry a hex, so the shopper can see the
  // actual colour rather than read its name.
  const variantColors = product.variants
    .map((v) => ({
      id: v.id,
      name: v.attributes?.color ?? '',
      hex: v.attributes?.hex ?? null,
    }))
    .filter((v) => v.hex !== null);

  /**
   * Every other attribute variants differ by — size, capacity, length, and so
   * on — as its own row of choices.
   *
   * Only colour used to be selectable, which meant a product whose variants
   * differed by anything else had every non-default SKU unreachable: it could
   * not be chosen, and therefore could not be bought.
   */
  const attributeGroups = (() => {
    const skip = new Set(['hex', ...(variantColors.length > 1 ? ['color'] : [])]);
    const groups = new Map<string, { value: string; variantId: string }[]>();

    for (const variant of product.variants) {
      for (const [key, rawValue] of Object.entries(variant.attributes ?? {})) {
        if (skip.has(key) || rawValue == null) continue;
        const value = String(rawValue);
        const existing = groups.get(key) ?? [];
        // First variant offering a value wins as that option's target.
        if (!existing.some((option) => option.value === value)) {
          existing.push({ value, variantId: variant.id });
        }
        groups.set(key, existing);
      }
    }

    // A single-option attribute isn't a choice, so it isn't worth a control.
    return [...groups.entries()].filter(([, options]) => options.length > 1);
  })();

  const labelFor = attributeName;

  const handleAddToCart = async (): Promise<boolean> => {
    if (!inStock || !selected || addingRef.current) return false;
    addingRef.current = true;
    setAdding(true);
    setCartError(null);
    setJustAdded(false);

    try {
      const result = await addToCartWithTracking({
        action: addToCartAction,
        variantId: selected.id,
        quantity,
        productId: product.id,
        productName: product.name,
        unitPrice: price,
      });

      if (result.error || !result.success) {
        setCartError(result.error ?? 'Failed to add to cart');
        return false;
      }

      setJustAdded(true);
      router.refresh();
      return true;
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const handleOrderNow = async () => {
    if (!inStock) return;
    const added = await handleAddToCart();
    if (added) {
      router.push('/checkout');
    }
  };

  // The only conversion signal Meta gets from a WhatsApp-mode sale: tapping
  // this is the moment, since nothing downstream of it is ever tracked.
  const handleWhatsAppOrderIntent = () => {
    trackWhatsAppOrderIntent({ contentId: product.id, contentName: product.name, value: price });
    captureWhatsAppOrderIntent({ productId: product.id, variantId: selected?.id, price });
  };

  const handleWhatsApp = () => {
    // No number saved in the admin: the button is hidden, so this never runs.
    if (!whatsappNumber) return;
    window.open(
      buildProductEnquiryLink({
        phone: whatsappNumber,
        productName: product.name,
        brandName: product.brandName,
        variant: variantLabel(selected?.attributes),
        price: formatPrice(price),
        productUrl,
      }),
      '_blank'
    );
  };

  return (
    <div className="space-y-5">
      {/* Colours: a dot plus the colour's name, so it is clear in words what
          the customer is ordering. */}
      {variantColors.length > 1 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            Colour:{' '}
            <span className="font-semibold text-foreground">
              {variantColors.find((c) => c.id === selected?.id)?.name || 'Choose a colour'}
            </span>
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Colour">
            {variantColors.map((c) => {
              const isSelected = selected?.id === c.id;
              const colourVariant = product.variants.find((v) => v.id === c.id);
              const colourAvailable = whatsappOrdering || (colourVariant?.inventory
                ? colourVariant.inventory.quantity - colourVariant.inventory.reserved > 0
                : false);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onVariantChange?.(c.id)}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-sm transition-colors sm:min-h-9 ${
                    isSelected
                      ? 'border-primary bg-primary/5 font-medium ring-1 ring-primary'
                      : 'border-border hover:border-muted-foreground'
                  } ${colourAvailable ? '' : 'text-muted-foreground'}`}
                >
                  <span
                    aria-hidden="true"
                    className="h-6 w-6 shrink-0 rounded-full border border-black/10 dark:border-white/20"
                    style={{ backgroundColor: c.hex ?? '#cccccc' }}
                  />
                  <span className={colourAvailable ? '' : 'line-through decoration-1'}>
                    {c.name || 'Colour'}
                  </span>
                  {!colourAvailable && <span className="sr-only">(out of stock)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Remaining variant attributes (size, capacity, ...) */}
      {attributeGroups.map(([key, options]) => (
        <div key={key} className="space-y-1.5">
          <span className="text-xs text-muted-foreground">{labelFor(key)}:</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={labelFor(key)}>
            {options.map((option) => {
              const isSelected = String(selected?.attributes?.[key] ?? '') === option.value;
              const optionVariant = product.variants.find((v) => v.id === option.variantId);
              const optionAvailable = whatsappOrdering || (optionVariant?.inventory
                ? optionVariant.inventory.quantity - optionVariant.inventory.reserved > 0
                : false);

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onVariantChange?.(option.variantId)}
                  aria-pressed={isSelected}
                  // Out-of-stock options stay selectable so the shopper can see
                  // the price and sign up to be notified.
                  className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary/5 font-medium'
                      : 'border-border hover:border-muted-foreground'
                  } ${optionAvailable ? '' : 'text-muted-foreground line-through decoration-1'}`}
                >
                  {option.value}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* Flash sale banner */}
      {onFlashSale && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <Zap className="h-4 w-4 text-destructive" />
          <span className="font-medium text-destructive">Flash Sale</span>
          {flashSaleEndsAt && (
            <span className="text-muted-foreground text-xs">
              ends {formatDateTime(flashSaleEndsAt)}
            </span>
          )}
        </div>
      )}

      {/* Price & Discount */}
      <div className="flex items-baseline gap-3 flex-wrap">
        <span className="text-2xl font-bold text-foreground">
          {formatPrice(price)}
        </span>
        {compareAt && (
          <>
            <span className="text-lg text-muted-foreground line-through">
              {formatPrice(compareAt)}
            </span>
            {discount && (
              <span className="px-2 py-0.5 text-xs font-semibold bg-destructive text-destructive-foreground rounded-full dark:bg-destructive/10 dark:text-destructive">
                -{discount}%
              </span>
            )}
          </>
        )}
      </div>

      {/* Low-stock urgency, sourced from the same inventory count the
          non-WhatsApp stock line uses elsewhere — never a fabricated number.
          Only appears when stock is genuinely low, so it stays credible. */}
      {whatsappOrdering && available > 0 && available <= 5 && (
        <div className="flex w-fit items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1.5">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
          </span>
          <span className="text-sm font-semibold text-amber-700 dark:text-amber-400">
            Only {available} left in stock
          </span>
        </div>
      )}

      {/* Payment reassurance, right beside the price and button — not just
          lower down in ProductAssurances — since this is exactly where a
          hesitant shopper is deciding whether to commit. Wording matches
          the Shipping/Returns pages and ProductAssurances; change together. */}
      {whatsappOrdering && (
        <div className="flex w-fit items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-sm font-medium text-foreground">
          <Wallet className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          Pay by M-Pesa, or cash on delivery in Nairobi
        </div>
      )}

      {whatsappOrdering ? (
        <div ref={buyButtonsRef} className="space-y-2">
          <p className="text-sm text-muted-foreground">
            We&apos;ll confirm your order details with you on WhatsApp.
          </p>
          {availabilityHref && (
            <a
              href={availabilityHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleWhatsAppOrderIntent}
              className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-center font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <WhatsAppIcon className="h-5 w-5 shrink-0" />
              Order on WhatsApp
            </a>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          {inStock ? (
            <>
              <Check className="h-4 w-4 text-green-700 dark:text-green-400" />
              <span className="text-sm text-green-700 dark:text-green-400 font-medium">In Stock</span>
              {available <= 5 && (
                <span className="text-xs text-amber-600 dark:text-amber-400 ml-1">(Only {available} left)</span>
              )}
            </>
          ) : (
            <>
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <span className="text-sm text-destructive font-medium">Out of Stock</span>
            </>
          )}
        </div>
      )}

      {/* Back-in-stock capture (out-of-stock only) */}
      {!whatsappOrdering && !inStock && <BackInStockForm productId={product.id} />}

      {/* Quantity + Buttons */}
      {!whatsappOrdering && inStock && (
        <>
          <div>
            <span className="text-xs text-muted-foreground block mb-1">Quantity</span>
            <QuantitySelector quantity={quantity} max={available} onChange={setQuantity} />
          </div>

          <div ref={buyButtonsRef} className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              {/* Primary action: adds to cart, the intended default purchase path. */}
              <button
                type="button"
                onClick={() => handleAddToCart()}
                disabled={adding}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-primary px-3 font-semibold text-primary-foreground transition-[color,background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50"
              >
                {justAdded ? <Check className="h-5 w-5 shrink-0" /> : <ShoppingCart className="h-5 w-5 shrink-0" />}
                <span className="truncate">{adding ? 'Adding...' : justAdded ? 'Added' : 'Add to cart'}</span>
              </button>
              {/* Adds to the cart and goes straight to checkout. */}
              <button
                type="button"
                onClick={handleOrderNow}
                disabled={adding}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg border-2 border-primary px-3 font-semibold text-primary transition-[color,background-color,transform] duration-150 hover:bg-primary/10 active:scale-[0.98] disabled:opacity-50"
              >
                <Zap className="h-5 w-5 shrink-0" />
                <span className="truncate">Buy now</span>
              </button>
            </div>
            {cartError && (
              <p className="text-sm text-destructive" role="alert">
                {cartError}
              </p>
            )}
          </div>
        </>
      )}

      {/* WhatsApp: support/questions channel, not a competing checkout path. */}
      {!whatsappOrdering && whatsappNumber ? (
      <button
        type="button"
        onClick={handleWhatsApp}
        className="w-full flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm text-green-700 dark:text-green-500 font-medium border border-green-600/30 rounded-lg hover:bg-green-600/10 transition-colors"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
        Questions? Ask on WhatsApp
      </button>
      ) : null}

      {/*
        Mobile-only sticky purchase bar, shown only while the buy buttons
        above are out of view. Once a shopper scrolls into the
        description/reviews further down the page, the inline Add to Cart
        button above scrolls out of view with nothing to replace it — this
        keeps price + purchase one tap away the whole time, same as the
        `lg:hidden` bar disappears once the desktop layout has the actions
        panel visible without scrolling.
      */}
      {stickyBarShown && (
        <div
          ref={stickyBarRef}
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-border bg-card px-4 py-3 shadow-elevated lg:hidden"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <span className="min-w-0 flex-1 truncate text-lg font-bold text-foreground">
            {formatPrice(price)}
          </span>
          {availabilityHref ? (
            <a
              href={availabilityHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleWhatsAppOrderIntent}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/90"
              aria-label="Order on WhatsApp"
            >
              <WhatsAppIcon className="h-5 w-5 shrink-0" />
              Order on WhatsApp
            </a>
          ) : (
            <button
              type="button"
              onClick={() => handleAddToCart()}
              disabled={adding}
              className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 font-medium text-primary-foreground transition-[color,background-color,transform] duration-150 hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50"
            >
              {justAdded ? <Check className="h-5 w-5" /> : <ShoppingCart className="h-5 w-5" />}
              {adding ? 'Adding...' : justAdded ? 'Added' : 'Add to cart'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}