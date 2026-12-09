import "server-only";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { auditEvents, organizations } from "@/database/schema";
import { APP_NAME } from "@/lib/brand";
import { accessFor, PLAN, type Access, type BillingFields } from "@/lib/billing/access";
import type { AuthContext } from "./auth";
import type { Db } from "./db";

/**
 * Stripe subscriptions, one per workspace.
 *
 * Without STRIPE_SECRET_KEY nothing is gated and the billing page says payments are not set up,
 * so the app keeps working while the keys are being added. With it, a workspace may use the app
 * during its free trial or while its subscription is active (past_due included, while Stripe
 * retries the card).
 *
 * Stripe is the source of truth. The organization row keeps a copy, refreshed from Stripe:
 * - by the webhook, when STRIPE_WEBHOOK_SECRET is set (instant);
 * - when the user comes back from Checkout or the customer portal;
 * - at most once an hour on a normal request, and before turning anyone away.
 * So the webhook is optional: without it, changes still arrive within the hour.
 */

export const billingConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY?.trim());

let client: Stripe | null = null;
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(key, { appInfo: { name: APP_NAME } });
  return client;
}

/** BILLING_EXEMPT_EMAILS: comma-separated addresses that never need a subscription (the owner's own, say). */
export function isExempt(email: string) {
  const list = (process.env.BILLING_EXEMPT_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export interface OrgBilling extends BillingFields {
  stripeCustomerId: string | null;
  billingSyncedAt: Date | null;
}

export const accessForContext = (ctx: Pick<AuthContext, "email" | "billing">, now = new Date()): Access =>
  accessFor(ctx.billing, { configured: billingConfigured(), exempt: isExempt(ctx.email), now });

const OPEN = ["active", "trialing", "past_due"];

/** The subscription that decides access: an open one if there is any, otherwise the newest. */
export function pickSubscription(subs: Stripe.Subscription[]): Stripe.Subscription | null {
  if (!subs.length) return null;
  const sorted = [...subs].sort((a, b) => b.created - a.created);
  return sorted.find((s) => OPEN.includes(s.status)) ?? sorted[0];
}

/** Period end lives on the subscription items in current Stripe API versions. */
const periodEnd = (sub: Stripe.Subscription) => {
  const ends = sub.items.data.map((i) => i.current_period_end).filter((n): n is number => typeof n === "number");
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
};

export async function saveSubscription(db: Db, organizationId: string, sub: Stripe.Subscription | null) {
  const values = {
    stripeSubscriptionId: sub?.id ?? null,
    subscriptionStatus: sub?.status ?? null,
    currentPeriodEnd: sub ? periodEnd(sub) : null,
    cancelAtPeriodEnd: Boolean(sub && (sub.cancel_at_period_end || sub.cancel_at)),
    billingSyncedAt: new Date(),
    updatedAt: new Date(),
  };
  const [row] = await db.update(organizations).set(values).where(eq(organizations.id, organizationId)).returning();
  return row;
}

/** Copies the customer's current subscription from Stripe onto the workspace. */
export async function refreshFromStripe(db: Db, stripe: Stripe, organizationId: string, customerId: string) {
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  return saveSubscription(db, organizationId, pickSubscription(subs.data));
}

const HOUR = 60 * 60 * 1000;

/**
 * The access answer for a request, refreshing from Stripe first when the copy is older than
 * `maxAgeMs` (or the workspace is about to be turned away). A Stripe outage never blocks a
 * workspace that the stored copy lets in.
 */
export async function currentAccess(db: Db, ctx: AuthContext, opts: { maxAgeMs?: number } = {}): Promise<Access> {
  let access = accessForContext(ctx);
  const { stripeCustomerId, billingSyncedAt } = ctx.billing;
  if (!billingConfigured() || !stripeCustomerId || access.state === "exempt") return access;
  const age = billingSyncedAt ? Date.now() - billingSyncedAt.getTime() : Infinity;
  const maxAge = access.allowed ? (opts.maxAgeMs ?? HOUR) : Math.min(opts.maxAgeMs ?? 60_000, 60_000);
  if (age < maxAge) return access;
  try {
    const row = await refreshFromStripe(db, getStripe(), ctx.organizationId, stripeCustomerId);
    if (row) {
      ctx.billing = { ...ctx.billing, ...pickBilling(row) };
      access = accessForContext(ctx);
    }
  } catch (e) {
    console.error("Stripe refresh failed", e);
  }
  return access;
}

export const pickBilling = (row: typeof organizations.$inferSelect): OrgBilling => ({
  trialEndsAt: row.trialEndsAt,
  subscriptionStatus: row.subscriptionStatus,
  currentPeriodEnd: row.currentPeriodEnd,
  cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  stripeCustomerId: row.stripeCustomerId,
  billingSyncedAt: row.billingSyncedAt,
});

/** The workspace's Stripe customer, created on first use. */
async function ensureCustomer(db: Db, stripe: Stripe, ctx: AuthContext) {
  if (ctx.billing.stripeCustomerId) return ctx.billing.stripeCustomerId;
  const customer = await stripe.customers.create(
    { email: ctx.email, name: ctx.organizationName, metadata: { organization_id: ctx.organizationId } },
    { idempotencyKey: `customer-${ctx.organizationId}` },
  );
  await db.update(organizations).set({ stripeCustomerId: customer.id, updatedAt: new Date() }).where(eq(organizations.id, ctx.organizationId));
  ctx.billing = { ...ctx.billing, stripeCustomerId: customer.id };
  return customer.id;
}

const PRICE_LOOKUP_KEY = "nfpg_monthly_usd_1000";
let cachedPrice: string | null = null;

/**
 * The monthly price: STRIPE_PRICE_ID when set, otherwise one this app creates in the Stripe
 * account the first time (found again later by its lookup key), so no product has to be set up
 * by hand.
 */
export async function ensurePrice(stripe: Stripe): Promise<string> {
  const fromEnv = process.env.STRIPE_PRICE_ID?.trim();
  if (fromEnv) return fromEnv;
  if (cachedPrice) return cachedPrice;
  const find = async () => (await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], active: true, limit: 1 })).data[0]?.id;
  let id = await find();
  if (!id) {
    try {
      const price = await stripe.prices.create({
        currency: PLAN.currency,
        unit_amount: PLAN.priceCents,
        recurring: { interval: "month" },
        lookup_key: PRICE_LOOKUP_KEY,
        product_data: { name: `${APP_NAME} (${PLAN.name.toLowerCase()})` },
      });
      id = price.id;
    } catch (e) {
      // Another request created it at the same moment.
      id = await find();
      if (!id) throw e;
    }
  }
  cachedPrice = id;
  return id;
}

