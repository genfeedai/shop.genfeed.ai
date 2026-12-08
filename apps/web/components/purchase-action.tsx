'use client';

import { useState } from 'react';
import RunAction from '@/components/run-action';
import {
  authenticatedRequest,
  genfeedAppUrl,
  type Listing,
  parseSingle,
  stripeRedirect,
} from '@/lib/marketplace-api';
import { canRun } from '@/lib/run-listing';
import { startSkillsProCheckout } from '@/lib/skills-pro';

interface PurchaseActionProps {
  listing: Listing;
}

/**
 * What a buyer can do with a listing. A free item, or one paid in GEN, has one
 * button that adds it to their Genfeed account (see `RunAction`). A paid item
 * can also be bought by card; Premium and outside checkouts keep their own.
 */
export default function PurchaseAction({ listing }: PurchaseActionProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isPremium = listing.pricingTier === 'premium';
  const isSkillsPro = listing.externalCheckout === 'skills-pro';
  const hasCardCheckout = listing.price > 0 && !isPremium && !isSkillsPro;

  async function checkout() {
    setBusy(true);
    setError('');
    try {
      const result = parseSingle(
        await authenticatedRequest(
          `/marketplace/listings/${encodeURIComponent(listing.id)}/checkout`,
          {},
        ),
      );
      stripeRedirect(result.attributes.url);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Purchase failed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function skillsProCheckout() {
    setBusy(true);
    setError('');
    try {
      await startSkillsProCheckout(window.location.origin);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Skills Pro checkout failed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-3">
      <div className="flex flex-wrap items-start gap-3">
        {canRun(listing) && <RunAction listing={listing} />}
        {hasCardCheckout && (
          <button
            type="button"
            onClick={checkout}
            disabled={busy}
            className={
              canRun(listing)
                ? 'rounded-lg border border-white/30 px-6 py-3 font-medium text-white disabled:opacity-50'
                : 'rounded-lg bg-white px-6 py-3 font-medium text-black disabled:opacity-50'
            }
          >
            {busy ? 'Please wait…' : 'Buy with Stripe'}
          </button>
        )}
        {isSkillsPro && (
          <button
            type="button"
            onClick={skillsProCheckout}
            disabled={busy}
            className="rounded-lg bg-white px-6 py-3 font-medium text-black disabled:opacity-50"
          >
            {busy ? 'Please wait…' : 'Buy Skills Pro bundle'}
          </button>
        )}
        {isPremium && (
          <button
            type="button"
            disabled
            className="rounded-lg bg-white px-6 py-3 font-medium text-black disabled:opacity-50"
          >
            Available with Genfeed Premium
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <p className="text-sm text-white/60">
        Use your Genfeed account.{' '}
        <a
          href={`${genfeedAppUrl()}/login`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Sign in
        </a>
      </p>
    </div>
  );
}
