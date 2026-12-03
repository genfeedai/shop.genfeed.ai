import { afterEach, describe, expect, test, vi } from 'vitest';
import { stubCatalogApi } from './fake-catalog';
import { getStoreCategories } from './store-categories';

describe('store categories', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('keeps only the product types that have a published product, in navigation order', async () => {
    stubCatalogApi([
      { id: '1', type: 'skill', title: 'Hook Writer' },
      { id: '2', type: 'prompt', title: 'Talking Head' },
    ]);

    const labels = (await getStoreCategories()).map((link) => link.label);

    expect(labels).toEqual(['Prompts', 'Skills']);
  });

  test('keeps every product type when the catalog cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 503 })),
    );

    const labels = (await getStoreCategories()).map((link) => link.label);

    expect(labels).toEqual(['Prompts', 'Skills', 'Workflows']);
  });

  test('lists Workflows once a workflow is published', async () => {
    stubCatalogApi([
      { id: '1', type: 'skill', title: 'Hook Writer' },
      { id: '3', type: 'workflow', title: 'YouTube Thumbnail' },
    ]);

    const labels = (await getStoreCategories()).map((link) => link.label);

    expect(labels).toEqual(['Skills', 'Workflows']);
  });
});
