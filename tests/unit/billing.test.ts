import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { createTestDb } from "../helpers/testDb";
import type { Db } from "@/lib/server/db";
import { contextFromToken, createSession, signUp, type AuthContext } from "@/lib/server/auth";
import { accessFor, type BillingFields } from "@/lib/billing/access";
import { accessForContext, createCheckout, currentAccess, handleStripeEvent, isExempt, pickSubscription } from "@/lib/server/billing";
import { organizations } from "@/database/schema";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-15T12:00:00Z");
const fields = (over: Partial<BillingFields> = {}): BillingFields => ({ trialEndsAt: new Date(now.getTime() + 5 * DAY), subscriptionStatus: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, ...over });
const on = { configured: true, exempt: false, now };

describe("access rule", () => {
  it("lets everyone in while payments are not set up", () => {
    expect(accessFor(fields({ trialEndsAt: new Date(now.getTime() - DAY) }), { ...on, configured: false })).toMatchObject({ state: "not_configured", allowed: true });
  });

  it("counts trial days and closes when the trial ends", () => {
    expect(accessFor(fields(), on)).toMatchObject({ state: "trial", allowed: true, trialDaysLeft: 5 });
    expect(accessFor(fields({ trialEndsAt: new Date(now.getTime() + 1000) }), on).trialDaysLeft).toBe(1);
    expect(accessFor(fields({ trialEndsAt: new Date(now.getTime() - 1000) }), on)).toMatchObject({ state: "ended", allowed: false, trialDaysLeft: 0 });
  });

  it("stays open for active, trialing and past-due subscriptions only", () => {
    const over = { trialEndsAt: new Date(now.getTime() - DAY) };
    for (const s of ["active", "trialing"]) expect(accessFor(fields({ ...over, subscriptionStatus: s }), on)).toMatchObject({ state: "subscribed", allowed: true });
    expect(accessFor(fields({ ...over, subscriptionStatus: "past_due" }), on)).toMatchObject({ state: "past_due", allowed: true });
    for (const s of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) expect(accessFor(fields({ ...over, subscriptionStatus: s }), on).allowed).toBe(false);
  });

  it("keeps the trial when a checkout was abandoned before the trial ended", () => {
    expect(accessFor(fields({ subscriptionStatus: "incomplete_expired" }), on)).toMatchObject({ state: "trial", allowed: true });
  });

  it("lets exempt emails in", () => {
    expect(accessFor(fields({ trialEndsAt: new Date(0) }), { ...on, exempt: true })).toMatchObject({ state: "exempt", allowed: true });
  });
});

describe("exempt list", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("matches addresses case-insensitively", () => {
    vi.stubEnv("BILLING_EXEMPT_EMAILS", " Owner@Example.test , other@example.test");
    expect(isExempt("owner@example.test")).toBe(true);
    expect(isExempt("someone@example.test")).toBe(false);
  });
});

const sub = (id: string, status: Stripe.Subscription.Status, created: number, end = 1_800_000_000) =>
  ({ id, status, created, cancel_at_period_end: false, cancel_at: null, items: { data: [{ current_period_end: end }] } }) as unknown as Stripe.Subscription;

describe("choosing the subscription", () => {
  it("prefers an open subscription over a newer closed one", () => {
    expect(pickSubscription([sub("old", "active", 1), sub("new", "canceled", 2)])?.id).toBe("old");
    expect(pickSubscription([sub("a", "canceled", 1), sub("b", "canceled", 2)])?.id).toBe("b");
    expect(pickSubscription([])).toBeNull();
  });
});

