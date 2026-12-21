'use client';

import Link from 'next/link';
import { type ReactNode, useId, useRef, useState } from 'react';
import {
  displayTitle,
  formatCredits,
  genfeedAppUrl,
  type Listing,
  myOrganizations,
  type OrganizationChoice,
} from '@/lib/marketplace-api';
import { addAndRun, defaultBrandId, needsBrand } from '@/lib/run-listing';

type Phase = 'idle' | 'loading' | 'confirm' | 'busy' | 'done';

/** The button's words. Once a preset opens ready to run, "add to" becomes "add and run". */
function runLabel(listing: Listing): string {
  return listing.price === 0 ? 'Add to Genfeed' : 'Buy and add to Genfeed';
}

function initials(label: string): string {
  return label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

/** The organization's logo, or its initials, in the same square tile every time. */
function OrganizationTile({
  organization,
}: {
  organization: OrganizationChoice;
}): ReactNode {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/15 bg-white/10 text-xs font-medium text-white/80"
    >
      {organization.logoUrl ? (
        // biome-ignore lint/performance/noImgElement: Logos are pre-optimized on the CDN and do not need next/image.
        <img
          alt=""
          className="size-full object-cover"
          src={organization.logoUrl}
        />
      ) : (
        initials(organization.label)
      )}
    </span>
  );
}

function OrganizationDetails({
  organization,
  showsBrand,
}: {
  organization: OrganizationChoice;
  /** Off when the window asks for the brand, so it never names another one. */
  showsBrand: boolean;
}): ReactNode {
  const brandLabel = showsBrand ? organization.brandLabel : null;
  return (
    <span className="min-w-0">
      <span className="block truncate">{organization.label}</span>
      <span className="block truncate text-xs text-white/50">
        {brandLabel ? `Brand: ${brandLabel}` : ''}
        {brandLabel && organization.isActive ? ' · ' : ''}
        {organization.isActive ? 'Open in Genfeed now' : ''}
      </span>
    </span>
  );
}

interface RunActionProps {
  listing: Listing;
  /** The small version for a catalog card. */
  compact?: boolean;
}

/**
 * One button that adds a listing to the buyer's Genfeed account. It always
 * asks first, in a window that shows the organization (logo and brand) and
 * where the credits come from; a buyer with several organizations picks one
 * there, and a workflow also asks which brand it starts with. Confirming adds the listing and, when the pick is not the
 * organization Genfeed opens in, makes it that one.
 */
