import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The saved-items grid is the one place in the shop that builds its own
 * product cards instead of reusing ProductCard, so it has to be told about
 * the ordering mode and the flash sale separately. These cover the two
 * things it used to get wrong: showing a price above an active flash sale,
 * and offering no way to order at all once the cart is switched off.
 */

const flashSaleRepo = vi.fn();
const storeSettings = vi.fn();

function mockModules() {
  vi.doMock('@repo/database', () => ({
    createRepositories: () => ({
      flashSale: { getActiveForProducts: flashSaleRepo },
    }),
  }));
  vi.doMock('@/lib/store', () => ({ getStoreSettings: storeSettings }));
}

function savedItem({
  productId = 'p1',
  variantPrice = 2000,
  basePrice = 2500,
  variantCount = 1,
  /** The variant this row was saved under, or null for a plain product save. */
  saved = null,
} = {}) {
  return {
    productId,
    variantId: saved ? saved.id : null,
    variant: saved,
    product: {
      basePrice,
      variants: variantPrice === null ? [] : [{ id: 'v1', price: variantPrice }],
      _count: { variants: variantCount },
    },
  };
}

async function pricingFor(items, { orderingMode = 'checkout', sales = [] } = {}) {
  vi.resetModules();
  flashSaleRepo.mockReset().mockResolvedValue(new Map(sales));
  storeSettings.mockReset().mockResolvedValue({
    orderingMode,
    whatsappNumber: '254700000000',
  });
  mockModules();
  const { savedItemPricing } = await import('@/lib/saved-items');
  return savedItemPricing(items);
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = 'https://primeaccessorieskenya.store';
});

describe('saved item pricing', () => {
  it('shows the saved variant price when no sale is running', async () => {
    const item = savedItem({ variantPrice: 2000, basePrice: 2500 });
    const pricing = await pricingFor([item]);
    expect(pricing.price(item)).toBe(2000);
  });

  it('falls back to the base price for an item saved without a variant', async () => {
    const item = savedItem({ variantPrice: null, basePrice: 2500 });
    const pricing = await pricingFor([item]);
    expect(pricing.price(item)).toBe(2500);
  });

  it('shows the flash sale price when it beats the saved variant price', async () => {
    const item = savedItem({ productId: 'p1', variantPrice: 2000 });
    const pricing = await pricingFor([item], { sales: [['p1', { salePrice: 1499 }]] });
    expect(pricing.price(item)).toBe(1499);
  });

  it('ignores a sale that is not actually cheaper', async () => {
    const item = savedItem({ productId: 'p1', variantPrice: 2000 });
    const pricing = await pricingFor([item], { sales: [['p1', { salePrice: 2400 }]] });
    expect(pricing.price(item)).toBe(2000);
  });

  it('keeps the list price when the sale lookup fails', async () => {
    const item = savedItem({ variantPrice: 2000 });
    vi.resetModules();
    flashSaleRepo.mockReset().mockRejectedValue(new Error('db down'));
    storeSettings.mockReset().mockResolvedValue({ orderingMode: 'checkout', whatsappNumber: '254700000000' });
    mockModules();
    const { savedItemPricing } = await import('@/lib/saved-items');
    const pricing = await savedItemPricing([item]);
    expect(pricing.price(item)).toBe(2000);
  });
});

/**
 * Saving a product and saving one particular colour of it are different
 * entries. The saved page used to read the default variant for both, so a
 * shopper who saved the black one saw the default one's price and asked
 * about the wrong thing on WhatsApp.
 */
describe('the variant that was actually saved', () => {
  const black = { id: 'v-black', price: 3200, attributes: { color: 'Black' } };

  it('prices the saved variant, not the default one', async () => {
    const item = savedItem({ variantPrice: 2000, saved: black });
    const pricing = await pricingFor([item]);
    expect(pricing.price(item)).toBe(3200);
  });

  it('still lets a flash sale win over the saved variant price', async () => {
    const item = savedItem({ productId: 'p1', variantPrice: 2000, saved: black });
    const pricing = await pricingFor([item], { sales: [['p1', { salePrice: 2899 }]] });
    expect(pricing.price(item)).toBe(2899);
  });

  it('names the saved colour in words', async () => {
    const item = savedItem({ saved: black });
    const pricing = await pricingFor([item]);
    expect(pricing.variant(item)).toBe('Colour: Black');
  });

  it('has no variant text for a product saved without one', async () => {
    const item = savedItem();
    const pricing = await pricingFor([item]);
    expect(pricing.variant(item)).toBe('');
  });

  it('goes straight to WhatsApp when the colour is already settled', async () => {
    // Several variants exist, but this row picked one, so nothing is left to choose.
    const item = savedItem({ variantCount: 4, saved: black });
    const pricing = await pricingFor([item], { orderingMode: 'whatsapp' });
    expect(pricing.hasOptions(item)).toBe(false);
  });

  it('carries the saved colour into the WhatsApp message', async () => {
    const { buildAvailabilityLink } = await import('@/lib/whatsapp-availability');
    const item = savedItem({ saved: black });
    const pricing = await pricingFor([item], { orderingMode: 'whatsapp' });
    const link = buildAvailabilityLink({
      phone: pricing.whatsappNumber,
      productName: 'Oraimo FreePods 4',
      variant: pricing.variant(item),
      price: 'KES 3,200',
      productUrl: pricing.productUrl('oraimo-freepods-4'),
    });

    expect(decodeURIComponent(link.split('?text=')[1])).toContain('Colour: Black');
  });
});

