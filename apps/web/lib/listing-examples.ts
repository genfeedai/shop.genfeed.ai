import {
  allowedMediaUrl,
  type Listing,
  record,
  text,
} from '@/lib/marketplace-api';

/** One thing made with a prompt, from `previewData.examples`. */
export interface ListingExample {
  alt: string;
  /** Width to height like `9:16`; null when unknown. */
  aspectRatio: string | null;
  kind: 'video' | 'image';
  posterUrl: string | null;
  url: string;
}

/** The most examples a listing page shows: more than that stops being a row. */
const MAX_EXAMPLES = 4;

/**
 * The examples a listing carries, only from hosts the store allows. An example
 * with no usable address is dropped, never rendered. A photo edit is shown as
 * its result, which is an image.
 */
export function listingExamples(listing: Listing): ListingExample[] {
  const { examples } = listing.previewData;
  if (!Array.isArray(examples)) return [];

  return examples.slice(0, MAX_EXAMPLES).flatMap((example) => {
    if (!record(example)) return [];
    const url = allowedMediaUrl(example.url);
    if (!url) return [];
    const aspectRatio = text(example.aspectRatio);
    return [
      {
        alt: text(example.alt),
        aspectRatio: /^[1-9]\d*:[1-9]\d*$/.test(aspectRatio)
          ? aspectRatio
          : null,
        kind:
          example.mediaType === 'video'
            ? ('video' as const)
            : ('image' as const),
        posterUrl: allowedMediaUrl(example.posterUrl),
        url,
      },
    ];
  });
}
