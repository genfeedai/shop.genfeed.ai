import catalog from '@/messages/en.json';

const messages = catalog.marketplace;
export interface Resource {
  id: string;
  attributes: Record<string, unknown>;
}

export interface Listing {
  id: string;
  /** Product type: `workflow`, `prompt`, `preset` or `skill`. */
  type: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  price: number;
  currency: string;
  /** Price in GEN credits, 25% below the card price; null when the listing cannot be paid with GEN. */
  creditPrice: number | null;
  pricingTier?: string;
  /** Set when the listing is bought outside the store (the Skills Pro bundle). */
  externalCheckout: 'skills-pro' | null;
  /** Public listing data: what the bundle contains, for example. */
  previewData: Record<string, unknown>;
  /** The card picture; null when the listing has none or it is not on an allowed host. */
  thumbnail: string | null;
  /** Pictures for the listing page, only from allowed hosts. */
  previewImages: string[];
  /** The clip for the listing page; null when absent or not on an allowed host. */
  previewVideo: string | null;
  /** What the listing makes, from `previewData.mediaType`. */
  outputType: 'video' | 'image' | 'image-edit' | null;
  /** Width to height of the media, like `9:16`; null when unknown. */
  mediaAspectRatio: string | null;
  /** One line that says what the media shows. */
  mediaAlt: string;
}

export class MarketplaceError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseResource(value: unknown): Resource {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    !record(value.attributes)
  ) {
    throw new Error('Marketplace returned an invalid resource.');
  }
  return { id: value.id, attributes: value.attributes };
}

export function parseCollection(payload: unknown): Resource[] {
  if (!record(payload) || !Array.isArray(payload.data)) {
    throw new Error('Marketplace returned an invalid collection.');
  }
  return payload.data.map(parseResource);
}

/** The pagination block the API puts under `topLevelLinks`; null when the payload has none. */
function pagination(payload: unknown): Record<string, unknown> | null {
  if (!record(payload) || !record(payload.topLevelLinks)) return null;
  const block = payload.topLevelLinks.pagination;
  return record(block) ? block : null;
}

/** Number of pages the API reports for a collection; 1 when it reports none. */
export function parsePageCount(payload: unknown): number {
  const pages = pagination(payload)?.pages;
  return typeof pages === 'number' && Number.isInteger(pages) && pages > 0
    ? pages
    : 1;
}

/** Number of listings the API reports for a query, across all pages; 0 when it reports none. */
export function parseTotal(payload: unknown): number {
  const total = pagination(payload)?.total;
  return typeof total === 'number' && Number.isInteger(total) && total > 0
    ? total
    : 0;
}

export function parseSingle(payload: unknown): Resource {
  if (!record(payload))
    throw new Error('Marketplace returned an invalid response.');
  return parseResource(payload.data);
}

export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Media is shown only from the hosts the store already allows for images
 * (`images.remotePatterns` in `next.config.ts`): https on `genfeed.ai`
 * subdomains. Any other address is dropped, never rendered.
 */
export function allowedMediaUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.hostname.endsWith('.genfeed.ai')
      ? url.href
      : null;
  } catch {
    return null;
  }
}

const OUTPUT_TYPES = ['video', 'image', 'image-edit'] as const;

export function listingFromResource(resource: Resource): Listing {
  const a = resource.attributes;
  if (
    typeof a.title !== 'string' ||
    typeof a.slug !== 'string' ||
    typeof a.price !== 'number' ||
    !Number.isFinite(a.price)
  ) {
    throw new Error('Marketplace returned an invalid listing.');
  }
  const previewData = record(a.previewData) ? a.previewData : {};
  const outputType =
    OUTPUT_TYPES.find((type) => type === previewData.mediaType) ?? null;
  const aspectRatio = text(previewData.aspectRatio);
  return {
    thumbnail: allowedMediaUrl(a.thumbnail),
    previewImages: Array.isArray(a.previewImages)
      ? a.previewImages.flatMap((image) => allowedMediaUrl(image) ?? [])
      : [],
    previewVideo: allowedMediaUrl(a.previewVideo),
    outputType,
    mediaAspectRatio: /^[1-9]\d*:[1-9]\d*$/.test(aspectRatio)
      ? aspectRatio
      : null,
    mediaAlt: text(previewData.mediaAlt),
    id: resource.id,
    type: text(a.type),
    title: a.title,
    slug: a.slug,
    price: a.price,
    currency: text(a.currency) || 'usd',
    creditPrice:
      typeof a.creditPrice === 'number' &&
      Number.isInteger(a.creditPrice) &&
      a.creditPrice > 0
        ? a.creditPrice
        : null,
    shortDescription: text(a.shortDescription),
    description: text(a.description),
    pricingTier: text(a.pricingTier),
    previewData,
    externalCheckout:
      record(previewData.externalCheckout) &&
      previewData.externalCheckout.provider === 'skills-pro'
        ? 'skills-pro'
        : null,
  };
}

