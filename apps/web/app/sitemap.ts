import type { MetadataRoute } from 'next';
import { absoluteMarketplaceUrl, INDEXABLE_ROUTES } from '../lib/seo';
import { getStoreCategories } from '../lib/store-categories';
import { PRODUCT_LINKS } from '../lib/store-navigation';

export const dynamic = 'force-dynamic';

/** Every public page, except the list of a product type that has nothing in it. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listed = new Set((await getStoreCategories()).map((link) => link.href));
  const empty = new Set(
    PRODUCT_LINKS.map((link) => link.href).filter((href) => !listed.has(href)),
  );
  return INDEXABLE_ROUTES.filter((route) => !empty.has(route.path)).map(
    (route) => ({
      url: absoluteMarketplaceUrl(route.path),
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    }),
  );
}
