import { handle, HttpError, limitRequests, requireAuth } from "@/lib/server/http";
import { usdaHttpError } from "@/lib/server/usdaErrors";
import { createUsdaClient } from "@/services/usda/client";

export const runtime = "nodejs";

export const GET = handle(async (req: Request, { params }: { params: Promise<{ fdcId: string }> }) => {
  await requireAuth();
  limitRequests(req, "usda", 60, 60_000, "Too many requests. Try again in a minute.");
  const id = Number((await params).fdcId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "BAD_ID", "Invalid FDC ID.");
  try {
    return Response.json({ ok: true, food: await createUsdaClient().food(id) });
  } catch (e) {
    throw usdaHttpError(e, "No USDA food with that FDC ID.");
  }
});
