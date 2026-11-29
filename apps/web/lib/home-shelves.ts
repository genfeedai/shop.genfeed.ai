import {
  type Listing,
  listingFromResource,
  listingHref,
  parseCollection,
  parseTotal,
  publicRequest,
} from '@/lib/marketplace-api';
import { productTypeOf } from '@/lib/store-categories';
import type { StoreLink } from '@/lib/store-navigation';

export const FEATURED_COUNT = 5;
export const SHELF_SIZE = 6;
/** Candidates asked for: enough to fill a shelf after the products shown above it are skipped. */
const SHELF_CANDIDATES = FEATURED_COUNT + SHELF_SIZE + SHELF_SIZE;

export interface HomeShelf {
  /** The product type, or `all` for a shelf that mixes them. */
  key: string;
  title: string;
  /** Where "See all" goes. */
  href: string;
  /** Listings in the whole shelf, not only the ones shown. */
  total: number;
  listings: Listing[];
}

async function readShelf(
  query: string,
  shelf: Pick<HomeShelf, 'key' | 'title' | 'href'>,
): Promise<HomeShelf> {
  const payload = await publicRequest(`/marketplace/listings?${query}`);
  const listings = parseCollection(payload).map(listingFromResource);
  // Validate every address before rendering untrusted links.
  for (const listing of listings) listingHref(listing.slug);
  return { ...shelf, total: parseTotal(payload), listings };
}

export interface HomeShelves {
  /** One product from each type in turn, ones with a picture first; the first is shown large when it has one. */
  featured: HomeShelf;
  recent: HomeShelf;
  /** One shelf per product type that has products, newest first. */
  categories: HomeShelf[];
}

/** What the page reads before choosing: longer lists than it shows. */
export interface HomeCandidates {
  /** The most viewed products of each product type. */
  featured: Listing[][];
  recent: HomeShelf;
  categories: HomeShelf[];
}

/** One from each list in turn: first of the first, first of the second, second of the first... */
function interleave(lists: Listing[][]): Listing[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return Array.from({ length: longest }, (_, index) =>
    lists.flatMap((list) => list[index] ?? []),
  ).flat();
}

/**
 * Turns candidate lists into the shelves of the page. Featured mixes the
 * product types, so one type with many products does not fill it, and puts
 * products with a picture first. A product appears on one shelf only: the
 * featured shelf takes its five, recent products skip those, and each type's
 * shelf skips both, so the page is not the same six products three times. A
 * shelf left with nothing is dropped.
 */
export function composeShelves(candidates: HomeCandidates): HomeShelves {
  const seen = new Set<string>();
  const take = (shelf: HomeShelf, size: number): HomeShelf => {
    const listings = shelf.listings
      .filter((listing) => !seen.has(listing.id))
      .slice(0, size);
    for (const listing of listings) seen.add(listing.id);
    return { ...shelf, listings };
  };
  const mixed = interleave(candidates.featured);
  const featured = take(
    {
      key: 'all',
      title: 'Featured',
      href: '/browse',
      total: candidates.recent.total,
      listings: [
        ...mixed.filter((listing) => listing.thumbnail),
        ...mixed.filter((listing) => !listing.thumbnail),
      ],
    },
    FEATURED_COUNT,
  );
  const recent = take(candidates.recent, SHELF_SIZE);
  const categories = candidates.categories
    .map((shelf) => take(shelf, SHELF_SIZE))
    .filter((shelf) => shelf.listings.length > 0);
  return { featured, recent, categories };
}

/**
 * What the home page shows: featured products, the newest ones, then one shelf
 * per product type. A product type with nothing in it gets no shelf. Throws
 * when the catalog cannot be read, so the page can say so.
 */
export async function loadHomeShelves(
  productLinks: StoreLink[],
): Promise<HomeShelves> {
  const [recent, ...rest] = await Promise.all([
    readShelf(`limit=${SHELF_CANDIDATES}&sort=-publishedAt`, {
      key: 'all',
      title: 'Recently added',
      href: '/browse',
    }),
    ...productLinks.map((link) =>
      readShelf(
        `type=${productTypeOf(link)}&limit=${FEATURED_COUNT}&sort=-views,-publishedAt`,
        { key: productTypeOf(link), title: link.label, href: link.href },
      ),
    ),
    ...productLinks.map((link) =>
      readShelf(
        `type=${productTypeOf(link)}&limit=${SHELF_CANDIDATES}&sort=-publishedAt`,
        { key: productTypeOf(link), title: link.label, href: link.href },
      ),
    ),
  ]);
  const featured = rest.slice(0, productLinks.length);
  const categories = rest.slice(productLinks.length);
  return composeShelves({
    featured: featured.map((shelf) => shelf.listings),
    recent,
    categories,
  });
}
