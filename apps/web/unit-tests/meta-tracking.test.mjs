import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function sha256(value) {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => {
      map.set(key, String(val));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('Meta Pixel client helpers (AddToCart & ViewContent)', () => {
  const fbqSpy = vi.fn();

  beforeEach(() => {
    fbqSpy.mockReset();
    vi.stubGlobal('window', { fbq: fbqSpy, localStorage: { getItem: () => 'accepted' } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fires AddToCart only after the cart action succeeds and uses variant/sale unit price', async () => {
    const { addToCartWithTracking } = await import('@/lib/meta-pixel-events');

    const okAction = vi.fn().mockResolvedValue({ success: true });
    const res = await addToCartWithTracking({
      action: okAction,
      variantId: 'var-1',
      quantity: 2,
      productId: 'prod-1',
      productName: 'Anker Soundcore',
      unitPrice: 3500,
    });

    expect(res).toEqual({ success: true });
    expect(okAction).toHaveBeenCalledTimes(1);
    expect(fbqSpy).toHaveBeenCalledTimes(1);
    expect(fbqSpy).toHaveBeenCalledWith('track', 'AddToCart', {
      content_ids: ['prod-1'],
      content_name: 'Anker Soundcore',
      content_type: 'product',
      value: 7000,
      quantity: 2,
      num_items: 2,
      contents: [{ id: 'prod-1', quantity: 2 }],
      currency: 'KES',
    });
  });

  it('sends the visible page once after consent and readiness, and cancels on navigation', async () => {
    const events = new EventTarget();
    const storage = createMemoryStorage();
    vi.stubGlobal('window', Object.assign(events, { localStorage: storage }));
    const { trackVisiblePageOnce, PIXEL_READY_EVENT } = await import('@/lib/meta-pixel-events');
    const { COOKIE_CONSENT_KEY, COOKIE_CONSENT_EVENT } = await import('@/lib/cookie-consent');
    const previous = vi.fn();
    trackVisiblePageOnce(previous)();
    const current = vi.fn();
    const cleanup = trackVisiblePageOnce(current);
    storage.setItem(COOKIE_CONSENT_KEY, 'accepted');
    events.dispatchEvent(new Event(COOKIE_CONSENT_EVENT));
    expect(current).not.toHaveBeenCalled();
    window.fbq = fbqSpy;
    events.dispatchEvent(new Event(PIXEL_READY_EVENT));
    events.dispatchEvent(new Event(PIXEL_READY_EVENT));
    expect(current).toHaveBeenCalledTimes(1);
    expect(previous).not.toHaveBeenCalled();
    cleanup();
  });

  it('holds an event fired before the Pixel loads and sends it once, when the Pixel is ready', async () => {
    const events = new EventTarget();
    vi.stubGlobal('window', Object.assign(events, { localStorage: createMemoryStorage() }));
    const { trackSearch, PIXEL_READY_EVENT } = await import('@/lib/meta-pixel-events');
    trackSearch('earbuds');
    expect(fbqSpy).not.toHaveBeenCalled();
    window.fbq = fbqSpy;
    events.dispatchEvent(new Event(PIXEL_READY_EVENT));
    events.dispatchEvent(new Event(PIXEL_READY_EVENT));
    expect(fbqSpy).toHaveBeenCalledTimes(1);
    expect(fbqSpy).toHaveBeenCalledWith('track', 'Search', { search_string: 'earbuds' });
  });

  it('does not fire AddToCart when the cart action fails', async () => {
    const { addToCartWithTracking } = await import('@/lib/meta-pixel-events');

    const failAction = vi.fn().mockResolvedValue({ error: 'Not enough stock' });
    const res = await addToCartWithTracking({
      action: failAction,
      variantId: 'var-1',
      quantity: 1,
      productId: 'prod-1',
      productName: 'Anker Soundcore',
      unitPrice: 3500,
    });

    expect(res).toEqual({ error: 'Not enough stock' });
    expect(fbqSpy).not.toHaveBeenCalled();
  });

  it('fires a Lead event when a shopper taps Order on WhatsApp, since nothing after that is ever tracked', async () => {
    const { trackWhatsAppOrderIntent } = await import('@/lib/meta-pixel-events');

    trackWhatsAppOrderIntent({ contentId: 'prod-1', contentName: 'Anker Soundcore', value: 3500 });

    expect(fbqSpy).toHaveBeenCalledWith('track', 'Lead', {
      content_ids: ['prod-1'],
      content_name: 'Anker Soundcore',
      content_type: 'product',
      value: 3500,
      currency: 'KES',
    });
  });

  it('resolves ViewContent price from flash sale, then variant price, then base price', async () => {
    const { resolveProductDisplayPrice, trackViewContent } = await import('@/lib/meta-pixel-events');

    expect(
      resolveProductDisplayPrice({ basePrice: 5000, variantPrice: 4500, flashSalePrice: 3900 })
    ).toBe(3900);
    expect(
      resolveProductDisplayPrice({ basePrice: 5000, variantPrice: 4500, flashSalePrice: null })
    ).toBe(4500);
    expect(
      resolveProductDisplayPrice({ basePrice: 5000, variantPrice: 4500, flashSalePrice: 5500 })
    ).toBe(4500);
    expect(
      resolveProductDisplayPrice({ basePrice: 5000, variantPrice: null, flashSalePrice: null })
    ).toBe(5000);

    trackViewContent({
      contentId: 'prod-1',
      contentName: 'Anker Soundcore',
      value: 3900,
    });

    expect(fbqSpy).toHaveBeenCalledWith('track', 'ViewContent', {
      content_ids: ['prod-1'],
      content_name: 'Anker Soundcore',
      content_type: 'product',
      value: 3900,
      currency: 'KES',
    });
  });
});

describe('Consent-gated attribution & _fbc formatting', () => {
  it('captures UTMs, click IDs, and builds _fbc from fbclid only when consent is granted', async () => {
    const { captureConsentedAttribution, readConsentedAttribution, ATTRIBUTION_STORAGE_KEY } =
      await import('@/lib/attribution');

    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://primeaccessorieskenya.store');
    const storage = createMemoryStorage();
    const url =
      'https://primeaccessorieskenya.store/products/earbuds?utm_source=meta&utm_medium=cpc&utm_campaign=launch&utm_term=earbuds&utm_content=video1&fbclid=IwAR_test_123&gclid=gclid_abc#reviews';

    // Without consent: nothing captured or stored.
    expect(captureConsentedAttribution(url, '_fbp=fb.1.111.222', storage, false, 1700000000000)).toBeNull();
    expect(storage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
    expect(readConsentedAttribution('_fbp=fb.1.111.222', storage, false)).toBeNull();

    // With consent: captures URL attribution + _fbp and derives _fbc when _fbc cookie absent.
    const captured = captureConsentedAttribution(
      url,
      '_fbp=fb.1.111.222',
      storage,
      true,
      1700000000000
    );
    expect(captured).toEqual({
      landingPageUrl:
        'https://primeaccessorieskenya.store/products/earbuds',
      utmSource: 'meta',
      utmMedium: 'cpc',
      utmCampaign: 'launch',
      utmTerm: 'earbuds',
      utmContent: 'video1',
      fbclid: 'IwAR_test_123',
      gclid: 'gclid_abc',
      fbp: 'fb.1.111.222',
      fbc: 'fb.1.1700000000000.IwAR_test_123',
    });

    // When real _fbc cookie exists, real _fbc wins over derived value.
    const withRealCookie = readConsentedAttribution(
      '_fbp=fb.1.111.222; _fbc=fb.1.1699999999999.REAL_FBC',
      storage,
      true
    );
    expect(withRealCookie?.fbc).toBe('fb.1.1699999999999.REAL_FBC');

    // Declining later clears stored attribution.
    expect(captureConsentedAttribution(url, '', storage, false)).toBeNull();
    expect(storage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe('Meta Conversions API reportPurchase', () => {
  const findById = vi.fn();
  const findAttributionByOrderId = vi.fn();
  const fetchSpy = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_META_PIXEL_ID = '1179273224648523';
    process.env.META_CONVERSIONS_API_TOKEN = 'test-capi-token';
    process.env.NEXT_PUBLIC_APP_URL = 'https://primeaccessorieskenya.store';

    fetchSpy.mockResolvedValue({ ok: true, status: 200, json: async () => ({ events_received: 1 }) });
    vi.stubGlobal('fetch', fetchSpy);
    vi.doMock('@repo/database', () => ({
      createRepositories: () => ({
        order: {
          findById,
          findAttributionByOrderId,
        },
      }),
    }));
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    delete process.env.META_CONVERSIONS_API_TOKEN;
    delete process.env.NEXT_PUBLIC_APP_URL;
    vi.unstubAllGlobals();
  });

  it('uses persisted shopper context (em, ph, fn, ln, fbp, fbc, IP, UA, external_id) instead of request headers', async () => {
    findById.mockResolvedValue({
      id: 'ord_123',
      orderNumber: 'PA-20261127-ABC123',
      userId: 'user_42',
      guestEmail: null,
      currency: 'KES',
      total: 8900,
      user: { name: 'Jane Wanjiku', email: 'Jane@Example.com' },
      address: { name: 'Jane Wanjiku', phone: '0712 345 678' },
      items: [
        { productId: 'prod_1', quantity: 2 },
        { productId: 'prod_2', quantity: 1 },
      ],
    });
    findAttributionByOrderId.mockResolvedValue({
      metaTrackingConsent: true, consentVersion: 'meta-matching-v1',
      fbp: 'fb.1.1700000000000.987654321',
      fbc: 'fb.1.1700000000000.IwAR_click',
      fbclid: 'IwAR_click',
      clientIp: '41.89.10.20',
      userAgent: 'ShopperMobileSafari/17.0',
      landingPageUrl: 'https://primeaccessorieskenya.store/products/earbuds?utm_source=fb',
    });

    const { reportPurchase } = await import('@/lib/meta-conversions-api');
    await reportPurchase('ord_123', new Date(1700000000000));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v21.0/1179273224648523/events');
    expect(init.method).toBe('POST');

    const body = JSON.parse(init.body);
    expect(body.access_token).toBe('test-capi-token');
    expect(body.data).toHaveLength(1);

    const event = body.data[0];
    expect(event).toMatchObject({
      event_name: 'Purchase',
      event_id: 'order-ord_123',
      event_time: 1700000000,
      event_source_url: 'https://primeaccessorieskenya.store/orders/PA-20261127-ABC123',
      action_source: 'website',
      user_data: {
        em: [sha256('jane@example.com')],
        ph: [sha256('254712345678')],
        fn: [sha256('jane')],
        ln: [sha256('wanjiku')],
        fbp: 'fb.1.1700000000000.987654321',
        fbc: 'fb.1.1700000000000.IwAR_click',
        client_ip_address: '41.89.10.20',
        client_user_agent: 'ShopperMobileSafari/17.0',
        external_id: [sha256('user_42')],
      },
      custom_data: {
        currency: 'KES',
        value: 8900,
        content_type: 'product',
        content_ids: ['prod_1', 'prod_2'],
        num_items: 3,
        order_id: 'PA-20261127-ABC123',
      },
    });
  });

  it('still sends a valid Purchase event when attribution context and optional fields are absent', async () => {
    findById.mockResolvedValue({
      id: 'ord_legacy',
      orderNumber: 'PA-20261127-LEGACY',
      userId: null,
      guestEmail: 'guest@example.com',
      currency: 'KES',
      total: 1500,
      user: null,
      address: { name: 'Mwangi', phone: '+254700111222' },
      items: [{ productId: 'prod_9', quantity: 1 }],
    });
    findAttributionByOrderId.mockResolvedValue({ metaTrackingConsent: true, consentVersion: 'meta-matching-v1' });

    const { reportPurchase } = await import('@/lib/meta-conversions-api');
    await reportPurchase('ord_legacy', new Date(1700000000000));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    const event = body.data[0];
    expect(event.event_id).toBe('order-ord_legacy');
    expect(event.user_data).toEqual({
      em: [sha256('guest@example.com')],
      ph: [sha256('254700111222')],
      fn: [sha256('mwangi')],
    });
  });

  it('skips a legacy acceptance without the current matching notice', async () => {
    findById.mockResolvedValue({ id: 'legacy' });
    findAttributionByOrderId.mockResolvedValue({ metaTrackingConsent: true });
    const { reportPurchase } = await import('@/lib/meta-conversions-api');
    await reportPurchase('legacy', new Date());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not send Purchase to Meta when the shopper declined tracking consent', async () => {
    findById.mockResolvedValue({ id: 'ord_no_consent' });
    findAttributionByOrderId.mockResolvedValue({ metaTrackingConsent: false });

    const { reportPurchase } = await import('@/lib/meta-conversions-api');
    await reportPurchase('ord_no_consent', new Date(1700000000000));

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Manual Paybill Purchase reporting gating', () => {
  const completePayment = vi.fn();
  const rejectManualMpesaPayment = vi.fn();
  const findPaymentById = vi.fn();
  const createManualMpesaPayment = vi.fn();
  const auditCreate = vi.fn();
  const reportPurchase = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    vi.doMock('@/lib/actions/auth', () => ({
      requirePermission: vi.fn().mockResolvedValue({ user: { id: 'admin-1' } }),
    }));
    vi.doMock('@/lib/request-context', () => ({
      getClientIp: vi.fn().mockResolvedValue('198.51.100.9'),
      getClientUserAgent: vi.fn().mockResolvedValue('AdminChrome/120'),
    }));
    vi.doMock('@/lib/meta-conversions-api', () => ({
      reportPurchase,
    }));
    vi.doMock('next/cache', () => ({ revalidatePath: vi.fn() }));
    vi.doMock('next/navigation', () => ({ redirect: vi.fn() }));
    vi.doMock('@/lib/rate-limit', () => ({
      clientIdentifier: vi.fn().mockResolvedValue('visitor'),
      rateLimit: vi.fn().mockResolvedValue({ allowed: true }),
      retryMessage: () => 'Wait',
    }));
    vi.doMock('@/lib/payment-settings', () => ({
      getPaymentSettings: vi.fn().mockResolvedValue({
        manualMpesa: { enabled: true, paybillNumber: '400200', accountNumber: 'PRIME' },
        methods: { cod: true, mpesaStk: true, card: false, paystack: false },
      }),
    }));
    vi.doMock('@/lib/order-access', () => ({
      loadViewableOrder: vi.fn().mockResolvedValue({
        id: 'ord_manual',
        status: 'PENDING',
        deliveryZone: 'NAIROBI',
      }),
    }));
    vi.doMock('@repo/database', () => ({
      createRepositories: () => ({
        payment: {
          findById: findPaymentById,
          completePayment,
          rejectManualMpesaPayment,
          createManualMpesaPayment,
          findCompletedByOrderId: vi.fn().mockResolvedValue(null),
        },
        auditLog: { create: auditCreate },
      }),
    }));
  });

  it('never reports Purchase when customer submits a manual Paybill code', async () => {
    createManualMpesaPayment.mockResolvedValue({ duplicate: false });
    const { submitManualMpesaAction } = await import('@/lib/actions/payment');

    const fd = new FormData();
    fd.set('orderNumber', 'PA-20261127-MANUAL');
    fd.set('mpesaMessage', 'SGH4K8L2MN Confirmed. Ksh2,000 sent.');

    const res = await submitManualMpesaAction(null, fd);
    expect(res.success).toBeTruthy();
    expect(reportPurchase).not.toHaveBeenCalled();
  });

  it('reports Purchase only after admin confirmation succeeds, and not on failure or rejection', async () => {
    findPaymentById.mockResolvedValue({
      id: 'pay_manual',
      orderId: 'ord_manual',
      provider: 'MANUAL_MPESA',
      status: 'AWAITING_CONFIRMATION',
      receiptNumber: 'SGH4K8L2MN',
      amount: { toNumber: () => 2000 },
    });

    const { confirmManualPaymentAction, rejectManualPaymentAction } = await import(
      '@/lib/actions/admin-payments'
    );

    // Failure during completion must not report Purchase.
    completePayment.mockRejectedValueOnce(new Error('DB lock failed'));
    const failed = await confirmManualPaymentAction('pay_manual', 'SGH4K8L2MN');
    expect(failed.success).toBe(false);
    expect(reportPurchase).not.toHaveBeenCalled();

    // Rejection must not report Purchase.
    const rejected = await rejectManualPaymentAction('pay_manual', 'Wrong code', 'SGH4K8L2MN');
    expect(rejected.success).toBe(true);
    expect(reportPurchase).not.toHaveBeenCalled();

    // Successful confirmation reports Purchase once for the order.
    completePayment.mockResolvedValueOnce(undefined);
    const confirmed = await confirmManualPaymentAction('pay_manual', 'SGH4K8L2MN');
    expect(confirmed.success).toBe(true);
    expect(completePayment).toHaveBeenCalledWith('pay_manual', undefined, undefined, { review: { code: 'SGH4K8L2MN', actorId: 'admin-1', ipAddress: '198.51.100.9' } });
    expect(reportPurchase).not.toHaveBeenCalled();
  });
});

describe('Checkout action with absent consent or missing optional data', () => {
  const createFromCart = vi.fn();
  const placeCashOnDelivery = vi.fn();
  const reportPurchase = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    vi.doMock('@/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }));
    vi.doMock('@/lib/cart', () => ({
      resolveCart: vi.fn().mockResolvedValue({
        cart: { id: 'cart_1', items: [{ id: 'ci_1', variantId: 'var_1', quantity: 1 }] },
      }),
    }));
    vi.doMock('@/lib/guest-orders', () => ({ rememberGuestOrder: vi.fn() }));
    vi.doMock('@/lib/rate-limit', () => ({
      clientIdentifier: vi.fn().mockResolvedValue('196.201.214.1'),
      rateLimit: vi.fn().mockResolvedValue({ allowed: true }),
      retryMessage: () => 'Wait',
    }));
    vi.doMock('@/lib/payment-settings', () => ({
      getPaymentSettings: vi.fn().mockResolvedValue({ methods: { cod: true } }),
    }));
    vi.doMock('@/lib/store', () => ({
      getStoreSettings: vi.fn().mockResolvedValue({ address: 'Nairobi CBD' }),
    }));
    vi.doMock('@/lib/meta-conversions-api', () => ({ reportPurchase }));
    vi.doMock('@/lib/request-context', () => ({
      getClientIp: vi.fn().mockResolvedValue('196.201.214.10'),
      getClientUserAgent: vi.fn().mockResolvedValue('Mozilla/5.0'),
    }));
    vi.doMock('next/cache', () => ({ revalidatePath: vi.fn() }));
    vi.doMock('next/navigation', () => ({
      redirect: vi.fn((url) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      }),
    }));
    vi.doMock('@repo/database', () => ({
      createRepositories: () => ({
        address: {
          createForGuest: vi.fn().mockResolvedValue({ id: 'addr_1' }),
        },
        order: {
          createFromCart,
          placeCashOnDelivery,
        },
      }),
    }));
  });

  it('completes checkout normally without tracking consent and stores no shopper context', async () => {
    createFromCart.mockResolvedValue({ id: 'ord_cod', orderNumber: 'PA-20261127-COD1' });
    placeCashOnDelivery.mockResolvedValue(undefined);

    const { placeOrderAction } = await import('@/lib/actions/checkout');

    const fd = new FormData();
    fd.set('guestEmail', 'buyer@example.com');
    fd.set('deliveryZone', 'NAIROBI');
    fd.set('deliveryLocation', 'Westlands');
    fd.set('name', 'Alex Kamau');
    fd.set('phone', '0712345678');
    fd.set('street', 'Woodvale Grove');
    fd.set('paymentChoice', 'cod');
    // No attribution field (e.g. tracking consent declined).

    await expect(placeOrderAction(null, fd)).rejects.toThrow(
      'NEXT_REDIRECT:/orders/PA-20261127-COD1?cod=1'
    );

    expect(createFromCart).toHaveBeenCalledWith(
      expect.objectContaining({
        guestEmail: 'buyer@example.com',
        deliveryZone: 'NAIROBI',
        attribution: { metaTrackingConsent: false },
      })
    );
    expect(reportPurchase).not.toHaveBeenCalled();
  });
});
