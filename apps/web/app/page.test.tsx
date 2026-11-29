import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { type FakeProduct, stubCatalogApi } from '@/lib/fake-catalog';
import HomePage from './page';

const PRESETS: FakeProduct[] = Array.from({ length: 20 }, (_, index) => ({
  id: `preset-${index}`,
  type: 'preset',
  title: `Preset ${index}`,
  views: index,
  publishedAt: `2026-11-27T10:${String(index).padStart(2, '0')}:00.000Z`,
  thumbnail: `https://cdn.genfeed.ai/presets/${index}.jpg`,
}));
const SKILLS: FakeProduct[] = Array.from({ length: 30 }, (_, index) => ({
  id: `skill-${index}`,
  type: 'skill',
  title: `Skill ${index}`,
  views: 100 + index,
  publishedAt: `2026-11-27T11:${String(index).padStart(2, '0')}:00.000Z`,
}));

async function renderHome(): Promise<string> {
  vi.stubGlobal('React', React);
  return renderToStaticMarkup(await HomePage());
}

function internalLinks(html: string): string[] {
  return [...html.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1]);
}

describe('shop home page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('shows featured, recently added and one shelf for each type that has products', async () => {
    stubCatalogApi([...PRESETS, ...SKILLS]);

    const html = await renderHome();

    const headings = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map(
      (match) => match[1],
    );
    expect(headings).toEqual([
      'Featured',
      'Recently added',
      'Presets',
      'Skills',
    ]);
    expect(html).not.toContain('Nothing here yet');
  });

  test('leaves out a product type that has nothing in it', async () => {
    stubCatalogApi([...PRESETS, ...SKILLS]);

    const html = await renderHome();

    expect(html).not.toMatch(/Workflows|Prompts/);
    expect(internalLinks(html)).not.toContain('/workflows');
    expect(internalLinks(html)).not.toContain('/prompts');
  });

  test('shows a product on one shelf only', async () => {
    stubCatalogApi([...PRESETS, ...SKILLS]);

    const html = await renderHome();

    const productLinks = internalLinks(html).filter((href) =>
      href.startsWith('/genfeed-official/'),
    );
    expect(productLinks).toHaveLength(5 + 6 + 6 + 6);
    expect(new Set(productLinks).size).toBe(productLinks.length);
  });

  test('features products with a picture first, large, and skips them on the shelves below', async () => {
    stubCatalogApi([...PRESETS, ...SKILLS]);

    const html = await renderHome();

    const featured = html.slice(
      html.indexOf('aria-label="Featured"'),
      html.indexOf('aria-label="Recently added"'),
    );
    // Skills have more views, but the five featured are presets: they have pictures.
    expect(featured.match(/<img/g)).toHaveLength(5);
    expect(featured).toContain('lg:row-span-2');
    // The most viewed picture leads.
    expect(featured.indexOf('Preset 19')).toBeLessThan(
      featured.indexOf('Preset 18'),
    );
    const presets = html.slice(html.indexOf('aria-label="Presets"'));
    expect(presets).not.toContain('Preset 19');
  });

  test('features five even tiles when no product has a picture', async () => {
    stubCatalogApi(SKILLS);

    const html = await renderHome();

    const featured = html.slice(
      html.indexOf('aria-label="Featured"'),
      html.indexOf('aria-label="Recently added"'),
    );
    expect(featured).not.toContain('lg:row-span-2');
    expect(featured.match(/href="\/genfeed-official\//g)).toHaveLength(5);
  });

  test('shows the product picture on its tile, and its kind and description when it has none', async () => {
    stubCatalogApi([PRESETS[0], SKILLS[0]]);

    const html = await renderHome();

    expect(html).toContain('src="https://cdn.genfeed.ai/presets/0.jpg"');
    expect(html).toContain('>Skill<');
    expect(html).toContain('Skill 0 in one line.');
  });

  test('a shelf links to its whole list only when it holds more than it shows', async () => {
    stubCatalogApi([...PRESETS, ...SKILLS]);

    const html = await renderHome();

    expect(html).toContain('href="/presets"');
    expect(html).toContain('See all 20');
    expect(html).toContain('href="/skills"');
    expect(html).toContain('See all 30');
  });

  test('says the shop is unavailable when the catalog cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 503 })),
    );

    const html = await renderHome();

    expect(html).toContain('Shop unavailable');
  });
});
