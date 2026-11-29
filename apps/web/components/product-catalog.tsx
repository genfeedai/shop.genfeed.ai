import EmptyState from '@components/empty-state';
import ListingTile from '@components/listing-tile';
import RunAction from '@components/run-action';
import Link from 'next/link';
import {
  type Listing,
  listingFromResource,
  listingHref,
  parseCollection,
  parsePageCount,
  publicRequest,
} from '@/lib/marketplace-api';
import { canRun } from '@/lib/run-listing';

interface ProductCatalogProps {
  /** Leave out to list every product type. */
  type?: 'workflow' | 'prompt' | 'preset' | 'skill';
  /** Page to show, from 1. */
  page?: number;
}

const PAGE_SIZE = 48;

/** Read the page number from a `?page=` query value; anything else is page 1. */
export function parsePageParam(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export default async function ProductCatalog({
  type,
  page = 1,
}: ProductCatalogProps) {
  const query = `${type ? `type=${type}&` : ''}limit=${PAGE_SIZE}${
    page > 1 ? `&page=${page}` : ''
  }`;
  let listings: Listing[];
  let pages = 1;
  try {
    const payload = await publicRequest(`/marketplace/listings?${query}`);
    pages = parsePageCount(payload);
    listings = parseCollection(payload).map(listingFromResource);
    // Validate all addresses before rendering untrusted links.
    for (const listing of listings) listingHref(listing.slug);
  } catch {
    return (
      <EmptyState
        label="Catalog unavailable"
        description="We could not load the catalog. Please try again shortly."
      />
    );
  }
  if (!listings.length) {
    return (
      <EmptyState
        label="Nothing here yet"
        description="New products from Genfeed will appear here."
      />
    );
  }
  const pathname = type ? `/${type}s` : '/browse';
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {listings.map((listing) => (
          <article key={listing.id}>
            <ListingTile
              action={
                canRun(listing) ? (
                  <RunAction listing={listing} compact />
                ) : undefined
              }
              listing={listing}
            />
          </article>
        ))}
      </div>
      {pages > 1 && (
        <nav
          aria-label="Pages"
          className="mt-8 flex items-center justify-between text-sm text-white"
        >
          {page > 1 ? (
            <Link href={page === 2 ? pathname : `${pathname}?page=${page - 1}`}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-white/60">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={`${pathname}?page=${page + 1}`}>Next</Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
