import { handle, limitRequests, requireAuth } from "@/lib/server/http";
import { usdaHttpError } from "@/lib/server/usdaErrors";
import { createUsdaClient } from "@/services/usda/client";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["Foundation", "SR Legacy", "Branded", "Survey (FNDDS)"]);

export const GET = handle(async (req: Request) => {
  await requireAuth();
  limitRequests(req, "usda", 60, 60_000, "Too many searches. Try again in a minute.");
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const types = (url.searchParams.get("types") ?? "Foundation,SR Legacy").split(",").filter((t) => ALLOWED_TYPES.has(t));
  try {
    const results = await createUsdaClient().search(q, types.length ? types : ["Foundation", "SR Legacy"]);
    return Response.json({ ok: true, results });
  } catch (e) {
    throw usdaHttpError(e);
  }
});
