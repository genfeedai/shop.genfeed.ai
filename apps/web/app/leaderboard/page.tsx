import EmptyState from '@components/empty-state';
import LeaderboardGrid, {
  type LeaderboardEntry,
} from '@components/leaderboard-grid';
import PageHeader from '@components/page-header';
import type { ReactNode } from 'react';
import {
  fetchPublicContent,
  getViewCount,
  type PublicContentItem,
} from '@/lib/public-content';

/** Media links are signed and expire, so the page is built per request from an answer at most a minute old. */
export const dynamic = 'force-dynamic';

const MEDIA_REVALIDATE_SECONDS = 60;
const RANKED_POSTS = 20;

function postAddress(post: PublicContentItem): string | null {
  try {
    const url = new URL(String(post.url));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function toEntry(
  post: PublicContentItem,
  views: number,
  rank: number,
): LeaderboardEntry {
  return {
    id: post.id,
    media: (post.media ?? []).map(({ id, kind, url }) => ({ id, kind, url })),
    platform: post.platform ?? 'Genfeed',
    postUrl: postAddress(post),
    rank,
    title: post.label ?? 'Untitled post',
    views,
  };
}

export default async function LeaderboardPage(): Promise<ReactNode> {
  const result = await fetchPublicContent('posts', {
    limit: 100,
    revalidateSeconds: MEDIA_REVALIDATE_SECONDS,
  });
  const entries = result.items
    .flatMap((post) => {
      const views = getViewCount(post);
      return views === null ? [] : [{ post, views }];
    })
    .sort((left, right) => right.views - left.views)
    .slice(0, RANKED_POSTS)
    .map(({ post, views }, index) => toEntry(post, views, index + 1));

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader
        title="Leaderboard"
        description="The most-viewed public posts made with Genfeed, with what they published"
      />

      {result.status === 'unavailable' && (
        <EmptyState
          label="Leaderboard Unavailable"
          description="Genfeed could not load public post rankings right now. Please try again shortly."
        />
      )}

      {result.status === 'success' && entries.length === 0 && (
        <EmptyState
          label="No Public Rankings Yet"
          description="Popular posts will appear here when creators publish content publicly on Genfeed."
        />
      )}

      {result.status === 'success' && entries.length > 0 && (
        <LeaderboardGrid entries={entries} />
      )}
    </main>
  );
}
