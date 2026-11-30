import { handle, requireAuth } from "@/lib/server/http";
import { createUsdaClient, UsdaConfigError, UsdaRequestError } from "@/services/usda/client";
import { apiError, clientKey, rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

async function get(req: Request, ctx: { params: Promise<{ fdcId: string }> }) {
  if (!rateLimit(`usda:${clientKey(req)}`, 60, 60_000)) return apiError(429, "RATE_LIMITED", "Too many requests. Try again in a minute.");
  const { fdcId } = await ctx.params;
  const id = Number(fdcId);
  if (!Number.isInteger(id) || id <= 0) return apiError(400, "BAD_ID", "Invalid FDC ID.");
  try {
    return Response.json({ ok: true, food: await createUsdaClient().food(id) });
  } catch (e) {
    if (e instanceof UsdaConfigError) return apiError(503, "USDA_NOT_CONFIGURED", "USDA lookup is not set up on this server. An administrator needs to add a free USDA API key.");
    if (e instanceof UsdaRequestError) return apiError(e.status === 404 ? 404 : 502, "USDA_ERROR", e.status === 404 ? "No USDA food with that FDC ID." : `USDA FoodData Central did not respond normally (HTTP ${e.status}).`);
    return apiError(502, "USDA_UNREACHABLE", "USDA FoodData Central could not be reached.");
  }
}

export const GET = handle(async (req: Request, ctx: { params: Promise<{ fdcId: string }> }) => {
  await requireAuth(req);
  return get(req, ctx);
});
