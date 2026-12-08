import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Listing } from '@/lib/marketplace-api';
import PurchaseAction from './purchase-action';

function listing(overrides: Partial<Listing>): Listing {
  return {
    id: 'listing-1',
    type: 'workflow',
    title: 'Hook Pack',
    slug: 'genfeed/hook-pack',
    shortDescription: '',
    description: '',
    price: 2900,
    currency: 'usd',
    creditPrice: 2175,
    externalCheckout: null,
    previewData: {},
    thumbnail: null,
    previewImages: [],
    previewVideo: null,
    outputType: null,
    mediaAspectRatio: null,
    mediaAlt: '',
    ...overrides,
  };
}

describe('purchase action', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('a listing with a GEN price offers the run button and the card', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(<PurchaseAction listing={listing({})} />);

    expect(html).toContain('Buy and add to Genfeed');
    expect(html).toContain('Buy with Stripe');
  });

  test('a free listing offers only the run button', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PurchaseAction
        listing={listing({ price: 0, creditPrice: null, pricingTier: 'free' })}
      />,
    );

    expect(html).toContain('Add to Genfeed');
    expect(html).not.toContain('Stripe');
  });

  test('a listing without a GEN price is bought by card only', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PurchaseAction listing={listing({ creditPrice: null })} />,
    );

    expect(html).toContain('Buy with Stripe');
    expect(html).not.toContain('add to Genfeed');
  });

  test('a premium listing offers neither the run button nor a payment', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PurchaseAction listing={listing({ pricingTier: 'premium' })} />,
    );

    expect(html).toContain('Available with Genfeed Premium');
    expect(html).not.toContain('Stripe');
    expect(html).not.toContain('add to Genfeed');
  });

  test('a Skills Pro listing routes to the Skills Pro bundle checkout', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PurchaseAction
        listing={listing({
          type: 'skill',
          price: 1900,
          creditPrice: null,
          externalCheckout: 'skills-pro',
        })}
      />,
    );

    expect(html).toContain('Buy Skills Pro bundle');
    expect(html).not.toContain('Buy with Stripe');
    expect(html).not.toContain('add to Genfeed');
  });
});