describe('saved item ordering mode', () => {
  it('is off in website checkout mode', async () => {
    const pricing = await pricingFor([savedItem()], { orderingMode: 'checkout' });
    expect(pricing.whatsappOrdering).toBe(false);
  });

  it('is on in WhatsApp ordering mode', async () => {
    const pricing = await pricingFor([savedItem()], { orderingMode: 'whatsapp' });
    expect(pricing.whatsappOrdering).toBe(true);
  });

  it('treats a single-variant product as ready to order', async () => {
    const item = savedItem({ variantCount: 1 });
    const pricing = await pricingFor([item], { orderingMode: 'whatsapp' });
    expect(pricing.hasOptions(item)).toBe(false);
  });

  it('sends a multi-variant product to the product page to choose first', async () => {
    const item = savedItem({ variantCount: 3 });
    const pricing = await pricingFor([item], { orderingMode: 'whatsapp' });
    expect(pricing.hasOptions(item)).toBe(true);
  });

  it('builds an absolute product URL, so it still works pasted into a chat', async () => {
    const pricing = await pricingFor([savedItem()], { orderingMode: 'whatsapp' });
    expect(pricing.productUrl('oraimo-freepods-4')).toBe(
      'https://primeaccessorieskenya.store/products/oraimo-freepods-4'
    );
  });
});

/**
 * Every product message has to carry the product's own link. It is how the
 * shop knows which product the chat is about, and WhatsApp needs a URL in the
 * message before it will show the product's picture, name and price. The
 * "Ask on WhatsApp" message on the product page used to leave it out.
 */
describe('product messages carry the product link', () => {
  const PRODUCT_URL = 'https://primeaccessorieskenya.store/products/oraimo-freepods-4';

  const messageOf = (link) => {
    expect(link.startsWith('https://wa.me/254700000000?text=')).toBe(true);
    return decodeURIComponent(link.split('?text=')[1]);
  };

  it('puts the link bare on a line of its own, so WhatsApp previews it', async () => {
    const { buildAvailabilityLink, buildProductEnquiryLink } = await import('@/lib/whatsapp-availability');
    const links = [
      buildAvailabilityLink({
        phone: '254700000000',
        productName: 'Oraimo FreePods 4',
        price: 'KES 1,499',
        productUrl: PRODUCT_URL,
      }),
      buildProductEnquiryLink({
        phone: '254700000000',
        productName: 'Oraimo FreePods 4',
        brandName: 'Oraimo',
        price: 'KES 1,499',
        productUrl: PRODUCT_URL,
      }),
    ];

    for (const link of links) {
      const lines = messageOf(link).split('\n');
      // Exactly one line, and nothing else on it: no trailing punctuation or
      // wrapping text, which is what stops WhatsApp linkifying it cleanly.
      expect(lines.filter((line) => line === PRODUCT_URL)).toHaveLength(1);
    }
  });

  it('opens with the order and closes by asking if it is in stock', async () => {
    const { buildAvailabilityLink } = await import('@/lib/whatsapp-availability');
    const message = messageOf(
      buildAvailabilityLink({
        phone: '254700000000',
        productName: 'Oraimo FreePods 4',
        variant: 'Colour: Black',
        price: 'KES 1,499',
        productUrl: PRODUCT_URL,
      })
    );

    expect(message.split('\n')).toEqual([
      'Hi, I would like to order this item:',
      '',
      'Oraimo FreePods 4',
      'Colour: Black',
      'Price per item: KES 1,499',
      PRODUCT_URL,
      '',
      'Is it available?',
    ]);
  });

  it('names the brand and the chosen variant in an enquiry', async () => {
    const { buildProductEnquiryLink } = await import('@/lib/whatsapp-availability');
    const message = messageOf(
      buildProductEnquiryLink({
        phone: '254700000000',
        productName: 'Oraimo FreePods 4',
        brandName: 'Oraimo',
        variant: 'Colour: Black',
        price: 'KES 1,499',
        productUrl: PRODUCT_URL,
      })
    );

    expect(message).toContain('Oraimo FreePods 4 (Oraimo)');
    expect(message).toContain('Colour: Black');
    expect(message).toContain('KES 1,499');
  });

  it('leaves out the variant line for a product with one option', async () => {
    const { buildProductEnquiryLink } = await import('@/lib/whatsapp-availability');
    const message = messageOf(
      buildProductEnquiryLink({
        phone: '254700000000',
        productName: 'Oraimo FreePods 4',
        brandName: 'Oraimo',
        variant: '',
        price: 'KES 1,499',
        productUrl: PRODUCT_URL,
      })
    );

    expect(message.split('\n')).toEqual([
      "Hi! I'm interested in: Oraimo FreePods 4 (Oraimo)",
      'Price: KES 1,499',
      PRODUCT_URL,
    ]);
  });
});
