import {
  hasPageMedia,
  ListingPageMedia,
  outputTypeLabel,
} from '@components/listing-media';
import PromptExamples from '@components/prompt-examples';
import PurchaseAction from '@components/purchase-action';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, type ReactNode } from 'react';
import {
  formatCredits,
  formatPrice,
  type Listing,
  listingFromResource,
  MarketplaceError,
  parseSingle,
  publicRequest,
} from '@/lib/marketplace-api';
import { createNoIndexMetadata, isRetiredSellerSlug } from '@/lib/seo';

function assertActiveSellerSlug(sellerSlug: string): void {
  if (isRetiredSellerSlug(sellerSlug)) {
    notFound();
  }
}

interface ListingPageProps {
  params: Promise<{
    sellerSlug: string;
    listingSlug: string;
  }>;
}

export const dynamic = 'force-dynamic';

/** One read per request: the page and its metadata share it. */
const loadListing = cache(
  async (sellerSlug: string, listingSlug: string): Promise<Listing> =>
    listingFromResource(
      parseSingle(
        await publicRequest(
          `/marketplace/listings/${encodeURIComponent(sellerSlug)}/${encodeURIComponent(listingSlug)}`,
        ),
      ),
    ),
);

export async function generateMetadata({
  params,
}: ListingPageProps): Promise<Metadata> {
  const { sellerSlug, listingSlug } = await params;
  assertActiveSellerSlug(sellerSlug);

  let listing: Listing;
  try {
    listing = await loadListing(sellerSlug, listingSlug);
  } catch (cause) {
    if (cause instanceof MarketplaceError && cause.status === 404) notFound();
    // The page itself says the listing is unavailable; never build a title from the slug.
    return createNoIndexMetadata({
      title: 'Listing unavailable',
      description: 'We could not load this listing. Please try again shortly.',
      path: `/${sellerSlug}/${listingSlug}`,
    });
  }

  return createNoIndexMetadata({
    title: listing.title,
    description: listing.shortDescription || listing.description,
    path: `/${sellerSlug}/${listingSlug}`,
    image: listing.thumbnail ?? undefined,
  });
}

export default async function ListingPage({
  params,
}: ListingPageProps): Promise<ReactNode> {
  const { sellerSlug, listingSlug } = await params;
  assertActiveSellerSlug(sellerSlug);

  let listing: Listing;
  try {
    listing = await loadListing(sellerSlug, listingSlug);
  } catch (cause) {
    if (cause instanceof MarketplaceError && cause.status === 404) notFound();
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-2xl font-bold">Listing unavailable</h1>
        <p className="mt-4 text-white/60">
          We could not load this listing. Please try again shortly.
        </p>
      </main>
    );
  }

  const hasMedia = hasPageMedia(listing);
  return (
    <main
      className={`mx-auto px-4 py-6 ${hasMedia ? 'max-w-6xl' : 'max-w-4xl'}`}
    >
      {/* Clip on the left, everything else on the right, so the video plays
          beside the button without scrolling. Phones stack them. */}
      <div
        className={
          hasMedia ? 'grid gap-8 md:grid-cols-[auto_minmax(0,1fr)]' : undefined
        }
      >
        {hasMedia && (
          <div className="md:sticky md:top-20 md:self-start">
            <ListingPageMedia listing={listing} />
          </div>
        )}
        <div className="min-w-0">
          <p className="mb-2 text-sm text-white/50">
            By Genfeed
            {outputTypeLabel(listing) ? ` · ${outputTypeLabel(listing)}` : ''}
          </p>
          <h1 className="mb-4 text-3xl font-bold text-white">
            {listing.title}
          </h1>
          <p className="text-xl font-semibold">
            {formatPrice(listing.price, listing.currency)}
          </p>
          {listing.creditPrice !== null && (
            <p className="mt-1 text-white/70">
              or {formatCredits(listing.creditPrice)}, 25% below the card price
            </p>
          )}
          <p className="mt-6 whitespace-pre-wrap text-white/70">
            {listing.description}
          </p>
          <PurchaseAction listing={listing} />
        </div>
      </div>
      {listing.type === 'prompt' && <PromptExamples listing={listing} />}
    </main>
  );
}
