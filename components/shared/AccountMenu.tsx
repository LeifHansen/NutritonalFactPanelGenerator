"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getMe, logOut, type Me } from "@/lib/formulation/api";
import { isPublicPath } from "@/lib/routes";
import { Button } from "./ui";

/**
 * Who is signed in. Loaded once per page load, not on every navigation: logging in, signing up and
 * logging out all reload the page, so the answer cannot change in between.
 */
export function AccountMenu() {
  const path = usePathname();
  const signedOut = isPublicPath(path);
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (signedOut) return setMe(null);
    let cancelled = false;
    getMe()
      .then((found) => {
        if (cancelled) return;
        setMe(found);
        // Trial over and no subscription: the billing page is the only one that works.
        if (!found.billing.allowed && window.location.pathname !== "/billing") window.location.assign("/billing");
      })
      .catch(() => !cancelled && setMe(null));
    return () => { cancelled = true; };
  }, [signedOut]);
  if (!me) return null;
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2 text-sm">
      <BillingChip billing={me.billing} />
      <span className="hidden min-w-0 truncate text-muted md:inline"><span className="font-semibold text-ink">{me.organization.name}</span> · {me.user.name || me.user.email} <span className="capitalize">({me.role})</span></span>
      <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => void logOut()}>Log out</Button>
    </div>
  );
}

/** A short reminder in the header while the workspace is on its trial or a payment has failed. Phones have no room for it; Billing is in their menu. */
function BillingChip({ billing }: { billing: Me["billing"] }) {
  const label =
    billing.state === "trial" ? `Free trial: ${billing.trialDaysLeft} ${billing.trialDaysLeft === 1 ? "day" : "days"} left`
    : billing.state === "past_due" ? "Payment problem"
    : billing.state === "ended" ? "Trial ended"
    : null;
  if (!label) return null;
  const urgent = billing.state !== "trial" || billing.trialDaysLeft <= 3;
  return (
    <Link
      href="/billing"
      className={`hidden whitespace-nowrap rounded-full sm:inline-block border px-2.5 py-0.5 text-xs font-semibold ${urgent ? "border-danger text-danger" : "border-line text-ink hover:bg-canvas-deep"}`}
    >
      {label}
    </Link>
  );
}
