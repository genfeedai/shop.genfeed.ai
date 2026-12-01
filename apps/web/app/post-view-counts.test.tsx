import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import LeaderboardPage from './leaderboard/page';

function stubPublicPosts(
  posts: {
    attributes: Record<string, unknown>;
    id: string;
    ingredients?: string[];
  }[],
  included: unknown[] = [],
): void {
  vi.stubGlobal('React', React);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: posts.map(({ ingredients, ...post }) => ({
            ...post,
            relationships: ingredients
              ? {
                  ingredients: {
                    data: ingredients.map((id) => ({
                      id,
                      type: 'ingredients',
                    })),
                  },
                }
              : undefined,
            type: 'post',
          })),
          included,
        }),
        { status: 200 },
      ),
    ),
  );
}

const posts = [
  { attributes: { label: 'No analytics yet' }, id: 'none' },
  { attributes: { label: 'Small', totalViews: 40 }, id: 'small' },
  { attributes: { label: 'Zero views', totalViews: 0 }, id: 'zero' },
  { attributes: { label: 'Big', totalViews: 12500 }, id: 'big' },
];

describe('leaderboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('ranks posts by views and leaves out a post with no count', async () => {
    stubPublicPosts(posts);

    const html = renderToStaticMarkup(await LeaderboardPage());

    expect(html).not.toContain('No analytics yet');
    expect(html.indexOf('>Big<')).toBeLessThan(html.indexOf('>Small<'));
    expect(html.indexOf('>Small<')).toBeLessThan(html.indexOf('>Zero views<'));
    expect(html).toContain('12,500 views');
    expect(html).toContain('0 views');
  });

  test('shows each post with its own picture or clip', async () => {
    stubPublicPosts(
      [
        {
          attributes: { label: 'Big', totalViews: 900 },
          id: 'big',
          ingredients: ['pic'],
        },
        {
          attributes: { label: 'Clip', totalViews: 90 },
          id: 'clip',
          ingredients: ['vid'],
        },
        { attributes: { label: 'Text only', totalViews: 9 }, id: 'text' },
      ],
      [
        {
          attributes: {
            category: 'IMAGE',
            cdnUrl: 'https://cdn.genfeed.ai/public/pic.png?Signature=x',
          },
          id: 'pic',
        },
        {
          attributes: {
            category: 'VIDEO',
            cdnUrl: 'https://cdn.genfeed.ai/public/vid.mp4?Signature=y',
          },
          id: 'vid',
        },
      ],
    );

    const html = renderToStaticMarkup(await LeaderboardPage());

    expect(html).toContain(
      'src="https://cdn.genfeed.ai/public/pic.png?Signature=x"',
    );
    expect(html).toContain(
      'src="https://cdn.genfeed.ai/public/vid.mp4?Signature=y#t=0.1"',
    );
    expect(html).toContain('Text only');
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html.match(/<video/g)).toHaveLength(1);
  });

  test('asks for a fresh answer, because media links expire', async () => {
    stubPublicPosts(posts);

    await LeaderboardPage();

    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ next: { revalidate: 60 } }),
    );
  });

  test('says so when the posts cannot be loaded', async () => {
    vi.stubGlobal('React', React);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );

    const html = renderToStaticMarkup(await LeaderboardPage());

    expect(html).toContain('Leaderboard Unavailable');
  });
});
