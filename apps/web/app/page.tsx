import EmptyState from '@components/empty-state';
import HomeContent from '@components/home-content';
import type { ReactNode } from 'react';
import { type HomeShelves, loadHomeShelves } from '@/lib/home-shelves';
import { getStoreCategories } from '@/lib/store-categories';

export const dynamic = 'force-dynamic';

export default async function HomePage(): Promise<ReactNode> {
  let shelves: HomeShelves;
  try {
    shelves = await loadHomeShelves(await getStoreCategories());
  } catch {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8">
        <EmptyState
          label="Shop unavailable"
          description="We could not load the shop. Please try again shortly."
        />
      </main>
    );
  }
  return <HomeContent shelves={shelves} />;
}