/** Stripe only accepts a Checkout trial end at least 48 hours away. */
const MIN_TRIAL_MS = 48 * HOUR + 5 * 60_000;

/** A Checkout page for the monthly plan. Days left in the free trial carry over, so subscribing early costs nothing extra. */
export async function createCheckout(db: Db, ctx: AuthContext, origin: string, { stripe = getStripe(), now = new Date() } = {}) {
  const customer = await ensureCustomer(db, stripe, ctx);
  const price = await ensurePrice(stripe);
  const trialEnd = ctx.billing.trialEndsAt.getTime() - now.getTime() > MIN_TRIAL_MS ? Math.floor(ctx.billing.trialEndsAt.getTime() / 1000) : undefined;
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: ctx.organizationId,
    line_items: [{ price, quantity: 1 }],
    allow_promotion_codes: true,
    subscription_data: { metadata: { organization_id: ctx.organizationId }, ...(trialEnd ? { trial_end: trialEnd } : {}) },
    success_url: `${origin}/billing?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/billing`,
  });
  await db.insert(auditEvents).values({ organizationId: ctx.organizationId, userId: ctx.userId, action: "billing.checkout_started", entityType: "organization", entityId: ctx.organizationId });
  if (!session.url) throw new Error("Stripe did not return a Checkout address");
  return session.url;
}

/** Stripe's customer portal (card, invoices, cancel). Creates a portal configuration if the account has none yet. */
export async function createPortal(db: Db, ctx: AuthContext, origin: string) {
  const stripe = getStripe();
  const customer = await ensureCustomer(db, stripe, ctx);
  const params: Stripe.BillingPortal.SessionCreateParams = { customer, return_url: `${origin}/billing?from=portal` };
  try {
    return (await stripe.billingPortal.sessions.create(params)).url;
  } catch (e) {
    if (!(e instanceof Stripe.errors.StripeInvalidRequestError) || !/configuration/i.test(e.message)) throw e;
    const config = await stripe.billingPortal.configurations.create({
      business_profile: { headline: APP_NAME },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email", "name", "address", "tax_id"] },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    });
    return (await stripe.billingPortal.sessions.create({ ...params, configuration: config.id })).url;
  }
}

/** After Checkout: copy the new subscription right away instead of waiting for the webhook. */
export async function syncAfterCheckout(db: Db, ctx: AuthContext, sessionId: string) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.client_reference_id !== ctx.organizationId) return;
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (!customer) return;
  const row = await refreshFromStripe(db, stripe, ctx.organizationId, customer);
  if (row) ctx.billing = { ...ctx.billing, ...pickBilling(row) };
}

const WEBHOOK_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

/**
 * Handles a verified Stripe event. It does not trust the event's copy of the subscription
 * (events can arrive out of order): it finds the workspace by customer and re-reads Stripe.
 * Returns what it did, for the response body and the tests.
 */
export async function handleStripeEvent(db: Db, stripe: Stripe, event: Stripe.Event): Promise<"ignored" | "unknown_customer" | "synced"> {
  if (!WEBHOOK_EVENTS.has(event.type)) return "ignored";
  const obj = event.data.object as { customer?: string | { id: string } | null };
  const customer = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
  if (!customer) return "ignored";
  const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.stripeCustomerId, customer)).limit(1);
  if (!org) return "unknown_customer";
  await refreshFromStripe(db, stripe, org.id, customer);
  return "synced";
}
