import { allowedMediaUrl } from '@/lib/marketplace-api';

const DEFAULT_API_ORIGIN = 'https://api.genfeed.ai';
const API_VERSION = 'v1';
const DEFAULT_PAGE_SIZE = 20;
const PUBLIC_CONTENT_REVALIDATE_SECONDS = 300;

type PublicContentResource = 'posts';

/** An image or a video a public post was published with. */
interface PublicMedia {
  height?: number;
  id: string;
  kind: 'image' | 'video';
  /** A signed CDN link that expires within the hour: read it fresh, never keep it. */
  url: string;
  width?: number;
}

interface PublicContentAttributes {
  cdnUrl?: string;
  createdAt?: string;
  description?: string;
  duration?: number;
  height?: number;
  label?: string;
  platform?: string;
  totalComments?: number;
  totalLikes?: number;
  totalShares?: number;
  totalViews?: number;
  url?: string;
  width?: number;
  [key: string]: unknown;
}

interface PublicContentItem extends PublicContentAttributes {
  id: string;
  /** The post's images and videos in order; absent when the API sent no media for it. */
  media?: PublicMedia[];
  resourceType: string;
}

interface PublicContentQuery {
  limit?: number;
  page?: number;
  /** How long the answer may be reused. Media links expire, so a page that shows media asks for a short time. */
  revalidateSeconds?: number;
  sort?: string;
}

interface PublicContentSuccess {
  items: PublicContentItem[];
  status: 'success';
}

interface PublicContentUnavailable {
  items: [];
  message: string;
  status: 'unavailable';
}

type PublicContentResult = PublicContentSuccess | PublicContentUnavailable;

interface JsonApiResource {
  attributes?: unknown;
  id?: unknown;
  relationships?: unknown;
  type?: unknown;
}

interface JsonApiCollection {
  data?: unknown;
  included?: unknown;
}

const MEDIA_KINDS = { IMAGE: 'image', VIDEO: 'video' } as const;

function getApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_GENFEED_API_URL?.trim() || DEFAULT_API_ORIGIN;
  const url = new URL(configured);
  const pathname = url.pathname.replace(/\/+$/, '');

  if (!pathname.endsWith(`/${API_VERSION}`)) {
    url.pathname = `${pathname}/${API_VERSION}`;
  }

  return url.toString().replace(/\/$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mediaFromIncluded(included: unknown): Map<string, PublicMedia> {
  const byId = new Map<string, PublicMedia>();
  if (!Array.isArray(included)) return byId;

  for (const candidate of included) {
    if (!isRecord(candidate) || typeof candidate.id !== 'string') continue;
    const attributes = isRecord(candidate.attributes)
      ? candidate.attributes
      : {};
    const kind =
      typeof attributes.category === 'string'
        ? MEDIA_KINDS[attributes.category as keyof typeof MEDIA_KINDS]
        : undefined;
    const url = allowedMediaUrl(attributes.cdnUrl);
    if (!kind || !url) continue;

    const { height, width } = attributes;
    byId.set(candidate.id, {
      id: candidate.id,
      kind,
      url,
      ...(typeof height === 'number' ? { height } : {}),
      ...(typeof width === 'number' ? { width } : {}),
    });
  }

  return byId;
}

/** The media a resource links to, in the order it lists them; undefined when it lists none. */
function mediaOf(
  relationships: unknown,
  byId: ReadonlyMap<string, PublicMedia>,
): PublicMedia[] | undefined {
  if (!isRecord(relationships) || !isRecord(relationships.ingredients)) {
    return undefined;
  }
  const { data } = relationships.ingredients;
  if (!Array.isArray(data)) return undefined;

  return data.flatMap((link) => {
    const media = isRecord(link) ? byId.get(String(link.id)) : undefined;
    return media ? [media] : [];
  });
}

function parseCollection(payload: unknown): PublicContentItem[] | null {
  if (!isRecord(payload)) return null;

  const { data, included } = payload as JsonApiCollection;
  if (!Array.isArray(data)) return null;

  const mediaById = mediaFromIncluded(included);

  const items: PublicContentItem[] = [];

  for (const candidate of data) {
    if (!isRecord(candidate)) return null;

    const resource = candidate as JsonApiResource;
    if (typeof resource.id !== 'string' || typeof resource.type !== 'string') {
      return null;
    }

    const attributes = isRecord(resource.attributes) ? resource.attributes : {};
    const media = mediaOf(resource.relationships, mediaById);
    items.push({
      ...attributes,
      id: resource.id,
      ...(media ? { media } : {}),
      resourceType: resource.type,
    });
  }

  return items;
}

function buildPublicContentUrl(
  resource: PublicContentResource,
  query: PublicContentQuery,
): string {
  const url = new URL(`${getApiBaseUrl()}/public/${resource}`);
  url.searchParams.set('page', String(query.page ?? 1));
  url.searchParams.set('limit', String(query.limit ?? DEFAULT_PAGE_SIZE));
  url.searchParams.set('sort', query.sort ?? '-createdAt');
  return url.toString();
}

async function fetchPublicContent(
  resource: PublicContentResource,
  query: PublicContentQuery = {},
): Promise<PublicContentResult> {
  try {
    const response = await fetch(buildPublicContentUrl(resource, query), {
      headers: { Accept: 'application/json' },
      next: {
        revalidate:
          query.revalidateSeconds ?? PUBLIC_CONTENT_REVALIDATE_SECONDS,
      },
    });

    if (!response.ok) {
      return {
        items: [],
        message: `Genfeed returned HTTP ${response.status}.`,
        status: 'unavailable',
      };
    }

    const items = parseCollection(await response.json());
    if (!items) {
      return {
        items: [],
        message: 'Genfeed returned an invalid public content response.',
        status: 'unavailable',
      };
    }

    return { items, status: 'success' };
  } catch {
    return {
      items: [],
      message: 'Genfeed could not be reached.',
      status: 'unavailable',
    };
  }
}

/**
 * A post's view count, or null when the API carries none (the post has no
 * analytics yet, or its brand keeps them private). Null is not zero: a post
 * with no count is shown without one and left out of a ranking.
 */
function getViewCount(post: { totalViews?: unknown }): number | null {
  const { totalViews } = post;
  return typeof totalViews === 'number' && Number.isFinite(totalViews)
    ? totalViews
    : null;
}

export type { PublicContentItem };
export { fetchPublicContent, getApiBaseUrl, getViewCount, parseCollection };
