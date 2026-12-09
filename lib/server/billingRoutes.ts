import "server-only";
import type { AuthContext } from "./auth";
import { billingConfigured } from "./billing";
import { HttpError } from "./http";

/** Where Stripe sends the user back to: APP_URL when set, otherwise the address this request came to. */
export const appOrigin = (req: Request) => (process.env.APP_URL?.trim().replace(/\/+$/, "") || new URL(req.url).origin);

/** Checkout and the portal are for the workspace owner, and only once payments are set up. */
export function assertCanManageBilling(ctx: AuthContext) {
  if (!billingConfigured()) throw new HttpError(503, "BILLING_NOT_CONFIGURED", "Payments are not set up on this server yet.");
  if (ctx.role !== "owner") throw new HttpError(403, "FORBIDDEN", "Only the workspace owner can manage the subscription.");
}
