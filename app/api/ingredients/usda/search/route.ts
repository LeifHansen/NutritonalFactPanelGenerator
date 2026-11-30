import { handle, requireAuth } from "@/lib/server/http";
import { createUsdaClient, UsdaConfigError, UsdaRequestError } from "@/services/usda/client";
import { apiError, clientKey, rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["Foundation", "SR Legacy", "Branded", "Survey (FNDDS)"]);

async function get(req: Request) {
  if (!rateLimit(`usda:${clientKey(req)}`, 60, 60_000)) return apiError(429, "RATE_LIMITED", "Too many searches. Try again in a minute.");
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const types = (url.searchParams.get("types") ?? "Foundation,SR Legacy").split(",").filter((t) => ALLOWED_TYPES.has(t));
  try {
    const results = await createUsdaClient().search(q, types.length ? types : ["Foundation", "SR Legacy"]);
    return Response.json({ ok: true, results });
  } catch (e) {
    if (e instanceof UsdaConfigError) return apiError(503, "USDA_NOT_CONFIGURED", "USDA lookup is not set up on this server. An administrator needs to add a free USDA API key.");
    if (e instanceof UsdaRequestError) return apiError(502, "USDA_ERROR", `USDA FoodData Central did not respond normally (HTTP ${e.status}).`);
    return apiError(502, "USDA_UNREACHABLE", "USDA FoodData Central could not be reached.");
  }
}

export const GET = handle(async (req: Request) => {
  await requireAuth(req);
  return get(req);
});
