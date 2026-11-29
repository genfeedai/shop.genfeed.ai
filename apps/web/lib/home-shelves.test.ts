import { describe, expect, test } from 'vitest';
import {
  composeShelves,
  FEATURED_COUNT,
  type HomeShelf,
  SHELF_SIZE,
} from './home-shelves';
import type { Listing } from './marketplace-api';

function listing(id: string, thumbnail: string | null = null): Listing {
  return {
    id,
    type: 'skill',
    title: id,
    slug: `genfeed-official/${id}`,
    shortDescription: '',
    description: '',
    price: 0,
    currency: 'usd',
    creditPrice: null,
    externalCheckout: null,
    previewData: {},
    thumbnail,
    previewImages: [],
    previewVideo: null,
    outputType: null,
    mediaAspectRatio: null,
    mediaAlt: '',
  };
}

function shelf(key: string, ids: string[], pictured: string[] = []): HomeShelf {
  return {
    key,
    title: key,
    href: `/${key}`,
    total: ids.length,
    listings: ids.map((id) => listing(id, pictured.includes(id) ? 'x' : null)),
  };
}

const ids = (candidate: HomeShelf): string[] =>
  candidate.listings.map((item) => item.id);

describe('home shelves', () => {
  test('fills each shelf to its size and never repeats a product', () => {
    const all = Array.from({ length: 30 }, (_, i) => `p${i}`);

    const shelves = composeShelves({
      featured: [shelf('featured', all).listings],
      recent: shelf('recent', all),
      categories: [shelf('skill', all)],
    });

    expect(ids(shelves.featured)).toHaveLength(FEATURED_COUNT);
    expect(ids(shelves.recent)).toHaveLength(SHELF_SIZE);
    expect(ids(shelves.categories[0])).toHaveLength(SHELF_SIZE);
    const shown = [
      ...ids(shelves.featured),
      ...ids(shelves.recent),
      ...ids(shelves.categories[0]),
    ];
    expect(new Set(shown).size).toBe(shown.length);
  });

  test('features one product from each type in turn, with a picture first', () => {
    const skills = shelf('skill', ['s1', 's2', 's3', 's4'], ['s3']).listings;
    const presets = shelf('preset', ['p1', 'p2'], ['p2']).listings;

    const shelves = composeShelves({
      featured: [presets, skills],
      recent: shelf('recent', []),
      categories: [],
    });

    // Interleaved p1 s1 p2 s2 s3; the two with pictures (p2, s3) move to the front.
    expect(ids(shelves.featured)).toEqual(['p2', 's3', 'p1', 's1', 's2']);
  });

  test('drops a type whose products are all shown above', () => {
    const shelves = composeShelves({
      featured: [shelf('featured', ['a', 'b']).listings],
      recent: shelf('recent', ['a', 'b', 'c']),
      categories: [shelf('preset', ['a', 'c']), shelf('skill', ['d'])],
    });

    expect(shelves.categories.map((category) => category.key)).toEqual([
      'skill',
    ]);
  });
});
