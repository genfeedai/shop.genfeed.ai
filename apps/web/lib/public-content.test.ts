import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  fetchPublicContent,
  getApiBaseUrl,
  parseCollection,
} from './public-content';

describe('public Genfeed content client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test('normalizes the configured API origin to the versioned API', () => {
    vi.stubEnv('NEXT_PUBLIC_GENFEED_API_URL', 'https://api.genfeed.ai/');

    expect(getApiBaseUrl()).toBe('https://api.genfeed.ai/v1');

    vi.stubEnv('NEXT_PUBLIC_GENFEED_API_URL', 'https://api.genfeed.ai/v1');
    expect(getApiBaseUrl()).toBe('https://api.genfeed.ai/v1');
  });

  test('fetches and flattens a JSON:API public collection', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'post-1',
              type: 'posts',
              attributes: { label: 'Launch film', duration: 12 },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchPublicContent('posts')).resolves.toEqual({
      items: [
        {
          id: 'post-1',
          resourceType: 'posts',
          label: 'Launch film',
          duration: 12,
        },
      ],
      status: 'success',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.genfeed.ai/v1/public/posts?page=1&limit=20&sort=-createdAt',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  test('returns an explicit unavailable result for API failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );

    await expect(fetchPublicContent('posts')).resolves.toEqual({
      items: [],
      message: 'Genfeed returned HTTP 503.',
      status: 'unavailable',
    });
  });

  test('rejects malformed collections instead of presenting a false empty state', () => {
    expect(parseCollection({ data: {} })).toBeNull();
    expect(parseCollection({ data: [] })).toEqual([]);
  });

  test('attaches each post its media in order, from the included ingredients', () => {
    const items = parseCollection({
      data: [
        {
          id: 'post-1',
          type: 'post',
          attributes: { label: 'Two pictures' },
          relationships: {
            ingredients: {
              data: [
                { id: 'img-2', type: 'ingredients' },
                { id: 'vid-1', type: 'ingredients' },
              ],
            },
          },
        },
      ],
      included: [
        {
          id: 'vid-1',
          type: 'ingredients',
          attributes: {
            category: 'VIDEO',
            cdnUrl: 'https://cdn.genfeed.ai/public/vid.mp4?Signature=abc',
            height: 1920,
            width: 1080,
          },
        },
        {
          id: 'img-2',
          type: 'ingredients',
          attributes: {
            category: 'IMAGE',
            cdnUrl: 'https://cdn.genfeed.ai/public/img.png?Signature=def',
          },
        },
      ],
    });

    expect(items?.[0].media).toEqual([
      {
        id: 'img-2',
        kind: 'image',
        url: 'https://cdn.genfeed.ai/public/img.png?Signature=def',
      },
      {
        height: 1920,
        id: 'vid-1',
        kind: 'video',
        url: 'https://cdn.genfeed.ai/public/vid.mp4?Signature=abc',
        width: 1080,
      },
    ]);
  });

  test('drops media that is not an image or video on an allowed host', () => {
    const items = parseCollection({
      data: [
        {
          id: 'post-1',
          type: 'post',
          attributes: {},
          relationships: {
            ingredients: {
              data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'missing' }],
            },
          },
        },
      ],
      included: [
        {
          id: 'a',
          attributes: {
            category: 'MUSIC',
            cdnUrl: 'https://cdn.genfeed.ai/a.mp3',
          },
        },
        {
          id: 'b',
          attributes: {
            category: 'IMAGE',
            cdnUrl: 'https://evil.example/b.png',
          },
        },
        {
          id: 'c',
          attributes: {
            category: 'IMAGE',
            cdnUrl: 'http://cdn.genfeed.ai/c.png',
          },
        },
      ],
    });

    expect(items?.[0].media).toEqual([]);
  });

  test('gives a post with no media relationship no media field', () => {
    expect(
      parseCollection({ data: [{ id: 'p', type: 'post', attributes: {} }] }),
    ).toEqual([{ id: 'p', resourceType: 'post' }]);
  });
});