/**
 * The title to show on a tile. Some listings were published with their slug as
 * the title (`youtube-warmup`); those read as words: `Youtube Warmup`.
 */
export function displayTitle(title: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(title)) return title;
  return title
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function listingHref(slug: string): string {
  const parts = slug.split('/');
  if (parts.length !== 2 || parts.some((part) => !/^[a-z0-9-]+$/.test(part))) {
    throw new Error('Marketplace returned an invalid listing address.');
  }
  return `/${parts.join('/')}`;
}

export function formatPrice(price: number, currency: string): string {
  if (price === 0) return 'Free';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(
    price / 100,
  );
}

export function formatCredits(credits: number): string {
  return `${new Intl.NumberFormat('en-US').format(credits)} GEN`;
}

function marketplaceBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_MARKETPLACE_API_URL || 'https://api.shop.genfeed.ai'
  ).replace(/\/+$/, '');
}

export function genfeedAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_GENFEED_APP_URL || 'https://app.genfeed.ai'
  ).replace(/\/+$/, '');
}

/**
 * Reads a public route. Pass `revalidateSeconds` for data every page asks for
 * (the navigation), so a burst of visits reads it once; leave it out to read live.
 */
export async function publicRequest(
  path: string,
  { revalidateSeconds }: { revalidateSeconds?: number } = {},
): Promise<unknown> {
  const response = await fetch(`${marketplaceBaseUrl()}${path}`, {
    headers: { Accept: 'application/json' },
    ...(revalidateSeconds === undefined
      ? { cache: 'no-store' as const }
      : { next: { revalidate: revalidateSeconds } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new MarketplaceError(
      'Marketplace could not load this content.',
      response.status,
    );
  return response.json();
}

async function sessionToken(): Promise<string> {
  // Fetch through the app origin, where the host-scoped Genfeed session lives.
  // The bearer token remains in memory for this request only.
  const auth = await fetch(`${genfeedAppUrl()}/v1/auth/token`, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!auth.ok)
    throw new MarketplaceError('Sign in to Genfeed, then try again.', 401);
  const identity: unknown = await auth.json();
  if (
    !record(identity) ||
    typeof identity.token !== 'string' ||
    !identity.token
  ) {
    throw new MarketplaceError('Sign in to Genfeed, then try again.', 401);
  }
  return identity.token;
}

/** The first readable message of a Marketplace or Genfeed error body. */
function errorMessage(payload: unknown, fallback: string): string {
  if (!record(payload)) return fallback;
  if (typeof payload.message === 'string') return payload.message;
  const first = Array.isArray(payload.errors) ? payload.errors[0] : undefined;
  if (record(first)) {
    if (typeof first.detail === 'string') return first.detail;
    if (typeof first.title === 'string') return first.title;
  }
  return fallback;
}

async function signedRequest(
  url: string,
  body: unknown,
  fallback: string,
  method: 'GET' | 'POST' | 'PATCH' = body === undefined ? 'GET' : 'POST',
): Promise<unknown> {
  const token = await sessionToken();
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new MarketplaceError(
      errorMessage(payload, fallback),
      response.status,
    );
  }
  return response.json();
}

export async function authenticatedRequest(
  path: string,
  body?: unknown,
): Promise<unknown> {
  return signedRequest(
    `${marketplaceBaseUrl()}${path}`,
    body,
    'Marketplace could not complete this request.',
  );
}

/**
 * Pays for a listing with the signed-in organization's GEN credits. The call
 * goes to the Genfeed API, which takes the credits and records the purchase in
 * Marketplace. The same `idempotencyKey` on a retry never charges twice.
 */
export async function payWithCredits(
  listingId: string,
  idempotencyKey: string,
  organizationId: string,
): Promise<void> {
  await signedRequest(
    `${genfeedAppUrl()}/v1/marketplace-purchases/${encodeURIComponent(listingId)}/credits?organizationId=${encodeURIComponent(organizationId)}`,
    { idempotencyKey },
    'Could not pay with GEN. Nothing was taken.',
  );
}

export type PurchaseAccess =
  | { action: 'ask' | 'pay' | 'owned' }
  | {
      action: 'cancel' | 'processing';
      requestId: string;
      creditPrice: number;
      canBuy: boolean;
    };

function purchaseUrl(path: string, organizationId: string) {
  return `${genfeedAppUrl()}/v1/marketplace-purchases/${path}?organizationId=${encodeURIComponent(organizationId)}`;
}

function readAccess(value: unknown, organizationId: string): PurchaseAccess {
  if (
    record(value) &&
    value.organizationId === organizationId &&
    typeof value.canBuy === 'boolean'
  ) {
    const request = value.request;
    if (request === null) return { action: value.canBuy ? 'pay' : 'ask' };
    if (
      record(request) &&
      typeof request.id === 'string' &&
      request.id &&
      typeof request.creditPrice === 'number' &&
      (request.status === 'processing' || request.status === 'pending')
    ) {
      return {
        action: request.status === 'processing' ? 'processing' : 'cancel',
        requestId: request.id,
        creditPrice: request.creditPrice,
        canBuy: value.canBuy,
      };
    }
  }
  throw new Error(messages.failed);
}

export async function purchaseAccess(
  listingId: string,
  organizationId: string,
): Promise<PurchaseAccess> {
  const id = encodeURIComponent(listingId);
  const [access, ownership] = await Promise.all([
    signedRequest(
      purchaseUrl(`${id}/access`, organizationId),
      undefined,
      messages.failed,
    ),
    authenticatedRequest(`/marketplace/purchases/by-listing/${id}/ownership`),
  ]);
  const result = readAccess(access, organizationId);
  const { attributes } = parseSingle(ownership);
  if (
    attributes.listingId !== listingId ||
    typeof attributes.owned !== 'boolean'
  )
    throw new Error(messages.failed);
  return attributes.owned ? { action: 'owned' } : result;
}

export async function askForPurchase(
  listingId: string,
  organizationId: string,
  creditPrice: number,
) {
  return readAccess(
    await signedRequest(
      purchaseUrl(`${encodeURIComponent(listingId)}/requests`, organizationId),
      { creditPrice },
      messages.failed,
    ),
    organizationId,
  );
}

export async function cancelPurchaseRequest(
  requestId: string,
  organizationId: string,
) {
  await signedRequest(
    purchaseUrl(
      `requests/${encodeURIComponent(requestId)}/cancel`,
      organizationId,
    ),
    {},
    messages.failed,
  );
}

export function stripeRedirect(url: unknown): void {
  if (typeof url !== 'string')
    throw new Error('Stripe did not return a checkout link.');
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    !['checkout.stripe.com', 'connect.stripe.com'].includes(parsed.hostname)
  ) {
    throw new Error('Stripe returned an invalid checkout link.');
  }
  window.location.assign(parsed.href);
}

/** A brand of an organization that the signed-in person can work in. */
interface BrandChoice {
  id: string;
  label: string;
}

/** An organization the signed-in person belongs to, as the run window shows it. */
export interface OrganizationChoice {
  id: string;
  label: string;
  /** Uploaded logo from an allowed host; null shows the initials tile. */
  logoUrl: string | null;
  /** The organization's brand, when it has one. */
  brandLabel: string | null;
  /** The brands a workflow can start with here. */
  brands: BrandChoice[];
  /** The organization Genfeed opens in (the one last used there). */
  isActive: boolean;
}

function brandsFromPayload(payload: unknown): BrandChoice[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((item): BrandChoice[] =>
    record(item) &&
    typeof item.id === 'string' &&
    typeof item.label === 'string'
      ? [{ id: item.id, label: item.label }]
      : [],
  );
}

export function organizationsFromPayload(
  payload: unknown,
): OrganizationChoice[] {
  if (!Array.isArray(payload)) {
    throw new Error('Genfeed returned an invalid organization list.');
  }
  return payload.flatMap((item): OrganizationChoice[] => {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      typeof item.label !== 'string'
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        label: item.label,
        logoUrl: allowedMediaUrl(item.logoUrl),
        brandLabel:
          record(item.brand) && typeof item.brand.label === 'string'
            ? item.brand.label
            : null,
        brands: brandsFromPayload(item.brands),
        isActive: item.isActive === true,
      },
    ];
  });
}

/** The organizations the signed-in person belongs to, from Genfeed. */
export async function myOrganizations(): Promise<OrganizationChoice[]> {
  return organizationsFromPayload(
    await signedRequest(
      `${genfeedAppUrl()}/v1/organizations?mine=true`,
      undefined,
      'Could not load your organizations.',
    ),
  );
}

/**
 * Makes an organization the one Genfeed opens in. Every token fetched after
 * this carries it, so the claim, the GEN payment and the install that follow
 * all land in that organization.
 */
export async function activateOrganization(
  organizationId: string,
): Promise<void> {
  await signedRequest(
    `${genfeedAppUrl()}/v1/organizations/${encodeURIComponent(organizationId)}/activate`,
    undefined,
    'Could not switch organization. Nothing was added.',
    'PATCH',
  );
}

/**
 * Adds a listing the person owns to the active organization's workspace. A
 * workflow starts with the given brand.
 */
export async function installToWorkspace(
  listingId: string,
  brandId?: string,
): Promise<void> {
  await signedRequest(
    `${genfeedAppUrl()}/v1/marketplace-installs/${encodeURIComponent(listingId)}`,
    brandId ? { brandId } : {},
    'Could not add this to your workspace. Try again.',
  );
}
