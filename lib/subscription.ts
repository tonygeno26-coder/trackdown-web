import {
  INTRO_ELIGIBILITY_STATUS,
  Purchases,
  PURCHASES_ERROR_CODE,
  type PurchasesPackage,
} from "@revenuecat/purchases-capacitor";

const REVENUECAT_API_KEY = process.env.NEXT_PUBLIC_REVENUECAT_API_KEY ?? "";

/**
 * The entitlement identifier configured in the RevenueCat dashboard. Kept
 * generic ("pro") rather than tied to a specific plan name so additional
 * tiers can grant the same entitlement later without an app update — a
 * future higher tier would just also map to "pro" (plus its own additional
 * entitlement, if it unlocks something extra).
 */
const PRO_ENTITLEMENT_ID = process.env.NEXT_PUBLIC_REVENUECAT_ENTITLEMENT_ID || "pro";

let configured = false;

/** Clears the in-memory RevenueCat configure flag (e.g. after account deletion). */
export function resetPurchasesClient(): void {
  configured = false;
}

/** No-ops if the API key isn't set (e.g. local dev without RevenueCat configured) or if already configured this session. */
export async function configurePurchases(appUserId: string): Promise<void> {
  if (!REVENUECAT_API_KEY || configured) return;
  await Purchases.configure({ apiKey: REVENUECAT_API_KEY, appUserID: appUserId });
  configured = true;
}

/** True if the current user has an active "pro" entitlement — including an active free trial. */
export async function hasActiveProEntitlement(): Promise<boolean> {
  if (!REVENUECAT_API_KEY) return false;
  try {
    const { customerInfo } = await Purchases.getCustomerInfo();
    return Boolean(customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]);
  } catch {
    return false;
  }
}

export interface MonthlyOffer {
  pkg: PurchasesPackage;
  /** Localized store price from RevenueCat, such as "$4.99". */
  priceString: string;
  /**
   * False only when RevenueCat already knows this user cannot receive the
   * intro offer. Unknown eligibility still discloses the trial.
   */
  includesFreeTrial: boolean;
}

function disclosesFreeTrial(status: INTRO_ELIGIBILITY_STATUS | undefined): boolean {
  return (
    status !== INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE &&
    status !== INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS
  );
}

/** The package to purchase for the paywall's single offer, plus its display price. */
export async function getMonthlyOffer(): Promise<MonthlyOffer | null> {
  const offerings = await Purchases.getOfferings();
  const current = offerings.current;
  if (!current) return null;
  const pkg =
    current.monthly ??
    current.availablePackages.find((p: PurchasesPackage) => p.packageType === "MONTHLY") ??
    current.availablePackages[0];
  if (!pkg) return null;

  let includesFreeTrial = true;
  try {
    const productId = pkg.product.identifier;
    const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility({
      productIdentifiers: [productId],
    });
    includesFreeTrial = disclosesFreeTrial(eligibility[productId]?.status);
  } catch {
    // Eligibility isn't available yet — keep the trial disclosure.
  }

  return { pkg, priceString: pkg.product.priceString, includesFreeTrial };
}

export interface PurchaseOutcome {
  success: boolean;
  cancelled: boolean;
  error: string | null;
}

export async function purchaseMonthly(pkg: PurchasesPackage): Promise<PurchaseOutcome> {
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg });
    const success = Boolean(customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]);
    if (success) return { success: true, cancelled: false, error: null };
    const active = Object.keys(customerInfo.entitlements.active);
    return {
      success: false,
      cancelled: false,
      error: `Purchase completed, but the "${PRO_ENTITLEMENT_ID}" entitlement isn't active. Active entitlements: ${
        active.length ? active.join(", ") : "none"
      }.`,
    };
  } catch (e) {
    const err = e as { code?: PURCHASES_ERROR_CODE; message?: string };
    if (err.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
      return { success: false, cancelled: true, error: null };
    }
    return { success: false, cancelled: false, error: err.message ?? "Purchase failed." };
  }
}

export async function restorePurchases(): Promise<PurchaseOutcome> {
  try {
    const { customerInfo } = await Purchases.restorePurchases();
    const success = Boolean(customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]);
    return {
      success,
      cancelled: false,
      error: success ? null : "No active subscription was found for this account.",
    };
  } catch (e) {
    const err = e as { message?: string };
    return { success: false, cancelled: false, error: err.message ?? "Restore failed." };
  }
}
