import type { Metadata, MetadataRoute } from 'next';

const MARKETPLACE_ORIGIN = 'https://shop.genfeed.ai';
const RETIRED_SELLER_SLUGS = ['blog', 'featured', 'free'] as const;

interface IndexableRoute {
  path: string;
  title: string;
  description: string;
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
}

const INDEXABLE_ROUTES = [
  {
    path: '/',
    title: 'Genfeed Shop',
    description:
      'Get the prompts and agent skills Genfeed uses to make content, with what each one made. Pick one, run it and post the result the same day.',
    changeFrequency: 'daily',
    priority: 1,
  },
  {
    path: '/browse',
    title: 'All Store Products',
    description:
      'Browse every product in the Genfeed store in one list: the prompts and agent skills Genfeed uses to make content, all made by Genfeed.',
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    path: '/prompts',
    title: 'AI Prompts for Content',
    description:
      'Prompts from the Genfeed store: the ones Genfeed uses to make content, with the output they made, ready to copy or add to your library.',
    changeFrequency: 'weekly',
    priority: 0.8,
  },
  {
    path: '/skills',
    title: 'AI Agent Skills',
    description:
      'Agent skills from the Genfeed store. Install a skill and your AI agent knows how to plan, write and produce a specific kind of content.',
    changeFrequency: 'weekly',
    priority: 0.8,
  },
  {
    path: '/workflows',
    title: 'AI Content Workflows',
    description:
      'Workflows from the Genfeed store. Add one to Genfeed and an agent runs it to make a finished post, thumbnail or video from your brief.',
    changeFrequency: 'weekly',
    priority: 0.8,
  },
  {
    path: '/leaderboard',
    title: 'Public Content Leaderboard',
    description:
      'See the most viewed public posts made with Genfeed, ranked by views, with the images and videos each post was published with.',
    changeFrequency: 'daily',
    priority: 0.6,
  },
  {
    path: '/about',
    title: 'About the Genfeed Shop',
    description:
      'Learn what the Genfeed store sells, who makes the products, how buying and your library work, and how the store relates to Genfeed.ai.',
    changeFrequency: 'monthly',
    priority: 0.5,
  },
  {
    path: '/guidelines',
    title: 'Store Standards',
    description:
      'Read the standards every Genfeed store product meets: accurate descriptions, declared requirements, a quality bar and what happens if one fails.',
    changeFrequency: 'monthly',
    priority: 0.5,
  },
  {
    path: '/contact',
    title: 'Contact Store Support',
    description:
      'Contact the Genfeed store team for help with orders, refunds, a product that does not work as described, and privacy requests about your data.',
    changeFrequency: 'monthly',
    priority: 0.4,
  },
  {
    path: '/terms',
    title: 'Terms of Service',
    description:
      'Read the terms for buying in the Genfeed store, including accounts, purchases, product licences, refunds and acceptable use of the service.',
    changeFrequency: 'yearly',
    priority: 0.3,
  },
  {
    path: '/privacy',
    title: 'Privacy Policy',
    description:
      'Learn what personal data the Genfeed store collects, how it is used, who it is shared with, and how to request access, export, or deletion.',
    changeFrequency: 'yearly',
    priority: 0.3,
  },
] as const satisfies readonly IndexableRoute[];

type IndexablePath = (typeof INDEXABLE_ROUTES)[number]['path'];

function getIndexableRoute(path: IndexablePath): IndexableRoute {
  const route = INDEXABLE_ROUTES.find((candidate) => candidate.path === path);

  if (!route) {
    throw new Error(`Missing SEO metadata for ${path}`);
  }

  return route;
}

function createMetadata({
  title,
  description,
  path,
  index,
  image,
}: {
  title: string;
  description: string;
  path: string;
  index: boolean;
  image?: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: 'Genfeed Shop',
      title,
      description,
      url: path,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    robots: index
      ? { index: true, follow: true }
      : { index: false, follow: false, noarchive: true },
  };
}

function createIndexableMetadata(path: IndexablePath): Metadata {
  const route = getIndexableRoute(path);

  return createMetadata({ ...route, index: true });
}

function createNoIndexMetadata({
  title,
  description,
  path,
  image,
}: {
  title: string;
  description: string;
  path: string;
  image?: string;
}): Metadata {
  return createMetadata({ title, description, path, index: false, image });
}

function absoluteMarketplaceUrl(path: string): string {
  return new URL(path, MARKETPLACE_ORIGIN).toString();
}

function isRetiredSellerSlug(sellerSlug: string): boolean {
  return RETIRED_SELLER_SLUGS.some((retired) => retired === sellerSlug);
}

export {
  absoluteMarketplaceUrl,
  createIndexableMetadata,
  createNoIndexMetadata,
  INDEXABLE_ROUTES,
  isRetiredSellerSlug,
  MARKETPLACE_ORIGIN,
  RETIRED_SELLER_SLUGS,
};
