import { createPortal } from "@/lib/server/billing";
import { appOrigin, assertCanManageBilling } from "@/lib/server/billingRoutes";
import { handle, limitRequests, requireAuth } from "@/lib/server/http";

export const runtime = "nodejs";

/** Opens Stripe's customer portal (card, invoices, cancel) and returns its address. */
export const POST = handle(async (req: Request) => {
  limitRequests(req, "billing", 20, 60 * 60_000, "Too many attempts. Try again later.");
  const { db, ctx } = await requireAuth({ subscription: false });
  assertCanManageBilling(ctx);
  return Response.json({ ok: true, url: await createPortal(db, ctx, appOrigin(req)) });
});
