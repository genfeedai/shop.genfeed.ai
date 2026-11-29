import EmptyState from '@components/empty-state';
import FeaturedShelf from '@components/featured-shelf';
import Shelf from '@components/shelf';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { HomeShelves } from '@/lib/home-shelves';

/** The home page body: a short hero, the featured shelf, recent products and one shelf per product type. */
export default function HomeContent({
  shelves,
}: {
  shelves: HomeShelves;
}): ReactNode {
  const { featured, recent, categories } = shelves;
  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <section className="mb-10 flex flex-col items-start gap-3 py-4">
        <h1 className="text-3xl font-bold text-white sm:text-4xl">
          From brief to feed
        </h1>
        <p className="max-w-xl text-base text-white/70">
          What Genfeed uses to make content. Pick one, run it, post today.
        </p>
        <Link
          href="/browse"
          className="mt-2 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-90"
        >
          Browse all {featured.total} products
        </Link>
      </section>

      {featured.listings.length === 0 ? (
        <EmptyState
          label="Nothing here yet"
          description="New products from Genfeed will appear here."
        />
      ) : (
        <>
          <FeaturedShelf shelf={featured} />
          <Shelf shelf={recent} />
          {categories.map((shelf) => (
            <Shelf key={shelf.key} shelf={shelf} />
          ))}
        </>
      )}
    </main>
  );
}
