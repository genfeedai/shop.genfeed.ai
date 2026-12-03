interface StoreLink {
  href: string;
  label: string;
  description: string;
}

/** The product types the top bar lists, in navigation order. */
const PRODUCT_LINKS: StoreLink[] = [
  {
    href: '/prompts',
    label: 'Prompts',
    description: 'Prompts to copy, run or add to your Genfeed library.',
  },
  {
    href: '/skills',
    label: 'Skills',
    description: 'Agent skills that teach your AI how to make the content.',
  },
  {
    href: '/workflows',
    label: 'Workflows',
    description:
      'Ready-made workflows an agent runs to make a finished post, image or video.',
  },
];

/** The most viewed public posts, after the product types in the top bar. */
const LEADERBOARD_LINK: StoreLink = {
  href: '/leaderboard',
  label: 'Leaderboard',
  description: 'The most viewed public posts made with Genfeed.',
};

export { LEADERBOARD_LINK, PRODUCT_LINKS, type StoreLink };
