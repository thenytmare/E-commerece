import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Staff log a confirmed WhatsApp sale by hand, since WhatsApp ordering mode
 * never creates an Order on its own. These cover the two ways that can go
 * wrong silently: resolving the wrong product from whatever staff pasted,
 * and sending a half-filled or nonsensical order through to the database.
 */

const product = { findBySlug: vi.fn() };
const whatsAppOrderIntent = { listRecentUnclaimed: vi.fn() };
const order = { createFromWhatsAppLog: vi.fn() };
const requirePermission = vi.fn().mockResolvedValue({ user: { id: 'staff-1' } });
const revalidatePath = vi.fn();

vi.mock('@repo/database', () => ({
  createRepositories: () => ({ product, whatsAppOrderIntent, order }),
}));
vi.mock('@/lib/actions/auth', () => ({ requirePermission }));
vi.mock('next/cache', () => ({ revalidatePath }));

const { findWhatsAppProductForOrderAction, logWhatsAppOrderAction } = await import(
  '@/lib/actions/admin-whatsapp-orders'
);

function form(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, String(value));
  return data;
}

const sampleProduct = {
  id: 'prod-1',
  name: 'HAVIT SK875BT',
  variants: [
    {
      id: 'v-black',
      sku: 'HAVIT-BLK',
      price: 5200,
      attributes: { color: 'Black' },
      inventory: { quantity: 10, reserved: 2 },
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  product.findBySlug.mockResolvedValue(sampleProduct);
  whatsAppOrderIntent.listRecentUnclaimed.mockResolvedValue([]);
});

describe('finding the product from what staff pasted', () => {
  it('extracts the slug from the full product link in the WhatsApp message', async () => {
    const result = await findWhatsAppProductForOrderAction(
      {},
      form({ productLink: 'https://primeaccessorieskenya.store/products/havit-sk875bt-black?utm_source=x' })
    );

    expect(product.findBySlug).toHaveBeenCalledWith('havit-sk875bt-black');
    expect(result.product?.productName).toBe('HAVIT SK875BT');
  });

  it('accepts a bare slug too', async () => {
    await findWhatsAppProductForOrderAction({}, form({ productLink: 'havit-sk875bt-black' }));
    expect(product.findBySlug).toHaveBeenCalledWith('havit-sk875bt-black');
  });

  it('extracts the slug when staff paste the whole WhatsApp message, with text after the link too', async () => {
    const pasted =
      'Hi, I would like to order this item: Redmi Buds 6 Play Price per item: Ksh 1,650 ' +
      'http://localhost:3000/products/redmi-buds-6-play Is it available?';
    await findWhatsAppProductForOrderAction({}, form({ productLink: pasted }));
    expect(product.findBySlug).toHaveBeenCalledWith('redmi-buds-6-play');
  });

  it('extracts a bare slug even when other words follow it on the line', async () => {
    await findWhatsAppProductForOrderAction({}, form({ productLink: 'havit-sk875bt-black is this in stock?' }));
    expect(product.findBySlug).toHaveBeenCalledWith('havit-sk875bt-black');
  });

  it('reports available stock as quantity minus reserved, never raw quantity', async () => {
    const result = await findWhatsAppProductForOrderAction({}, form({ productLink: 'havit-sk875bt-black' }));
    expect(result.product?.variants[0]).toMatchObject({ available: 8 });
  });

  it('is a clear error, not a crash, when nothing matches', async () => {
    product.findBySlug.mockResolvedValue(null);
    const result = await findWhatsAppProductForOrderAction({}, form({ productLink: 'does-not-exist' }));
    expect(result.error).toMatch(/no product found/i);
    expect(order.createFromWhatsAppLog).not.toHaveBeenCalled();
  });
});

describe('logging the sale', () => {
  const validSale = {
    productId: 'prod-1',
    variantId: 'v-black',
    quantity: 1,
    unitPrice: 5200,
    shippingFee: 0,
    customerName: 'Jane Wanjiru',
    customerPhone: '254712345678',
    county: 'Nairobi',
    city: 'Nairobi',
    street: 'Pickup at the shop',
    paymentMethod: 'M-Pesa till 123456',
  };

  it('rejects before touching the database when a required field is missing', async () => {
    const result = await logWhatsAppOrderAction({}, form({ ...validSale, customerPhone: '' }));
    expect(result.error).toBeTruthy();
    expect(order.createFromWhatsAppLog).not.toHaveBeenCalled();
  });

  it('rejects a zero or negative quantity', async () => {
    const result = await logWhatsAppOrderAction({}, form({ ...validSale, quantity: 0 }));
    expect(result.error).toMatch(/quantity/i);
    expect(order.createFromWhatsAppLog).not.toHaveBeenCalled();
  });

  it('requires a delivery address, even if it just says pickup', async () => {
    const result = await logWhatsAppOrderAction({}, form({ ...validSale, county: '' }));
    expect(result.error).toBeTruthy();
    expect(order.createFromWhatsAppLog).not.toHaveBeenCalled();
  });

  it('creates the order with the parsed, correctly-typed fields', async () => {
    order.createFromWhatsAppLog.mockResolvedValue({ orderNumber: 'PA-20261130-ABCDEF' });

    const result = await logWhatsAppOrderAction({}, form(validSale));

    expect(order.createFromWhatsAppLog).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: 'prod-1',
        variantId: 'v-black',
        quantity: 1,
        unitPrice: 5200,
        customerName: 'Jane Wanjiru',
        paymentMethod: 'M-Pesa till 123456',
        intentId: null,
      })
    );
    expect(result).toEqual({ success: true, orderNumber: 'PA-20261130-ABCDEF' });
  });

  it('passes the linked click through so its attribution can be copied onto the order', async () => {
    order.createFromWhatsAppLog.mockResolvedValue({ orderNumber: 'PA-20261130-ABCDEF' });

    await logWhatsAppOrderAction({}, form({ ...validSale, intentId: 'intent-1' }));

    expect(order.createFromWhatsAppLog).toHaveBeenCalledWith(expect.objectContaining({ intentId: 'intent-1' }));
  });

  it('turns a repository failure into a message instead of throwing', async () => {
    order.createFromWhatsAppLog.mockRejectedValue(new Error('Insufficient stock for HAVIT SK875BT'));

    const result = await logWhatsAppOrderAction({}, form(validSale));

    expect(result.error).toBe('Insufficient stock for HAVIT SK875BT');
  });
});
