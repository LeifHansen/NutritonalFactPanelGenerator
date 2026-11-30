import { assertSelectableCategory, handle, readJson, requireAuth } from "@/lib/server/http";
import { createFormulation, listFormulations } from "@/lib/server/repo";
import { formulationDraftSchema } from "@/lib/server/schemas";
import type { FormulationDraft } from "@/lib/formulation/draft";

export const runtime = "nodejs";

export const GET = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth(req);
  return Response.json({ ok: true, formulations: await listFormulations(db, ctx) });
});

export const POST = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  const draft = (await readJson(req, formulationDraftSchema)) as unknown as FormulationDraft;
  assertSelectableCategory(draft.category);
  const created = await createFormulation(db, ctx, draft);
  return Response.json({ ok: true, ...created }, { status: 201 });
});