describe("with a database", () => {
  let db: Db;
  let close: () => Promise<void>;
  let ctx: AuthContext;
  const subs: Stripe.Subscription[] = [];
  const created: Record<string, unknown>[] = [];
  const stripe = {
    subscriptions: { list: vi.fn(async () => ({ data: subs })) },
    customers: { create: vi.fn(async () => ({ id: "cus_test" })) },
    prices: { list: vi.fn(async () => ({ data: [{ id: "price_test" }] })) },
    checkout: { sessions: { create: vi.fn(async (p: Record<string, unknown>) => (created.push(p), { url: "https://checkout.stripe.test/x" })) } },
  } as unknown as Stripe;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    const { userId, organizationId } = await signUp(db, { email: "payer@example.test", password: "correct horse battery" });
    const { token } = await createSession(db, userId, organizationId);
    ctx = (await contextFromToken(db, token))!;
  }, 60_000);
  afterAll(async () => close());
  afterEach(() => vi.unstubAllEnvs());

  it("starts a 14-day trial at sign-up and loads it with the session", () => {
    const days = (ctx.billing.trialEndsAt.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThanOrEqual(14);
    expect(ctx.billing).toMatchObject({ subscriptionStatus: null, stripeCustomerId: null, cancelAtPeriodEnd: false });
  });

  it("creates the customer once and carries the remaining trial into Checkout", async () => {
    const url = await createCheckout(db, ctx, "https://app.example.test", { stripe, now: new Date() });
    expect(url).toBe("https://checkout.stripe.test/x");
    const [row] = await db.select().from(organizations).where(eq(organizations.id, ctx.organizationId));
    expect(row.stripeCustomerId).toBe("cus_test");
    expect(created[0]).toMatchObject({
      mode: "subscription",
      customer: "cus_test",
      client_reference_id: ctx.organizationId,
      line_items: [{ price: "price_test", quantity: 1 }],
      subscription_data: { trial_end: Math.floor(ctx.billing.trialEndsAt.getTime() / 1000) },
      success_url: "https://app.example.test/billing?session_id={CHECKOUT_SESSION_ID}",
    });
    await createCheckout(db, ctx, "https://app.example.test", { stripe, now: new Date(ctx.billing.trialEndsAt.getTime() - DAY) });
    expect(created[1].subscription_data).not.toHaveProperty("trial_end");
    expect(stripe.customers.create).toHaveBeenCalledTimes(1);
  });

  it("copies the subscription from Stripe when a webhook arrives for a known customer", async () => {
    await db.update(organizations).set({ stripeCustomerId: "cus_test" }).where(eq(organizations.id, ctx.organizationId));
    subs.splice(0, subs.length, sub("sub_1", "active", 1, 1_900_000_000));
    const event = { type: "customer.subscription.updated", data: { object: { customer: "cus_test" } } } as unknown as Stripe.Event;
    expect(await handleStripeEvent(db, stripe, event)).toBe("synced");
    const [row] = await db.select().from(organizations).where(eq(organizations.id, ctx.organizationId));
    expect(row).toMatchObject({ stripeSubscriptionId: "sub_1", subscriptionStatus: "active" });
    expect(row.currentPeriodEnd?.getTime()).toBe(1_900_000_000_000);
    expect(row.billingSyncedAt).not.toBeNull();
  });

  it("ignores other events and unknown customers", async () => {
    expect(await handleStripeEvent(db, stripe, { type: "charge.refunded", data: { object: { customer: "cus_test" } } } as unknown as Stripe.Event)).toBe("ignored");
    expect(await handleStripeEvent(db, stripe, { type: "invoice.paid", data: { object: { customer: "cus_other" } } } as unknown as Stripe.Event)).toBe("unknown_customer");
  });

  it("does not call Stripe when payments are not set up", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const ended = { ...ctx, billing: { ...ctx.billing, trialEndsAt: new Date(0), stripeCustomerId: "cus_test", billingSyncedAt: null } };
    expect(await currentAccess(db, ended)).toMatchObject({ state: "not_configured", allowed: true });
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    expect(accessForContext({ ...ended, billing: { ...ended.billing, subscriptionStatus: null } }).allowed).toBe(false);
  });
});
