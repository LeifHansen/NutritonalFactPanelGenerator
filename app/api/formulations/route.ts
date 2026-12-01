import { assertSelectableCategory, handle, readJson, requireAuth } from "@/lib/server/http";
import { createFormulation, listFormulations } from "@/lib/server/repo";
import { formulationDraftSchema } from "@/lib/server/schemas";
import type { FormulationDraft } from "@/lib/formulation/draft";

export const runtime = "nodejs";

/** Optional `?limit=n` (1 to 200) returns only the most recently updated formulations. */
export const GET = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth();
  const limit = Number(new URL(req.url).searchParams.get("limit"));
  return Response.json({ ok: true, formulations: await listFormulations(db, ctx, Number.isInteger(limit) && limit >= 1 && limit <= 200 ? limit : undefined) });
});

export const POST = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth({ write: true });
  const draft = (await readJson(req, formulationDraftSchema)) as unknown as FormulationDraft;
  assertSelectableCategory(draft.category);
  const created = await createFormulation(db, ctx, draft);
  return Response.json({ ok: true, ...created }, { status: 201 });
});
