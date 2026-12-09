"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CreditCard, ExternalLink } from "lucide-react";
import { errorMessage, getBilling, openBillingPortal, startCheckout, type BillingInfo } from "@/lib/formulation/api";
import { Alert, Badge, Button, Card, Loading } from "@/components/shared/ui";

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "");

/** The workspace's plan: trial days, subscribe, and Stripe's portal for card, invoices and cancelling. */
export function BillingPanel() {
  const params = useSearchParams();
  const sessionId = params.get("session_id") ?? undefined;
  const fromPortal = params.has("from");
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getBilling({ sessionId, refresh: fromPortal })
      .then((found) => !cancelled && setInfo(found))
      .catch((e) => !cancelled && setError(errorMessage(e, "Could not load billing.")));
    return () => { cancelled = true; };
  }, [sessionId, fromPortal]);

  const go = (open: () => Promise<string>) => async () => {
    setBusy(true);
    setError("");
    try {
      window.location.assign(await open());
    } catch (e) {
      setError(errorMessage(e, "Could not reach Stripe. Try again."));
      setBusy(false);
    }
  };

  if (!info) return error ? <Alert tone="danger" live>{error}</Alert> : <Loading label="Loading billing…" />;
  const { access, plan } = info;
  const subscribed = access.state === "subscribed" || access.state === "past_due";

  const status = (() => {
    switch (access.state) {
      case "not_configured": return <Badge>Free while payments are being set up</Badge>;
      case "exempt": return <Badge tone="green">Complimentary</Badge>;
      case "trial": return <Badge tone="teal">Free trial · {access.trialDaysLeft} {access.trialDaysLeft === 1 ? "day" : "days"} left</Badge>;
      case "subscribed": return <Badge tone="green">{access.subscriptionStatus === "trialing" ? "Subscribed · trial" : "Subscribed"}</Badge>;
      case "past_due": return <Badge tone="red">Payment failed</Badge>;
      case "ended": return <Badge tone="red">Trial ended</Badge>;
    }
  })();

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-display text-3xl leading-tight">Billing</h1>
      {sessionId && subscribed && <Alert tone="success" live title="Thanks, you're subscribed.">A receipt is on its way from Stripe.</Alert>}
      {access.state === "ended" && (
        <Alert tone="warning" live title="Your free trial has ended.">Subscribe to keep making labels. Your projects and ingredients are kept and come back as soon as you subscribe.</Alert>
      )}
      {access.state === "past_due" && (
        <Alert tone="danger" live title="Your last payment did not go through.">Stripe will try again. Update your card under Manage billing to keep access.</Alert>
      )}
      {error && <Alert tone="danger" live>{error}</Alert>}

      <Card kicker="Plan" title={plan.name} actions={status}>
        <div className="space-y-3 text-sm">
          <p className="font-display text-2xl text-ink">{plan.priceLabel}</p>
          {access.state === "not_configured" ? (
            <p className="text-muted">Payments are not switched on for this site yet, so everything is free for now.</p>
          ) : access.state === "exempt" ? (
            <p className="text-muted">This account does not need a subscription.</p>
          ) : (
            <>
              {access.state === "trial" && (
                <p>Your {plan.trialDays}-day free trial runs until <strong>{date(access.trialEndsAt)}</strong>. No card is needed until then. If you subscribe now, the trial days you have left stay free.</p>
              )}
              {subscribed && access.currentPeriodEnd && (
                <p>
                  {access.cancelAtPeriodEnd
                    ? <>Cancelled. Access continues until <strong>{date(access.currentPeriodEnd)}</strong>.</>
                    : <>{access.subscriptionStatus === "trialing" ? "First charge" : "Renews"} on <strong>{date(access.currentPeriodEnd)}</strong>.</>}
                </p>
              )}
              {!info.canManage ? (
                <p className="text-muted">Only the workspace owner can change the subscription.</p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {!subscribed && (
                    <Button variant="primary" disabled={busy} onClick={go(startCheckout)}><CreditCard className="h-4 w-4" aria-hidden />{busy ? "Opening Stripe…" : `Subscribe for ${plan.priceLabel}`}</Button>
                  )}
                  {info.hasCustomer && (
                    <Button disabled={busy} onClick={go(openBillingPortal)}><ExternalLink className="h-4 w-4" aria-hidden />Manage billing</Button>
                  )}
                </div>
              )}
              <p className="text-xs text-muted">Payments are handled by Stripe. Cancel any time from Manage billing; access continues to the end of the paid month.</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
