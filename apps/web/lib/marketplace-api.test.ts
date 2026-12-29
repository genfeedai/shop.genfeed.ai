import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  askForPurchase,
  authenticatedRequest,
  cancelPurchaseRequest,
  displayTitle,
  formatCredits,
  formatPrice,
  listingFromResource,
  listingHref,
  myOrganizations,
  organizationsFromPayload,
  parseCollection,
  parsePageCount,
  parseSingle,
  parseTotal,
  payWithCredits,
  publicRequest,
  purchaseAccess,
  stripeRedirect,
} from './marketplace-api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Marketplace browser contract', () => {
  test('uses the app session to obtain a token, then sends it only to Marketplace', async () => {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
    vi.stubEnv(
      'NEXT_PUBLIC_MARKETPLACE_API_URL',
      'https://marketplace-api.example.com',
    );
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'signed-fixture' }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    vi.stubGlobal('fetch', request);
    expect(await authenticatedRequest('/marketplace/purchases')).toEqual({
      data: [],
    });
    expect(request.mock.calls[0]).toEqual([
      'https://app.example.com/v1/auth/token',
      expect.objectContaining({ credentials: 'include', cache: 'no-store' }),
    ]);
    expect(request.mock.calls[1]).toEqual([
      'https://marketplace-api.example.com/marketplace/purchases',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer signed-fixture',
          'Content-Type': 'application/json',
        },
      }),
    ]);
  });
  test('stops before sending a Marketplace request without a signed-in session', async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal('fetch', request);
    await expect(authenticatedRequest('/seller/profile')).rejects.toMatchObject(
      { status: 401 },
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
  test('browses publicly without session credentials and reports outages', async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', request);
    await expect(publicRequest('/marketplace/listings')).rejects.toMatchObject({
      status: 503,
    });
    expect(request.mock.calls[0][1].headers).toEqual({
      Accept: 'application/json',
    });
  });
  test('parses JSON:API and validates listing addresses before using links', () => {
    const resource = {
      id: 'a',
      attributes: {
        title: 'Workflow',
        slug: 'seller/workflow',
        price: 250,
        currency: 'usd',
      },
    };
    expect(listingFromResource(parseSingle({ data: resource })).title).toBe(
      'Workflow',
    );
    expect(parseCollection({ data: [resource] })).toHaveLength(1);
    expect(listingHref('seller/workflow')).toBe('/seller/workflow');
    expect(() => listingHref('//attacker.example')).toThrow();
    expect(() => parseCollection({ docs: [] })).toThrow();
    expect(() =>
      listingFromResource({ id: 'a', attributes: { price: '250' } }),
    ).toThrow();
    expect(formatPrice(250, 'usd')).toBe('$2.50');
    expect(formatPrice(0, 'usd')).toBe('Free');
  });
  test('accepts only Stripe checkout and Connect links', () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    stripeRedirect('https://checkout.stripe.com/c/pay/fixture');
    stripeRedirect('https://connect.stripe.com/setup/fixture');
    expect(assign).toHaveBeenCalledTimes(2);
    expect(() =>
      stripeRedirect('https://checkout.stripe.com.attacker.example/pay'),
    ).toThrow();
    expect(() => stripeRedirect('javascript:alert(1)')).toThrow();
  });

  test.each([
    [2175, 2175],
    [0, null],
    [-5, null],
    [12.5, null],
    ['2175', null],
    [null, null],
    [undefined, null],
  ])('reads a GEN price of %j as %j', (creditPrice, expected) => {
    const listing = listingFromResource({
      id: 'a',
      attributes: {
        title: 'Item',
        slug: 'genfeed/item',
        price: 2900,
        creditPrice,
      },
    });

    expect(listing.creditPrice).toBe(expected);
  });
  test('formats GEN amounts with a thousands separator', () => {
    expect(formatCredits(2175)).toBe('2,175 GEN');
    expect(formatCredits(749)).toBe('749 GEN');
  });
});

describe('requesting a workspace purchase', () => {
  function services(access: unknown, owned = false) {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/auth/token'))
          return Response.json({ token: 'signed-fixture' });
        calls.push({
          url,
          body:
            typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        if (url.endsWith('/ownership'))
          return Response.json({
            data: { id: 'item', attributes: { listingId: 'item', owned } },
          });
        return Response.json(access);
      }),
    );
    return calls;
  }

  const restricted = { organizationId: 'org-a', canBuy: false, request: null };
  const sent = {
    ...restricted,
    request: { id: 'r1', creditPrice: 450, status: 'pending' },
  };

  test('asks, reloads and cancels without calling the credits route', async () => {
    services(restricted);
    expect(await purchaseAccess('item', 'org-a')).toEqual({ action: 'ask' });
    const calls = services(sent);
    const result = await askForPurchase('item', 'org-a', 450);
    expect(result).toEqual({
      action: 'cancel',
      requestId: 'r1',
      creditPrice: 450,
      canBuy: false,
    });
    expect(await purchaseAccess('item', 'org-a')).toEqual(result);
    await cancelPurchaseRequest('r1', 'org-a');
    expect(calls[0]).toEqual({
      url: 'https://app.example.com/v1/marketplace-purchases/item/requests?organizationId=org-a',
      body: { creditPrice: 450 },
    });
    expect(calls.at(-1)?.url).toContain(
      '/requests/r1/cancel?organizationId=org-a',
    );
    expect(calls.some(({ url }) => url.includes('/credits'))).toBe(false);
  });

  test('an approved purchase installs without paying and another workspace cannot supply permissions', async () => {
    services(restricted, true);
    expect(await purchaseAccess('item', 'org-a')).toEqual({ action: 'owned' });
    services({ ...restricted, canBuy: true });
    expect(await purchaseAccess('item', 'org-a')).toEqual({ action: 'pay' });
    await expect(purchaseAccess('item', 'org-b')).rejects.toThrow();
  });
});

