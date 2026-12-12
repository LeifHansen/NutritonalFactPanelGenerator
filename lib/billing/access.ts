/**
 * The subscription plan and the rule that decides whether a workspace may use the app. Free of
 * server imports so the billing page can show the same numbers.
 */
export const PLAN = {
  name: "Monthly plan",
  priceCents: 1000,
  currency: "usd",
  priceLabel: "$10 per month",
  trialDays: 14,
} as const;

/** Stripe statuses that keep the app open. past_due stays open while Stripe retries the card. */
const OPEN_STATUSES = new Set(["active", "trialing", "past_due"]);

export type AccessState =
  | "not_configured" // payments are not set up on this server: nothing is gated
  | "exempt" // the signed-in email is on the server's free list
  | "subscribed"
  | "past_due"
  | "trial"
  | "ended";

export interface BillingFields {
  trialEndsAt: Date;
  subscriptionStatus: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

export interface Access {
  state: AccessState;
  allowed: boolean;
  trialEndsAt: string;
  /** Whole days left in the free trial, rounded up; 0 once it is over. */
  trialDaysLeft: number;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function accessFor(fields: BillingFields, opts: { configured: boolean; exempt: boolean; now?: Date }): Access {
  const now = opts.now ?? new Date();
  const trialDaysLeft = Math.max(0, Math.ceil((fields.trialEndsAt.getTime() - now.getTime()) / DAY_MS));
  const status = fields.subscriptionStatus;
  const state: AccessState = !opts.configured
    ? "not_configured"
    : opts.exempt
      ? "exempt"
      : status === "past_due"
        ? "past_due"
        : status && OPEN_STATUSES.has(status)
          ? "subscribed"
          : fields.trialEndsAt.getTime() > now.getTime()
            ? "trial"
            : "ended";
  return {
    state,
    allowed: state !== "ended",
    trialEndsAt: fields.trialEndsAt.toISOString(),
    trialDaysLeft,
    subscriptionStatus: status,
    currentPeriodEnd: fields.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: fields.cancelAtPeriodEnd,
  };
}
