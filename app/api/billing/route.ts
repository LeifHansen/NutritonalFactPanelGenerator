import { PLAN } from "@/lib/billing/access";
import { billingConfigured, currentAccess, syncAfterCheckout } from "@/lib/server/billing";
import { handle, requireAuth } from "@/lib/server/http";

export const runtime = "nodejs";

/**
 * The workspace's plan and access. With `session_id` (the user is back from Stripe Checkout) the
 * new subscription is read from Stripe before answering, so the page is right without waiting for
 * the webhook.
 */
export const GET = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth({ subscription: false });
  const sessionId = new URL(req.url).searchParams.get("session_id");
  if (sessionId && billingConfigured() && /^cs_[A-Za-z0-9_]{1,200}$/.test(sessionId)) {
    await syncAfterCheckout(db, ctx, sessionId).catch((e) => console.error("Checkout sync failed", e));
  }
  const fresh = new URL(req.url).searchParams.has("refresh");
  const access = await currentAccess(db, ctx, { maxAgeMs: fresh ? 0 : 30_000 });
  return Response.json({
    ok: true,
    configured: billingConfigured(),
    plan: { name: PLAN.name, priceLabel: PLAN.priceLabel, trialDays: PLAN.trialDays },
    access,
    canManage: ctx.role === "owner",
    hasCustomer: Boolean(ctx.billing.stripeCustomerId),
  });
});
