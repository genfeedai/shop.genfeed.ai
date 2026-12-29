import { afterEach, describe, expect, test, vi } from 'vitest';
import { type Listing, MarketplaceError } from './marketplace-api';
import { addAndRun, canRun, defaultBrandId } from './run-listing';

const APP = 'https://app.example.com';
const API = 'https://marketplace-api.example.com';

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: 'listing-1',
    type: 'preset',
    title: 'Hook Teardown UGC',
    slug: 'genfeed/hook-teardown-ugc',
    shortDescription: '',
    description: '',
    price: 0,
    currency: 'usd',
    creditPrice: null,
    externalCheckout: null,
    previewData: {},
    thumbnail: null,
    previewImages: [],
    previewVideo: null,
    outputType: null,
    mediaAspectRatio: null,
    mediaAlt: '',
    ...overrides,
  };
}

interface Call {
  method: string;
  url: string;
  token: string | null;
  body: unknown;
}

/**
 * Stands in for Genfeed and Marketplace. The session token names the
 * organization that is active at the moment it is issued, so a request shows
 * which organization it would have landed in.
 */
function stubServices(options: { claim?: Response; install?: Response } = {}): {
  calls: Call[];
  activeOrganization: () => string;
} {
  let active = 'org-a';
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      const token = headers?.Authorization?.replace('Bearer ', '') ?? null;
      const method = init?.method ?? 'GET';
      if (url === `${APP}/v1/auth/token`) {
        return Response.json({ token: `token-for-${active}` });
      }
      calls.push({
        method,
        url: url.replace(APP, '').replace(API, ''),
        token,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      });
      const activate = url.match(/\/v1\/organizations\/(.+)\/activate$/);
      if (activate) {
        active = activate[1];
        return Response.json({ organization: { id: active } });
      }
      if (url.endsWith('/claim')) return options.claim ?? Response.json({});
      if (url.includes('/v1/marketplace-installs/')) {
        return options.install ?? Response.json({ data: {} });
      }
      return Response.json({});
    }),
  );
  return { calls, activeOrganization: () => active };
}

