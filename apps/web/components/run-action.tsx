'use client';

import Link from 'next/link';
import { type ReactNode, useId, useRef, useState } from 'react';
import {
  activateOrganization,
  askForPurchase,
  cancelPurchaseRequest,
  displayTitle,
  formatCredits,
  genfeedAppUrl,
  type Listing,
  MarketplaceError,
  myOrganizations,
  type OrganizationChoice,
  type PurchaseAccess,
  purchaseAccess,
} from '@/lib/marketplace-api';
import { addAndRun, defaultBrandId, needsBrand } from '@/lib/run-listing';

import catalog from '@/messages/en.json';

const messages = catalog.marketplace;
type Phase = 'idle' | 'loading' | 'confirm' | 'busy' | 'done';

/** The button's words. Once a preset opens ready to run, "add to" becomes "add and run". */
function runLabel(listing: Listing): string {
  return listing.price === 0 ? messages.add : messages.buyAndAdd;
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
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-current/15 bg-current/5 text-xs font-medium"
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
      <span className="block truncate text-xs text-neutral-600 dark:text-neutral-400">
        {brandLabel ? messages.brand.replace('{label}', brandLabel) : ''}
        {brandLabel && organization.isActive ? ' · ' : ''}
        {organization.isActive ? messages.current : ''}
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
  const [access, setAccess] = useState<PurchaseAccess | null>(null);
  const purchasedIn = useRef<string | null>(null);
  const titleId = useId();
  const isPaid = listing.price > 0;
  const title = displayTitle(listing.title);
  const picked = organizations.find((org) => org.id === pickedId);
  const active = organizations.find((org) => org.isActive) ?? null;
  const switchFirst = isPaid && picked && !picked.isActive;
  const action = access?.action;
  const installing = !isPaid || action === 'pay' || action === 'owned';
  const asksBrand = installing && needsBrand(listing);
  const requestText =
    action === 'ask'
      ? messages.restricted
      : access?.action === 'cancel'
        ? access.canBuy
          ? messages.directNow
          : messages.sent
        : action === 'processing'
          ? messages.processing
          : null;
  const price =
    access && 'creditPrice' in access
      ? access.creditPrice
      : listing.creditPrice;
  const isOpen = phase === 'loading' || phase === 'confirm' || phase === 'busy';

  async function pick(organization: OrganizationChoice) {
    setError('');
    setAccess(null);
    setPickedId(organization.id);
    setBrandId(defaultBrandId(organization));
    if (isPaid && organization.isActive) {
      setPhase('loading');
      try {
        setAccess(await purchaseAccess(listing.id, organization.id));
      } catch (cause) {
        setError(
          cause instanceof MarketplaceError && cause.status === 403
            ? messages.accessDenied
            : messages.failed,
        );
      }
    }
    setPhase('confirm');
  }

  async function open() {
    setOrganizations([]);
    setAccess(null);
    setError('');
    setPhase('loading');
    try {
      const list = await myOrganizations();
      if (!list.length) {
        throw new Error(messages.missingWorkspace);
      }
      setOrganizations(list);
      await pick(list.find((org) => org.isActive) ?? list[0]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.offline);
      setPhase('confirm');
    }
  }

  async function confirm() {
    if (!picked) return;
    setError('');
    setPhase('busy');
    if (isPaid && !installing) {
      try {
        if (switchFirst) {
          await activateOrganization(picked.id);
          setOrganizations(
            organizations.map((org) => ({
              ...org,
              isActive: org.id === picked.id,
            })),
          );
          await pick({ ...picked, isActive: true });
        } else if (access?.action === 'ask' && price) {
          setAccess(await askForPurchase(listing.id, picked.id, price));
        } else if (access?.action === 'cancel') {
          await cancelPurchaseRequest(access.requestId, picked.id);
          await pick(picked);
        }
      } catch (cause) {
        setError(
          cause instanceof MarketplaceError && cause.status === 412
            ? messages.changed
            : messages.failed,
        );
      } finally {
        setPhase('confirm');
      }
      return;
    }
    attemptKey.current ??= crypto.randomUUID();
    try {
      await addAndRun({
        listing,
        organizationId: picked.id,
        brandId: asksBrand ? brandId : undefined,
        activeOrganizationId: active?.id ?? null,
        idempotencyKey: attemptKey.current,
        isPurchased: action === 'owned' || purchasedIn.current === picked.id,
        onPurchased: () => {
          purchasedIn.current = picked.id;
        },
      });
      attemptKey.current = null;
      purchasedIn.current = null;
      setAddedTo(picked);
      setPhase('done');
    } catch (cause) {
      setError(
        cause instanceof MarketplaceError && cause.status === 402
          ? messages.short
          : cause instanceof MarketplaceError &&
              cause.status === 403 &&
              action === 'pay' &&
              purchasedIn.current !== picked.id
            ? messages.noAccess
            : cause instanceof Error
              ? cause.message
              : messages.addFailed,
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
          {messages.added.replace('{workspace}', addedTo.label)}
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
            {messages.open}
          </a>
          <Link href="/library" className="underline">
            {messages.library}
          </Link>
        </div>
      </div>
    );
  }

  const busy = phase === 'busy' || phase === 'loading';
  const primary = switchFirst
    ? messages.changeWorkspace
    : action === 'ask'
      ? messages.ask
      : action === 'cancel'
        ? messages.cancel
        : action === 'owned'
          ? messages.add
          : action === 'pay'
            ? messages.pay.replace('{amount}', formatCredits(price ?? 0))
            : messages.addFree;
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
          className="m-auto w-full max-w-md rounded-xl border border-black/15 bg-white p-6 text-neutral-950 backdrop:bg-black/60 dark:border-white/20 dark:bg-neutral-950 dark:text-white"
        >
          <div className="space-y-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {(requestText
                ? messages.askTitle
                : isPaid && action !== 'owned'
                  ? messages.buyTitle
                  : messages.addTitle
              ).replace('{title}', title)}
            </h2>
            {phase === 'loading' && <p role="status">{messages.loading}</p>}
            {organizations.length > 1 && (
              <fieldset className="min-w-0 space-y-2" disabled={busy}>
                <legend className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
                  {messages.whichWorkspace}
                </legend>
                {organizations.map((organization) => (
                  <label
                    key={organization.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${
                      organization.id === pickedId
                        ? 'border-current bg-current/10'
                        : 'border-current/15 hover:bg-current/5'
                    }`}
                  >
                    <input
                      type="radio"
                      name="organization"
                      checked={organization.id === pickedId}
                      onChange={() => void pick(organization)}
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
              <div className="flex items-center gap-3 rounded-lg border border-current/15 px-4 py-3">
                <OrganizationTile organization={picked} />
                <OrganizationDetails
                  organization={picked}
                  showsBrand={!asksBrand}
                />
              </div>
            )}
            {picked && asksBrand && picked.brands.length > 0 && (
              <fieldset className="min-w-0 space-y-2" disabled={busy}>
                <legend className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
                  {messages.whichBrand}
                </legend>
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {picked.brands.map((brand) => (
                    <label
                      key={brand.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${
                        brand.id === brandId
                          ? 'border-current bg-current/10'
                          : 'border-current/15 hover:bg-current/5'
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
              <p
                role="alert"
                className="text-sm text-red-700 dark:text-red-300"
              >
                {messages.noBrand.replace('{workspace}', picked.label)}
              </p>
            )}
            {picked && (requestText || switchFirst || action === 'owned') ? (
              <p
                role="status"
                className="text-sm text-neutral-700 dark:text-neutral-300"
              >
                {requestText ? (
                  <>
                    <strong className="mb-2 flex justify-between text-neutral-950 dark:text-white">
                      {messages.price}{' '}
                      <span>
                        {price} {messages.credits}
                      </span>
                    </strong>
                    {requestText}
                  </>
                ) : switchFirst ? (
                  messages.switchHint
                ) : (
                  messages.owned
                )}
              </p>
            ) : picked && installing ? (
              <p className="text-sm text-neutral-700 dark:text-neutral-300">
                {(isPaid ? messages.takes : messages.free)
                  .replace('{credits}', formatCredits(listing.creditPrice ?? 0))
                  .replace('{workspace}', picked.label)}
                {active && picked.id !== active.id
                  ? ` ${messages.opens.replace('{workspace}', picked.label)}`
                  : ''}
              </p>
            ) : null}
            {error && (
              <p role="alert" className="text-red-700 dark:text-red-300">
                {error}{' '}
                {!picked && (
                  <a
                    href={`${genfeedAppUrl()}/login`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    {messages.signIn}
                  </a>
                )}
              </p>
            )}
            <div className="flex gap-3">
              {picked &&
                (switchFirst ||
                  !isPaid ||
                  (access && action !== 'processing')) && (
                  <button
                    type="button"
                    onClick={() => void confirm()}
                    disabled={busy || (asksBrand && !brandId)}
                    className={
                      action === 'cancel'
                        ? 'rounded-lg border border-current/30 px-5 py-2 disabled:opacity-50'
                        : 'rounded-lg bg-neutral-950 px-5 py-2 font-medium text-white dark:bg-white dark:text-black disabled:opacity-50'
                    }
                  >
                    {busy ? messages.wait : primary}
                  </button>
                )}
              <button
                type="button"
                onClick={() => setPhase('idle')}
                disabled={busy}
                className="rounded-lg border border-current/30 px-5 py-2 disabled:opacity-50"
              >
                {picked && installing ? messages.dismiss : messages.close}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
