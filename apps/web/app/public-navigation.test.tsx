import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import Footer from '../components/footer';
import Nav from '../components/nav';
import { stubCatalogApi } from '../lib/fake-catalog';
import { INDEXABLE_ROUTES } from '../lib/seo';
import { PRODUCT_LINKS } from '../lib/store-navigation';
import AboutPage from './about/page';
import ContactPage from './contact/page';
import GuidelinesPage from './guidelines/page';
import HomePage from './page';
import PrivacyPage from './privacy/page';
import TermsPage from './terms/page';

vi.mock('next/navigation', () => ({ usePathname: () => '/leaderboard' }));

function internalLinks(html: string): string[] {
  return [...html.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1]);
}

describe('store public navigation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('the top navigation is Prompts, Skills, Workflows and Leaderboard, in that order', () => {
    vi.stubGlobal('React', React);

    expect(
      internalLinks(renderToStaticMarkup(Nav({ productLinks: PRODUCT_LINKS }))),
    ).toEqual(['/', '/prompts', '/skills', '/workflows', '/leaderboard']);
  });

  test('the leaderboard link is highlighted on the leaderboard', () => {
    vi.stubGlobal('React', React);

    expect(renderToStaticMarkup(Nav({ productLinks: PRODUCT_LINKS }))).toMatch(
      /href="\/leaderboard"[^>]*bg-white\/15|bg-white\/15[^>]*href="\/leaderboard"/,
    );
  });

  test('the footer lists the store, Genfeed and legal pages', () => {
    vi.stubGlobal('React', React);

    expect(
      internalLinks(
        renderToStaticMarkup(Footer({ productLinks: PRODUCT_LINKS })),
      ),
    ).toEqual([
      '/',
      '/prompts',
      '/skills',
      '/workflows',
      '/leaderboard',
      '/library',
      '/about',
      '/guidelines',
      '/contact',
      '/terms',
      '/privacy',
    ]);
  });

  test('every public page the navigation and footer link to is in the sitemap', () => {
    const sitemapPaths = INDEXABLE_ROUTES.map((route) => route.path);

    // The library is an account page and stays out of the index.
    expect(sitemapPaths).toEqual(
      expect.arrayContaining([
        '/',
        '/prompts',
        '/skills',
        '/workflows',
        '/leaderboard',
        '/about',
        '/guidelines',
        '/contact',
        '/terms',
        '/privacy',
      ]),
    );
    expect(sitemapPaths).not.toContain('/library');
  });

  test('the top navigation and footer drop a product type that has nothing in it', () => {
    vi.stubGlobal('React', React);
    const productLinks = PRODUCT_LINKS.filter((link) =>
      ['/skills'].includes(link.href),
    );

    const nav = internalLinks(renderToStaticMarkup(Nav({ productLinks })));
    const footer = internalLinks(
      renderToStaticMarkup(Footer({ productLinks })),
    );

    expect(nav).toEqual(['/', '/skills', '/leaderboard']);
    expect(footer).not.toContain('/prompts');
  });

  test('the logo is the G mark beside the word Shop', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(Nav({ productLinks: PRODUCT_LINKS }));

    expect(html).toContain('aria-label="Genfeed Shop home"');
    expect(html).toMatch(/<svg[^>]*viewBox="0 0 500 500"/);
    expect(html).toContain('>Shop<');
    expect(html).not.toContain('Genfeed Store');
  });

  test('nothing on the public pages invites a visitor to sell', async () => {
    vi.stubGlobal('React', React);
    stubCatalogApi([{ id: '1', type: 'prompt', title: 'Talking Head' }]);

    const html = [
      Nav({ productLinks: PRODUCT_LINKS }),
      Footer({ productLinks: PRODUCT_LINKS }),
      await HomePage(),
      AboutPage(),
      GuidelinesPage(),
      ContactPage(),
      TermsPage(),
      PrivacyPage(),
    ]
      .map((page) => renderToStaticMarkup(page))
      .join('');

    expect(html).not.toMatch(
      /href="\/(sell|payouts|dashboard)"|be a seller|sell on|payout|seller (profile|dashboard|page)|create your first listing/i,
    );
  });
});
