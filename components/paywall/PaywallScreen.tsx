"use client";

import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import {
  configurePurchases,
  getMonthlyOffer,
  purchaseMonthly,
  restorePurchases,
  type MonthlyOffer,
} from "@/lib/subscription";
import { AppScreen, SurfaceCard, PrimaryButton, SecondaryButton, LoadingState } from "@/components/ui";
import TrackdownHeader from "@/components/TrackdownHeader";
import { PRIVACY_POLICY_URL, TERMS_OF_USE_URL } from "@/lib/legal-links";

const FEATURES = [
  "Track every dealer shift, down, and tip",
  "Log poker and table-games sessions",
  "Dealer training, hand review, and Solver Academy",
];

const FALLBACK_MONTHLY_PRICE = "$4.99";

export default function PaywallScreen({ userId, onUnlocked }: { userId: string; onUnlocked: () => void }) {
  const [offer, setOffer] = useState<MonthlyOffer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await configurePurchases(userId);
        const result = await getMonthlyOffer();
        if (!cancelled) {
          if (result) setOffer(result);
          else setLoadError("Subscription options aren't available right now.");
        }
      } catch {
        if (!cancelled) setLoadError("Couldn't load subscription options. Check your connection and try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleStartTrial = async () => {
    if (!offer || purchasing) return;
    setPurchasing(true);
    setActionError(null);
    const result = await purchaseMonthly(offer.pkg);
    setPurchasing(false);
    if (result.success) {
      onUnlocked();
      return;
    }
    if (!result.cancelled) setActionError(result.error);
  };

  const handleRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    setActionError(null);
    const result = await restorePurchases();
    setRestoring(false);
    if (result.success) {
      onUnlocked();
      return;
    }
    setActionError(result.error);
  };

  const price = offer?.priceString?.trim() ? offer.priceString : FALLBACK_MONTHLY_PRICE;
  const showTrial = offer?.includesFreeTrial !== false;

  return (
    <AppScreen>
      <TrackdownHeader />
      <SurfaceCard className="px-6 py-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-td-gold/40 bg-td-gold/10 text-td-gold">
          <Sparkles size={22} />
        </div>
        <h2 className="font-display text-lg font-bold uppercase tracking-[1px] text-td-cream">
          Trackdown Pro Monthly
        </h2>
        <p className="mt-3 font-display text-[32px] font-extrabold leading-none tracking-tight text-td-cream">
          {price}/month
        </p>
        {showTrial ? (
          <p className="mt-2 text-[13px] leading-relaxed text-td-muted">Includes a 7-day free trial</p>
        ) : null}
        <p className="mt-1 text-[11.5px] leading-relaxed text-td-muted">
          {showTrial
            ? `Then ${price} per month. Renews automatically until canceled.`
            : "Renews automatically until canceled."}
        </p>

        <ul className="mx-auto mt-5 max-w-[320px] space-y-2.5 text-left">
          {FEATURES.map((feature) => (
            <li key={feature} className="flex items-start gap-2.5 text-[13px] text-td-cream">
              <Check size={16} className="mt-0.5 shrink-0 text-td-gold" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>

        {actionError && (
          <p role="alert" className="mt-5 text-[12.5px] text-red-300">
            {actionError}
          </p>
        )}

        <div className="mt-6 space-y-2.5">
          {!offer && !loadError ? (
            <LoadingState message="Loading…" />
          ) : (
            <PrimaryButton type="button" disabled={!offer || purchasing} onClick={handleStartTrial}>
              {purchasing ? "Continuing…" : "Continue"}
            </PrimaryButton>
          )}
          {loadError && <p className="text-[12.5px] text-red-300">{loadError}</p>}
          <SecondaryButton type="button" disabled={restoring} onClick={handleRestore}>
            {restoring ? "Restoring…" : "Restore Purchases"}
          </SecondaryButton>
          <p className="pt-2 text-[11.5px] leading-relaxed text-td-muted">
            <a href={TERMS_OF_USE_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Terms of Use
            </a>
            {" · "}
            <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Privacy Policy
            </a>
          </p>
        </div>
      </SurfaceCard>
    </AppScreen>
  );
}
