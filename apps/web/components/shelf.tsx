import Link from 'next/link';
import type { ReactNode } from 'react';
import ListingTile from '@/components/listing-tile';
import type { HomeShelf } from '@/lib/home-shelves';

/** A titled row of product tiles with a link to the whole list. */
export default function Shelf({ shelf }: { shelf: HomeShelf }): ReactNode {
  return (
    <section aria-label={shelf.title} className="mb-12">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-semibold text-white">{shelf.title}</h2>
        {shelf.total > shelf.listings.length && (
          <Link
            className="text-sm text-white/60 transition-colors hover:text-white"
            href={shelf.href}
          >
            See all {shelf.total}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {shelf.listings.map((listing) => (
          <ListingTile key={listing.id} listing={listing} />
        ))}
      </div>
    </section>
  );
}
