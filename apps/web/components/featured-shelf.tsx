import type { ReactNode } from 'react';
import ListingTile from '@/components/listing-tile';
import type { HomeShelf } from '@/lib/home-shelves';

/**
 * The first product large on the left with the next four around it, when the
 * first one has a picture to fill that space. Without one, five even tiles.
 */
export default function FeaturedShelf({
  shelf,
}: {
  shelf: HomeShelf;
}): ReactNode {
  const [lead, ...rest] = shelf.listings;
  if (!lead) return null;
  const hasLead = Boolean(lead.thumbnail);
  return (
    <section aria-label={shelf.title} className="mb-12">
      <h2 className="mb-4 text-xl font-semibold text-white">{shelf.title}</h2>
      {hasLead ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="col-span-2 lg:row-span-2">
            <ListingTile listing={lead} size="large" />
          </div>
          {rest.map((listing) => (
            <ListingTile key={listing.id} listing={listing} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {shelf.listings.map((listing) => (
            <ListingTile key={listing.id} listing={listing} />
          ))}
        </div>
      )}
    </section>
  );
}