describe('Paying with GEN', () => {
  test('sends the session token and the attempt key to the Genfeed API only', async () => {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
    vi.stubEnv(
      'NEXT_PUBLIC_MARKETPLACE_API_URL',
      'https://marketplace-api.example.com',
    );
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'signed-fixture' }))
      .mockResolvedValueOnce(Response.json({ creditsPaid: 2175 }));
    vi.stubGlobal('fetch', request);

    await payWithCredits('listing 1', 'attempt-1', 'org-a');

    expect(request.mock.calls[1]).toEqual([
      'https://app.example.com/v1/marketplace-purchases/listing%201/credits?organizationId=org-a',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: 'attempt-1' }),
        headers: {
          Authorization: 'Bearer signed-fixture',
          'Content-Type': 'application/json',
        },
      }),
    ]);
  });
  test('shows the missing-GEN message the Genfeed API returns on a 402', async () => {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
    const detail =
      'You need 120 more GEN to buy this. It costs 2175 and you have 2055. Nothing was taken.';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ token: 'signed-fixture' }))
        .mockResolvedValueOnce(
          Response.json(
            { errors: [{ detail, title: 'Insufficient credits' }] },
            { status: 402 },
          ),
        ),
    );

    await expect(
      payWithCredits('listing-1', 'attempt-1', 'org-a'),
    ).rejects.toMatchObject({ message: detail, status: 402 });
  });
  test('does not call the Genfeed API without a signed-in session', async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal('fetch', request);

    await expect(
      payWithCredits('listing-1', 'attempt-1', 'org-a'),
    ).rejects.toMatchObject({ status: 401 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test('reads the page count and total from the pagination block the API sends under topLevelLinks', () => {
    // The shape api.shop.genfeed.ai returns.
    const payload = {
      data: [],
      topLevelLinks: {
        pagination: { limit: 48, page: 1, pages: 3, total: 109 },
        self: '/marketplace/listings?limit=48',
      },
    };

    expect(parsePageCount(payload)).toBe(3);
    expect(parseTotal(payload)).toBe(109);
    expect(parsePageCount({ data: [] })).toBe(1);
    expect(parseTotal({ data: [] })).toBe(0);
  });

  test('shows a title that is a slug as words and leaves other titles alone', () => {
    expect(displayTitle('youtube-warmup')).toBe('Youtube Warmup');
    expect(displayTitle('Ad variation')).toBe('Ad variation');
    expect(displayTitle('UGC selfie ad')).toBe('UGC selfie ad');
    expect(displayTitle('warmup')).toBe('warmup');
  });
});

describe('organizations of the signed-in person', () => {
  test('reads each organization with its brand, active flag and an allowed logo', () => {
    expect(
      organizationsFromPayload([
        {
          id: 'org-a',
          label: 'Studio',
          isActive: true,
          logoUrl: 'https://cdn.genfeed.ai/logos/a.png',
          brand: { id: 'brand-a', label: 'Shayla' },
          brands: [
            { id: 'brand-a', label: 'Shayla' },
            { id: 'brand-b', label: 'Milo' },
            { id: 9, label: 'Broken' },
          ],
        },
        {
          id: 'org-b',
          label: 'Shop',
          isActive: false,
          logoUrl: 'https://tracker.example.com/pixel.png',
          brand: null,
        },
        { id: 7, label: 'Broken' },
      ]),
    ).toEqual([
      {
        id: 'org-a',
        label: 'Studio',
        logoUrl: 'https://cdn.genfeed.ai/logos/a.png',
        brandLabel: 'Shayla',
        brands: [
          { id: 'brand-a', label: 'Shayla' },
          { id: 'brand-b', label: 'Milo' },
        ],
        isActive: true,
      },
      {
        id: 'org-b',
        label: 'Shop',
        logoUrl: null,
        brandLabel: null,
        brands: [],
        isActive: false,
      },
    ]);
  });

  test('refuses a payload that is not a list', () => {
    expect(() => organizationsFromPayload({ data: [] })).toThrow(
      'invalid organization list',
    );
  });

  test('asks Genfeed for the memberships of the signed-in person', async () => {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'signed-fixture' }))
      .mockResolvedValueOnce(
        Response.json([{ id: 'org-a', label: 'Studio', isActive: true }]),
      );
    vi.stubGlobal('fetch', request);

    expect(await myOrganizations()).toEqual([
      {
        id: 'org-a',
        label: 'Studio',
        logoUrl: null,
        brandLabel: null,
        brands: [],
        isActive: true,
      },
    ]);
    expect(request.mock.calls[1][0]).toBe(
      'https://app.example.com/v1/organizations?mine=true',
    );
    expect(request.mock.calls[1][1]).toMatchObject({ method: 'GET' });
  });
});
