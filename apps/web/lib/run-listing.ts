import {
  activateOrganization,
  authenticatedRequest,
  installToWorkspace,
  type Listing,
  MarketplaceError,
  type OrganizationChoice,
  payWithCredits,
} from '@/lib/marketplace-api';

/** What the Marketplace API answers when the buyer already owns a free item. */
const ALREADY_OWNED_MESSAGE = 'You already own this item';

/**
 * A listing the run button can add in one go: a free item, or one paid in GEN.
 * Card-only payments leave the store, and Premium and outside checkouts are
 * not bought here, so those keep their own buttons.
 */
export function canRun(listing: Listing): boolean {
  if (listing.pricingTier === 'premium' || listing.externalCheckout) {
    return false;
  }
  return listing.price === 0 || listing.creditPrice !== null;
}

/** A workflow starts with a brand; prompts, presets and skills do not. */
export function needsBrand(listing: Listing): boolean {
  return listing.type === 'workflow';
}

/** The brand picked before anyone chooses: the only one there is, or none. */
export function defaultBrandId(organization: OrganizationChoice): string {
  return organization.brands.length === 1 ? organization.brands[0].id : '';
}

interface AddAndRunInput {
  listing: Listing;
  /** The organization the person confirmed. */
  organizationId: string;
  /** The brand a workflow starts with; required for workflows only. */
  brandId?: string;
  /** The organization Genfeed opens in right now. */
  activeOrganizationId: string | null;
  /** One key per attempt, so a retry after an unclear failure charges once. */
  idempotencyKey: string;
  /** True when an earlier attempt already claimed or paid and only the workspace step is left. */
  isPurchased?: boolean;
  /** Called once the claim or payment has gone through. */
  onPurchased?: () => void;
}

async function purchase(
  listing: Listing,
  idempotencyKey: string,
  organizationId: string,
): Promise<void> {
  if (listing.price !== 0) {
    await payWithCredits(listing.id, idempotencyKey, organizationId);
    return;
  }
  try {
    await authenticatedRequest(
      `/marketplace/listings/${encodeURIComponent(listing.id)}/claim`,
      {},
    );
  } catch (cause) {
    const alreadyOwned =
      cause instanceof MarketplaceError &&
      cause.status === 400 &&
      cause.message === ALREADY_OWNED_MESSAGE;
    if (!alreadyOwned) throw cause;
  }
}

/**
 * Adds a listing to the confirmed organization: switch to it when it is not the
 * active one, claim or pay for the listing, then add it to the workspace.
 * Every step reads a fresh session token, so it carries the new organization.
 * A retry after a half-finished attempt picks up where it stopped: an item the
 * buyer already owns skips the claim and goes straight to the workspace.
 */
export async function addAndRun({
  listing,
  organizationId,
  brandId,
  activeOrganizationId,
  idempotencyKey,
  isPurchased = false,
  onPurchased,
}: AddAndRunInput): Promise<void> {
  // Checked before the first step, so nothing is claimed or paid without it.
  if (needsBrand(listing) && !brandId) {
    throw new Error('Pick a brand for this workflow first.');
  }
  if (organizationId !== activeOrganizationId) {
    await activateOrganization(organizationId);
  }
  if (!isPurchased) {
    await purchase(listing, idempotencyKey, organizationId);
    onPurchased?.();
  }
  await installToWorkspace(
    listing.id,
    needsBrand(listing) ? brandId : undefined,
  );
}
