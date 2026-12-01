'use client';

import { type ReactNode, useState } from 'react';

/** What the grid needs of a ranked post. Plain values only: it crosses from the server page to the browser. */
interface LeaderboardMedia {
  id: string;
  kind: 'image' | 'video';
  url: string;
}

export interface LeaderboardEntry {
  id: string;
  media: LeaderboardMedia[];
  platform: string;
  /** The post on its network; null when the API sent no https address. */
  postUrl: string | null;
  rank: number;
  title: string;
  views: number;
}

function formatViews(views: number): string {
  return `${views.toLocaleString('en-US')} views`;
}

function MediaFrame({
  media,
  title,
  isFull,
}: {
  media: LeaderboardMedia;
  title: string;
  isFull: boolean;
}): ReactNode {
  if (media.kind === 'video') {
    return (
      <video
        aria-label={title}
        className={
          isFull
            ? 'max-h-[70vh] max-w-full rounded-lg bg-black'
            : 'absolute inset-0 h-full w-full object-cover'
        }
        controls={isFull}
        muted
        playsInline
        preload="metadata"
        // The first frame stands in for a poster on the tile.
        src={isFull ? media.url : `${media.url}#t=0.1`}
      />
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: Store media is pre-optimized on the CDN and does not need next/image.
    <img
      alt={title}
      className={
        isFull
          ? 'max-h-[70vh] max-w-full rounded-lg'
          : 'absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105'
      }
      loading="lazy"
      src={media.url}
    />
  );
}

function RankedTile({
  entry,
  isLarge,
  onOpen,
}: {
  entry: LeaderboardEntry;
  isLarge: boolean;
  onOpen: () => void;
}): ReactNode {
  const [cover] = entry.media;
  return (
    <button
      aria-label={`Open ${entry.title}, number ${entry.rank}`}
      className={`group relative overflow-hidden rounded-xl border border-white/10 bg-white/5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
        isLarge ? 'h-full min-h-72 w-full' : 'aspect-[4/5] w-full'
      }`}
      onClick={onOpen}
      type="button"
    >
      {cover ? (
        <MediaFrame isFull={false} media={cover} title={entry.title} />
      ) : (
        <p className="absolute inset-0 p-4 text-sm text-white/50">
          {entry.platform}
        </p>
      )}
      <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2 py-0.5 text-sm font-bold text-white">
        {entry.rank}
      </span>
      <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pb-4 pt-12">
        <span
          className={`line-clamp-2 block font-semibold text-white ${
            isLarge ? 'text-xl' : 'text-sm'
          }`}
        >
          {entry.title}
        </span>
        <span className="mt-1 flex items-center justify-between gap-2 text-xs text-white/70">
          <span className="truncate">{entry.platform}</span>
          <span className="shrink-0 text-white/80">
            {formatViews(entry.views)}
          </span>
        </span>
      </span>
    </button>
  );
}

function PostDialog({
  entry,
  onClose,
}: {
  entry: LeaderboardEntry;
  onClose: () => void;
}): ReactNode {
  return (
    <dialog
      aria-label={entry.title}
      className="m-auto w-[min(60rem,calc(100vw-2rem))] rounded-xl border border-white/10 bg-neutral-950 p-5 text-white backdrop:bg-black/80"
      onClose={onClose}
      ref={(element) => {
        if (element && !element.open) element.showModal();
      }}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">
            {entry.rank}. {entry.title}
          </h2>
          <p className="text-sm text-white/60">
            {entry.platform} · {formatViews(entry.views)}
          </p>
        </div>
        <button
          className="rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
          onClick={onClose}
          type="button"
        >
          Close
        </button>
      </div>
      {entry.media.length > 0 && (
        <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {entry.media.map((media) => (
            <li className="shrink-0 snap-center" key={media.id}>
              <MediaFrame isFull media={media} title={entry.title} />
            </li>
          ))}
        </ul>
      )}
      {entry.postUrl && (
        <a
          className="mt-4 inline-block text-sm text-white underline"
          href={entry.postUrl}
          rel="noopener noreferrer"
          target="_blank"
        >
          Open the post on {entry.platform}
        </a>
      )}
    </dialog>
  );
}

/**
 * The ranked posts as a grid of their own pictures and clips, the first tile
 * large. A tile opens the post with all of its media, side by side.
 */
export default function LeaderboardGrid({
  entries,
}: {
  entries: LeaderboardEntry[];
}): ReactNode {
  const [selected, setSelected] = useState<LeaderboardEntry | null>(null);

  return (
    <>
      <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {entries.map((entry, index) => (
          <li
            className={index === 0 ? 'col-span-2 row-span-2' : undefined}
            key={entry.id}
          >
            <RankedTile
              entry={entry}
              isLarge={index === 0}
              onOpen={() => setSelected(entry)}
            />
          </li>
        ))}
      </ol>
      {selected && (
        <PostDialog entry={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
