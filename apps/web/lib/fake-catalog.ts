import type { Mock } from 'vitest';
import { vi } from 'vitest';

/** One published product as the catalog API returns it. */
export interface FakeProduct {
  id: string;
  type: 'workflow' | 'prompt' | 'preset' | 'skill';
  title: string;
  views?: number;
  publishedAt?: string;
  thumbnail?: string;
  price?: number;
}

function attributes(product: FakeProduct): Record<string, unknown> {
  const slug = product.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    title: product.title,
    slug: `genfeed-official/${slug}`,
    type: product.type,
    price: product.price ?? 0,
    currency: 'usd',
    shortDescription: `${product.title} in one line.`,
    description: `${product.title} in full.`,
    thumbnail: product.thumbnail ?? null,
    views: product.views ?? 0,
    publishedAt: product.publishedAt ?? '2026-11-27T10:00:00.000Z',
  };
}

function sorted(products: FakeProduct[], sort: string): FakeProduct[] {
  const fields = sort
    .split(',')
    .filter(Boolean)
    .map((token) => ({
      key: token.replace(/^-/, '') as 'views' | 'publishedAt',
      direction: token.startsWith('-') ? -1 : 1,
    }));
  return [...products].sort((left, right) => {
    for (const { key, direction } of fields) {
      const a = left[key] ?? (key === 'views' ? 0 : '');
      const b = right[key] ?? (key === 'views' ? 0 : '');
      if (a !== b) return (a < b ? -1 : 1) * direction;
    }
    return 0;
  });
}

/**
 * Stands in for `fetch` against the catalog API: filters by `type`, sorts by
 * `sort`, pages by `limit` and `page`, and answers in the shape the live API
 * uses, with the pagination block under `topLevelLinks`.
 */
export function stubCatalogApi(products: FakeProduct[]): Mock {
  const request = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const type = url.searchParams.get('type');
    const limit = Number(url.searchParams.get('limit') ?? 10);
    const page = Number(url.searchParams.get('page') ?? 1);
    const matching = sorted(
      products.filter((product) => !type || product.type === type),
      url.searchParams.get('sort') ?? '-createdAt',
    );
    return Response.json({
      data: matching.slice((page - 1) * limit, page * limit).map((product) => ({
        id: product.id,
        attributes: attributes(product),
      })),
      topLevelLinks: {
        pagination: {
          limit,
          page,
          pages: matching.length === 0 ? 0 : Math.ceil(matching.length / limit),
          total: matching.length,
        },
        self: `${url.pathname}${url.search}`,
      },
    });
  });
  vi.stubGlobal('fetch', request);
  return request;
}