export default function RunAction({
  listing,
  compact = false,
}: RunActionProps): ReactNode {
  const [phase, setPhase] = useState<Phase>('idle');
  const [organizations, setOrganizations] = useState<OrganizationChoice[]>([]);
  const [pickedId, setPickedId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [error, setError] = useState('');
  const [addedTo, setAddedTo] = useState<OrganizationChoice | null>(null);
  // One key per listing attempt, and a flag for a purchase that went through
  // while the workspace step failed, so a retry never pays twice.
  const attemptKey = useRef<string | null>(null);
  const isPurchased = useRef(false);
  const titleId = useId();
  const isPaid = listing.price > 0;
  const title = displayTitle(listing.title);
  const picked = organizations.find((org) => org.id === pickedId);
  const active = organizations.find((org) => org.isActive) ?? null;
  const asksBrand = needsBrand(listing);
  const isOpen = phase === 'loading' || phase === 'confirm' || phase === 'busy';

  function pick(organization: OrganizationChoice) {
    setPickedId(organization.id);
    setBrandId(defaultBrandId(organization));
  }

  async function open() {
    setError('');
    setPhase('loading');
    try {
      const list = await myOrganizations();
      if (!list.length) {
        throw new Error('Genfeed found no organization on your account.');
      }
      setOrganizations(list);
      pick(list.find((org) => org.isActive) ?? list[0]);
      setPhase('confirm');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not reach Genfeed. Try again.',
      );
      setPhase('confirm');
    }
  }

  async function confirm() {
    if (!picked) return;
    setError('');
    setPhase('busy');
    attemptKey.current ??= crypto.randomUUID();
    try {
      await addAndRun({
        listing,
        organizationId: picked.id,
        brandId: asksBrand ? brandId : undefined,
        activeOrganizationId: active?.id ?? null,
        idempotencyKey: attemptKey.current,
        isPurchased: isPurchased.current,
        onPurchased: () => {
          isPurchased.current = true;
        },
      });
      attemptKey.current = null;
      isPurchased.current = false;
      setAddedTo(picked);
      setPhase('done');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not add this. Nothing was lost; try again.',
      );
      setPhase('confirm');
    }
  }

  if (phase === 'done' && addedTo) {
    return (
      <div
        className={
          compact
            ? 'rounded-lg bg-black/85 p-3 text-xs text-white shadow-lg'
            : 'space-y-3'
        }
      >
        <p role="status">
          Added to <strong>{addedTo.label}</strong>.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            href={genfeedAppUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className={
              compact
                ? 'underline'
                : 'rounded-lg bg-white px-6 py-3 font-medium text-black'
            }
          >
            Open in Genfeed
          </a>
          <Link href="/library" className="underline">
            Open your library
          </Link>
        </div>
      </div>
    );
  }

  const busy = phase === 'busy';
  return (
    <div className={compact ? undefined : 'space-y-3'}>
      <button
        type="button"
        aria-label={compact ? runLabel(listing) : undefined}
        onClick={() => void open()}
        disabled={isOpen}
        className={
          compact
            ? 'flex h-9 items-center overflow-hidden rounded-lg bg-white px-[10px] text-sm font-medium text-black shadow-lg transition-opacity duration-200 [&:focus-visible>span]:ml-2 [&:focus-visible>span]:max-w-52 [&:hover>span]:ml-2 [&:hover>span]:max-w-52 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
            : 'rounded-lg bg-white px-6 py-3 font-medium text-black disabled:opacity-50'
        }
      >
        {compact ? (
          <>
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
            >
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            <span className="ml-0 max-w-0 overflow-hidden whitespace-nowrap transition-all duration-200">
              {runLabel(listing)}
            </span>
          </>
        ) : (
          runLabel(listing)
        )}
      </button>
      {isOpen && (
        <dialog
          ref={(element) => {
            if (element && !element.open) element.showModal();
          }}
          aria-labelledby={titleId}
          onCancel={(event) => {
            // Escape must not hide a payment that is still going through.
            if (busy) event.preventDefault();
          }}
          onClose={() => {
            if (!busy) setPhase('idle');
          }}
          className="m-auto w-full max-w-md rounded-xl border border-white/20 bg-neutral-950 p-6 text-white backdrop:bg-black/70"
        >
          <div className="space-y-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {isPaid ? 'Buy' : 'Add'} {title}
            </h2>
            {phase === 'loading' && <p role="status">Loading your account…</p>}
            {organizations.length > 1 && (
              <fieldset className="min-w-0 space-y-2" disabled={busy}>
                <legend className="mb-2 text-sm text-white/60">
                  Which organization?
                </legend>
                {organizations.map((organization) => (
                  <label
                    key={organization.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${
                      organization.id === pickedId
                        ? 'border-white bg-white/10'
                        : 'border-white/15 hover:bg-white/5'
                    }`}
                  >
                    <input
                      type="radio"
                      name="organization"
                      checked={organization.id === pickedId}
                      onChange={() => pick(organization)}
                    />
                    <OrganizationTile organization={organization} />
                    <OrganizationDetails
                      organization={organization}
                      showsBrand={!asksBrand}
                    />
                  </label>
                ))}
              </fieldset>
            )}
            {organizations.length === 1 && picked && (
              <div className="flex items-center gap-3 rounded-lg border border-white/15 px-4 py-3">
                <OrganizationTile organization={picked} />
                <OrganizationDetails
                  organization={picked}
                  showsBrand={!asksBrand}
                />
              </div>
            )}
            {picked && asksBrand && picked.brands.length > 0 && (
              <fieldset className="min-w-0 space-y-2" disabled={busy}>
                <legend className="mb-2 text-sm text-white/60">
                  Which brand should it start with?
                </legend>
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {picked.brands.map((brand) => (
                    <label
                      key={brand.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${
                        brand.id === brandId
                          ? 'border-white bg-white/10'
                          : 'border-white/15 hover:bg-white/5'
                      }`}
                    >
                      <input
                        type="radio"
                        name="brand"
                        checked={brand.id === brandId}
                        onChange={() => setBrandId(brand.id)}
                      />
                      <span className="min-w-0 truncate">{brand.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {picked && asksBrand && picked.brands.length === 0 && (
              <p role="alert" className="text-sm text-red-300">
                You have no brand to use in {picked.label}. Create one in
                Genfeed, or ask for access to one, then try again.
              </p>
            )}
            {picked && (
              <p className="text-sm text-white/70">
                {isPaid
                  ? `Takes ${formatCredits(listing.creditPrice ?? 0)} from the Genfeed credits of ${picked.label}. Running it there uses more of its credits.`
                  : `Adding it is free. Running it in Genfeed uses the credits of ${picked.label}.`}
                {active && picked.id !== active.id
                  ? ` ${picked.label} also becomes the organization Genfeed opens in.`
                  : ''}
              </p>
            )}
            {error && (
              <p role="alert" className="text-red-300">
                {error}{' '}
                {!picked && (
                  <a
                    href={`${genfeedAppUrl()}/login`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Sign in
                  </a>
                )}
              </p>
            )}
            <div className="flex gap-3">
              {picked && (
                <button
                  type="button"
                  onClick={() => void confirm()}
                  disabled={busy || (asksBrand && !brandId)}
                  className="rounded-lg bg-white px-5 py-2 font-medium text-black disabled:opacity-50"
                >
                  {busy
                    ? 'Please wait…'
                    : isPaid
                      ? `Pay ${formatCredits(listing.creditPrice ?? 0)}`
                      : 'Add'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhase('idle')}
                disabled={busy}
                className="rounded-lg border border-white/30 px-5 py-2 text-white disabled:opacity-50"
              >
                {picked ? 'Cancel' : 'Close'}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
