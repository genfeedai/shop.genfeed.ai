import Footer from '@components/footer';
import Nav from '@components/nav';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createIndexableMetadata, MARKETPLACE_ORIGIN } from '@/lib/seo';
import { getStoreCategories } from '@/lib/store-categories';
import './globals.css';
import '../styles/marketplace.css';

const rootMetadata = createIndexableMetadata('/');

export const metadata: Metadata = {
  ...rootMetadata,
  metadataBase: new URL(MARKETPLACE_ORIGIN),
  title: {
    default: 'Genfeed Shop: Presets, Skills and More to Make Content',
    template: '%s | Genfeed.ai Shop',
  },
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const productLinks = await getStoreCategories();
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-black text-white antialiased">
        <Nav productLinks={productLinks} />
        <div className="flex-1">{children}</div>
        <Footer productLinks={productLinks} />
      </body>
    </html>
  );
}
