'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import BrandLogo from '@/components/brand-logo';
import { LEADERBOARD_LINK, type StoreLink } from '@/lib/store-navigation';

function isActive(pathname: string | null, href: string): boolean {
  return pathname?.startsWith(href) ?? false;
}

function linkClass(active: boolean): string {
  return `whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${
    active
      ? 'bg-white/15 text-white'
      : 'text-white/60 hover:bg-white/5 hover:text-white'
  }`;
}

/** `productLinks` are the product types that have something to sell, the layout reads them from the catalog; the Leaderboard always follows them. */
export default function Nav({
  productLinks,
}: {
  productLinks: StoreLink[];
}): ReactNode {
  const pathname = usePathname();
  const navItems = [...productLinks, LEADERBOARD_LINK];

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3"
      >
        <Link href="/" aria-label="Genfeed Shop home" className="text-white">
          <BrandLogo />
        </Link>

        <div className="hide-scrollbar flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={linkClass(isActive(pathname, item.href))}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
