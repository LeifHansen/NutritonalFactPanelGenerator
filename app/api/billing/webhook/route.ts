import type Stripe from "stripe";
import { billingConfigured, getStripe, handleStripeEvent } from "@/lib/server/billing";
import { getDb } from "@/lib/server/db";
import { handle, HttpError } from "@/lib/server/http";

export const runtime = "nodejs";

/**
 * Stripe webhook. Optional: without STRIPE_WEBHOOK_SECRET the app still picks up changes when
 * users return from Stripe and on its hourly refresh. Every event is checked against the signing
 * secret before anything is read.
 */
export const POST = handle(async (req: Request) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!billingConfigured() || !secret) throw new HttpError(503, "BILLING_NOT_CONFIGURED", "Stripe webhooks are not set up on this server.");
  const signature = req.headers.get("stripe-signature");
  if (!signature) throw new HttpError(400, "BAD_SIGNATURE", "Missing Stripe signature.");
  const body = await req.text();
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch {
    throw new HttpError(400, "BAD_SIGNATURE", "Stripe signature did not match.");
  }
  const result = await handleStripeEvent(getDb(), stripe, event);
  return Response.json({ ok: true, result });
});
