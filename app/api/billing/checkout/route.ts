import { createCheckout } from "@/lib/server/billing";
import { appOrigin, assertCanManageBilling } from "@/lib/server/billingRoutes";
import { handle, HttpError, limitRequests, requireAuth } from "@/lib/server/http";

export const runtime = "nodejs";

/** Starts Stripe Checkout for the monthly plan and returns its address. */
export const POST = handle(async (req: Request) => {
  limitRequests(req, "billing", 20, 60 * 60_000, "Too many attempts. Try again later.");
  const { db, ctx } = await requireAuth({ subscription: false });
  assertCanManageBilling(ctx);
  if (["active", "trialing", "past_due"].includes(ctx.billing.subscriptionStatus ?? "")) {
    throw new HttpError(409, "ALREADY_SUBSCRIBED", "This workspace already has a subscription. Use Manage billing to change it.");
  }
  return Response.json({ ok: true, url: await createCheckout(db, ctx, appOrigin(req)) });
});
