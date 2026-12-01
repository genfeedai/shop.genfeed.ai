import type { CSSProperties, ReactNode } from 'react';
import { type ListingExample, listingExamples } from '@/lib/listing-examples';
import type { Listing } from '@/lib/marketplace-api';

function frameStyle(example: ListingExample): CSSProperties | undefined {
  return example.aspectRatio
    ? { aspectRatio: example.aspectRatio.replace(':', ' / ') }
    : undefined;
}

function ExampleFrame({
  example,
  title,
}: {
  example: ListingExample;
  title: string;
}): ReactNode {
  const className = 'h-full w-full rounded-lg bg-black object-cover';
  return example.kind === 'video' ? (
    <video
      aria-label={example.alt || title}
      className={className}
      controls
      muted
      playsInline
      poster={example.posterUrl ?? undefined}
      preload="metadata"
      src={example.url}
      style={frameStyle(example)}
    />
  ) : (
    // biome-ignore lint/performance/noImgElement: Store media is pre-optimized on the CDN and does not need next/image.
    <img
      alt={example.alt || title}
      className={className}
      loading="lazy"
      src={example.url}
      style={frameStyle(example)}
    />
  );
}

/**
 * "Made with this prompt": a row of what the prompt made, so a visitor judges
 * it by its output. Renders nothing when the listing has no examples.
 */
export default function PromptExamples({
  listing,
}: {
  listing: Listing;
}): ReactNode {
  const examples = listingExamples(listing);
  if (examples.length === 0) return null;

  return (
    <section aria-labelledby="made-with-heading" className="mt-10">
      <h2
        className="mb-4 text-lg font-semibold text-white"
        id="made-with-heading"
      >
        Made with this prompt
      </h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {examples.map((example) => (
          <li className="min-w-0" key={example.url}>
            <ExampleFrame example={example} title={listing.title} />
          </li>
        ))}
      </ul>
    </section>
  );
}
