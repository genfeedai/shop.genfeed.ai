import { parseTotal, publicRequest } from '@/lib/marketplace-api';
import { PRODUCT_LINKS, type StoreLink } from '@/lib/store-navigation';

const CATEGORY_REVALIDATE_SECONDS = 60;

/** The product type a store link lists, from its address (`/prompts` is `prompt`). */
export function productTypeOf(link: StoreLink): string {
  return link.href.slice(1, -1);
}

/**
 * The product types that have at least one published product, in navigation
 * order. A type with nothing in it is left out of the navigation, the home page
 * and the footer, so a visitor never lands on an empty page. When the catalog
 * cannot be read, every type is kept: a hidden link would be worse than an empty one.
 */
export async function getStoreCategories(): Promise<StoreLink[]> {
  try {
    const totals = await Promise.all(
      PRODUCT_LINKS.map(async (link) =>
        parseTotal(
          await publicRequest(
            `/marketplace/listings?type=${productTypeOf(link)}&limit=1`,
            { revalidateSeconds: CATEGORY_REVALIDATE_SECONDS },
          ),
        ),
      ),
    );
    return PRODUCT_LINKS.filter((_, index) => totals[index] > 0);
  } catch {
    return PRODUCT_LINKS;
  }
}
