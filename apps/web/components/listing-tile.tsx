import Link from 'next/link';
import type { ReactNode } from 'react';
import { outputTypeLabel } from '@/components/listing-media';
import {
  displayTitle,
  formatPrice,
  type Listing,
  listingHref,
} from '@/lib/marketplace-api';

const TYPE_LABELS: Record<string, string> = {
  workflow: 'Workflow',
  prompt: 'Prompt',
  preset: 'Preset',
  skill: 'Skill',
};

/** "Video preset", "Skill": what the product is, with what it makes when it says. */
function tileKind(listing: Listing): string {
  const base = TYPE_LABELS[listing.type] ?? 'Product';
  const output = outputTypeLabel(listing);
  return output ? `${output} ${base.toLowerCase()}` : base;
}

interface ListingTileProps {
  listing: Listing;
  /** A large tile fills the height of the grid cell instead of a fixed ratio. */
  size?: 'default' | 'large';
  /**
   * A button that acts on the product (add it to Genfeed). It sits in the top
   * right corner of the tile, over the picture, beside the link and never
   * inside it. It shows its own hover state; the tile only places it.
   */
  action?: ReactNode;
}

/**
 * A product as a picture tile: the picture (or, when the listing has none, its
 * kind in plain type), a bottom gradient with the title, kind and price, and an
 * optional action in the top right corner. Hover zooms the picture gently.
 */
export default function ListingTile({
  listing,
  size = 'default',
  action,
}: ListingTileProps): ReactNode {
  const kind = tileKind(listing);
  return (
    <div
      className={`group relative overflow-hidden rounded-xl border border-white/10 bg-white/5 ${
        size === 'large' ? 'h-full min-h-72' : 'aspect-[4/5]'
      }`}
    >
      <Link
        className="absolute inset-0 block focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        href={listingHref(listing.slug)}
      >
        {listing.thumbnail ? (
          // biome-ignore lint/performance/noImgElement: Store media is pre-optimized on the CDN and does not need next/image.
          <img
            alt={listing.mediaAlt || displayTitle(listing.title)}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
            src={listing.thumbnail}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col gap-2 p-4">
            <span className="text-xs font-medium uppercase tracking-wider text-white/40">
              {kind}
            </span>
            <p className="line-clamp-5 text-sm text-white/50">
              {listing.shortDescription}
            </p>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pb-4 pt-12">
          <h3
            className={`line-clamp-2 font-semibold text-white ${
              size === 'large' ? 'text-xl' : 'text-sm'
            }`}
          >
            {displayTitle(listing.title)}
          </h3>
          <p className="mt-1 flex items-center justify-between gap-2 text-xs text-white/60">
            <span className="truncate">{listing.thumbnail ? kind : ''}</span>
            <span className="shrink-0 text-white/80">
              {formatPrice(listing.price, listing.currency)}
            </span>
          </p>
        </div>
      </Link>
      {action && (
        <div className="absolute right-3 top-3 max-w-[calc(100%-1.5rem)]">
          {action}
        </div>
      )}
    </div>
  );
}