function steps(calls: Call[]): string[] {
  return calls.map((call) => `${call.method} ${call.url}`);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('which listings the run button adds in one go', () => {
  test('free items and items paid in GEN can run; card-only, Premium and outside checkouts cannot', () => {
    expect(canRun(listing())).toBe(true);
    expect(canRun(listing({ price: 900, creditPrice: 675 }))).toBe(true);
    expect(canRun(listing({ price: 900, creditPrice: null }))).toBe(false);
    expect(canRun(listing({ pricingTier: 'premium' }))).toBe(false);
    expect(canRun(listing({ externalCheckout: 'skills-pro' }))).toBe(false);
  });
});

describe('the brand picked before anyone chooses', () => {
  const organization = {
    id: 'org-a',
    label: 'Studio',
    logoUrl: null,
    brandLabel: null,
    isActive: true,
  };
  const shayla = { id: 'brand-a', label: 'Shayla' };
  const milo = { id: 'brand-b', label: 'Milo' };

  test('is the only brand, and stays open when there are several or none', () => {
    expect(defaultBrandId({ ...organization, brands: [shayla] })).toBe(
      'brand-a',
    );
    expect(defaultBrandId({ ...organization, brands: [shayla, milo] })).toBe(
      '',
    );
    expect(defaultBrandId({ ...organization, brands: [] })).toBe('');
  });
});

describe('adding a listing to a confirmed organization', () => {
  function setup() {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', APP);
    vi.stubEnv('NEXT_PUBLIC_MARKETPLACE_API_URL', API);
  }

  test('a free item in the active organization is claimed, then added to the workspace', async () => {
    setup();
    const { calls } = stubServices();

    await addAndRun({
      listing: listing(),
      organizationId: 'org-a',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
    });

    expect(steps(calls)).toEqual([
      'POST /marketplace/listings/listing-1/claim',
      'POST /v1/marketplace-installs/listing-1',
    ]);
    expect(calls.map((call) => call.token)).toEqual([
      'token-for-org-a',
      'token-for-org-a',
    ]);
  });

  test('another organization is made active first, so the claim and the install land in it', async () => {
    setup();
    const { calls, activeOrganization } = stubServices();

    await addAndRun({
      listing: listing(),
      organizationId: 'org-b',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
    });

    expect(steps(calls)).toEqual([
      'PATCH /v1/organizations/org-b/activate',
      'POST /marketplace/listings/listing-1/claim',
      'POST /v1/marketplace-installs/listing-1',
    ]);
    expect(activeOrganization()).toBe('org-b');
    expect(calls.slice(1).map((call) => call.token)).toEqual([
      'token-for-org-b',
      'token-for-org-b',
    ]);
  });

  test('a workflow is added with the brand picked for it', async () => {
    setup();
    const { calls } = stubServices();

    await addAndRun({
      listing: listing({ type: 'workflow' }),
      organizationId: 'org-b',
      brandId: 'brand-b',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
    });

    expect(calls.at(-1)).toMatchObject({
      url: '/v1/marketplace-installs/listing-1',
      token: 'token-for-org-b',
      body: { brandId: 'brand-b' },
    });
  });

  test('a workflow without a brand is stopped before anything is switched, claimed or paid', async () => {
    setup();
    const { calls } = stubServices();

    await expect(
      addAndRun({
        listing: listing({ type: 'workflow', price: 900, creditPrice: 675 }),
        organizationId: 'org-b',
        activeOrganizationId: 'org-a',
        idempotencyKey: 'key-1',
      }),
    ).rejects.toThrow('Pick a brand');

    expect(calls).toEqual([]);
  });

  test.each(['prompt', 'preset', 'skill'])(
    'a %s is added without a brand',
    async (type) => {
      setup();
      const { calls } = stubServices();

      await addAndRun({
        listing: listing({ type }),
        organizationId: 'org-a',
        brandId: 'brand-a',
        activeOrganizationId: 'org-a',
        idempotencyKey: 'key-1',
      });

      expect(calls.at(-1)?.body).toEqual({});
    },
  );

  test('a GEN item is paid with its attempt key, then added to the workspace', async () => {
    setup();
    const { calls } = stubServices();

    await addAndRun({
      listing: listing({ price: 900, creditPrice: 675 }),
      organizationId: 'org-b',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
    });

    expect(steps(calls)).toEqual([
      'PATCH /v1/organizations/org-b/activate',
      'POST /v1/marketplace-purchases/listing-1/credits?organizationId=org-b',
      'POST /v1/marketplace-installs/listing-1',
    ]);
    expect(calls[1].token).toBe('token-for-org-b');
  });

  test('an item the buyer already owns skips the claim and is still added', async () => {
    setup();
    const { calls } = stubServices({
      claim: Response.json(
        { message: 'You already own this item' },
        { status: 400 },
      ),
    });

    await addAndRun({
      listing: listing(),
      organizationId: 'org-a',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
    });

    expect(steps(calls)).toEqual([
      'POST /marketplace/listings/listing-1/claim',
      'POST /v1/marketplace-installs/listing-1',
    ]);
  });

  test('a refused claim stops before anything is added', async () => {
    setup();
    const { calls } = stubServices({
      claim: Response.json({ message: 'Listing not found' }, { status: 404 }),
    });

    await expect(
      addAndRun({
        listing: listing(),
        organizationId: 'org-a',
        activeOrganizationId: 'org-a',
        idempotencyKey: 'key-1',
      }),
    ).rejects.toMatchObject({ message: 'Listing not found', status: 404 });

    expect(steps(calls)).toEqual([
      'POST /marketplace/listings/listing-1/claim',
    ]);
  });

  test('a retry after a paid item failed to install pays nothing again', async () => {
    setup();
    const { calls } = stubServices({
      install: Response.json({ message: 'Try later' }, { status: 503 }),
    });
    let purchased = false;
    const input = {
      listing: listing({ price: 900, creditPrice: 675 }),
      organizationId: 'org-a',
      activeOrganizationId: 'org-a',
      idempotencyKey: 'key-1',
      onPurchased: () => {
        purchased = true;
      },
    };

    await expect(addAndRun(input)).rejects.toBeInstanceOf(MarketplaceError);
    expect(purchased).toBe(true);
    calls.length = 0;

    await expect(
      addAndRun({ ...input, isPurchased: purchased }),
    ).rejects.toBeInstanceOf(MarketplaceError);

    expect(steps(calls)).toEqual(['POST /v1/marketplace-installs/listing-1']);
  });
});
