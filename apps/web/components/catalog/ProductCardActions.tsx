'use client';

import { buildWhatsAppLink } from '@repo/utils';
import { Check, Loader2, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { addToCartAction } from '@/lib/actions/cart';
import { addToCartWithTracking, trackWhatsAppOrderIntent } from '@/lib/meta-pixel-events';
import { captureWhatsAppOrderIntent } from '@/lib/whatsapp-order-intent-client';
import { buildAvailabilityLink } from '@/lib/whatsapp-availability';
import { WhatsAppIcon } from './WhatsAppIcon';
import { WishlistButton } from './WishlistButton';

type Props = {
  productId: string;
  productSlug: string;
  productName: string;
  price: number;
  priceText: string;
  whatsappOrdering: boolean;
  variantDescription: string;
  /** The default option, added straight to the cart. Missing if there is none. */
  variantId: string | null;
  /** More than one option (colour, size): send the shopper to choose. */
  hasOptions: boolean;
  soldOut: boolean;
  saved: boolean;
  whatsappNumber: string;
  storeName: string;
  productUrl: string;
};

// Slightly narrower on phones, so "Add" still fits on a two-column card.
const square =
  'inline-flex h-11 w-8 shrink-0 sm:h-10 min-[380px]:w-9 sm:w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

export function ProductCardActions(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const addingRef = useRef(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const message = [
    `Hello ${props.storeName}, I would like to buy this product:`,
    '',
    props.productName,
    // The card shows one variant's price, so say which one. The availability
    // link beside it already did; this message used to leave it out, which
    // made a two-colour product ambiguous to whoever answered.
    ...(props.variantDescription ? [props.variantDescription] : []),
    `Price: ${props.priceText}`,
    props.productUrl,
    '',
    'Is it available?',
  ].join('\n');

  const add = () => {
    if (!props.variantId || addingRef.current) return;
    addingRef.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await addToCartWithTracking({
          action: addToCartAction,
          variantId: props.variantId!,
          quantity: 1,
          productId: props.productId,
          productName: props.productName,
          unitPrice: props.price,
        });
        if (result.success && !result.error) {
          setAdded(true);
          router.refresh(); // updates the cart count in the header
          setTimeout(() => setAdded(false), 2000);
        } else {
          setError(result.error ?? 'Could not add to cart.');
        }
      } finally {
        addingRef.current = false;
      }
    });
  };

  const main =
    'inline-flex h-11 min-w-0 flex-1 sm:h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1 text-[13px] font-semibold min-[380px]:px-1.5 sm:px-2 sm:text-sm transition-[color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const mainAction = `${main} bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]`;

  const availabilityHref = props.whatsappOrdering && !props.hasOptions
    ? buildAvailabilityLink({
        phone: props.whatsappNumber,
        productName: props.productName,
        variant: props.variantDescription,
        price: props.priceText,
        productUrl: props.productUrl,
      })
    : null;

  return (
    <div className="px-2 pb-2.5 min-[380px]:px-3 min-[380px]:pb-3 sm:px-4 sm:pb-4">
      <div className="flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2">
        {availabilityHref ? (
          <a
            href={availabilityHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackWhatsAppOrderIntent({ contentId: props.productId, contentName: props.productName, value: props.price });
              captureWhatsAppOrderIntent({ productId: props.productId, variantId: props.variantId, price: props.price });
            }}
            aria-label={`Order ${props.productName} on WhatsApp`}
            className={mainAction}
          >
            <WhatsAppIcon className="hidden h-4 w-4 shrink-0 sm:block" />
            <span className="truncate">Order on WhatsApp</span>
          </a>
        ) : !props.whatsappOrdering && props.soldOut ? (
          <Link href={`/products/${props.productSlug}`} className={`${main} border border-border bg-muted text-muted-foreground`}>
            Sold out
          </Link>
        ) : props.hasOptions || !props.variantId ? (
          <Link
            href={`/products/${props.productSlug}`}
            className={mainAction}
            aria-label={`Choose options for ${props.productName}`}
          >
            <span className="truncate">{props.whatsappOrdering ? 'Choose options' : 'Choose'}</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={add}
            disabled={pending}
            aria-label={`Add ${props.productName} to cart`}
            className={`${mainAction} disabled:opacity-70`}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : added ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              // The cart icon shows from tablet width up; phones show the word only.
              <ShoppingCart className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
            )}
            <span className="truncate">{added ? 'Added' : 'Add'}</span>
          </button>
        )}

        <WishlistButton
          productId={props.productId}
          productSlug={props.productSlug}
          variantId={props.variantId}
          initialSaved={props.saved}
          className="shrink-0"
          buttonClassName={`${square} border-border bg-background text-foreground hover:bg-muted`}
        />

        {!props.whatsappOrdering && (
          <a
            href={buildWhatsAppLink(props.whatsappNumber, message)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ask about ${props.productName} on WhatsApp`}
            className={`${square} border-border bg-background text-[#128C7E] hover:bg-muted dark:text-[#25D366]`}
          >
            <WhatsAppIcon className="h-5 w-5" />
          </a>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {added ? `${props.productName} added to cart` : ''}
      </p>
      {error && (
        <p className="mt-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
